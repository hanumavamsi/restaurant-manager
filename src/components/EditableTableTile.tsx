"use client";

import { useRef } from "react";
import { STATUS_STYLE } from "@/lib/statusColors";
import type { TableDTO } from "@/lib/types";

const CANVAS_W = 1200;
const CANVAS_H = 800;
const MIN_SIZE = 60;

function clamp(v: number, min: number, max: number) {
  return Math.min(Math.max(v, min), max);
}

function snap(v: number, grid: number) {
  return Math.round(v / grid) * grid;
}

export function EditableTableTile({
  table,
  selected,
  scale,
  gridSize = 20,
  canvasRef,
  onSelect,
  onCtrlSelect,
  onGeometryChange,
  onGeometryCommit,
}: {
  table: TableDTO;
  selected: boolean;
  scale: number;
  gridSize?: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  onSelect: () => void;
  onCtrlSelect?: () => void;
  onGeometryChange: (patch: Partial<Pick<TableDTO, "x" | "y" | "width" | "height" | "rotation">>) => void;
  onGeometryCommit: () => void;
}) {
  const s = STATUS_STYLE[table.status];
  const dragState = useRef<{ startX: number; startY: number; origX: number; origY: number; free: boolean } | null>(null);
  const resizeState = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    edge: "n" | "s" | "e" | "w" | "se";
  } | null>(null);

  function toCanvasCoords(e: PointerEvent | React.PointerEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  }

  function onBodyPointerDown(e: React.PointerEvent) {
    e.stopPropagation();
    // Ctrl/Cmd+click toggles this table into the multi-select set for combo
    // building instead of starting a drag — checked here, not on a parent
    // wrapper, because stopPropagation() above would stop a parent's
    // pointerdown listener from ever seeing this event.
    if (e.ctrlKey || e.metaKey) {
      onCtrlSelect?.();
      return;
    }
    onSelect();
    const c = toCanvasCoords(e);
    dragState.current = { startX: c.x, startY: c.y, origX: table.x, origY: table.y, free: e.altKey };
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  function onBodyPointerMove(e: React.PointerEvent) {
    if (!dragState.current) return;
    const c = toCanvasCoords(e);
    const dx = c.x - dragState.current.startX;
    const dy = c.y - dragState.current.startY;
    let nx = dragState.current.origX + dx;
    let ny = dragState.current.origY + dy;
    if (!e.altKey) {
      nx = snap(nx, gridSize);
      ny = snap(ny, gridSize);
    }
    nx = clamp(nx, 0, CANVAS_W - table.width);
    ny = clamp(ny, 0, CANVAS_H - table.height);
    onGeometryChange({ x: nx, y: ny });
  }

  function onBodyPointerUp() {
    if (dragState.current) {
      dragState.current = null;
      onGeometryCommit();
    }
  }

  function onResizePointerDown(edge: "n" | "s" | "e" | "w" | "se") {
    return (e: React.PointerEvent) => {
      e.stopPropagation();
      const c = toCanvasCoords(e);
      resizeState.current = { startX: c.x, startY: c.y, origX: table.x, origY: table.y, origW: table.width, origH: table.height, edge };
      (e.target as Element).setPointerCapture(e.pointerId);
    };
  }

  function onResizePointerMove(e: React.PointerEvent) {
    const r = resizeState.current;
    if (!r) return;
    const c = toCanvasCoords(e);
    const dx = c.x - r.startX;
    const dy = c.y - r.startY;

    let x = r.origX;
    let y = r.origY;
    let w = r.origW;
    let h = r.origH;

    // East/west edges resize width only; south/north resize height only;
    // "se" (the corner handle) resizes both — matching a standard
    // rectangle-resize UI (4 edge midpoints + 1 corner).
    if (r.edge === "e" || r.edge === "se") {
      w = Math.max(MIN_SIZE, r.origW + dx);
      w = Math.min(w, CANVAS_W - x);
    }
    if (r.edge === "s" || r.edge === "se") {
      h = Math.max(MIN_SIZE, r.origH + dy);
      h = Math.min(h, CANVAS_H - y);
    }
    if (r.edge === "w") {
      w = Math.max(MIN_SIZE, r.origW - dx);
      x = clamp(r.origX + r.origW - w, 0, CANVAS_W - MIN_SIZE);
      w = Math.min(w, CANVAS_W - x);
    }
    if (r.edge === "n") {
      h = Math.max(MIN_SIZE, r.origH - dy);
      y = clamp(r.origY + r.origH - h, 0, CANVAS_H - MIN_SIZE);
      h = Math.min(h, CANVAS_H - y);
    }

    const patch: Partial<Pick<TableDTO, "x" | "y" | "width" | "height">> = {
      width: snap(w, gridSize),
      height: snap(h, gridSize),
    };
    if (r.edge === "w") patch.x = snap(x, gridSize);
    if (r.edge === "n") patch.y = snap(y, gridSize);
    onGeometryChange(patch);
  }

  function onResizePointerUp() {
    if (resizeState.current) {
      resizeState.current = null;
      onGeometryCommit();
    }
  }

  function onRotatePointerMove(e: React.PointerEvent) {
    const cx = table.x + table.width / 2;
    const cy = table.y + table.height / 2;
    const { x, y } = toCanvasCoords(e);
    const deg = (Math.atan2(y - cy, x - cx) * 180) / Math.PI + 90;
    const snapped = e.shiftKey ? Math.round(deg / 15) * 15 : Math.round(deg);
    onGeometryChange({ rotation: ((snapped % 360) + 360) % 360 });
  }

  function onRotatePointerDown(e: React.PointerEvent) {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  return (
    <div
      style={{
        position: "absolute",
        left: table.x,
        top: table.y,
        width: table.width,
        height: table.height,
      }}
    >
      <div
        onPointerDown={onBodyPointerDown}
        onPointerMove={onBodyPointerMove}
        onPointerUp={onBodyPointerUp}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "100%",
          height: "100%",
          transform: `rotate(${table.rotation}deg)`,
          transformOrigin: "center center",
          borderRadius: table.shape === "round" ? "50%" : 10,
          background: s.fill,
          border: `2px solid ${s.border}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          cursor: "grab",
          userSelect: "none",
          boxShadow: selected ? "0 0 0 3px var(--color-brand)" : "0 1px 2px rgba(43, 38, 34, 0.06)",
        }}
      >
        <span className="font-display font-semibold text-sm text-ink">{table.code}</span>
        <span className="text-xs text-ink-muted tabular-nums">{table.maxCap}</span>
      </div>

      {selected && (
        <>
          {/* rotation badge */}
          <div
            style={{ position: "absolute", left: "50%", top: -46, transform: "translateX(-50%)" }}
            className="text-[10px] bg-brand text-white px-1.5 py-0.5 rounded tabular-nums"
          >
            {table.rotation}°
          </div>
          {/* rotation handle */}
          <div
            onPointerDown={onRotatePointerDown}
            onPointerMove={onRotatePointerMove}
            style={{
              position: "absolute",
              left: "50%",
              top: -28,
              transform: "translateX(-50%)",
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "var(--color-brand)",
              cursor: "grab",
              border: "2px solid white",
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: -18,
              width: 2,
              height: 18,
              background: "var(--color-brand)",
              transform: "translateX(-50%)",
            }}
          />
          {/* corner resize handle (both dimensions) */}
          <div
            onPointerDown={onResizePointerDown("se")}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            style={{
              position: "absolute",
              right: -8,
              bottom: -8,
              width: 16,
              height: 16,
              borderRadius: 4,
              background: "var(--color-brand)",
              cursor: "nwse-resize",
              border: "2px solid white",
              zIndex: 2,
            }}
          />
          {/* edge midpoint handles — one per side, resize that dimension only */}
          <div
            onPointerDown={onResizePointerDown("e")}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            style={{
              position: "absolute",
              right: -6,
              top: "50%",
              transform: "translateY(-50%)",
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "var(--color-brand)",
              cursor: "ew-resize",
              border: "2px solid white",
            }}
          />
          <div
            onPointerDown={onResizePointerDown("w")}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            style={{
              position: "absolute",
              left: -6,
              top: "50%",
              transform: "translateY(-50%)",
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "var(--color-brand)",
              cursor: "ew-resize",
              border: "2px solid white",
            }}
          />
          <div
            onPointerDown={onResizePointerDown("s")}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            style={{
              position: "absolute",
              bottom: -6,
              left: "50%",
              transform: "translateX(-50%)",
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "var(--color-brand)",
              cursor: "ns-resize",
              border: "2px solid white",
            }}
          />
          <div
            onPointerDown={onResizePointerDown("n")}
            onPointerMove={onResizePointerMove}
            onPointerUp={onResizePointerUp}
            style={{
              position: "absolute",
              top: -6,
              left: "50%",
              transform: "translateX(-50%)",
              width: 12,
              height: 12,
              borderRadius: "50%",
              background: "var(--color-brand)",
              cursor: "ns-resize",
              border: "2px solid white",
            }}
          />
        </>
      )}
    </div>
  );
}
