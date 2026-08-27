import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";
import { isLiveNotifyConfigured, notifier } from "@/lib/notify";
import { getActiveLayout } from "@/lib/layout";

// GET /api/readiness — powers the opening checklist. A printed checklist that
// says "confirm the layout is active" is busywork; this checks the things it
// can actually check so staff only handle what's genuinely manual.
export async function GET() {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const layout = await getActiveLayout();

  const [tableCount, comboCount, staleParties] = await Promise.all([
    prisma.table.count({ where: { layoutId: layout.id } }),
    prisma.combo.count({ where: { layoutId: layout.id } }),
    // Parties left WAITING/NOTIFIED from a previous service — someone forgot
    // to close them out, and they'll pollute today's queue and stats.
    prisma.party.count({
      where: {
        status: { in: ["WAITING", "NOTIFIED"] },
        joinedAt: { lt: new Date(new Date().setHours(0, 0, 0, 0)) },
      },
    }),
  ]);

  const occupiedNow = await prisma.table.count({
    where: { layoutId: layout.id, status: { in: ["OCCUPIED", "HELD"] } },
  });

  return NextResponse.json({
    layout: { id: layout.id, name: layout.name, hasDoor: layout.doorX != null },
    tableCount,
    comboCount,
    staleParties,
    occupiedNow,
    notify: {
      live: isLiveNotifyConfigured(),
      channel: notifier.channel,
      driver: process.env.NOTIFY_DRIVER ?? "mock",
    },
    // Never send the PIN itself — only whether it's still the dev default.
    pinIsDefault: (process.env.STAFF_PIN ?? "1234") === "1234",
  });
}
