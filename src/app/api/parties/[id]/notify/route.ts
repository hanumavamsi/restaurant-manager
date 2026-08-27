import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { sendNotification } from "@/lib/notify";
import { seatPartySchema } from "@/lib/validation";

class RouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// POST /api/parties/:id/notify — fires the notify adapter, sets party
// NOTIFIED, and optionally holds a pre-selected unit (§12 grace timer).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const parsedUnit = seatPartySchema.partial().safeParse(body ?? {});
  const unit = parsedUnit.success ? parsedUnit.data : {};

  try {
    const { party, held } = await prisma.$transaction(async (tx) => {
      const party = await tx.party.findUnique({ where: { id } });
      if (!party) throw new RouteError(404, "Party not found.");
      if (party.status !== "WAITING") throw new RouteError(409, `Party is ${party.status}, not WAITING.`);

      let held: { kind: "table" | "combo"; id: string } | null = null;
      let heldTableId: string | null = null;
      let heldComboId: string | null = null;

      if (unit.unitId && unit.unitKind === "table") {
        const table = await tx.table.findUnique({ where: { id: unit.unitId } });
        if (!table || table.status !== "FREE") {
          throw new RouteError(409, "Selected table is no longer FREE.");
        }
        await tx.table.update({ where: { id: table.id }, data: { status: "HELD" } });
        held = { kind: "table", id: table.id };
        heldTableId = table.id;
      } else if (unit.unitId && unit.unitKind === "combo") {
        const combo = await tx.combo.findUnique({ where: { id: unit.unitId }, include: { members: true } });
        if (!combo) throw new RouteError(404, "Combo not found.");
        if (!combo.isActive) {
          const notFree = await tx.table.findMany({
            where: { id: { in: combo.members.map((m) => m.tableId) }, status: { not: "FREE" } },
          });
          if (notFree.length > 0) throw new RouteError(409, "Combo members are not all FREE.");
          await tx.table.updateMany({
            where: { id: { in: combo.members.map((m) => m.tableId) } },
            data: { status: "HELD" },
          });
          await tx.combo.update({ where: { id: combo.id }, data: { isActive: true } });
        } else {
          await tx.table.updateMany({
            where: { id: { in: combo.members.map((m) => m.tableId) } },
            data: { status: "HELD" },
          });
        }
        held = { kind: "combo", id: combo.id };
        heldComboId = combo.id;
      }

      const updated = await tx.party.update({
        where: { id },
        data: { status: "NOTIFIED", notifiedAt: new Date(), heldTableId, heldComboId },
      });

      return { party: updated, held };
    });

    const result = await sendNotification(
      party,
      `Your table is ready. Please come to the host stand within 7 minutes.`,
    );

    return NextResponse.json({ party, held, notification: result });
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
