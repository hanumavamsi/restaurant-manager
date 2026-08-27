import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveLayout } from "@/lib/layout";
import { isLiveNotifyConfigured } from "@/lib/notify";

// GET /api/floor — whole floor state for the active layout, polled every 3s.
// Public read (tablet at the host stand doesn't re-auth every poll);
// mutations require PIN and live at /api/tables, /api/combos etc.
export async function GET() {
  const layout = await getActiveLayout();

  const [tables, combos, assignments] = await Promise.all([
    prisma.table.findMany({ where: { layoutId: layout.id }, orderBy: { code: "asc" } }),
    prisma.combo.findMany({ where: { layoutId: layout.id }, include: { members: true } }),
    prisma.assignment.findMany({
      where: { releasedAt: null, OR: [{ table: { layoutId: layout.id } }, { combo: { layoutId: layout.id } }] },
      include: { party: true },
    }),
  ]);

  // Staff need to know when "Notify" is only writing to a server log rather
  // than actually texting the guest — a waitlist that silently doesn't notify
  // is worse than no waitlist at all.
  return NextResponse.json({ layout, tables, combos, assignments, liveNotify: isLiveNotifyConfigured() });
}
