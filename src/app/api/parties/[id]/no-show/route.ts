import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

class RouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// POST /api/parties/:id/no-show — first miss requeues (bumped to just behind
// the 2 parties ahead of it, i.e. "position 3") and re-notifies; second miss
// marks NO_SHOW and frees whatever unit was held for them (§12).
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const party = await tx.party.findUnique({ where: { id } });
      if (!party) throw new RouteError(404, "Party not found.");
      if (party.status !== "NOTIFIED") throw new RouteError(409, `Party is ${party.status}, not NOTIFIED.`);

      // Free exactly the unit that was held for this party (tracked at
      // notify time) — not every HELD table on the floor, which would grab
      // another party's hold if two are NOTIFIED at once.
      if (party.heldTableId) {
        await tx.table.update({ where: { id: party.heldTableId }, data: { status: "FREE" } });
      } else if (party.heldComboId) {
        const combo = await tx.combo.findUnique({ where: { id: party.heldComboId }, include: { members: true } });
        if (combo) {
          await tx.table.updateMany({
            where: { id: { in: combo.members.map((m) => m.tableId) } },
            data: { status: "FREE" },
          });
          await tx.combo.update({ where: { id: combo.id }, data: { isActive: false } });
        }
      }

      const nextCount = party.noShowCount + 1;

      if (nextCount >= 2) {
        // Second miss: mark NO_SHOW.
        const updated = await tx.party.update({
          where: { id },
          data: {
            status: "NO_SHOW",
            noShowCount: nextCount,
            releasedAt: new Date(),
            heldTableId: null,
            heldComboId: null,
          },
        });
        return { party: updated, requeued: false };
      }

      // First miss: requeue at "position 3" by adjusting joinedAt so exactly
      // 2 WAITING parties in front of it remain in front.
      const waiting = await tx.party.findMany({
        where: { status: "WAITING" },
        orderBy: { joinedAt: "asc" },
      });
      const thirdInLine = waiting[1]; // 0-indexed: index 1 is the 2nd party, so new party lands as 3rd
      const newJoinedAt = thirdInLine ? new Date(thirdInLine.joinedAt.getTime() + 1) : new Date();

      const updated = await tx.party.update({
        where: { id },
        data: {
          status: "WAITING",
          noShowCount: nextCount,
          joinedAt: newJoinedAt,
          notifiedAt: null,
          heldTableId: null,
          heldComboId: null,
        },
      });
      return { party: updated, requeued: true };
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
