"use client";

// Visual grid guide drawn under the tables in edit mode — a pure CSS
// background-image tiled at the layout's gridSize, no DOM cost per cell.
export function GridOverlay({ gridSize, width, height }: { gridSize: number; width: number; height: number }) {
  return (
    <div
      aria-hidden
      style={{
        position: "absolute",
        inset: 0,
        width,
        height,
        pointerEvents: "none",
        backgroundImage:
          "linear-gradient(to right, var(--color-border) 1px, transparent 1px), " +
          "linear-gradient(to bottom, var(--color-border) 1px, transparent 1px)",
        backgroundSize: `${gridSize}px ${gridSize}px`,
        opacity: 0.55,
      }}
    />
  );
}
