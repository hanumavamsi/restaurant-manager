"use client";

import { STATUS_STYLE } from "@/lib/statusColors";
import type { ComboDTO, TableDTO } from "@/lib/types";

export function ComboTile({
  combo,
  memberTables,
  partyName,
  seatedAt,
  onContextMenu,
}: {
  combo: ComboDTO;
  memberTables: TableDTO[];
  partyName?: string | null;
  seatedAt?: string | null;
  onContextMenu?: (e: React.MouseEvent) => void;
}) {
  if (memberTables.length === 0) return null;

  const minX = Math.min(...memberTables.map((t) => t.x));
  const minY = Math.min(...memberTables.map((t) => t.y));
  const maxX = Math.max(...memberTables.map((t) => t.x + t.width));
  const maxY = Math.max(...memberTables.map((t) => t.y + t.height));

  // Combo members sit at LOCKED while the combo is active (§4.3), so table
  // status can't tell us "seated" — use whether an open Assignment was
  // passed in instead (the caller only passes partyName/seatedAt when the
  // combo has a live seated party).
  const isOccupied = Boolean(partyName);
  const s = STATUS_STYLE[isOccupied ? "OCCUPIED" : "HELD"];
  const elapsed = seatedAt ? Math.round((Date.now() - new Date(seatedAt).getTime()) / 60000) : null;

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        onContextMenu?.(e);
      }}
      style={{
        position: "absolute",
        left: minX - 6,
        top: minY - 6,
        width: maxX - minX + 12,
        height: maxY - minY + 12,
        border: `3px solid ${s.border}`,
        borderRadius: 12,
        background: `${s.fill}CC`,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 10,
        pointerEvents: "auto",
      }}
    >
      <span className="font-display font-semibold text-sm text-ink bg-surface/80 px-2 rounded">{combo.name}</span>
      <span className="text-xs text-ink-muted tabular-nums bg-surface/80 px-2 rounded mt-0.5">{combo.effectiveCap}</span>
      {isOccupied && partyName && (
        <span className="text-[11px] text-ink-muted tabular-nums bg-surface/80 px-2 rounded mt-0.5">
          {partyName}
          {elapsed !== null ? ` · ${elapsed}m` : ""}
        </span>
      )}
    </div>
  );
}
