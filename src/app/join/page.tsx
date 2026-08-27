"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiPost, ApiError } from "@/lib/api";

const PREFERENCES = ["Any", "Indoor", "Patio"] as const;
const inputClass =
  "border border-border rounded-xl px-4 py-3 text-base bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

export default function JoinPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [size, setSize] = useState(2);
  const [preference, setPreference] = useState<(typeof PREFERENCES)[number]>("Any");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [existingPublicId, setExistingPublicId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setExistingPublicId(null);
    setSubmitting(true);
    try {
      const res = await apiPost<{ publicId: string }>("/api/waitlist", {
        name,
        phone,
        size,
        preference,
        note: note || undefined,
      });
      router.push(`/w/${res.publicId}`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // This phone is already WAITING — don't leave the guest stuck on a
        // form with no way forward, send them to their existing status page.
        const body = err.body as { publicId?: string } | null;
        if (body?.publicId) {
          setExistingPublicId(body.publicId);
        }
      }
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex-1 flex flex-col items-center px-4 py-10 bg-canvas">
      <div className="w-full max-w-sm">
        <div className="text-center mb-7">
          <div className="w-11 h-11 rounded-2xl bg-brand-soft grid place-items-center mx-auto mb-4">
            <svg width="22" height="22" viewBox="0 0 20 20" fill="none">
              <path
                d="M4 8.5V16.5M10 8.5V16.5M16 8.5V16.5M2.5 8.5L10 3L17.5 8.5"
                stroke="var(--color-brand)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <h1 className="font-display font-semibold text-2xl text-ink">Join the waitlist</h1>
          <p className="text-sm text-ink-muted mt-1.5">We&apos;ll text you when your table is ready.</p>
        </div>

        <form onSubmit={submit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Name</span>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
              placeholder="Your name"
            />
          </label>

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

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Party size</span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setSize((s) => Math.max(1, s - 1))}
                className="w-12 h-12 rounded-xl bg-surface-sunken text-xl font-medium text-ink active:bg-border/60"
              >
                −
              </button>
              <span className="text-2xl font-display font-semibold w-10 text-center tabular-nums">{size}</span>
              <button
                type="button"
                onClick={() => setSize((s) => Math.min(30, s + 1))}
                className="w-12 h-12 rounded-xl bg-surface-sunken text-xl font-medium text-ink active:bg-border/60"
              >
                +
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Seating preference</span>
            <div className="flex gap-2">
              {PREFERENCES.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPreference(p)}
                  className={`flex-1 py-2.5 rounded-full text-sm font-medium transition-colors ${
                    preference === p ? "bg-brand text-white" : "bg-surface-sunken text-ink-muted"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink">Note (optional)</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className={inputClass}
              placeholder="High chair, birthday, etc."
            />
          </label>

          {error && (
            <div className="text-center">
              <p className="text-danger text-sm">{error}</p>
              {existingPublicId && (
                <button
                  type="button"
                  onClick={() => router.push(`/w/${existingPublicId}`)}
                  className="text-sm text-brand underline underline-offset-2 mt-1 font-medium"
                >
                  View your spot in line
                </button>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !name || phone.length !== 10}
            className="bg-brand text-white rounded-xl py-4 text-base font-semibold disabled:opacity-50 mt-2 hover:brightness-110 transition"
          >
            {submitting ? "Joining…" : "Join the waitlist"}
          </button>

          <Link href="/find" className="text-sm text-ink-muted underline underline-offset-2 text-center">
            Already joined? Find my spot
          </Link>
        </form>
      </div>
    </div>
  );
}
