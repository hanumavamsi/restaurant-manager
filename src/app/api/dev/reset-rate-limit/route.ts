import { NextResponse } from "next/server";
import { resetAllRateLimits } from "@/lib/rateLimit";

// Dev-only escape hatch: clears the in-memory rate-limit buckets so testing
// /join repeatedly doesn't require restarting the dev server. Disabled
// outside development so it can't be used to bypass rate limiting in prod.
export async function POST() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ error: "Not available." }, { status: 404 });
  }
  resetAllRateLimits();
  return NextResponse.json({ ok: true });
}
