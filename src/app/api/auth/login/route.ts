import { NextResponse } from "next/server";
import { PIN_COOKIE, getExpectedPin } from "@/lib/auth";
import { pinSchema } from "@/lib/validation";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export async function POST(req: Request) {
  const ip = getClientIp(req);
  if (!checkRateLimit(`pin:${ip}`, 10, 5 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Try again shortly." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const parsed = pinSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "PIN required." }, { status: 400 });

  if (parsed.data.pin !== getExpectedPin()) {
    return NextResponse.json({ error: "Incorrect PIN." }, { status: 401 });
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.set(PIN_COOKIE, getExpectedPin(), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 12, // 12h shift
  });
  return res;
}
