"use client";
import { useEffect, useState } from "react";

// BATCH 1: Ukuran teks — "Kecil / Sedang / Besar" (ala WhatsApp).
// Simpan di localStorage `app-font-size` ("small"|"medium"|"large").
// Terapkan global via attribute `data-font-size` di <html>, yang di-CSS-kan
// jadi `zoom: ...` pada body (lihat globals.css).

type Size = "small" | "medium" | "large";
const KEY = "app-font-size";

function readSize(): Size {
  if (typeof window === "undefined") return "medium";
  const v = window.localStorage.getItem(KEY);
  if (v === "small" || v === "medium" || v === "large") return v;
  return "medium";
}

function applySize(s: Size) {
  try {
    window.localStorage.setItem(KEY, s);
    document.documentElement.setAttribute("data-font-size", s);
  } catch {
    /* localStorage bisa kecewek di private mode / WebView tertentu */
  }
}

export default function FontSizeSetting() {
  const [size, setSize] = useState<Size>("medium");
  useEffect(() => {
    setSize(readSize());
  }, []);

  const options: { key: Size; label: string; sample: string }[] = [
    { key: "small",  label: "Kecil",  sample: "A" },
    { key: "medium", label: "Sedang", sample: "A" },
    { key: "large",  label: "Besar",  sample: "A" },
  ];

  function pick(s: Size) {
    setSize(s);
    applySize(s);
  }

  return (
    <div className="bg-white rounded-2xl ring-1 ring-black/[0.04] shadow-[var(--sh-xs)] overflow-hidden">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className="w-10 h-10 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-600)] flex items-center justify-center shrink-0">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="4 7 4 4 20 4 20 7" />
            <line x1="9" y1="20" x2="15" y2="20" />
            <line x1="12" y1="4" x2="12" y2="20" />
          </svg>
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-slate-500">Ukuran teks</div>
          <div className="text-[15px] font-semibold text-slate-900">
            {size === "small" ? "Kecil" : size === "large" ? "Besar" : "Sedang"}
          </div>
        </div>
      </div>
      <div className="px-4 pb-3.5 flex items-stretch gap-2">
        {options.map((o) => {
          const active = size === o.key;
          return (
            <button
              key={o.key}
              type="button"
              onClick={() => pick(o.key)}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 py-2.5 rounded-xl border transition active:scale-95 ${
                active
                  ? "bg-[color:var(--brand-600)] text-white border-[color:var(--brand-600)] shadow-[var(--sh-xs)]"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
              aria-pressed={active}
            >
              <span
                style={{ fontSize: o.key === "small" ? 14 : o.key === "medium" ? 17 : 21 }}
                className="font-semibold leading-none"
              >
                {o.sample}
              </span>
              <span className="text-[11px] font-medium leading-none mt-1">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
