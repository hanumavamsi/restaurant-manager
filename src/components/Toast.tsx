"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";

type Toast = { id: number; message: string; tone: "info" | "error" | "success" };
type ConfirmToast = { id: number; message: string; onConfirm: () => void; confirmLabel: string };

type ToastContextValue = {
  push: (message: string, tone?: Toast["tone"]) => void;
  pushConfirm: (message: string, onConfirm: () => void, confirmLabel?: string) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

const CONFIRM_TIMEOUT_MS = 4000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirms, setConfirms] = useState<ConfirmToast[]>([]);
  const idRef = useRef(0);

  const push = useCallback((message: string, tone: Toast["tone"] = "info") => {
    const id = ++idRef.current;
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => {
      setToasts((t) => t.filter((x) => x.id !== id));
    }, 3500);
  }, []);

  const pushConfirm = useCallback((message: string, onConfirm: () => void, confirmLabel = "Confirm") => {
    const id = ++idRef.current;
    setConfirms((c) => [...c, { id, message, onConfirm, confirmLabel }]);
    setTimeout(() => {
      setConfirms((c) => c.filter((x) => x.id !== id));
    }, CONFIRM_TIMEOUT_MS);
  }, []);

  function resolveConfirm(id: number, run: boolean) {
    // Side effects don't belong inside a setState updater — React (in dev,
    // via Strict Mode) may invoke an updater function twice to surface
    // impurities, which was firing onConfirm() twice per click (e.g. a
    // single "Clear" tap sent two cycle-status requests, cycling the table
    // one status too far: OCCUPIED -> FREE -> HELD instead of just FREE).
    const found = confirms.find((x) => x.id === id);
    if (run && found) found.onConfirm();
    setConfirms((c) => c.filter((x) => x.id !== id));
  }

  return (
    <ToastContext.Provider value={{ push, pushConfirm }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none items-end">
        {confirms.map((c) => (
          <div
            key={c.id}
            className="pointer-events-auto rounded-xl pl-4 pr-2 py-2 text-sm shadow-lg text-white flex items-center gap-3 animate-fade-in"
            style={{ background: "var(--color-brand-strong)" }}
          >
            <span>{c.message}</span>
            <button
              onClick={() => resolveConfirm(c.id, true)}
              className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-white/90 text-brand-strong hover:bg-white"
            >
              {c.confirmLabel}
            </button>
            <button
              onClick={() => resolveConfirm(c.id, false)}
              className="text-xs px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20"
            >
              ✕
            </button>
          </div>
        ))}
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto rounded-xl px-4 py-2.5 text-sm shadow-lg text-white animate-fade-in"
            style={{
              background:
                t.tone === "error" ? "var(--color-danger)" : t.tone === "success" ? "var(--color-success)" : "var(--color-brand-strong)",
            }}
          >
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
