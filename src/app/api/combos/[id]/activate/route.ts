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

// POST /api/combos/:id/activate — §4.3
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;

  try {
    const combo = await prisma.$transaction(async (tx) => {
      const combo = await tx.combo.findUnique({
        where: { id },
        include: { members: { include: { table: true } } },
      });
      if (!combo) throw new RouteError(404, "Combo not found.");
      if (combo.isActive) throw new RouteError(409, "Combo is already active.");

      const notFree = combo.members.filter((m) => m.table.status !== "FREE");
      if (notFree.length > 0) {
        throw new RouteError(
          409,
          `Cannot activate: ${notFree.map((m) => `${m.table.code} is ${m.table.status}`).join(", ")}.`,
        );
      }

      // Also block if any member table belongs to another currently-active combo
      // (shouldn't happen if statuses are consistent, but keep it airtight).
      await tx.table.updateMany({
        where: { id: { in: combo.members.map((m) => m.tableId) } },
        data: { status: "LOCKED" },
      });
      await tx.combo.update({ where: { id }, data: { isActive: true } });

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
