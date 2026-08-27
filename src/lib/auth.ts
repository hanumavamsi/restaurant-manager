import { cookies } from "next/headers";
import { NextResponse } from "next/server";

export const PIN_COOKIE = "staff_pin";

/** The shared staff PIN. Set STAFF_PIN in .env; falls back to a dev default. */
export function getExpectedPin(): string {
  return process.env.STAFF_PIN ?? "1234";
}

/** Checks the staff_pin cookie against the expected PIN. */
export async function isStaffAuthed(): Promise<boolean> {
  const jar = await cookies();
  const value = jar.get(PIN_COOKIE)?.value;
  return !!value && value === getExpectedPin();
}

/** Returns a 401 JSON response for unauthenticated manager routes. */
export function unauthorized() {
  return NextResponse.json({ error: "Unauthorized. Enter staff PIN." }, { status: 401 });
}

/** Guard to call at the top of manager-only route handlers. */
export async function requireStaff(): Promise<NextResponse | null> {
  if (await isStaffAuthed()) return null;
  return unauthorized();
}
