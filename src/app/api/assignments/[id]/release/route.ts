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

// POST /api/assignments/:id/release — closes Assignment, frees the unit.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;

  try {
    const result = await prisma.$transaction(async (tx) => {
      const assignment = await tx.assignment.findUnique({ where: { id } });
      if (!assignment) throw new RouteError(404, "Assignment not found.");
      if (assignment.releasedAt) throw new RouteError(409, "Already released.");

      const releasedAt = new Date();
      await tx.assignment.update({ where: { id }, data: { releasedAt } });
      await tx.party.update({ where: { id: assignment.partyId }, data: { releasedAt } });

      if (assignment.tableId) {
        await tx.table.update({ where: { id: assignment.tableId }, data: { status: "FREE" } });
      } else if (assignment.comboId) {
        const combo = await tx.combo.findUnique({ where: { id: assignment.comboId }, include: { members: true } });
        if (combo) {
          await tx.table.updateMany({
            where: { id: { in: combo.members.map((m) => m.tableId) } },
            data: { status: "FREE" },
          });
          await tx.combo.update({ where: { id: combo.id }, data: { isActive: false } });
        }
      }

      return tx.assignment.findUniqueOrThrow({ where: { id } });
    });

    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
