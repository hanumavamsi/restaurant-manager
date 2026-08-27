"use client";

import { useEffect, useRef } from "react";

export type MenuItem = { label: string; onClick: () => void; danger?: boolean };

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: {
  x: number;
  y: number;
  items: MenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [onClose]);

  return (
    <div
      ref={ref}
      style={{ position: "fixed", left: x, top: y, zIndex: 100 }}
      className="bg-surface shadow-xl rounded-xl border border-border py-1.5 min-w-44 animate-fade-in"
    >
      {items.map((item) => (
        <button
          key={item.label}
          onClick={() => {
            item.onClick();
            onClose();
          }}
          className={`block w-full text-left px-3.5 py-2 text-sm hover:bg-surface-sunken ${
            item.danger ? "text-danger" : "text-ink"
          }`}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
