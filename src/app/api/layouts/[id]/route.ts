import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { zodErrorMessage } from "@/lib/validation";

const patchLayoutSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  gridSize: z.number().int().min(10).max(100).optional(),
  // Entry door marker — null clears it (e.g. "remove door" in the UI).
  doorX: z.number().nullable().optional(),
  doorY: z.number().nullable().optional(),
  doorRotation: z.number().int().min(0).max(359).nullable().optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const body = await req.json().catch(() => null);
  const parsed = patchLayoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }

  const layout = await prisma.layout.findUnique({ where: { id } });
  if (!layout) return NextResponse.json({ error: "Layout not found." }, { status: 404 });

  const updated = await prisma.layout.update({ where: { id }, data: parsed.data });
  return NextResponse.json(updated);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const layout = await prisma.layout.findUnique({ where: { id } });
  if (!layout) return NextResponse.json({ error: "Layout not found." }, { status: 404 });
  if (layout.isActive) {
    return NextResponse.json({ error: "Can't delete the active layout. Switch to another layout first." }, { status: 409 });
  }

  const openAssignments = await prisma.assignment.count({
    where: { releasedAt: null, OR: [{ table: { layoutId: id } }, { combo: { layoutId: id } }] },
  });
  if (openAssignments > 0) {
    return NextResponse.json({ error: "Layout has seated parties. Release them before deleting." }, { status: 409 });
  }

  await prisma.layout.delete({ where: { id } });
  return new NextResponse(null, { status: 204 });
}
