"use client";

import { useRef } from "react";

// Door footprint — a wide gap cut into the wall, not a small icon.
const DOOR_WIDTH = 120; // runs along the wall
const DOOR_DEPTH = 40; // how far it pokes into the room

export type WallSide = "top" | "bottom" | "left" | "right";

const CANVAS_W = 1200;
const CANVAS_H = 800;

// Which wall a raw canvas point is closest to — used both while dragging
// (to snap the door to an edge live) and to pick the render layout below.
export function nearestWall(x: number, y: number): WallSide {
  const distances: [WallSide, number][] = [
    ["top", y],
    ["bottom", CANVAS_H - y],
    ["left", x],
    ["right", CANVAS_W - x],
  ];
  distances.sort((a, b) => a[1] - b[1]);
  return distances[0][0];
}

// Clamp the position along the wall so the door doesn't hang off a corner,
// and pin the cross-axis coordinate exactly onto that wall's line.
function clampToWall(side: WallSide, x: number, y: number) {
  const half = DOOR_WIDTH / 2;
  if (side === "top") return { x: Math.min(Math.max(x, half), CANVAS_W - half), y: 0 };
  if (side === "bottom") return { x: Math.min(Math.max(x, half), CANVAS_W - half), y: CANVAS_H };
  if (side === "left") return { x: 0, y: Math.min(Math.max(y, half), CANVAS_H - half) };
  return { x: CANVAS_W, y: Math.min(Math.max(y, half), CANVAS_H - half) };
}

