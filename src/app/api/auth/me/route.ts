import { NextResponse } from "next/server";
import { isStaffAuthed } from "@/lib/auth";

export async function GET() {
  const authed = await isStaffAuthed();
  return NextResponse.json({ authed });
}
