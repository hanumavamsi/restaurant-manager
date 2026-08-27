"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiPatch, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import type { TableDTO } from "@/lib/types";

const ZONES = ["Main", "Patio", "Private"];
const inputClass =
  "mt-1 w-full border border-border rounded-lg px-2.5 py-1.5 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand";

export function TableSettingsPanel({
  table,
  onDeleted,
  onLocalChange,
}: {
  table: TableDTO;
  onDeleted: () => void;
  onLocalChange: (patch: Partial<TableDTO>) => void;
}) {
  const { push } = useToast();
  const qc = useQueryClient();

  const patch = useMutation({
    mutationFn: (data: Partial<TableDTO>) => apiPatch(`/api/tables/${table.id}`, data),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["floor"] }),
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to save.", "error"),
  });

  const del = useMutation({
    mutationFn: () => apiDelete(`/api/tables/${table.id}`),
    onSuccess: () => {
      push(`${table.code} deleted.`, "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      onDeleted();
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to delete.", "error"),
  });

  function commit(patchData: Partial<TableDTO>) {
    onLocalChange(patchData);
    patch.mutate(patchData);
  }

  return (
    <div className="p-4 flex flex-col gap-3">
      <h3 className="font-display font-semibold text-sm text-ink">Table settings</h3>

      <label className="text-xs text-ink-muted">
        Code
        <input
          defaultValue={table.code}
          onBlur={(e) => e.target.value !== table.code && commit({ code: e.target.value })}
          className={inputClass}
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-ink-muted">
          Min cap
          <input
            type="number"
            min={1}
            defaultValue={table.minCap}
            onBlur={(e) => commit({ minCap: Number(e.target.value) })}
            className={inputClass}
          />
        </label>
        <label className="text-xs text-ink-muted">
          Max cap
          <input
            type="number"
            min={1}
            defaultValue={table.maxCap}
            onBlur={(e) => commit({ maxCap: Number(e.target.value) })}
            className={inputClass}
          />
        </label>
      </div>

      <label className="text-xs text-ink-muted">
        Zone
        <select defaultValue={table.zone} onChange={(e) => commit({ zone: e.target.value })} className={inputClass}>
          {ZONES.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </label>

      <label className="text-xs text-ink-muted">
        Shape
        <select
          defaultValue={table.shape}
          onChange={(e) => commit({ shape: e.target.value as "rect" | "round" })}
          className={inputClass}
        >
          <option value="rect">Rectangle</option>
          <option value="round">Round</option>
        </select>
      </label>

      <label className="flex items-center gap-2.5 text-xs text-ink-muted py-1">
        <input
          type="checkbox"
          defaultChecked={table.movable}
          onChange={(e) => commit({ movable: e.target.checked })}
          className="w-5 h-5 accent-brand shrink-0"
        />
        Movable (can join a combo)
      </label>

      <label className="text-xs text-ink-muted">
        Rotation (°)
        <input
          type="number"
          min={0}
          max={359}
          value={table.rotation}
          onChange={(e) => commit({ rotation: Number(e.target.value) })}
          className={inputClass}
        />
      </label>

      <button
        onClick={() => {
          if (confirm(`Delete table ${table.code}?`)) del.mutate();
        }}
        className="mt-2 text-sm py-2 rounded-lg bg-danger-soft text-danger hover:brightness-95 font-medium"
      >
        Delete table
      </button>
    </div>
  );
}
