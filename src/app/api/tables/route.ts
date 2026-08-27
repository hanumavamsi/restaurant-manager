import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { createTableSchema, zodErrorMessage } from "@/lib/validation";
import { getActiveLayoutId } from "@/lib/layout";

// POST /api/tables — create a table on the active layout (manager, edit mode).
export async function POST(req: Request) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const body = await req.json().catch(() => null);
  const parsed = createTableSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }

  const layoutId = await getActiveLayoutId();

  const existing = await prisma.table.findUnique({ where: { layoutId_code: { layoutId, code: parsed.data.code } } });
  if (existing) {
    return NextResponse.json({ error: `Table code ${parsed.data.code} already exists.` }, { status: 409 });
  }

  const table = await prisma.table.create({ data: { ...parsed.data, layoutId } });
  return NextResponse.json(table, { status: 201 });
}
