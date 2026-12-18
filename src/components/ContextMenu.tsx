"use client";
import { useEffect, useRef } from "react";

export type MenuAction =
  | "reply"
  | "copy"
  | "forward"
  | "pin"
  | "unpin"
  | "edit"
  | "select"
  | "delete"
  | "info"
  | "archive"
  | "unarchive";

export type MenuItem = {
  key: MenuAction;
  label: string;
  danger?: boolean;
  icon?: React.ReactNode;
};

type Props = {
  x: number;
  y: number;
  items: MenuItem[];
  onPick: (k: MenuAction) => void;
  onClose: () => void;
};

export default function ContextMenu({ x, y, items, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Clamp posisi biar nggak keluar viewport
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const left = Math.min(x, vw - 200);
  const top = Math.min(y, vh - items.length * 36 - 10);

  return (
    <>
      <div className="fixed inset-0 z-40" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div
        ref={ref}
        className="fixed z-50 bg-white rounded-lg shadow-xl border py-1 w-44"
        style={{ left, top }}
      >
        {items.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={() => {
              onPick(it.key);
              onClose();
            }}
            className={`w-full flex items-center gap-2 px-3 py-2 text-sm text-left hover:bg-slate-100 ${
              it.danger ? "text-red-600" : "text-slate-700"
            }`}
          >
            {it.icon}
            <span>{it.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
