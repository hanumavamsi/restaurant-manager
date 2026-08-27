import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const combo = await prisma.combo.findUnique({ where: { id } });
  if (!combo) return NextResponse.json({ error: "Combo not found." }, { status: 404 });
  if (combo.isActive) {
    return NextResponse.json({ error: "Break down the combo before deleting it." }, { status: 409 });
  }

  await prisma.combo.delete({ where: { id } });
  return new NextResponse(null, { status: 204 });
}
