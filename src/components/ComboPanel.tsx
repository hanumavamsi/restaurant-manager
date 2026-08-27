"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiPost, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import type { ComboDTO, TableDTO } from "@/lib/types";

const inputClass =
  "mt-1 w-full border border-border rounded-lg px-2.5 py-1.5 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

export function ComboBuilderDialog({
  allMovableTables,
  preselectedTables,
  onClose,
}: {
  allMovableTables: TableDTO[];
  preselectedTables: TableDTO[];
  onClose: () => void;
}) {
  const [pickedIds, setPickedIds] = useState<Set<string>>(new Set(preselectedTables.map((t) => t.id)));
  const selectedTables = allMovableTables.filter((t) => pickedIds.has(t.id));
  const sumCap = selectedTables.reduce((s, t) => s + t.maxCap, 0);
  const [name, setName] = useState(preselectedTables.map((t) => t.code).join(" + "));
  const [nameTouched, setNameTouched] = useState(false);
  const [effectiveCap, setEffectiveCap] = useState(Math.max(1, sumCap - 1));
  const [capTouched, setCapTouched] = useState(false);
  const [setupMinutes, setSetupMinutes] = useState(4);
  const { push } = useToast();
  const qc = useQueryClient();

  function togglePick(id: string) {
    setPickedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      // Keep name/cap in sync with the picker until the admin edits them by hand.
      const picked = allMovableTables.filter((t) => next.has(t.id));
      if (!nameTouched) setName(picked.map((t) => t.code).join(" + "));
      if (!capTouched) setEffectiveCap(Math.max(1, picked.reduce((s, t) => s + t.maxCap, 0) - 1));
      return next;
    });
  }

  const spansZones = new Set(selectedTables.map((t) => t.zone)).size > 1;

  const create = useMutation({
    mutationFn: () =>
      apiPost("/api/combos", {
        name,
        effectiveCap,
        setupMinutes,
        tableIds: selectedTables.map((t) => t.id),
      }),
    onSuccess: () => {
      push("Combo created.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      onClose();
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to create combo.", "error"),
  });

  return (
    <div className="fixed inset-0 bg-ink/30 grid place-items-center z-50" onClick={onClose}>
      <div
        className="bg-surface rounded-2xl shadow-xl p-4 w-80 border border-border animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display font-semibold text-base mb-3">Create combo</h3>

        <div className="mb-3">
          <span className="text-xs text-ink-muted block mb-1.5">Tables (pick at least 2)</span>
          {allMovableTables.length === 0 ? (
            <p className="text-xs text-ink-faint">No movable tables on this layout.</p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 max-h-40 overflow-y-auto">
              {allMovableTables.map((t) => {
                const on = pickedIds.has(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => togglePick(t.id)}
                    className={`text-xs py-1.5 rounded-lg font-medium border transition-colors ${
                      on ? "bg-brand text-white border-brand" : "bg-surface-sunken text-ink-muted border-border"
                    }`}
                  >
                    {t.code}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {spansZones && (
          <p className="text-xs mb-2 rounded-lg p-2" style={{ color: "var(--status-held-border)", background: "var(--status-held-fill)" }}>
            Warning: this combo spans multiple zones.
          </p>
        )}

        <label className="text-xs text-ink-muted block mb-2">
          Name
          <input
            value={name}
            onChange={(e) => {
              setNameTouched(true);
              setName(e.target.value);
            }}
            className={inputClass}
          />
        </label>

        <label className="text-xs text-ink-muted block mb-2">
          Effective capacity (physical fact — the junction seat is usually lost)
          <input
            type="number"
            min={1}
            value={effectiveCap}
            onChange={(e) => {
              setCapTouched(true);
              setEffectiveCap(Number(e.target.value));
            }}
            className={inputClass}
          />
        </label>

        <label className="text-xs text-ink-muted block mb-3">
          Setup minutes
          <input
            type="number"
            min={0}
            value={setupMinutes}
            onChange={(e) => setSetupMinutes(Number(e.target.value))}
            className={inputClass}
          />
        </label>

        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 text-sm py-2 rounded-lg bg-surface-sunken text-ink-muted">
            Cancel
          </button>
          <button
            onClick={() => create.mutate()}
            disabled={create.isPending || !name || selectedTables.length < 2}
            className="flex-1 text-sm py-2 rounded-lg bg-brand text-white disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

export function ComboListPanel({ combos }: { combos: ComboDTO[] }) {
  const { push } = useToast();
  const qc = useQueryClient();

  const activate = useMutation({
    mutationFn: (id: string) => apiPost(`/api/combos/${id}/activate`, {}),
    onSuccess: () => {
      push("Combo activated.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to activate.", "error"),
  });

  const breakdown = useMutation({
    mutationFn: (id: string) => apiPost(`/api/combos/${id}/breakdown`, {}),
    onSuccess: () => {
      push("Combo broken down.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to break down.", "error"),
  });

  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/combos/${id}`),
    onSuccess: () => {
      push("Combo deleted.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to delete.", "error"),
  });

  if (combos.length === 0) return null;

  return (
    <div className="p-4 border-t border-border">
      <h3 className="font-display font-semibold text-sm text-ink mb-1">Combos</h3>
      <p className="text-xs text-ink-faint mb-2">
        A combo is a saved pairing (e.g. two tables pushed together). <b>Activate</b> locks its
        tables into one unit so they can only be seated together — use it right before seating a
        large party. <b>Break down</b> splits them back into separate free-standing tables.
      </p>
      <div className="flex flex-col gap-2">
        {combos.map((c) => (
          <div key={c.id} className="border border-border rounded-xl p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-ink">{c.name}</span>
              <span className="text-xs text-ink-faint tabular-nums">{c.effectiveCap} seats</span>
            </div>
            <div className="flex gap-1.5 mt-1.5">
              {!c.isActive ? (
                <button
                  onClick={() => activate.mutate(c.id)}
                  className="text-xs px-2.5 py-1 rounded-md font-medium hover:brightness-95"
                  style={{ color: "var(--status-free-border)", background: "var(--status-free-fill)" }}
                >
                  Activate
                </button>
              ) : (
                <button
                  onClick={() => breakdown.mutate(c.id)}
                  className="text-xs px-2.5 py-1 rounded-md font-medium hover:brightness-95"
                  style={{ color: "var(--status-held-border)", background: "var(--status-held-fill)" }}
                >
                  Break down
                </button>
              )}
              <button
                onClick={() => {
                  if (confirm(`Delete combo ${c.name}?`)) del.mutate(c.id);
                }}
                className="text-xs px-2.5 py-1 rounded-md bg-danger-soft text-danger font-medium hover:brightness-95"
              >
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
