import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { patchTableSchema, zodErrorMessage } from "@/lib/validation";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = patchTableSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }

  const table = await prisma.table.findUnique({ where: { id } });
  if (!table) return NextResponse.json({ error: "Table not found." }, { status: 404 });

  if (parsed.data.code && parsed.data.code !== table.code) {
    const clash = await prisma.table.findUnique({
      where: { layoutId_code: { layoutId: table.layoutId, code: parsed.data.code } },
    });
    if (clash) return NextResponse.json({ error: `Table code ${parsed.data.code} already exists.` }, { status: 409 });
  }

  // Clamp geometry to the fixed 1200x800 canvas (§15 acceptance: off-canvas drag clamps).
  const width = parsed.data.width ?? table.width;
  const height = parsed.data.height ?? table.height;
  let x = parsed.data.x ?? table.x;
  let y = parsed.data.y ?? table.y;
  if (parsed.data.x !== undefined || parsed.data.width !== undefined) {
    x = Math.min(Math.max(x, 0), 1200 - width);
  }
  if (parsed.data.y !== undefined || parsed.data.height !== undefined) {
    y = Math.min(Math.max(y, 0), 800 - height);
  }

  const updated = await prisma.table.update({
    where: { id },
    data: { ...parsed.data, x, y },
  });

  return NextResponse.json(updated);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const table = await prisma.table.findUnique({ where: { id } });
  if (!table) return NextResponse.json({ error: "Table not found." }, { status: 404 });

  await prisma.table.delete({ where: { id } });
  return new NextResponse(null, { status: 204 });
}
