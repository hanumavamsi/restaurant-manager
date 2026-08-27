import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { sendNotification } from "@/lib/notify";
import { seatPartySchema } from "@/lib/validation";

class RouteError extends Error {
  status: number;
  detail?: unknown;
  constructor(status: number, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

// POST /api/parties/:id/seat — §4.4 concurrency: re-reads status inside the
// transaction, returns 409 with current state if someone else got there first.
// Body is optional for a NOTIFIED party: if unitKind/unitId aren't given,
// falls back to whichever unit was held for them at notify time — that's
// what lets the "Seated" button in the Notified panel confirm arrival with
// one tap instead of re-picking the table.
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const body = await req.json().catch(() => ({}));

  try {
    const { assignment, party: seatedParty } = await prisma.$transaction(async (tx) => {
      const party = await tx.party.findUnique({ where: { id } });
      if (!party) throw new RouteError(404, "Party not found.");
      if (party.status !== "WAITING" && party.status !== "NOTIFIED") {
        throw new RouteError(409, `Party is ${party.status}.`);
      }

      let unitKind: "table" | "combo";
      let unitId: string;

      const parsed = seatPartySchema.safeParse(body);
      if (parsed.success) {
        unitKind = parsed.data.unitKind;
        unitId = parsed.data.unitId;
      } else if (party.heldTableId) {
        unitKind = "table";
        unitId = party.heldTableId;
      } else if (party.heldComboId) {
        unitKind = "combo";
        unitId = party.heldComboId;
      } else {
        throw new RouteError(400, "No unit specified and none held for this party.");
      }

      if (unitKind === "table") {
        const table = await tx.table.findUnique({ where: { id: unitId } });
        if (!table) throw new RouteError(404, "Table not found.");
        if (table.status !== "FREE" && table.status !== "HELD") {
          throw new RouteError(409, `${table.code} was just taken by someone else.`, { currentStatus: table.status });
        }

        await tx.table.update({ where: { id: unitId }, data: { status: "OCCUPIED" } });
        const assignment = await tx.assignment.create({
          data: { partyId: id, tableId: unitId },
        });
        const seatedParty = await tx.party.update({
          where: { id },
          data: { status: "SEATED", seatedAt: new Date(), heldTableId: null, heldComboId: null },
        });
        return { assignment, party: seatedParty };
      } else {
        const combo = await tx.combo.findUnique({ where: { id: unitId }, include: { members: true } });
        if (!combo) throw new RouteError(404, "Combo not found.");

        if (!combo.isActive) {
          const members = await tx.table.findMany({ where: { id: { in: combo.members.map((m) => m.tableId) } } });
          const notAvailable = members.filter((m) => m.status !== "FREE" && m.status !== "HELD");
          if (notAvailable.length > 0) {
            throw new RouteError(
              409,
              `${combo.name} was just taken by someone else.`,
              { currentStatus: notAvailable.map((m) => m.status) },
            );
          }
          await tx.table.updateMany({
            where: { id: { in: combo.members.map((m) => m.tableId) } },
            data: { status: "LOCKED" },
          });
          await tx.combo.update({ where: { id: combo.id }, data: { isActive: true } });
        } else {
          const openAssignment = await tx.assignment.findFirst({ where: { comboId: combo.id, releasedAt: null } });
          if (openAssignment) {
            throw new RouteError(409, `${combo.name} was just taken by someone else.`, { currentStatus: "SEATED" });
          }
        }

        const assignment = await tx.assignment.create({
          data: { partyId: id, comboId: unitId },
        });
        const seatedParty = await tx.party.update({
          where: { id },
          data: { status: "SEATED", seatedAt: new Date(), heldTableId: null, heldComboId: null },
        });
        return { assignment, party: seatedParty };
      }
    });

    // Fire after the transaction commits — a notify failure (or the mock's
    // console log) shouldn't roll back a real seat. Matches the notify
    // route's pattern of sending outside the tx.
    await sendNotification(seatedParty, `Enjoy your meal, ${seatedParty.name}! Your table is ready.`);

    return NextResponse.json(assignment, { status: 201 });
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message, ...(typeof err.detail === "object" ? err.detail : {}) }, { status: err.status });
    }
    throw err;
  }
}
