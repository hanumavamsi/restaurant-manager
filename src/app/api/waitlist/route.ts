import { NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { prisma } from "@/lib/prisma";
import { joinWaitlistSchema, zodErrorMessage } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { estimateQuotedMins } from "@/lib/allocator/score";
import { getOrderedWaitlist, getNotifiedParties } from "@/lib/allocator/queue";
import { requireStaff } from "@/lib/auth";

// GET /api/waitlist — ordered WAITING parties + computed waits, plus the
// NOTIFIED parties separately (they've got a table held and a grace timer
// running, not competing in the ranked queue anymore — see queue.ts).
export async function GET() {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const [ordered, notified] = await Promise.all([getOrderedWaitlist(), getNotifiedParties()]);
  return NextResponse.json({ parties: ordered, notified });
}

// POST /api/waitlist — public, rate-limited join.
// §9 spec: 3 per IP per 10 min in production. Loosened in development so
// repeated manual testing doesn't require restarting the dev server every
// time the limit trips (it's in-memory and doesn't reset until restart).
const JOIN_LIMIT = process.env.NODE_ENV === "development" ? 50 : 3;
const JOIN_WINDOW_MS = 10 * 60 * 1000;

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`join:${ip}`, JOIN_LIMIT, JOIN_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = joinWaitlistSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error), details: parsed.error.flatten() }, { status: 400 });
  }

  const { name, phone, size, preference, note } = parsed.data;

  const existing = await prisma.party.findFirst({ where: { phone, status: "WAITING" } });
  if (existing) {
    return NextResponse.json(
      { error: "This phone number is already on the waitlist.", publicId: existing.publicId },
      { status: 409 },
    );
  }

  const joinedAt = new Date();
  const quotedMins = await estimateQuotedMins(size, joinedAt);

  const party = await prisma.party.create({
    data: {
      publicId: nanoid(10),
      name,
      phone,
      size,
      preference: preference && preference !== "Any" ? preference : null,
      note: note || null,
      quotedMins,
      joinedAt,
    },
  });

  return NextResponse.json({ publicId: party.publicId, quotedMins: party.quotedMins }, { status: 201 });
}
