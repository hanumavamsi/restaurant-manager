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

// POST /api/combos/:id/breakdown — §4.3
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;

  try {
    const combo = await prisma.$transaction(async (tx) => {
      const combo = await tx.combo.findUnique({ where: { id }, include: { members: true } });
      if (!combo) throw new RouteError(404, "Combo not found.");
      if (!combo.isActive) throw new RouteError(409, "Combo is not active.");

      const openAssignment = await tx.assignment.findFirst({
        where: { comboId: id, releasedAt: null },
      });
      if (openAssignment) {
        throw new RouteError(409, "Combo has a seated party. Release it before breaking down.");
      }

      await tx.table.updateMany({
        where: { id: { in: combo.members.map((m) => m.tableId) } },
        data: { status: "FREE" },
      });
      await tx.combo.update({ where: { id }, data: { isActive: false } });

      return tx.combo.findUniqueOrThrow({ where: { id }, include: { members: { include: { table: true } } } });
    });

    return NextResponse.json(combo);
  } catch (err) {
    if (err instanceof RouteError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
