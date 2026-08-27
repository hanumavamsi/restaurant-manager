import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

// POST /api/layouts/:id/activate — makes this the live layout /floor reads
// and writes. Refuses if the currently active layout has parties seated —
// switching floor plans mid-service would strand their table/assignment
// links in a layout the UI no longer shows.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const target = await prisma.layout.findUnique({ where: { id } });
  if (!target) return NextResponse.json({ error: "Layout not found." }, { status: 404 });
  if (target.isActive) return NextResponse.json(target);

  const currentlyActive = await prisma.layout.findFirst({ where: { isActive: true } });
  if (currentlyActive) {
    const openAssignments = await prisma.assignment.count({
      where: {
        releasedAt: null,
        OR: [{ table: { layoutId: currentlyActive.id } }, { combo: { layoutId: currentlyActive.id } }],
      },
    });
    if (openAssignments > 0) {
      return NextResponse.json(
        { error: `${currentlyActive.name} has seated parties. Release them before switching layouts.` },
        { status: 409 },
      );
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.layout.updateMany({ where: { isActive: true }, data: { isActive: false } });
    return tx.layout.update({ where: { id }, data: { isActive: true } });
  });

  return NextResponse.json(updated);
}
