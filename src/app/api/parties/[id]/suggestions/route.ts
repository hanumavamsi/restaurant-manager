import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { getAvailableUnits } from "@/lib/allocator/units";
import { rankUnitsForParty } from "@/lib/allocator/score";

// GET /api/parties/:id/suggestions — ranked Unit[] with scores and reasons.
// (Spec calls this /api/waitlist/:id/suggestions; see README for the routing note.)
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const { id } = await params;
  const party = await prisma.party.findUnique({ where: { id } });
  if (!party) return NextResponse.json({ error: "Party not found." }, { status: 404 });

  const units = await getAvailableUnits();
  const ranked = await rankUnitsForParty(units, party);

  return NextResponse.json({ suggestions: ranked });
}
