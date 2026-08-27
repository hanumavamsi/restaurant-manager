"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiPatch, apiPost, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import type { LayoutDTO } from "@/lib/types";

function NewLayoutDialog({
  currentLayoutId,
  onClose,
}: {
  currentLayoutId: string;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [startFrom, setStartFrom] = useState<"blank" | "duplicate">("duplicate");
  const { push } = useToast();
  const qc = useQueryClient();

  const create = useMutation({
    mutationFn: () =>
      apiPost<LayoutDTO>("/api/layouts", {
        name,
        duplicateFromLayoutId: startFrom === "duplicate" ? currentLayoutId : undefined,
      }),
    onSuccess: () => {
      push("Layout created.", "success");
      qc.invalidateQueries({ queryKey: ["layouts"] });
      onClose();
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to create layout.", "error"),
  });

  return (
    <div className="fixed inset-0 bg-ink/30 grid place-items-center z-50" onClick={onClose}>
      <div
        className="bg-surface rounded-2xl shadow-xl p-5 w-80 border border-border"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="font-display font-semibold text-base mb-3">New layout</h3>
        <label className="text-xs text-ink-muted block mb-3">
          Name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Weekend Patio Open"
            className="mt-1 w-full border border-border rounded-lg px-3 py-2 text-sm bg-surface focus:outline-none focus:ring-2 focus:ring-brand/30 focus:border-brand"
          />
        </label>

        <div className="text-xs text-ink-muted mb-4 flex flex-col gap-1.5">
          <label className="flex items-center gap-2">
            <input
              type="radio"
              checked={startFrom === "duplicate"}
              onChange={() => setStartFrom("duplicate")}
            />
            Start from current layout&apos;s tables
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" checked={startFrom === "blank"} onChange={() => setStartFrom("blank")} />
            Start blank
          </label>
        </div>

        <div className="flex gap-2">
          <button onClick={onClose} className="flex-1 text-sm py-2 rounded-lg bg-surface-sunken text-ink-muted">
            Cancel
          </button>
          <button
            onClick={() => create.mutate()}
            disabled={create.isPending || !name.trim()}
            className="flex-1 text-sm py-2 rounded-lg bg-brand text-white disabled:opacity-50"
          >
            Create
          </button>
        </div>
      </div>
    </div>
  );
}

export function LayoutSwitcher({ activeLayoutId }: { activeLayoutId: string }) {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const { push } = useToast();
  const qc = useQueryClient();

  const { data } = useQuery({
    queryKey: ["layouts"],
    queryFn: () => fetch("/api/layouts").then((r) => r.json()) as Promise<{ layouts: LayoutDTO[] }>,
    enabled: open,
  });

  const activate = useMutation({
    mutationFn: (id: string) => apiPost(`/api/layouts/${id}/activate`, {}),
    onSuccess: () => {
      push("Layout switched.", "success");
      qc.invalidateQueries({ queryKey: ["floor"] });
      qc.invalidateQueries({ queryKey: ["layouts"] });
      setOpen(false);
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to switch layout.", "error"),
  });

  const rename = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => apiPatch(`/api/layouts/${id}`, { name }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["layouts"] });
      qc.invalidateQueries({ queryKey: ["floor"] });
      setRenamingId(null);
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to rename.", "error"),
  });

  const del = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/layouts/${id}`),
    onSuccess: () => {
      push("Layout deleted.", "success");
      qc.invalidateQueries({ queryKey: ["layouts"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to delete.", "error"),
  });

  const layouts = data?.layouts ?? [];
  const active = layouts.find((l) => l.id === activeLayoutId);

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-lg bg-surface-sunken text-ink hover:bg-border/60 border border-transparent"
      >
        <span className="text-ink-faint text-xs">Layout</span>
        <span>{active?.name ?? "…"}</span>
        <svg width="12" height="12" viewBox="0 0 12 12" fill="none" className="text-ink-faint">
          <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-0 top-full mt-1.5 w-72 bg-surface rounded-xl shadow-xl border border-border z-50 py-1.5 animate-fade-in">
            {layouts.map((l) => (
              <div key={l.id} className="flex items-center justify-between px-2 py-1 hover:bg-surface-sunken rounded-lg mx-1">
                {renamingId === l.id ? (
                  <input
                    autoFocus
                    defaultValue={l.name}
                    onBlur={(e) => {
                      const v = e.target.value.trim();
                      if (v && v !== l.name) rename.mutate({ id: l.id, name: v });
                      else setRenamingId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                      if (e.key === "Escape") setRenamingId(null);
                    }}
                    className="flex-1 text-sm px-2 py-1.5 border border-border rounded-md"
                  />
                ) : (
                  <button
                    onClick={() => (l.isActive ? undefined : activate.mutate(l.id))}
                    className="flex-1 text-left px-2 py-1.5 text-sm flex items-center gap-2 min-w-0"
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${l.isActive ? "bg-brand" : "bg-border-strong"}`}
                    />
                    <span className="truncate">{l.name}</span>
                    <span className="text-xs text-ink-faint shrink-0">{l._count?.tables ?? 0} tables</span>
                  </button>
                )}
                <div className="flex gap-0.5 shrink-0">
                  <button
                    onClick={() => setRenamingId(l.id)}
                    className="text-xs px-1.5 py-1 rounded text-ink-faint hover:text-ink hover:bg-border/50"
                    title="Rename"
                  >
                    ✎
                  </button>
                  {!l.isActive && (
                    <button
                      onClick={() => {
                        if (confirm(`Delete layout "${l.name}"?`)) del.mutate(l.id);
                      }}
                      className="text-xs px-1.5 py-1 rounded text-ink-faint hover:text-danger hover:bg-danger-soft"
                      title="Delete"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>
            ))}
            <div className="border-t border-border mt-1.5 pt-1.5 px-1">
              <button
                onClick={() => setCreating(true)}
                className="w-full text-left px-2 py-1.5 text-sm text-brand hover:bg-brand-soft rounded-lg font-medium"
              >
                + New layout…
              </button>
            </div>
          </div>
        </>
      )}

      {creating && <NewLayoutDialog currentLayoutId={activeLayoutId} onClose={() => setCreating(false)} />}
    </div>
  );
}
