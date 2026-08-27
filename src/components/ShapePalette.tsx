"use client";

// Drag-and-drop source for new tables in edit mode. Each preset carries its
// shape/zone/default size as a dataTransfer payload; FloorCanvas reads it on
// drop and creates the table at the drop position. Presets are visual
// starting points only — every field stays editable afterward in
// TableSettingsPanel (shape, zone, capacity, size all included).
export type ShapePreset = {
  id: string;
  label: string;
  shape: "rect" | "round";
  zone: string;
  width: number;
  height: number;
  maxCap: number;
};

const PRESETS: ShapePreset[] = [
  { id: "table", label: "Table", shape: "rect", zone: "Main", width: 80, height: 80, maxCap: 4 },
  { id: "patio", label: "Patio", shape: "rect", zone: "Patio", width: 80, height: 80, maxCap: 4 },
  { id: "round", label: "Round", shape: "round", zone: "Main", width: 80, height: 80, maxCap: 4 },
];

export const SHAPE_DND_MIME = "application/x-shape-preset";

function PresetIcon({ shape }: { shape: "rect" | "round" }) {
  return (
    <div
      style={{
        width: 28,
        height: 28,
        borderRadius: shape === "round" ? "50%" : 6,
        background: "var(--status-free-fill)",
        border: "2px solid var(--status-free-border)",
      }}
    />
  );
}

export function ShapePalette() {
  return (
    <div className="p-4 border-b border-border">
      <h3 className="font-display font-semibold text-sm text-ink mb-1">Add table</h3>
      <p className="text-xs text-ink-faint mb-3">Drag onto the floor to place.</p>
      <div className="grid grid-cols-3 gap-2">
        {PRESETS.map((p) => (
          <div
            key={p.id}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.setData(SHAPE_DND_MIME, JSON.stringify(p));
              e.dataTransfer.effectAllowed = "copy";
            }}
            className="flex flex-col items-center gap-1.5 py-3 rounded-xl border border-border bg-surface-sunken cursor-grab active:cursor-grabbing hover:border-border-strong transition-colors"
            title={`Drag to add a ${p.label.toLowerCase()} table`}
          >
            <PresetIcon shape={p.shape} />
            <span className="text-xs font-medium text-ink-muted">{p.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
