"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiDelete, apiPatch, apiPost, ApiError } from "@/lib/api";
import { useToast } from "./Toast";
import { TableTile } from "./TableTile";
import { ComboTile } from "./ComboTile";
import { EditableTableTile } from "./EditableTableTile";
import { GridOverlay } from "./GridOverlay";
import { LayoutSwitcher } from "./LayoutSwitcher";
import { ShapePalette, SHAPE_DND_MIME, type ShapePreset } from "./ShapePalette";
import { DoorMarker } from "./DoorMarker";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { SeatPartyModal } from "./SeatPartyModal";
import { TableSettingsPanel } from "./TableSettingsPanel";
import { ComboBuilderDialog, ComboListPanel } from "./ComboPanel";
import { WaitlistPanel } from "./WaitlistPanel";
import type { FloorResponse, TableDTO } from "@/lib/types";

const CANVAS_W = 1200;
const CANVAS_H = 800;

function useDebouncedCommit(delay: number) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return (fn: () => void) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(fn, delay);
  };
}

export function FloorCanvas() {
  const qc = useQueryClient();
  const { push, pushConfirm } = useToast();
  const { data, isLoading } = useQuery({
    queryKey: ["floor"],
    queryFn: () => fetch("/api/floor").then((r) => r.json()) as Promise<FloorResponse>,
    refetchInterval: 3000,
  });

  const [editMode, setEditMode] = useState(false);
  const [zone, setZone] = useState<string>("All");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [multiSelect, setMultiSelect] = useState<Set<string>>(new Set());
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [seatModalUnit, setSeatModalUnit] = useState<{ kind: "table" | "combo"; id: string } | null>(null);
  const [comboBuilderOpen, setComboBuilderOpen] = useState(false);
  const [localGeometry, setLocalGeometry] = useState<Record<string, Partial<TableDTO>>>({});
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [localDoor, setLocalDoor] = useState<{ x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const debounce = useDebouncedCommit(400);

  useEffect(() => {
    // wrapRef only exists once loading finishes and the real canvas mounts;
    // this effect has an empty dep array so it must re-attach once that
    // element actually appears, not just on the component's first mount
    // (which may have happened during the loading placeholder, before the
    // ref ever pointed at anything).
    if (!wrapRef.current) return;
    function resize(w: number, h: number) {
      // Capped at 1.6, not 1 — on a typical wide admin monitor the wrap is
      // much bigger than the 1200x800 logical canvas, so a 1:1 cap left the
      // floor looking small with lots of unused space around it. Table
      // *coordinates* are untouched; this only scales the render.
      setScale(Math.min(w / CANVAS_W, h / CANVAS_H, 1.6));
    }
    const el = wrapRef.current;
    resize(el.clientWidth, el.clientHeight);
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        resize(width, height);
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [isLoading]);

  const cycleStatus = useMutation({
    mutationFn: (tableId: string) => apiPost<{ status: string }>(`/api/tables/${tableId}/cycle-status`, {}),
    onMutate: async (tableId) => {
      await qc.cancelQueries({ queryKey: ["floor"] });
      const prev = qc.getQueryData<FloorResponse>(["floor"]);
      if (prev) {
        const NEXT: Record<string, string> = { FREE: "HELD", HELD: "OCCUPIED", OCCUPIED: "FREE" };
        qc.setQueryData<FloorResponse>(["floor"], {
          ...prev,
          tables: prev.tables.map((t) => (t.id === tableId ? { ...t, status: (NEXT[t.status] ?? t.status) as TableDTO["status"] } : t)),
        });
      }
      return { prev };
    },
    onError: (err, _tableId, ctx) => {
      if (ctx?.prev) qc.setQueryData(["floor"], ctx.prev);
      push(err instanceof ApiError ? err.message : "Failed to update table.", "error");
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["floor"] }),
  });

  const patchTable = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<TableDTO> }) => apiPatch(`/api/tables/${id}`, patch),
    onMutate: () => setSaveState("saving"),
    onSuccess: () => {
      setSaveState("saved");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => {
      setSaveState("error");
      push(e instanceof ApiError ? e.message : "Failed to save.", "error");
    },
  });

  const patchLayout = useMutation({
    mutationFn: (patch: { doorX?: number | null; doorY?: number | null; doorRotation?: number | null }) =>
      apiPatch(`/api/layouts/${data!.layout.id}`, patch),
    onMutate: () => setSaveState("saving"),
    onSuccess: () => {
      setSaveState("saved");
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => {
      setSaveState("error");
      push(e instanceof ApiError ? e.message : "Failed to save.", "error");
    },
  });

  const layout = data?.layout;
  const tables = data?.tables ?? [];
  const combos = data?.combos ?? [];
  const assignments = data?.assignments ?? [];
  const doorPos =
    localDoor ?? (layout?.doorX != null && layout?.doorY != null ? { x: layout.doorX, y: layout.doorY } : null);

  const zones = useMemo(() => ["All", ...Array.from(new Set(tables.map((t) => t.zone)))], [tables]);
  const visibleTables = useMemo(
    () => (zone === "All" ? tables : tables.filter((t) => t.zone === zone)),
    [tables, zone],
  );

  function displayTable(t: TableDTO): TableDTO {
    const local = localGeometry[t.id];
    return local ? { ...t, ...local } : t;
  }

  function handleGeometryChange(id: string, patch: Partial<TableDTO>) {
    setLocalGeometry((g) => ({ ...g, [id]: { ...g[id], ...patch } }));
    setSaveState("idle");
    debounce(() => {
      patchTable.mutate({ id, patch: { ...localGeometry[id], ...patch } });
    });
  }

  function handleGeometryCommit() {
    // debounce already schedules the save; nothing extra needed here.
  }

  function handleDoorMove(x: number, y: number) {
    // DoorMarker already snapped (x, y) to the nearest wall before calling
    // this — just persist it.
    setLocalDoor({ x, y });
    setSaveState("idle");
    debounce(() => patchLayout.mutate({ doorX: x, doorY: y }));
  }

  function addDoor() {
    const x = 0;
    const y = CANVAS_H / 2;
    setLocalDoor({ x, y });
    patchLayout.mutate({ doorX: x, doorY: y });
  }

  function removeDoor() {
    setLocalDoor(null);
    patchLayout.mutate({ doorX: null, doorY: null });
  }

  // Releasing Ctrl/Cmd after ctrl-clicking 2+ movable tables opens the combo
  // builder automatically — no separate "Create combo" click needed once
  // you've already made the selection.
  useEffect(() => {
    if (!editMode) return;
    function onKeyUp(e: KeyboardEvent) {
      if ((e.key === "Control" || e.key === "Meta") && multiSelect.size >= 2) {
        setComboBuilderOpen(true);
      }
    }
    window.addEventListener("keyup", onKeyUp);
    return () => window.removeEventListener("keyup", onKeyUp);
  }, [editMode, multiSelect]);

  const deleteTable = useMutation({
    mutationFn: (tableId: string) => apiDelete(`/api/tables/${tableId}`),
    onSuccess: (_data, tableId) => {
      push("Table deleted.", "success");
      setSelectedId((cur) => (cur === tableId ? null : cur));
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to delete.", "error"),
  });

  const selectedTable = tables.find((t) => t.id === selectedId) ?? null;

  function assignmentFor(tableId: string) {
    return assignments.find((a) => a.tableId === tableId);
  }
  function assignmentForCombo(comboId: string) {
    return assignments.find((a) => a.comboId === comboId);
  }

  // ── Keyboard shortcuts (edit mode) ──────────────────────────────────
  useEffect(() => {
    if (!editMode || !selectedId) return;
    function onKey(e: KeyboardEvent) {
      const t = tables.find((x) => x.id === selectedId);
      if (!t) return;
      const current = displayTable(t);

      if (e.key === "Escape") {
        setSelectedId(null);
      } else if (e.key.toLowerCase() === "r") {
        const delta = e.shiftKey ? -90 : 90;
        handleGeometryChange(t.id, { rotation: ((current.rotation + delta) % 360 + 360) % 360 });
      } else if (e.key === "[") {
        handleGeometryChange(t.id, { rotation: ((current.rotation - 15) % 360 + 360) % 360 });
      } else if (e.key === "]") {
        handleGeometryChange(t.id, { rotation: ((current.rotation + 15) % 360 + 360) % 360 });
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        pushConfirm(`Delete ${t.code}?`, () => deleteTable.mutate(t.id), "Delete");
      } else if (e.key.toLowerCase() === "d") {
        duplicateTable(t);
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const step = e.shiftKey ? 1 : 10;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        handleGeometryChange(t.id, {
          x: Math.min(Math.max(current.x + dx, 0), CANVAS_W - current.width),
          y: Math.min(Math.max(current.y + dy, 0), CANVAS_H - current.height),
        });
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editMode, selectedId, tables, localGeometry]);

  const createTable = useMutation({
    mutationFn: (body: Partial<TableDTO> & { code: string; maxCap: number; x: number; y: number }) =>
      apiPost("/api/tables", body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["floor"] });
    },
    onError: (e) => push(e instanceof ApiError ? e.message : "Failed to create table.", "error"),
  });

  function duplicateTable(t: TableDTO) {
    const existingCodes = new Set(tables.map((x) => x.code));
    let n = 2;
    let code = `${t.code}-${n}`;
    while (existingCodes.has(code)) {
      n++;
      code = `${t.code}-${n}`;
    }
    createTable.mutate({
      code,
      maxCap: t.maxCap,
      minCap: t.minCap,
      zone: t.zone,
      movable: t.movable,
      shape: t.shape,
      x: Math.min(t.x + 20, CANVAS_W - t.width),
      y: Math.min(t.y + 20, CANVAS_H - t.height),
      width: t.width,
      height: t.height,
      rotation: t.rotation,
    });
  }

  function addNewTable() {
    const existingCodes = new Set(tables.map((x) => x.code));
    let n = 1;
    let code = `T${n}`;
    while (existingCodes.has(code)) {
      n++;
      code = `T${n}`;
    }
    createTable.mutate({ code, maxCap: 2, x: 40, y: 40, zone: zone === "All" ? "Main" : zone });
  }

  function addTableFromPreset(preset: ShapePreset, x: number, y: number) {
    const existingCodes = new Set(tables.map((t) => t.code));
    const prefix = preset.id === "patio" ? "P" : preset.id === "round" ? "R" : "T";
    let n = 1;
    let code = `${prefix}${n}`;
    while (existingCodes.has(code)) {
      n++;
      code = `${prefix}${n}`;
    }
    createTable.mutate({
      code,
      maxCap: preset.maxCap,
      zone: preset.zone,
      shape: preset.shape,
      width: preset.width,
      height: preset.height,
      x: Math.min(Math.max(0, x - preset.width / 2), CANVAS_W - preset.width),
      y: Math.min(Math.max(0, y - preset.height / 2), CANVAS_H - preset.height),
    });
  }

  function handleCanvasDrop(e: React.DragEvent) {
    const raw = e.dataTransfer.getData(SHAPE_DND_MIME);
    if (!raw || !canvasRef.current) return;
    e.preventDefault();
    const preset = JSON.parse(raw) as ShapePreset;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / scale;
    const y = (e.clientY - rect.top) / scale;
    addTableFromPreset(preset, x, y);
  }

  if (isLoading || !layout) {
    return (
      <div className="flex-1 grid place-items-center bg-canvas">
        <span className="text-sm text-ink-faint">Loading floor…</span>
      </div>
    );
  }

  const movableSelected = Array.from(multiSelect)
    .map((id) => tables.find((t) => t.id === id))
    .filter((t): t is TableDTO => !!t);

  return (
    <div className="flex flex-1 min-h-0">
      <div className="flex-1 flex flex-col min-w-0">
        {/* Toolbar */}
        <div className="flex items-center gap-3 px-4 py-2.5 border-b border-border bg-surface">
          <LayoutSwitcher activeLayoutId={layout.id} />

          <div className="w-px h-5 bg-border" />

          <div className="flex gap-1">
            {zones.map((z) => (
              <button
                key={z}
                onClick={() => setZone(z)}
                className={`text-sm px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  zone === z ? "bg-brand text-white" : "text-ink-muted hover:bg-surface-sunken"
                }`}
              >
                {z}
              </button>
            ))}
          </div>

          <div className="flex-1" />

          {data.liveNotify === false && (
            <span
              title="Set NOTIFY_DRIVER (gupshup or interakt) plus that provider's credentials in .env to send real messages."
              className="text-xs px-2.5 py-1 rounded-full bg-[var(--status-held-fill)] text-[var(--status-held-border)] font-medium"
            >
              Demo notify — guests aren&apos;t texted
            </span>
          )}

          {editMode && saveState !== "idle" && (
            <span className="text-xs text-ink-faint flex items-center gap-1">
              {saveState === "saving" && "Saving…"}
              {saveState === "saved" && (
                <>
                  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
                    <path d="M2.5 6L5 8.5L9.5 3.5" stroke="#3f6b3f" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  Saved
                </>
              )}
              {saveState === "error" && <span className="text-danger">Retry — save failed</span>}
            </span>
          )}
          {editMode && (
            <button
              onClick={addNewTable}
              className="text-sm px-3 py-1.5 rounded-lg bg-brand-soft text-brand-strong font-medium hover:brightness-95"
            >
              + Add table
            </button>
          )}
          {editMode && (
            <button
              onClick={() => setComboBuilderOpen(true)}
              className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
            >
              {movableSelected.length >= 2 ? `Create combo (${movableSelected.length})` : "Create combo…"}
            </button>
          )}
          {editMode &&
            (doorPos ? (
              <button
                onClick={removeDoor}
                className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink-muted font-medium border border-border-strong"
              >
                Remove door
              </button>
            ) : (
              <button
                onClick={addDoor}
                className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
              >
                + Add door
              </button>
            ))}
          <Link
            href="/history"
            className="text-sm px-3 py-1.5 rounded-lg bg-surface-sunken text-ink font-medium border border-border-strong"
          >
            History
          </Link>
          <button
            onClick={() => {
              setEditMode((v) => !v);
              setSelectedId(null);
              setMultiSelect(new Set());
            }}
            className={`text-sm px-3.5 py-1.5 rounded-lg font-medium transition-colors ${
              editMode ? "bg-brand text-white" : "bg-surface-sunken text-ink hover:bg-border/50"
            }`}
          >
            {editMode ? "Done editing" : "Edit layout"}
          </button>
        </div>

        {/* Canvas */}
        <div ref={wrapRef} className="flex-1 min-h-0 overflow-hidden relative bg-surface-sunken">
          <div
            ref={canvasRef}
            onClick={() => {
              if (editMode) {
                setSelectedId(null);
              }
            }}
            onDragOver={(e) => {
              if (editMode && e.dataTransfer.types.includes(SHAPE_DND_MIME)) e.preventDefault();
            }}
            onDrop={handleCanvasDrop}
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: CANVAS_W,
              height: CANVAS_H,
              transform: `translate(-50%, -50%) scale(${scale})`,
              transformOrigin: "center center",
              background: "var(--color-surface)",
              border: "1px solid var(--color-border)",
              borderRadius: 4,
              boxShadow: "0 1px 3px rgba(43,38,34,0.05)",
            }}
          >
            {editMode && <GridOverlay gridSize={layout.gridSize} width={CANVAS_W} height={CANVAS_H} />}

            {doorPos && (
              <DoorMarker
                x={doorPos.x}
                y={doorPos.y}
                editable={editMode}
                scale={scale}
                canvasRef={canvasRef}
                onMove={handleDoorMove}
                onMoveCommit={handleGeometryCommit}
              />
            )}

            {visibleTables.map((t) => {
              const disp = displayTable(t);
              const isSelected = editMode ? selectedId === t.id || multiSelect.has(t.id) : false;

              if (editMode) {
                return (
                  <EditableTableTile
                    key={t.id}
                    table={disp}
                    selected={isSelected}
                    scale={scale}
                    gridSize={layout.gridSize}
                    canvasRef={canvasRef}
                    onSelect={() => {
                      if (multiSelect.size === 0) setSelectedId(t.id);
                    }}
                    onCtrlSelect={() => {
                      setSelectedId(null);
                      setMultiSelect((prev) => {
                        const next = new Set(prev);
                        if (next.has(t.id)) next.delete(t.id);
                        else if (t.movable) next.add(t.id);
                        return next;
                      });
                    }}
                    onGeometryChange={(patch) => handleGeometryChange(t.id, patch)}
                    onGeometryCommit={handleGeometryCommit}
                  />
                );
              }

              const assignment = assignmentFor(t.id);
              return (
                <TableTile
                  key={t.id}
                  table={disp}
                  editMode={false}
                  partyName={assignment?.party.name}
                  seatedAt={assignment?.seatedAt}
                  onTap={() => {
                    // Clearing a seated table is the one destructive step in
                    // the tap cycle (frees the table, closes the assignment)
                    // — confirm before doing it. FREE->HELD and HELD->OCCUPIED
                    // stay instant since they're easily undone by tapping again.
                    if (t.status === "OCCUPIED") {
                      pushConfirm(`Clear ${t.code}?`, () => cycleStatus.mutate(t.id), "Clear");
                    } else {
                      cycleStatus.mutate(t.id);
                    }
                  }}
                  onContextMenu={(e) => {
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      items: [
                        {
                          label: "Seat a party…",
                          onClick: () => setSeatModalUnit({ kind: "table", id: t.id }),
                        },
                        ...(assignment
                          ? [
                              {
                                label: "Release",
                                onClick: () => {
                                  apiPost(`/api/assignments/${assignment.id}/release`, {})
                                    .then(() => {
                                      push("Table released.", "success");
                                      qc.invalidateQueries({ queryKey: ["floor"] });
                                    })
                                    .catch((err) => push(err instanceof ApiError ? err.message : "Failed to release.", "error"));
                                },
                              },
                            ]
                          : []),
                      ],
                    });
                  }}
                />
              );
            })}

            {!editMode &&
              combos
                .filter((c) => c.isActive)
                .map((c) => {
                  const memberTables = tables.filter((t) => c.members.some((m) => m.tableId === t.id));
                  if (memberTables.length === 0) return null;
                  if (zone !== "All" && !memberTables.some((t) => t.zone === zone)) return null;
                  const assignment = assignmentForCombo(c.id);
                  return (
                    <ComboTile
                      key={c.id}
                      combo={c}
                      memberTables={memberTables}
                      partyName={assignment?.party.name}
                      seatedAt={assignment?.seatedAt}
                      onContextMenu={(e) => {
                        if (!assignment) return;
                        setContextMenu({
                          x: e.clientX,
                          y: e.clientY,
                          items: [
                            {
                              label: "Release",
                              onClick: () => {
                                apiPost(`/api/assignments/${assignment.id}/release`, {})
                                  .then(() => {
                                    push("Combo released.", "success");
                                    qc.invalidateQueries({ queryKey: ["floor"] });
                                  })
                                  .catch((err) => push(err instanceof ApiError ? err.message : "Failed to release.", "error"));
                              },
                            },
                          ],
                        });
                      }}
                    />
                  );
                })}
          </div>
        </div>
      </div>

      {editMode ? (
        <div className="w-80 shrink-0 bg-surface border-l border-border overflow-y-auto">
          <ShapePalette />
          {selectedTable ? (
            <TableSettingsPanel
              table={displayTable(selectedTable)}
              onDeleted={() => setSelectedId(null)}
              onLocalChange={(patch) => setLocalGeometry((g) => ({ ...g, [selectedTable.id]: { ...g[selectedTable.id], ...patch } }))}
            />
          ) : (
            <div className="p-4 text-sm text-ink-faint">
              Select a table to edit its settings. Ctrl+click multiple movable tables to build a combo.
            </div>
          )}
          <ComboListPanel combos={combos} />
        </div>
      ) : (
        <WaitlistPanel />
      )}

      {contextMenu && (
        <ContextMenu x={contextMenu.x} y={contextMenu.y} items={contextMenu.items} onClose={() => setContextMenu(null)} />
      )}
      {seatModalUnit && (
        <SeatPartyModal
          unitKind={seatModalUnit.kind}
          unitId={seatModalUnit.id}
          onClose={() => setSeatModalUnit(null)}
        />
      )}
      {comboBuilderOpen && (
        <ComboBuilderDialog
          allMovableTables={tables.filter((t) => t.movable)}
          preselectedTables={movableSelected}
          onClose={() => {
            setComboBuilderOpen(false);
            setMultiSelect(new Set());
          }}
        />
      )}
    </div>
  );
}
