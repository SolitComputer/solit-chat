"use client";
import { useRef, useState } from "react";
import {
  NOTIF_SOUNDS,
  getNotifSound,
  setNotifSound,
  playNotifSound,
  type NotifSoundId,
} from "@/lib/notifSound";

export default function NotifSoundModal({ onClose }: { onClose: () => void }) {
  const [sel, setSel] = useState<NotifSoundId>(getNotifSound());
  const ctxRef = useRef<AudioContext | null>(null);

  function preview(id: NotifSoundId) {
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      if (!ctxRef.current) ctxRef.current = new AC();
      const ctx = ctxRef.current;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      playNotifSound(ctx, id);
    } catch {
      /* noop */
    }
  }

  function choose(id: NotifSoundId) {
    setSel(id);
    setNotifSound(id);
    preview(id);
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-sm overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Nada Notifikasi</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>
        <div className="py-1 max-h-[70vh] overflow-y-auto">
          {NOTIF_SOUNDS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => choose(s.id)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
            >
              <span
                className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                  sel === s.id ? "border-[#0e7490]" : "border-slate-300"
                }`}
              >
                {sel === s.id && <span className="w-2.5 h-2.5 rounded-full bg-[#0e7490]" />}
              </span>
              <span className="flex-1 text-sm text-slate-800">{s.label}</span>
              {s.id !== "none" && (
                <span className="text-xs text-[#0e7490] font-medium">Putar</span>
              )}
            </button>
          ))}
        </div>
        <div className="px-4 py-3 border-t text-right">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm rounded-md bg-[#0e7490] text-white"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}