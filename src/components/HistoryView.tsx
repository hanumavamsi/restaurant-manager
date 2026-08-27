"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

type HistoryRow = {
  id: string;
  name: string;
  phone: string;
  size: number;
  status: "SEATED" | "NO_SHOW" | "CANCELLED";
  joinedAt: string;
  seatedAt: string | null;
  quotedMins: number;
  waitedMins: number | null;
  seatedAt_unit: string | null;
  notifyAttempts: number;
  notifyFailed: boolean;
};

type HistoryResponse = {
  date: string;
  stats: {
    covers: number;
    partiesSeated: number;
    medianWaitMins: number | null;
    longestWaitMins: number | null;
    noShows: number;
    cancelled: number;
    noShowRate: number | null;
    notifyFailures: number;
  };
  parties: HistoryRow[];
};

function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shiftDate(date: string, days: number) {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function clockTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

const STATUS_LABEL: Record<HistoryRow["status"], { text: string; className: string }> = {
  SEATED: { text: "Seated", className: "bg-[var(--status-free-fill)] text-[var(--status-free-border)]" },
  NO_SHOW: { text: "No-show", className: "bg-surface-sunken text-danger" },
  CANCELLED: { text: "Left", className: "bg-surface-sunken text-ink-faint" },
};

function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="bg-surface border border-border rounded-xl px-4 py-3">
      <p className="text-xs text-ink-muted">{label}</p>
      <p className="font-display font-semibold text-2xl text-ink tabular-nums mt-0.5">{value}</p>
      {hint && <p className="text-xs text-ink-faint mt-0.5">{hint}</p>}
    </div>
  );
}

export function HistoryView() {
  const [date, setDate] = useState(todayLocal());

  const { data, isLoading, isError } = useQuery({
    queryKey: ["history", date],
    queryFn: async () => {
      const res = await fetch(`/api/history?date=${date}`);
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
      return body as HistoryResponse;
    },
  });

  const isToday = date === todayLocal();

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-canvas">
      <div className="max-w-5xl mx-auto px-5 py-6">
        <div className="flex items-center gap-3 mb-5">
          <div>
            <h1 className="font-display font-semibold text-xl text-ink">Service history</h1>
            <p className="text-sm text-ink-muted mt-0.5">Closed-out parties and how the shift went.</p>
          </div>
          <div className="flex-1" />
          <Link
            href="/checklist"
            className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
          >
            Checklist
          </Link>
          <Link
            href="/floor"
            className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
          >
            Back to floor
          </Link>
        </div>

        <div className="flex items-center gap-2 mb-5">
          <button
            onClick={() => setDate((d) => shiftDate(d, -1))}
            className="text-sm px-3 py-1.5 rounded-lg bg-surface border border-border text-ink hover:bg-surface-sunken"
          >
            ← Previous
          </button>
          <input
            type="date"
            value={date}
            max={todayLocal()}
            onChange={(e) => setDate(e.target.value)}
            className="border border-border rounded-lg px-3 py-1.5 text-sm bg-surface text-ink"
          />
          <button
            onClick={() => setDate((d) => shiftDate(d, 1))}
            disabled={isToday}
            className="text-sm px-3 py-1.5 rounded-lg bg-surface border border-border text-ink hover:bg-surface-sunken disabled:opacity-40"
          >
            Next →
          </button>
          {!isToday && (
            <button onClick={() => setDate(todayLocal())} className="text-sm text-brand underline underline-offset-2 ml-1">
              Today
            </button>
          )}
        </div>

        {isLoading && <p className="text-sm text-ink-faint">Loading…</p>}
        {isError && <p className="text-sm text-danger">Couldn&apos;t load history for that day.</p>}

        {data && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
              <StatTile
                label="Covers seated"
                value={String(data.stats.covers)}
                hint={`${data.stats.partiesSeated} parties`}
              />
              <StatTile
                label="Median wait"
                value={data.stats.medianWaitMins != null ? `${data.stats.medianWaitMins}m` : "—"}
                hint={data.stats.longestWaitMins != null ? `longest ${data.stats.longestWaitMins}m` : undefined}
              />
              <StatTile
                label="No-show rate"
                value={data.stats.noShowRate != null ? `${data.stats.noShowRate}%` : "—"}
                hint={`${data.stats.noShows} no-shows`}
              />
              <StatTile
                label="Left the list"
                value={String(data.stats.cancelled)}
                hint="guest cancelled"
              />
            </div>

            {data.stats.notifyFailures > 0 && (
              <div className="mb-5 rounded-xl border border-danger/40 bg-danger/5 px-4 py-3">
                <p className="text-sm text-danger font-medium">
                  {data.stats.notifyFailures} {data.stats.notifyFailures === 1 ? "guest" : "guests"} never received a
                  notification.
                </p>
                <p className="text-xs text-ink-muted mt-0.5">
                  Every send attempt failed for these parties — check the notify provider credentials.
                </p>
              </div>
            )}

            {data.parties.length === 0 ? (
              <p className="text-sm text-ink-faint py-8 text-center">No closed-out parties on this day.</p>
            ) : (
              <div className="overflow-x-auto border border-border rounded-xl bg-surface">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-ink-muted border-b border-border">
                      <th className="font-medium px-4 py-2.5">Guest</th>
                      <th className="font-medium px-4 py-2.5">Size</th>
                      <th className="font-medium px-4 py-2.5">Joined</th>
                      <th className="font-medium px-4 py-2.5">Quoted</th>
                      <th className="font-medium px-4 py-2.5">Actual wait</th>
                      <th className="font-medium px-4 py-2.5">Table</th>
                      <th className="font-medium px-4 py-2.5">Outcome</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.parties.map((p) => {
                      const label = STATUS_LABEL[p.status];
                      // Flag where we quoted meaningfully short — that's the
                      // number staff will want to tune next service.
                      const overQuote = p.waitedMins != null && p.waitedMins > p.quotedMins * 1.25;
                      return (
                        <tr key={p.id} className="border-b border-border last:border-0">
                          <td className="px-4 py-2.5">
                            <span className="text-ink font-medium">{p.name}</span>
                            <span className="text-ink-faint tabular-nums ml-2 text-xs">{p.phone}</span>
                            {p.notifyFailed && (
                              <span className="text-danger text-xs ml-2">notify failed</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-ink-muted">{p.size}</td>
                          <td className="px-4 py-2.5 tabular-nums text-ink-muted">{clockTime(p.joinedAt)}</td>
                          <td className="px-4 py-2.5 tabular-nums text-ink-muted">{p.quotedMins}m</td>
                          <td className={`px-4 py-2.5 tabular-nums ${overQuote ? "text-danger" : "text-ink-muted"}`}>
                            {p.waitedMins != null ? `${p.waitedMins}m` : "—"}
                          </td>
                          <td className="px-4 py-2.5 text-ink-muted">{p.seatedAt_unit ?? "—"}</td>
                          <td className="px-4 py-2.5">
                            <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${label.className}`}>
                              {label.text}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
