"use client";

export default function QrPage() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 bg-canvas print:py-0 print:bg-white">
      <div className="flex flex-col items-center gap-5 max-w-sm text-center">
        <h1 className="font-display text-3xl font-semibold text-ink">Welcome!</h1>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/api/qr"
          alt="QR code to join the waitlist"
          width={320}
          height={320}
          className="border border-border rounded-2xl p-4 bg-surface shadow-sm"
        />
        <p className="text-lg text-ink font-medium">Scan to join the waitlist</p>
        <p className="text-sm text-ink-faint">You&apos;ll get your position and estimated wait right on your phone.</p>
        <p className="text-sm text-ink-faint">
          Lost your link? Scan again and tap <span className="font-medium text-ink-muted">Find my spot</span>.
        </p>
        <button
          onClick={() => window.print()}
          className="mt-4 px-6 py-3 rounded-xl bg-brand text-white font-medium print:hidden hover:brightness-110 transition"
        >
          Print
        </button>
      </div>
    </div>
  );
}
