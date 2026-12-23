"use client";
import { useEffect, useState } from "react";

type Theme = "light" | "dark" | "system";

function systemDark(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false;
}

// Terapkan tema ke <html>: tambah/hapus class "dark".
function applyTheme(t: Theme) {
  const dark = t === "dark" || (t === "system" && systemDark());
  document.documentElement.classList.toggle("dark", dark);
}

/**
 * Baris menu "Tema" — tap buat muter: Terang → Gelap → Ikuti Sistem.
 * Pilihan disimpan di localStorage ("app-theme"); diterapkan juga lewat
 * boot script di layout.tsx biar nggak kedip pas pertama load.
 * Dipakai di dropdown ⋮ (mobile & desktop).
 */
export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window === "undefined") return "system";
    const s = localStorage.getItem("app-theme") as Theme | null;
    return s === "light" || s === "dark" || s === "system" ? s : "system";
  });

  useEffect(() => {
    applyTheme(theme);
    // Kalau mode "system", ikut berubah pas setting tema HP berubah.
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onSys = () => {
      const cur = (localStorage.getItem("app-theme") as Theme | null) ?? "system";
      if (cur === "system") applyTheme("system");
    };
    mq.addEventListener("change", onSys);
    return () => mq.removeEventListener("change", onSys);
  }, [theme]);

  function cycle() {
    const order: Theme[] = ["light", "dark", "system"];
    const next = order[(order.indexOf(theme) + 1) % order.length];
    setTheme(next);
    try {
      localStorage.setItem("app-theme", next);
    } catch {
      /* localStorage mati — abaikan, tetap apply di sesi ini */
    }
    applyTheme(next);
  }

  const label = theme === "light" ? "Terang" : theme === "dark" ? "Gelap" : "Ikuti Sistem";

  return (
    <button
      type="button"
      onClick={cycle}
      className="w-full flex items-center justify-between gap-2 px-3 py-2 text-sm hover:bg-slate-50 text-slate-700 transition-colors"
      aria-label="Ganti tema"
      title="Ganti tema"
    >
      <span className="flex items-center gap-2">
        {theme === "light" ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
        ) : theme === "dark" ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="2" y="4" width="20" height="14" rx="2" />
            <path d="M8 20h8M12 18v2" />
          </svg>
        )}
        Tema
      </span>
      <span className="text-xs font-semibold text-[color:var(--brand-600)]">{label}</span>
    </button>
  );
}