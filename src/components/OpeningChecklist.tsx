"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";

type Readiness = {
  layout: { id: string; name: string; hasDoor: boolean };
  tableCount: number;
  comboCount: number;
  staleParties: number;
  occupiedNow: number;
  notify: { live: boolean; channel: string; driver: string };
  pinIsDefault: boolean;
};

type CheckState = "ok" | "warn" | "manual";

type Check = {
  label: string;
  detail: string;
  state: CheckState;
  action?: { href: string; text: string };
};

function buildChecks(d: Readiness): Check[] {
  return [
    {
      label: "Active floor plan loaded",
      detail: `"${d.layout.name}" — ${d.tableCount} tables, ${d.comboCount} combos.`,
      state: d.tableCount > 0 ? "ok" : "warn",
      action: { href: "/floor", text: "Open floor" },
    },
    {
      label: "Floor starts clean",
      detail:
        d.occupiedNow === 0
          ? "No tables held or occupied."
          : `${d.occupiedNow} ${d.occupiedNow === 1 ? "table is" : "tables are"} still held/occupied from last service.`,
      state: d.occupiedNow === 0 ? "ok" : "warn",
      action: d.occupiedNow > 0 ? { href: "/floor", text: "Clear them" } : undefined,
    },
    {
      label: "No leftover parties on the list",
      detail:
        d.staleParties === 0
          ? "Waitlist is clear of yesterday's guests."
          : `${d.staleParties} ${d.staleParties === 1 ? "party" : "parties"} from a previous day still waiting — close them out or today's stats will be wrong.`,
      state: d.staleParties === 0 ? "ok" : "warn",
      action: d.staleParties > 0 ? { href: "/floor", text: "Review waitlist" } : undefined,
    },
    {
      label: "Guest notifications are live",
      detail: d.notify.live
        ? `Sending via ${d.notify.driver} (${d.notify.channel}).`
        : "Demo mode — notifications only print to the server log. Guests will NOT be texted.",
      state: d.notify.live ? "ok" : "warn",
    },
    {
      label: "Staff PIN changed from the default",
      detail: d.pinIsDefault
        ? "Still the built-in 1234. Set STAFF_PIN in .env before opening."
        : "A custom PIN is set.",
      state: d.pinIsDefault ? "warn" : "ok",
    },
    {
      label: "QR sign printed and on the host stand",
      detail: "Print the code guests scan to join the waitlist.",
      state: "manual",
      action: { href: "/qr", text: "Open QR sign" },
    },
    {
      label: "Host stand tablet logged in",
      detail: "Open the floor plan on the tablet and confirm tables respond to taps.",
      state: "manual",
      action: { href: "/floor", text: "Open floor" },
    },
  ];
}

const MARK: Record<CheckState, { glyph: string; className: string }> = {
  ok: { glyph: "✓", className: "bg-[var(--status-free-fill)] text-[var(--status-free-border)]" },
  warn: { glyph: "!", className: "bg-[var(--status-held-fill)] text-[var(--status-held-border)]" },
  manual: { glyph: "○", className: "bg-surface-sunken text-ink-faint" },
};

export function OpeningChecklist() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["readiness"],
    queryFn: async () => {
      const res = await fetch("/api/readiness");
      const body = await res.json().catch(() => null);
      if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
      return body as Readiness;
    },
  });

  const checks = data ? buildChecks(data) : [];
  const blocking = checks.filter((c) => c.state === "warn").length;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-canvas print:bg-white">
      <div className="max-w-2xl mx-auto px-5 py-6">
        <div className="flex items-start gap-3 mb-5">
          <div>
            <h1 className="font-display font-semibold text-xl text-ink">Opening checklist</h1>
            <p className="text-sm text-ink-muted mt-0.5">Run this before the first guest walks in.</p>
          </div>
          <div className="flex-1" />
          <div className="flex gap-2 print:hidden">
            <button
              onClick={() => window.print()}
              className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
            >
              Print
            </button>
            <Link
              href="/floor"
              className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
            >
              Back to floor
            </Link>
          </div>
        </div>

        {isLoading && <p className="text-sm text-ink-faint">Checking…</p>}
        {isError && <p className="text-sm text-danger">Couldn&apos;t run the readiness checks.</p>}

        {data && (
          <>
            <div
              className={`rounded-xl px-4 py-3 mb-5 ${
                blocking === 0
                  ? "bg-[var(--status-free-fill)] text-[var(--status-free-border)]"
                  : "bg-[var(--status-held-fill)] text-[var(--status-held-border)]"
              }`}
            >
              <p className="text-sm font-medium">
                {blocking === 0
                  ? "Everything the system can check looks ready."
                  : `${blocking} ${blocking === 1 ? "item needs" : "items need"} attention before service.`}
              </p>
            </div>

            <ol className="flex flex-col gap-2">
              {checks.map((c) => {
                const mark = MARK[c.state];
                return (
                  <li
                    key={c.label}
                    className="flex items-start gap-3 bg-surface border border-border rounded-xl px-4 py-3"
                  >
                    <span
                      className={`w-6 h-6 shrink-0 rounded-full grid place-items-center text-sm font-semibold mt-0.5 ${mark.className}`}
                    >
                      {mark.glyph}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink font-medium text-sm">{c.label}</p>
                      <p className="text-sm text-ink-muted mt-0.5">{c.detail}</p>
                    </div>
                    {c.action && (
                      <Link
                        href={c.action.href}
                        className="text-sm text-brand underline underline-offset-2 shrink-0 mt-0.5 print:hidden"
                      >
                        {c.action.text}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ol>

            <p className="text-xs text-ink-faint mt-5">
              ○ marks steps the system can&apos;t verify on its own — a person has to confirm them.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
