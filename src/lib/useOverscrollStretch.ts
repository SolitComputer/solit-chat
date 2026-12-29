"use client";
import { useEffect, type RefObject } from "react";

// Efek "mentok" (overscroll) ala Android 12+/WhatsApp waktu daftar pesan ditarik
// ke bawah padahal sudah di paling atas: konten ikut tertarik sedikit (rubber-band)
// lalu memantul balik saat jari dilepas.
//
// Kenapa aman:
// - Listener PASIF & nggak pernah preventDefault → scroll native tetap mulus.
// - Yang diubah cuma `transform` elemen konten (GPU) → nggak memicu layout/reflow.
// - scrollTop nggak disentuh sama sekali → pagination "muat pesan lama" (yang
//   dipicu dari onScroll) dan restore posisi setelah prepend tetap jalan normal.
// - Scroller-nya wajib pakai `overscroll-behavior-y: none` (class Tailwind
//   `overscroll-y-none`) supaya tarikan nggak bocor ke halaman → nggak memicu
//   pull-to-refresh browser & nggak dobel sama efek bawaan.
// - prefers-reduced-motion: reduce → efek dimatikan.
const MAX_PULL = 72; // px, batas tarikan visual
const SOFTNESS = 220; // makin besar makin "berat" tarikannya

export function useOverscrollStretch(
  scrollerRef: RefObject<HTMLElement | null>,
  contentRef: RefObject<HTMLElement | null>,
  enabled = true
) {
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const reduceMq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    let tracking = false; // gesture 1 jari yang lagi diikuti
    let axis: "x" | "y" | null = null;
    let startX = 0;
    let startY = 0;
    let baseY: number | null = null; // posisi jari saat konten mulai "mentok"
    let pull = 0;
    let raf = 0;

    const content = () => contentRef.current;

    const paint = (px: number) => {
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        raf = 0;
        const el = content();
        if (!el) return;
        el.style.transform = px > 0 ? `translate3d(0, ${px.toFixed(1)}px, 0)` : "";
      });
    };

    const release = () => {
      tracking = false;
      axis = null;
      baseY = null;
      if (pull <= 0) return;
      pull = 0;
      const el = content();
      if (el) el.style.transition = "transform 320ms cubic-bezier(0.22, 1, 0.36, 1)";
      paint(0);
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || reduceMq?.matches) {
        release();
        return;
      }
      tracking = true;
      axis = null;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseY = scroller.scrollTop <= 0 ? startY : null;
      const el = content();
      if (el) el.style.transition = "none";
    };

    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      if (e.touches.length !== 1) {
        release();
        return;
      }
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      if (axis === null) {
        const dx = Math.abs(x - startX);
        const dy = Math.abs(y - startY);
        if (dx < 6 && dy < 6) return;
        axis = dy > dx ? "y" : "x";
      }
      if (axis !== "y") return; // geser horizontal (swipe-reply) → bukan urusan efek ini
      if (scroller.scrollTop > 0) {
        // Masih bisa scroll normal → nggak ada efek.
        baseY = null;
        if (pull > 0) {
          pull = 0;
          paint(0);
        }
        return;
      }
      if (baseY === null) {
        baseY = y; // baru sampai atas di tengah gesture → mulai hitung dari sini
        return;
      }
      const d = y - baseY;
      if (d <= 0) {
        baseY = y;
        if (pull > 0) {
          pull = 0;
          paint(0);
        }
        return;
      }
      pull = MAX_PULL * (1 - Math.exp(-d / SOFTNESS));
      paint(pull);
    };

    scroller.addEventListener("touchstart", onStart, { passive: true });
    scroller.addEventListener("touchmove", onMove, { passive: true });
    scroller.addEventListener("touchend", release, { passive: true });
    scroller.addEventListener("touchcancel", release, { passive: true });
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      scroller.removeEventListener("touchmove", onMove);
      scroller.removeEventListener("touchend", release);
      scroller.removeEventListener("touchcancel", release);
      if (raf) cancelAnimationFrame(raf);
      const el = content();
      if (el) {
        el.style.transform = "";
        el.style.transition = "";
      }
    };
  }, [scrollerRef, contentRef, enabled]);
}
