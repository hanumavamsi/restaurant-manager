"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiPost } from "@/lib/api";

export function PinGate({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => fetch("/api/auth/me").then((r) => r.json()) as Promise<{ authed: boolean }>,
  });

  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError(null);
  }, [pin]);

  if (isLoading) {
    return (
      <div className="flex-1 grid place-items-center bg-canvas">
        <span className="text-sm text-ink-faint">Loading…</span>
      </div>
    );
  }

  if (data?.authed) {
    return <>{children}</>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiPost("/api/auth/login", { pin });
      await qc.invalidateQueries({ queryKey: ["auth", "me"] });
    } catch {
      setError("Incorrect PIN.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-1 grid place-items-center bg-canvas px-4">
      <form onSubmit={submit} className="w-full max-w-xs bg-surface rounded-2xl shadow-lg border border-border p-8 flex flex-col gap-4">
        <div className="text-center mb-1">
          <div className="w-10 h-10 rounded-xl bg-brand-soft grid place-items-center mx-auto mb-3">
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
              <path
                d="M4 8.5V16.5M10 8.5V16.5M16 8.5V16.5M2.5 8.5L10 3L17.5 8.5"
                stroke="var(--color-brand)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="font-display font-semibold text-lg text-ink">Staff access</h1>
          <p className="text-xs text-ink-faint mt-0.5">Enter the shared PIN to continue</p>
        </div>
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          className="border border-border rounded-xl px-4 py-3 text-center text-2xl tracking-[0.5em] tabular-nums bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
          placeholder="••••"
        />
        {error && <p className="text-danger text-sm text-center">{error}</p>}
        <button
          type="submit"
          disabled={submitting || !pin}
          className="bg-brand text-white rounded-xl py-3 font-medium disabled:opacity-50 hover:brightness-110 transition"
        >
          {submitting ? "Checking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}
