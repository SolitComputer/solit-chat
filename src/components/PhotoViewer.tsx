"use client";
// Foto profil layar penuh ala WhatsApp (user / grup):
// - Bar atas: tombol kembali + nama (+ keterangan).
// - Foto bisa di-zoom: cubit 2 jari, ketuk 2x / klik 2x, geser saat ter-zoom.
// - Tutup: tombol kembali, Esc, atau back Android (cuma nutup viewer ini).
// Di-portal ke <body> supaya selalu full layar walau dibuka dari panel yang
// punya transform/animasi.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import ZoomableImage from "@/components/ZoomableImage";
import { useBackCapture } from "@/lib/useBackCapture";

type Props = {
  src: string;
  title: string;
  subtitle?: string | null;
  onClose: () => void;
};

export default function PhotoViewer({ src, title, subtitle, onClose }: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  useBackCapture(true, onClose);

  if (!mounted) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[80] bg-black flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`Foto ${title}`}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        className="flex items-center gap-2 px-2 py-2 text-white shrink-0 bg-black/60"
        style={{ paddingTop: "max(0.5rem, env(safe-area-inset-top))" }}
      >
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full hover:bg-white/10 active:bg-white/20 flex items-center justify-center shrink-0"
          aria-label="Kembali"
          title="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="min-w-0">
          <div className="text-[15px] font-semibold truncate">{title}</div>
          {subtitle && <div className="text-[12px] text-white/70 truncate">{subtitle}</div>}
        </div>
      </div>
      <div className="flex-1 min-h-0">
        <ZoomableImage src={src} alt={title} />
      </div>
    </div>,
    document.body
  );
}
