import { NextResponse } from "next/server";
import { PIN_COOKIE } from "@/lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PIN_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
