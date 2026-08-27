"use client";

import { STATUS_STYLE } from "@/lib/statusColors";
import type { TableDTO } from "@/lib/types";

function elapsedMinutes(seatedAt: string | null): number | null {
  if (!seatedAt) return null;
  return Math.round((Date.now() - new Date(seatedAt).getTime()) / 60000);
}

export function TableTile({
  table,
  partyName,
  seatedAt,
  medianDwell,
  selected,
  editMode,
  onTap,
  onSelect,
  onContextMenu,
  style,
}: {
  table: TableDTO;
  partyName?: string | null;
  seatedAt?: string | null;
  medianDwell?: number;
  selected?: boolean;
  editMode: boolean;
  onTap?: () => void;
  onSelect?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
  style?: React.CSSProperties;
}) {
  const s = STATUS_STYLE[table.status];
  const elapsed = elapsedMinutes(seatedAt ?? null);
  const isAmber = elapsed !== null && medianDwell !== undefined && elapsed > medianDwell;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => {
        if (editMode) {
          onSelect?.();
        } else if (table.status !== "LOCKED") {
          onTap?.();
        } else {
          onSelect?.();
        }
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(e);
      }}
      title={
        table.status === "LOCKED"
          ? "Part of an active combo. Break down the combo to use separately."
          : undefined
      }
      style={{
        position: "absolute",
        left: table.x,
        top: table.y,
        width: table.width,
        height: table.height,
        transform: `rotate(${table.rotation}deg)`,
        transformOrigin: "center center",
        borderRadius: table.shape === "round" ? "50%" : 10,
        background: s.fill,
        border: `${s.dashed ? "2px dashed" : "2px solid"} ${s.border}`,
        boxShadow: selected ? "0 0 0 3px var(--color-brand)" : "0 1px 2px rgba(43, 38, 34, 0.06)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        cursor: editMode ? "grab" : table.status === "LOCKED" ? "not-allowed" : "pointer",
        userSelect: "none",
        transition: "box-shadow 0.12s ease",
        ...style,
      }}
      className={s.pulse ? "animate-pulse-slow" : undefined}
    >
      <span className="font-display font-semibold text-sm text-ink">{table.code}</span>
      <span className="text-xs text-ink-muted tabular-nums">{table.maxCap}</span>
      {table.status === "OCCUPIED" && partyName && (
        <span
          className={`text-[11px] mt-0.5 tabular-nums ${isAmber ? "font-semibold" : "text-ink-muted"}`}
          style={isAmber ? { color: "var(--status-held-border)" } : undefined}
        >
          {partyName}
          {elapsed !== null ? ` · ${elapsed}m` : ""}
        </span>
      )}
      {table.status === "LOCKED" && <span className="text-[10px] text-ink-faint mt-0.5">🔗 locked</span>}
    </div>
  );
}
