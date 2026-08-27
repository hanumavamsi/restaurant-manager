import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getOrderedWaitlist } from "@/lib/allocator/queue";

// GET /api/waitlist/:publicId — public status page data.
export async function GET(_req: Request, { params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;

  const party = await prisma.party.findUnique({ where: { publicId } });
  if (!party) return NextResponse.json({ error: "Not found." }, { status: 404 });

  if (party.status === "WAITING") {
    const ordered = await getOrderedWaitlist();
    const position = ordered.findIndex((p) => p.id === party.id) + 1;
    return NextResponse.json({
      status: party.status,
      position: position || null,
      quotedMins: party.quotedMins,
      name: party.name,
      size: party.size,
    });
  }

  return NextResponse.json({
    status: party.status,
    position: null,
    quotedMins: party.quotedMins,
    name: party.name,
    size: party.size,
    notifiedAt: party.notifiedAt,
  });
}

// POST /api/waitlist/:publicId — guest "Leave the waitlist" action (sets CANCELLED).
export async function POST(req: Request, { params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = await params;
  const body = await req.json().catch(() => ({}));

  if (body?.action !== "cancel") {
    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  }

  const party = await prisma.party.findUnique({ where: { publicId } });
  if (!party) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (party.status !== "WAITING" && party.status !== "NOTIFIED") {
    return NextResponse.json({ error: `Party already ${party.status}.` }, { status: 409 });
  }

  const updated = await prisma.party.update({
    where: { publicId },
    data: { status: "CANCELLED" },
  });

  return NextResponse.json({ status: updated.status });
}
