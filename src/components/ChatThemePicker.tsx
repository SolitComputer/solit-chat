"use client";
// BATCH 3 #4 — Modal pilih tema obrolan (wallpaper).
// Props: scope (dm:<uid> / group:<gid> / null untuk cuma edit global).
// Pilih preset → preview langsung di thumbnail; "Simpan" / "Terapkan ke semua".
import { useEffect, useMemo, useState } from "react";
import {
  PRESETS,
  getThemeId,
  setTheme,
  getPreset,
  presetToStyle,
} from "@/lib/chatTheme";

type Props = {
  scope: string | null;
  onClose: () => void;
};

export default function ChatThemePicker({ scope, onClose }: Props) {
  const currentId = useMemo(() => getThemeId(scope), [scope]);
  const [selected, setSelected] = useState<string>(currentId);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      onClose();
      ev.detail.handled.v = true;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("app:back", onBack as EventListener);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("app:back", onBack as EventListener);
    };
  }, [onClose]);

  const selectedPreset = getPreset(selected);

  function apply(alsoGlobal: boolean) {
    setTheme(scope, selected, { alsoGlobal });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-[55] bg-black/40 flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white w-full md:max-w-lg rounded-t-2xl md:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
          <div className="text-[15px] font-semibold text-slate-900">Tema Obrolan</div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center"
            aria-label="Tutup"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Preview bubble */}
        <div
          className="px-4 py-6 border-b border-slate-100"
          style={presetToStyle(selectedPreset)}
        >
          <div className="max-w-[80%] bg-white rounded-xl shadow-sm px-3 py-2 text-[14px] text-slate-700">
            Pratinjau pesan masuk
          </div>
          <div className="mt-2 ml-auto max-w-[80%] rounded-xl px-3 py-2 text-[14px] bg-[#dcf8c6] text-slate-800 shadow-sm">
            Pratinjau pesan keluar
          </div>
        </div>

        {/* Grid preset */}
        <div className="flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-4 gap-3">
            {PRESETS.map((p) => {
              const active = p.id === selected;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelected(p.id)}
                  className={`flex flex-col items-center gap-1.5 group`}
                >
                  <span
                    className={`w-full aspect-square rounded-xl ring-2 transition ${
                      active
                        ? "ring-[color:var(--brand-600)]"
                        : "ring-transparent group-hover:ring-slate-200"
                    }`}
                    style={presetToStyle(p)}
                  />
                  <span className="text-[11px] text-slate-600 truncate w-full text-center">
                    {p.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="px-4 py-3 border-t border-slate-100 flex flex-col gap-2">
          {scope && (
            <button
              type="button"
              onClick={() => apply(false)}
              className="w-full py-2.5 rounded-lg bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white text-[14px] font-semibold"
            >
              Simpan untuk chat ini
            </button>
          )}
          <button
            type="button"
            onClick={() => apply(true)}
            className={`w-full py-2.5 rounded-lg text-[14px] font-semibold ${
              scope
                ? "bg-white border border-[color:var(--border-default)] text-slate-700 hover:bg-slate-50"
                : "bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white"
            }`}
          >
            {scope ? "Terapkan ke semua chat" : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
