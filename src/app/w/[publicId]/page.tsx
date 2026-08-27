"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { apiPost, ApiError } from "@/lib/api";

type StatusResponse = {
  status: "WAITING" | "NOTIFIED" | "SEATED" | "NO_SHOW" | "CANCELLED";
  position: number | null;
  quotedMins: number;
  name: string;
  size: number;
  notifiedAt?: string | null;
};

function ordinal(n: number) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function GraceCountdown({ notifiedAt }: { notifiedAt: string }) {
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    const deadline = new Date(notifiedAt).getTime() + 7 * 60 * 1000;
    const tick = () => setSecondsLeft(Math.max(0, Math.round((deadline - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [notifiedAt]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <span className="font-display text-5xl font-semibold tabular-nums text-white">
      {mins}:{secs.toString().padStart(2, "0")}
    </span>
  );
}

export default function GuestStatusPage({ params }: { params: Promise<{ publicId: string }> }) {
  const { publicId } = use(params);
  const { data, isLoading, isError } = useQuery({
    queryKey: ["party-status", publicId],
    queryFn: async () => {
      const res = await fetch(`/api/waitlist/${publicId}`);
      const body = await res.json().catch(() => null);
      // The route 404s with { error: "Not found." } for a bad/stale/expired
      // publicId — without checking res.ok, that error body got treated as
      // real party data, so status/name/size/quotedMins were all undefined
      // and every field on the page silently rendered blank instead of
      // showing anything wrong.
      if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`);
      return body as StatusResponse;
    },
    refetchInterval: 10000,
    retry: false,
  });
  const [cancelling, setCancelling] = useState(false);
  const [cancelled, setCancelled] = useState(false);

  if (isLoading) {
    return (
      <div className="flex-1 grid place-items-center bg-canvas">
        <span className="text-sm text-ink-faint">Loading…</span>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="flex-1 grid place-items-center px-4 bg-canvas">
        <div className="text-center">
          <p className="text-lg text-ink-muted font-display">
            We couldn&apos;t find that waitlist entry. It may have expired.
          </p>
          <Link href="/find" className="text-brand underline underline-offset-2 text-sm mt-3 inline-block font-medium">
            Find my spot with my phone number
          </Link>
        </div>
      </div>
    );
  }

  async function leaveWaitlist() {
    setCancelling(true);
    try {
      await apiPost(`/api/waitlist/${publicId}`, { action: "cancel" });
      setCancelled(true);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : "Failed to leave waitlist.");
    } finally {
      setCancelling(false);
    }
  }

  if (data.status === "CANCELLED" || cancelled) {
    return (
      <div className="flex-1 grid place-items-center px-4 bg-canvas">
        <p className="text-lg text-ink-muted text-center font-display">You&apos;ve left the waitlist.</p>
      </div>
    );
  }

  if (data.status === "SEATED") {
    return (
      <div className="flex-1 grid place-items-center px-4" style={{ background: "var(--status-free-fill)" }}>
        <p className="text-2xl font-display font-semibold text-center" style={{ color: "var(--status-free-border)" }}>
          Enjoy your meal, {data.name}!
        </p>
      </div>
    );
  }

  if (data.status === "NO_SHOW") {
    return (
      <div className="flex-1 grid place-items-center px-4 bg-canvas">
        <p className="text-lg text-ink-muted text-center">
          We couldn&apos;t seat you in time. Please check in with the host stand.
        </p>
      </div>
    );
  }

  if (data.status === "NOTIFIED" && data.notifiedAt) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4" style={{ background: "var(--color-brand)" }}>
        <p className="text-3xl font-display font-semibold text-white">Your table is ready</p>
        <p className="text-white/85">Please come to the host stand within 7 minutes.</p>
        <GraceCountdown notifiedAt={data.notifiedAt} />
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 bg-canvas text-center gap-8">
      <div>
        <p className="text-sm text-ink-muted mb-2">Hi {data.name}, party of {data.size}</p>
        <p className="text-6xl font-display font-semibold text-ink tabular-nums">
          {data.position ? ordinal(data.position) : "—"}
        </p>
        <p className="text-ink-muted mt-1.5">in line</p>
      </div>
      <div>
        <p className="text-lg text-ink font-medium">about {data.quotedMins} minutes</p>
        <p className="text-xs text-ink-faint mt-1">(estimate — not a guarantee)</p>
      </div>
      <button
        onClick={leaveWaitlist}
        disabled={cancelling}
        className="text-sm text-danger underline underline-offset-2 disabled:opacity-50"
      >
        Leave the waitlist
      </button>
    </div>
  );
}
