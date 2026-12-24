"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { EmojiClickData } from "emoji-picker-react";

// Dynamic import: emoji-picker-react ~150KB + butuh DOM API (window.document) →
// skip SSR biar initial bundle ringan + avoid hydration mismatch.
// loading={null} supaya ga render placeholder flicker saat chunk lagi fetch.
const Picker = dynamic(() => import("emoji-picker-react"), {
  ssr: false,
  loading: () => null,
});

type Props = {
  // Posisi context menu waktu "+" diklik — picker muncul di lokasi yang sama
  // biar interaksi feel smooth (ga jump ke tengah layar).
  x: number;
  y: number;
  onPick: (emoji: string) => void;
  onClose: () => void;
};

// Ukuran picker (ikut default emoji-picker-react biar grid rapih).
const PICKER_W = 350;
const PICKER_H = 420;

export default function EmojiPickerModal({ x, y, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  // Dark mode detection — ikut global class `html.dark` yang dipake app.
  // Deteksi sekali saat mount; kalo user ganti tema sambil picker kebuka,
  // kasus edge → tutup aja biar user re-open dgn tema baru.
  const [isDark, setIsDark] = useState(false);
  useEffect(() => {
    if (typeof document !== "undefined") {
      setIsDark(document.documentElement.classList.contains("dark"));
    }
  }, []);

  // Close on Escape — konsisten sama ContextMenu dan modal lain.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Smart positioning — clamp ke viewport biar picker ga ke-cut di pinggir layar.
  // Pakai useMemo supaya ga re-compute tiap render (nilai stabil based on x/y props).
  const pos = useMemo(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
    const vh = typeof window !== "undefined" ? window.innerHeight : 768;
    return {
      left: Math.max(8, Math.min(x, vw - PICKER_W - 8)),
      top: Math.max(8, Math.min(y, vh - PICKER_H - 8)),
    };
  }, [x, y]);

  function handleEmojiClick(data: EmojiClickData) {
    onPick(data.emoji);
    onClose();
  }

  return (
    <>
      {/* Backdrop — click-outside to close. z-[70] di atas ContextMenu (z-50)
          biar picker nggak ketutup backdrop context menu yg stale. */}
      <div
        className="fixed inset-0 z-[70]"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={ref}
        className="fixed z-[71] rounded-xl overflow-hidden shadow-[var(--sh-lg)] ring-1 ring-black/10 dark:ring-white/10 animate-fade-in-up"
        style={{ left: pos.left, top: pos.top }}
      >
        <Picker
          onEmojiClick={handleEmojiClick}
          width={PICKER_W}
          height={PICKER_H}
          searchPlaceHolder="Cari reaksi..."
          // Theme enum di library-nya pakai "light" | "dark" | "auto"; kita ikut
          // state `isDark` biar sinkron sama globals.css dark mode app.
          theme={isDark ? ("dark" as never) : ("light" as never)}
          // Matikan preview panel bawah — WA Web pun ga pake preview.
          previewConfig={{ showPreview: false }}
          // Skin tone picker tetap on (default) — user bisa pilih warna hands/person.
          skinTonesDisabled={false}
          // Lazy load gambar emoji → render grid instan, images stream behind.
          lazyLoadEmojis
        />
      </div>
    </>
  );
}