"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiPost, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import type { QueuedPartyDTO } from "@/lib/types";

export function SeatPartyModal({
  unitKind,
  unitId,
  onClose,
}: {
  unitKind: "table" | "combo";
  unitId: string;
  onClose: () => void;
}) {
  const { data } = useQuery({
    queryKey: ["waitlist"],
    queryFn: () => fetch("/api/waitlist").then((r) => r.json()) as Promise<{ parties: QueuedPartyDTO[] }>,
  });
  const { push } = useToast();
  const qc = useQueryClient();

  const seat = useMutation({
    mutationFn: (partyId: string) => apiPost(`/api/parties/${partyId}/seat`, { unitKind, unitId }),
    onSuccess: () => {
      push("Party seated.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      qc.invalidateQueries({ queryKey: ["waitlist"] });
      onClose();
    },
    onError: (e) => {
      push(e instanceof ApiError ? e.message : "Failed to seat.", "error");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
  });

  const waiting = (data?.parties ?? []).filter((p) => p.status === "WAITING" || p.status === "NOTIFIED");

  return (
    <div className="fixed inset-0 bg-ink/30 grid place-items-center z-50" onClick={onClose}>
      <div
        className="bg-surface rounded-2xl shadow-xl p-4 w-80 max-h-[70vh] overflow-y-auto border border-border animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display font-semibold text-base mb-3">Seat a party</h3>
        {waiting.length === 0 && <p className="text-sm text-ink-faint">Nobody waiting.</p>}
        <div className="flex flex-col gap-1.5">
          {waiting.map((p) => (
            <button
              key={p.id}
              onClick={() => seat.mutate(p.id)}
              disabled={seat.isPending}
              className="text-left text-sm px-3 py-2.5 rounded-lg bg-surface-sunken hover:bg-border/40 flex justify-between disabled:opacity-50"
            >
              <span className="text-ink">{p.name} · {p.size}</span>
              <span className="text-ink-faint tabular-nums">{p.waitedMins}m</span>
            </button>
          ))}
        </div>
        <button onClick={onClose} className="mt-3 w-full text-sm py-2 rounded-lg bg-surface-sunken text-ink-muted">
          Cancel
        </button>
      </div>
    </div>
  );
}
