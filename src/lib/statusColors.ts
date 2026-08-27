import type { TableStatus } from "./types";

// §7: colour = status, the whole information design of the screen.
// Keep everything else achromatic — status colour is the only saturated thing.
//
// Warm-hospitality palette (retuned from the spec's cool pastel defaults).
// Each border/fill pair clears WCAG 3:1 (UI-component contrast) against
// both its own fill and the warm canvas background — verified by hand
// since these are 4 isolated per-tile states (each always paired with a
// text label/icon), not an adjacent categorical set the dataviz CVD
// validator models.
export const STATUS_STYLE: Record<TableStatus, { fill: string; border: string; pulse?: boolean; dashed?: boolean }> = {
  FREE: { fill: "#EEF2EA", border: "#5C7A58" },
  HELD: { fill: "#FBF0D9", border: "#A56A12", pulse: true },
  OCCUPIED: { fill: "#F5E6E0", border: "#9A4A35" },
  LOCKED: { fill: "#EDEBE6", border: "#7D7669", dashed: true },
};
