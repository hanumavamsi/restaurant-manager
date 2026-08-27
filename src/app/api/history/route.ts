import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/auth";

// GET /api/history?date=YYYY-MM-DD — closed-out parties for a service day,
// plus the headline numbers a manager actually asks for at close: covers
// seated, median wait, no-show rate.
//
// "Closed out" = anything no longer live (SEATED / NO_SHOW / CANCELLED).
// WAITING and NOTIFIED parties are still in play and belong on /floor.
const TERMINAL_STATUSES = ["SEATED", "NO_SHOW", "CANCELLED"];

function dayBounds(dateParam: string | null) {
  // A restaurant "day" is local midnight-to-midnight. The server and the host
  // stand are the same machine in this deployment, so local time is correct;
  // a multi-timezone deploy would need the restaurant's own tz stored.
  const base = dateParam ? new Date(`${dateParam}T00:00:00`) : new Date();
  if (Number.isNaN(base.getTime())) return null;
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? Math.round((sorted[mid - 1] + sorted[mid]) / 2) : sorted[mid];
}

export async function GET(req: Request) {
  const unauthed = await requireStaff();
  if (unauthed) return unauthed;

  const url = new URL(req.url);
  const bounds = dayBounds(url.searchParams.get("date"));
  if (!bounds) return NextResponse.json({ error: "Invalid date." }, { status: 400 });

  const parties = await prisma.party.findMany({
    where: {
      status: { in: TERMINAL_STATUSES },
      joinedAt: { gte: bounds.start, lt: bounds.end },
    },
    orderBy: { joinedAt: "desc" },
    include: {
      assignments: {
        orderBy: { seatedAt: "desc" },
        take: 1,
        include: { table: { select: { code: true } }, combo: { select: { name: true } } },
      },
      notifications: { orderBy: { createdAt: "asc" } },
    },
  });

  const rows = parties.map((p) => {
    // Actual wait = join → seated. For a no-show/cancel there's no seat time,
    // so we measure to when they dropped out instead; those are reported
    // separately and never fold into the seated-wait median.
    const waitedMins =
      p.seatedAt != null
        ? Math.round((p.seatedAt.getTime() - p.joinedAt.getTime()) / 60000)
        : null;
    const assignment = p.assignments[0];
    return {
      id: p.id,
      name: p.name,
      phone: p.phone,
      size: p.size,
      status: p.status,
      joinedAt: p.joinedAt.toISOString(),
      seatedAt: p.seatedAt?.toISOString() ?? null,
      quotedMins: p.quotedMins,
      waitedMins,
      seatedAt_unit: assignment?.combo?.name ?? assignment?.table?.code ?? null,
      notifyAttempts: p.notifications.length,
      notifyFailed: p.notifications.length > 0 && p.notifications.every((n) => n.status === "FAILED"),
    };
  });

  const seated = rows.filter((r) => r.status === "SEATED");
  const noShows = rows.filter((r) => r.status === "NO_SHOW");
  const cancelled = rows.filter((r) => r.status === "CANCELLED");
  const seatedWaits = seated.map((r) => r.waitedMins).filter((v): v is number => v != null);

  // Denominator is parties that actually reached a decision point (seated or
  // no-showed). Guests who cancelled on their own aren't a host-stand failure
  // and would dilute the rate into meaninglessness.
  const decided = seated.length + noShows.length;

  return NextResponse.json({
    date: bounds.start.toISOString().slice(0, 10),
    stats: {
      covers: seated.reduce((sum, r) => sum + r.size, 0),
      partiesSeated: seated.length,
      medianWaitMins: median(seatedWaits),
      longestWaitMins: seatedWaits.length ? Math.max(...seatedWaits) : null,
      noShows: noShows.length,
      cancelled: cancelled.length,
      noShowRate: decided > 0 ? Math.round((noShows.length / decided) * 100) : null,
      notifyFailures: rows.filter((r) => r.notifyFailed).length,
    },
    parties: rows,
  });
}
