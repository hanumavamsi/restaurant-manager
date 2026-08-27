import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { createComboSchema, zodErrorMessage } from "@/lib/validation";
import { getActiveLayoutId } from "@/lib/layout";

export async function POST(req: Request) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const body = await req.json().catch(() => null);
  const parsed = createComboSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }

  const { name, effectiveCap, setupMinutes, tableIds } = parsed.data;
  const layoutId = await getActiveLayoutId();

  const tables = await prisma.table.findMany({ where: { id: { in: tableIds }, layoutId } });
  if (tables.length !== tableIds.length) {
    return NextResponse.json({ error: "One or more tables not found." }, { status: 404 });
  }
  const nonMovable = tables.filter((t) => !t.movable);
  if (nonMovable.length > 0) {
    return NextResponse.json(
      { error: `Only movable tables can be combined. Not movable: ${nonMovable.map((t) => t.code).join(", ")}` },
      { status: 400 },
    );
  }

  const combo = await prisma.combo.create({
    data: {
      layoutId,
      name,
      effectiveCap,
      setupMinutes: setupMinutes ?? 4,
      members: { create: tableIds.map((tableId) => ({ tableId })) },
    },
    include: { members: { include: { table: true } } },
  });

  return NextResponse.json(combo, { status: 201 });
}
