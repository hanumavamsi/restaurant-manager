import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

const NEXT_STATUS: Record<string, string> = {
  FREE: "HELD",
  HELD: "OCCUPIED",
  OCCUPIED: "FREE",
};

// POST /api/tables/:id/cycle-status — FREE -> HELD -> OCCUPIED -> FREE.
// LOCKED tables are never reachable by tapping (§4.2).
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const table = await tx.table.findUnique({ where: { id } });
      if (!table) {
        throw new RouteError(404, "Table not found.");
      }
      if (table.status === "LOCKED") {
        throw new RouteError(409, "Table is part of an active combo. Break down the combo to use it separately.");
      }

      const next = NEXT_STATUS[table.status];
      if (!next) {
        throw new RouteError(409, `Table has unexpected status ${table.status}.`);
      }

      // Cycling back to FREE from OCCUPIED closes any open assignment.
      if (table.status === "OCCUPIED") {
        const openAssignment = await tx.assignment.findFirst({
          where: { tableId: id, releasedAt: null },
        });
        if (openAssignment) {
          await tx.assignment.update({
            where: { id: openAssignment.id },
            data: { releasedAt: new Date() },
          });
          await tx.party.update({
            where: { id: openAssignment.partyId },
            data: { status: "SEATED", releasedAt: new Date() },
          });
        }
      }

      const updated = await tx.table.update({ where: { id }, data: { status: next } });
      return updated;
    });

    return NextResponse.json({ status: result.status, table: result });
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message, currentStatus: undefined }, { status: err.status });
    }
    throw err;
  }
}

class RouteError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