// A single wall-mounted entry point per layout, so staff can orient the
// floor plan at a glance ("entrance is on the south wall"). Not a Table row
// — no capacity, no status, never appears in the allocator. Drag it anywhere
// near an edge and it snaps flush to that wall (top/bottom/left/right).
export function DoorMarker({
  x,
  y,
  editable,
  scale,
  canvasRef,
  onMove,
  onMoveCommit,
}: {
  x: number;
  y: number;
  editable: boolean;
  scale: number;
  canvasRef: React.RefObject<HTMLDivElement | null>;
  onMove?: (x: number, y: number) => void;
  onMoveCommit?: () => void;
}) {
  const dragState = useRef<boolean>(false);
  const side = nearestWall(x, y);

  function toCanvasCoords(e: React.PointerEvent) {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale };
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!editable) return;
    e.stopPropagation();
    dragState.current = true;
    (e.target as Element).setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!dragState.current || !onMove) return;
    const c = toCanvasCoords(e);
    const nearSide = nearestWall(c.x, c.y);
    const snapped = clampToWall(nearSide, c.x, c.y);
    onMove(snapped.x, snapped.y);
  }

  function onPointerUp() {
    if (dragState.current) {
      dragState.current = false;
      onMoveCommit?.();
    }
  }

  const horizontal = side === "top" || side === "bottom";
  const boxW = horizontal ? DOOR_WIDTH : DOOR_DEPTH;
  const boxH = horizontal ? DOOR_DEPTH : DOOR_WIDTH;

  // Anchor + inward direction per wall, all in plain (non-rotated) box coords.
  let left: number, top: number;
  if (side === "top") {
    left = x - DOOR_WIDTH / 2;
    top = 0;
  } else if (side === "bottom") {
    left = x - DOOR_WIDTH / 2;
    top = CANVAS_H - DOOR_DEPTH;
  } else if (side === "left") {
    left = 0;
    top = y - DOOR_WIDTH / 2;
  } else {
    left = CANVAS_W - DOOR_DEPTH;
    top = y - DOOR_WIDTH / 2;
  }

  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onClick={(e) => e.stopPropagation()}
      title="Entry door — drag to any wall"
      style={{
        position: "absolute",
        left,
        top,
        width: boxW,
        height: boxH,
        cursor: editable ? "grab" : "default",
        userSelect: "none",
        pointerEvents: editable ? "auto" : "none",
      }}
    >
      <svg width={boxW} height={boxH} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
        {/* wall gap: erases the wall line under the door */}
        {side === "top" && <rect x={0} y={-3} width={DOOR_WIDTH} height={6} fill="var(--color-surface)" />}
        {side === "bottom" && <rect x={0} y={DOOR_DEPTH - 3} width={DOOR_WIDTH} height={6} fill="var(--color-surface)" />}
        {side === "left" && <rect x={-3} y={0} width={6} height={DOOR_WIDTH} fill="var(--color-surface)" />}
        {side === "right" && <rect x={DOOR_DEPTH - 3} y={0} width={6} height={DOOR_WIDTH} fill="var(--color-surface)" />}

        {/* door leaf + swing arc, oriented per wall */}
        {side === "top" && (
          <>
            <line x1={6} y1={0} x2={6} y2={DOOR_DEPTH - 6} stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round" />
            <path d={`M 6 0 A ${DOOR_DEPTH - 6} ${DOOR_DEPTH - 6} 0 0 1 ${DOOR_WIDTH - 6} 0`} stroke="var(--color-brand)" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.55" />
            <line x1={0} y1={0} x2={0} y2={8} stroke="var(--color-brand)" strokeWidth="5" />
            <line x1={DOOR_WIDTH} y1={0} x2={DOOR_WIDTH} y2={8} stroke="var(--color-brand)" strokeWidth="5" />
          </>
        )}
        {side === "bottom" && (
          <>
            <line x1={6} y1={DOOR_DEPTH} x2={6} y2={6} stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round" />
            <path d={`M 6 ${DOOR_DEPTH} A ${DOOR_DEPTH - 6} ${DOOR_DEPTH - 6} 0 0 0 ${DOOR_WIDTH - 6} ${DOOR_DEPTH}`} stroke="var(--color-brand)" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.55" />
            <line x1={0} y1={DOOR_DEPTH} x2={0} y2={DOOR_DEPTH - 8} stroke="var(--color-brand)" strokeWidth="5" />
            <line x1={DOOR_WIDTH} y1={DOOR_DEPTH} x2={DOOR_WIDTH} y2={DOOR_DEPTH - 8} stroke="var(--color-brand)" strokeWidth="5" />
          </>
        )}
        {side === "left" && (
          <>
            <line x1={0} y1={6} x2={DOOR_DEPTH - 6} y2={6} stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round" />
            <path d={`M 0 6 A ${DOOR_DEPTH - 6} ${DOOR_DEPTH - 6} 0 0 0 0 ${DOOR_WIDTH - 6}`} stroke="var(--color-brand)" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.55" />
            <line x1={0} y1={0} x2={8} y2={0} stroke="var(--color-brand)" strokeWidth="5" />
            <line x1={0} y1={DOOR_WIDTH} x2={8} y2={DOOR_WIDTH} stroke="var(--color-brand)" strokeWidth="5" />
          </>
        )}
        {side === "right" && (
          <>
            <line x1={DOOR_DEPTH} y1={6} x2={6} y2={6} stroke="var(--color-brand)" strokeWidth="4" strokeLinecap="round" />
            <path d={`M ${DOOR_DEPTH} 6 A ${DOOR_DEPTH - 6} ${DOOR_DEPTH - 6} 0 0 1 ${DOOR_DEPTH} ${DOOR_WIDTH - 6}`} stroke="var(--color-brand)" strokeWidth="2" strokeDasharray="5 4" fill="none" opacity="0.55" />
            <line x1={DOOR_DEPTH} y1={0} x2={DOOR_DEPTH - 8} y2={0} stroke="var(--color-brand)" strokeWidth="5" />
            <line x1={DOOR_DEPTH} y1={DOOR_WIDTH} x2={DOOR_DEPTH - 8} y2={DOOR_WIDTH} stroke="var(--color-brand)" strokeWidth="5" />
          </>
        )}
      </svg>

      <span
        style={{
          position: "absolute",
          ...(horizontal
            ? { left: "50%", top: side === "top" ? DOOR_DEPTH + 2 : -16, transform: "translateX(-50%)" }
            : { top: "50%", left: side === "left" ? DOOR_DEPTH + 4 : -34, transform: "translateY(-50%)" }),
          whiteSpace: "nowrap",
        }}
        className="text-xs font-semibold text-brand tracking-wide"
      >
        ENTRY
      </span>
    </div>
  );
}
