import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { recoverLinkSchema, zodErrorMessage } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";
import { sendNotification } from "@/lib/notify";

// POST /api/waitlist/recover — a guest who lost their status link (closed the
// tab, dead phone) gets it re-sent to the phone they joined with.
//
// Two deliberate constraints, because this takes a phone number as input from
// an unauthenticated caller:
//
//  1. The response NEVER reveals whether that number is on the waitlist, and
//     never returns the publicId itself. Otherwise anyone could probe numbers
//     to learn who is at the restaurant right now, and — worse — walk away
//     with a link that lets them cancel a stranger's spot. The link only ever
//     travels to the phone that owns it.
//  2. Tighter rate limit than joining, since guessing is the whole attack.
const RECOVER_LIMIT = process.env.NODE_ENV === "development" ? 50 : 3;
const RECOVER_WINDOW_MS = 15 * 60 * 1000;

// Same for every caller, hit or miss.
const OPAQUE_OK = {
  message: "If that number is on the waitlist, we've sent the link to it.",
};

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`recover:${ip}`, RECOVER_LIMIT, RECOVER_WINDOW_MS)) {
    return NextResponse.json({ error: "Too many attempts. Try again in a few minutes." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = recoverLinkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: zodErrorMessage(parsed.error) }, { status: 400 });
  }

  const party = await prisma.party.findFirst({
    where: { phone: parsed.data.phone, status: { in: ["WAITING", "NOTIFIED"] } },
    orderBy: { joinedAt: "desc" },
  });

  if (party) {
    const origin = process.env.PUBLIC_BASE_URL ?? new URL(req.url).origin;
    await sendNotification(party, `Here's your waitlist link: ${origin}/w/${party.publicId}`);
  }

  return NextResponse.json(OPAQUE_OK);
}
