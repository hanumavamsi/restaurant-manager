"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiPost, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import type { QueuedPartyDTO, ScoredUnit } from "@/lib/types";

const inputClass =
  "border border-border rounded-lg px-2.5 py-1.5 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

// Ticks client-side off joinedAt so the "waiting Xm" clock stays live
// between the 3s polls instead of jumping in steps.
function useLiveMinutesSince(iso: string): number {
  const [mins, setMins] = useState(() => Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  useEffect(() => {
    const id = setInterval(() => {
      setMins(Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
    }, 1000);
    return () => clearInterval(id);
  }, [iso]);
  return mins;
}

function WaitBadge({ party }: { party: QueuedPartyDTO }) {
  const liveMins = useLiveMinutesSince(party.joinedAt);
  return (
    <span
      className="text-xs tabular-nums font-medium"
      style={party.starved ? { color: "var(--status-held-border)" } : { color: "var(--color-ink-faint)" }}
    >
      waiting {liveMins}m{party.starved ? " ⚠" : ""}
    </span>
  );
}

const GRACE_MS = 7 * 60 * 1000; // §12: 7-minute grace timer after notify

// Counts down from notifiedAt + 7min. Goes red once expired — that's the
// signal for staff to act (mark seated or no-show) rather than let it sit.
function GraceCountdown({ notifiedAt }: { notifiedAt: string }) {
  const deadline = new Date(notifiedAt).getTime() + GRACE_MS;
  const [msLeft, setMsLeft] = useState(() => deadline - Date.now());

  useEffect(() => {
    const id = setInterval(() => setMsLeft(deadline - Date.now()), 1000);
    return () => clearInterval(id);
  }, [deadline]);

  const expired = msLeft <= 0;
  const totalSeconds = Math.max(0, Math.round(msLeft / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;

  return (
    <span
      className="text-xs font-semibold tabular-nums"
      style={{ color: expired ? "var(--color-danger)" : "var(--status-held-border)" }}
    >
      {expired ? "Grace expired" : `${mins}:${secs.toString().padStart(2, "0")} left`}
    </span>
  );
}

function SuggestionsModal({
  partyId,
  partyName,
  onClose,
}: {
  partyId: string;
  partyName: string;
  onClose: () => void;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["suggestions", partyId],
    queryFn: () => fetch(`/api/parties/${partyId}/suggestions`).then((r) => r.json()) as Promise<{ suggestions: ScoredUnit[] }>,
  });
  const { push } = useToast();
  const qc = useQueryClient();

  const seat = useMutation({
    mutationFn: (unit: ScoredUnit["unit"]) =>
      apiPost(`/api/parties/${partyId}/seat`, { unitKind: unit.kind, unitId: unit.id }),
    onSuccess: () => {
      push("Party seated.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      onClose();
    },
    onError: (e) => {
      push(e instanceof ApiError ? e.message : "Failed to seat party.", "error");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
  });

  const notify = useMutation({
    mutationFn: (unit?: ScoredUnit["unit"]) =>
      apiPost(`/api/parties/${partyId}/notify`, unit ? { unitKind: unit.kind, unitId: unit.id } : {}),
    onSuccess: () => {
      push("Notified (mock).", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      onClose();
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to notify.", "error"),
  });

  return (
    <div className="fixed inset-0 bg-ink/30 grid place-items-center z-50" onClick={onClose}>
      <div
        className="bg-surface rounded-2xl shadow-xl p-4 w-96 max-h-[70vh] overflow-y-auto border border-border animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display font-semibold text-base mb-3">Suggestions for {partyName}</h3>

        {isLoading && <p className="text-sm text-ink-faint">Loading…</p>}
        {!isLoading && (!data || data.suggestions.length === 0) && (
          <p className="text-sm text-ink-faint">No units fit this party right now.</p>
        )}

        <div className="flex flex-col gap-2">
          {data?.suggestions.slice(0, 5).map((s) => (
            <div key={`${s.unit.kind}:${s.unit.id}`} className="flex items-center justify-between gap-2 bg-surface-sunken rounded-lg px-3 py-2">
              <span className="text-sm text-ink">{s.reason}</span>
              <div className="flex gap-1.5 shrink-0">
                <button
                  onClick={() => notify.mutate(s.unit)}
                  disabled={notify.isPending || seat.isPending}
                  className="text-xs px-2.5 py-1.5 rounded-md font-medium hover:brightness-95 disabled:opacity-50"
                  style={{ color: "var(--status-held-border)", background: "var(--status-held-fill)" }}
                >
                  Notify
                </button>
                <button
                  onClick={() => seat.mutate(s.unit)}
                  disabled={notify.isPending || seat.isPending}
                  className="text-xs px-2.5 py-1.5 rounded-md bg-brand text-white hover:brightness-110 disabled:opacity-50"
                >
                  Seat
                </button>
              </div>
            </div>
          ))}
        </div>

        <button onClick={onClose} className="mt-3 w-full text-sm py-2 rounded-lg bg-surface-sunken text-ink-muted">
          Close
        </button>
      </div>
    </div>
  );
}

function AddWalkInForm({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [size, setSize] = useState(2);
  const { push } = useToast();
  const qc = useQueryClient();

  const create = useMutation({
    mutationFn: () => apiPost("/api/waitlist", { name, phone, size }),
    onSuccess: () => {
      push("Added to waitlist.", "success");
      setName("");
      setPhone("");
      setSize(2);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      onDone();
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to add.", "error"),
  });

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full text-sm text-center py-2.5 rounded-lg border border-dashed border-border-strong text-ink-muted hover:bg-surface-sunken font-medium"
      >
        + Add walk-in
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
      className="border border-border rounded-xl p-3 flex flex-col gap-2 bg-surface-sunken"
    >
      <input
        required
        placeholder="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={inputClass}
      />
      <input
        required
        placeholder="10-digit phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        className={inputClass}
      />
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setSize((s) => Math.max(1, s - 1))} className="w-7 h-7 rounded-md bg-border/60 text-ink font-medium">
          −
        </button>
        <span className="w-6 text-center text-sm tabular-nums">{size}</span>
        <button type="button" onClick={() => setSize((s) => Math.min(30, s + 1))} className="w-7 h-7 rounded-md bg-border/60 text-ink font-medium">
          +
        </button>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setOpen(false)} className="flex-1 text-sm py-1.5 rounded-md bg-surface text-ink-muted border border-border">
          Cancel
        </button>
        <button type="submit" disabled={create.isPending} className="flex-1 text-sm py-1.5 rounded-md bg-brand text-white disabled:opacity-50">
          Add
        </button>
      </div>
    </form>
  );
}

export function WaitlistPanel() {
  const { data, isLoading } = useQuery({
    queryKey: ["waitlist"],
    queryFn: () =>
      fetch("/api/waitlist").then((r) => r.json()) as Promise<{ parties: QueuedPartyDTO[]; notified: QueuedPartyDTO[] }>,
    refetchInterval: 3000,
  });
  const [suggestFor, setSuggestFor] = useState<{ id: string; name: string } | null>(null);
  const { push } = useToast();
  const qc = useQueryClient();

  const noShow = useMutation({
    mutationFn: (partyId: string) => apiPost<{ requeued: boolean }>(`/api/parties/${partyId}/no-show`, {}),
    onSuccess: (res: { requeued: boolean }) => {
      push(res.requeued ? "Requeued at position 3." : "Marked no-show.", "info");
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed.", "error"),
  });

  // No body needed — the server seats them on whatever unit was held at
  // notify time (see /api/parties/:id/seat).
  const confirmArrived = useMutation({
    mutationFn: (partyId: string) => apiPost(`/api/parties/${partyId}/seat`, {}),
    onSuccess: () => {
      push("Party seated.", "success");
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to seat.", "error"),
  });

  const parties = data?.parties ?? [];
  const notified = data?.notified ?? [];

  return (
    <div className="w-80 shrink-0 bg-surface border-l border-border flex flex-col h-full">
      {notified.length > 0 && (
        <div className="border-b" style={{ borderColor: "var(--status-held-border)", background: "var(--status-held-fill)" }}>
          <div className="px-4 py-2.5">
            <h2 className="font-display font-semibold text-sm tracking-wide" style={{ color: "var(--status-held-border)" }}>
              Notified — arriving
            </h2>
          </div>
          <div className="px-3 pb-3 flex flex-col gap-2">
            {notified.map((p) => (
              <div key={p.id} className="bg-surface rounded-xl p-2.5 border" style={{ borderColor: "var(--status-held-border)" }}>
                <div className="flex items-start justify-between">
                  <div>
                    <span className="font-medium text-sm text-ink">{p.name} · {p.size}</span>
                    {p.notifiedAt && (
                      <div>
                        <GraceCountdown notifiedAt={p.notifiedAt} />
                      </div>
                    )}
                  </div>
                  <div className="flex flex-col gap-1 shrink-0">
                    <button
                      onClick={() => confirmArrived.mutate(p.id)}
                      disabled={confirmArrived.isPending}
                      className="text-xs px-2 py-1 rounded-md font-medium hover:brightness-95 disabled:opacity-50"
                      style={{ color: "var(--status-free-border)", background: "var(--status-free-fill)" }}
                    >
                      Seated
                    </button>
                    <button
                      onClick={() => noShow.mutate(p.id)}
                      disabled={noShow.isPending}
                      className="text-xs px-2 py-1 rounded-md bg-danger-soft text-danger font-medium hover:brightness-95 disabled:opacity-50"
                    >
                      No-show
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="px-4 py-3 border-b border-border">
        <h2 className="font-display font-semibold text-sm text-ink tracking-wide">Waitlist</h2>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-2">
        {isLoading && <p className="text-sm text-ink-faint px-1">Loading…</p>}
        {!isLoading && parties.length === 0 && (
          <p className="text-sm text-ink-faint px-1">Nobody waiting.</p>
        )}
        {parties.map((p, i) => (
          <div key={p.id} className="border border-border rounded-xl p-2.5 bg-surface hover:border-border-strong transition-colors">
            <div className="flex items-start justify-between">
              <div>
                <span className="font-medium text-sm text-ink">
                  <span className="tabular-nums text-ink-faint">{i + 1}</span> {p.name} · <span className="tabular-nums">{p.size}</span>
                </span>
                <div>
                  <WaitBadge party={p} />
                </div>
              </div>
              <button
                onClick={() => setSuggestFor({ id: p.id, name: p.name })}
                className="text-xs px-2.5 py-1 rounded-md bg-surface-sunken hover:bg-border/50 text-ink font-medium shrink-0"
              >
                Suggest
              </button>
            </div>
            {p.note && <p className="text-xs text-ink-faint mt-1">{p.note}</p>}
          </div>
        ))}
      </div>
      <div className="p-3 border-t border-border">
        <AddWalkInForm onDone={() => {}} />
      </div>

      {suggestFor && (
        <SuggestionsModal partyId={suggestFor.id} partyName={suggestFor.name} onClose={() => setSuggestFor(null)} />
      )}
    </div>
  );
}
