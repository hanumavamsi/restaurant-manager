"use client";

import { useState } from "react";
import Link from "next/link";
import { apiPost, ApiError } from "@/lib/api";

const inputClass =
  "border border-border rounded-xl px-4 py-3 text-base bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

// Guests lose their status link constantly — tab closed, phone died, link
// buried in a chat thread. The API deliberately won't tell us whether the
// number matched (see the recover route), so this page shows the same
// confirmation either way and never renders a link itself.
export default function FindMySpotPage() {
  const [phone, setPhone] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiPost("/api/waitlist/recover", { phone });
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center px-6 bg-canvas text-center gap-3">
        <p className="text-xl font-display font-semibold text-ink">Check your phone</p>
        <p className="text-ink-muted max-w-xs">
          If that number is on the waitlist, we&apos;ve just sent your status link to it.
        </p>
        <p className="text-sm text-ink-faint max-w-xs">
          Nothing arrived? Ask the host stand — they can pull up your spot directly.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-10 bg-canvas">
      <div className="w-full max-w-sm">
        <div className="text-center mb-7">
          <h1 className="font-display font-semibold text-2xl text-ink">Find my spot</h1>
          <p className="text-sm text-ink-muted mt-1.5">
            Lost your link? Enter the number you joined with and we&apos;ll text it again.
          </p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Phone</span>
            <input
              required
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
              className={`${inputClass} tabular-nums`}
              placeholder="10-digit mobile number"
            />
          </label>

          {error && <p className="text-danger text-sm text-center">{error}</p>}

          <button
            type="submit"
            disabled={submitting || phone.length !== 10}
            className="bg-brand text-white rounded-xl py-4 text-base font-semibold disabled:opacity-50 mt-2 hover:brightness-110 transition"
          >
            {submitting ? "Sending…" : "Text me my link"}
          </button>

          <Link href="/join" className="text-sm text-ink-muted underline underline-offset-2 text-center">
            Not on the list yet? Join the waitlist
          </Link>
        </form>
      </div>
    </div>
  );
}
