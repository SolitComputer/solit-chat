"use client";
// Foto di viewer yang bisa di-zoom (tanpa library):
// - Pinch 2 jari → zoom 1x–4x, titik di antara jari tetap di tempat.
// - Double-tap (HP) / double-click (desktop) → zoom in 2.5x di titik itu / balik 1x.
// - Saat ter-zoom: geser 1 jari (atau drag mouse) → pan, dibatasi tepi foto.
// Nggak bergantung zoom bawaan browser (viewport maximumScale=1 mematikannya,
// juga di APK WebView) — semua lewat CSS transform (GPU, ringan).
// touch-action: none → browser nggak ikut nge-zoom/scroll halaman.
// Parent (album) dikabari lewat onZoomChange supaya swipe antar foto dikunci saat ter-zoom.
import { useCallback, useEffect, useRef } from "react";

type Props = {
  src: string;
  alt?: string;
  // false → reset ke 1x (dipakai album untuk foto yang bukan aktif).
  active?: boolean;
  onZoomChange?: (zoomed: boolean) => void;
};

const MAX_SCALE = 4;
const MIN_PINCH = 0.85; // boleh ditekan sedikit di bawah 1x lalu memantul balik
const DOUBLE_TAP_SCALE = 2.5;
const DOUBLE_TAP_MS = 300;
const TAP_SLOP = 10; // px — lebih dari ini dianggap geser, bukan tap

type Pt = { x: number; y: number };

const dist = (a: Touch | React.Touch, b: Touch | React.Touch) =>
  Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const mid = (a: Touch | React.Touch, b: Touch | React.Touch): Pt => ({
  x: (a.clientX + b.clientX) / 2,
  y: (a.clientY + b.clientY) / 2,
});

export default function ZoomableImage({ src, alt, active = true, onZoomChange }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const view = useRef({ s: 1, x: 0, y: 0 });
  const zoomedRef = useRef(false);
  const onZoomRef = useRef(onZoomChange);
  onZoomRef.current = onZoomChange;
  // Chrome HP bisa ikut kirim "dblclick" setelah double-tap → abaikan biar nggak toggle 2x.
  const lastTouchRef = useRef(0);

  // State gesture (ref biar nggak re-render tiap frame).
  const g = useRef<{
    mode: "none" | "pan" | "pinch";
    d0: number;
    s0: number;
    m0: Pt;
    t0: Pt;
    p0: Pt;
    tapStart: Pt;
    tapTime: number;
    moved: boolean;
    multi: boolean;
    lastTap: number;
    lastTapPt: Pt;
  }>({
    mode: "none",
    d0: 1,
    s0: 1,
    m0: { x: 0, y: 0 },
    t0: { x: 0, y: 0 },
    p0: { x: 0, y: 0 },
    tapStart: { x: 0, y: 0 },
    tapTime: 0,
    moved: false,
    multi: false,
    lastTap: 0,
    lastTapPt: { x: 0, y: 0 },
  });

  const reduceMotion = () =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const center = (): Pt => {
    const r = boxRef.current?.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 };
  };

  // Batas geser: foto yang membesar nggak boleh lepas dari tepi layar.
  const clamp = (s: number, x: number, y: number): Pt => {
    const img = imgRef.current;
    const box = boxRef.current;
    if (!img || !box) return { x, y };
    const maxX = Math.max(0, (img.offsetWidth * s - box.clientWidth) / 2);
    const maxY = Math.max(0, (img.offsetHeight * s - box.clientHeight) / 2);
    return { x: Math.max(-maxX, Math.min(maxX, x)), y: Math.max(-maxY, Math.min(maxY, y)) };
  };

  const paint = useCallback((animate: boolean) => {
    const img = imgRef.current;
    if (!img) return;
    const { s, x, y } = view.current;
    img.style.transition = animate && !reduceMotion() ? "transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)" : "none";
    img.style.transform = s === 1 && x === 0 && y === 0 ? "" : `translate3d(${x}px, ${y}px, 0) scale(${s})`;
    const z = s > 1.01;
    if (z !== zoomedRef.current) {
      zoomedRef.current = z;
      onZoomRef.current?.(z);
    }
  }, []);

  const setView = (s: number, x: number, y: number, animate: boolean) => {
    view.current = { s, x, y };
    paint(animate);
  };

  // Zoom in di titik (cx, cy) atau balik ke 1x kalau sudah ter-zoom.
  const toggleAt = (cx: number, cy: number) => {
    if (view.current.s > 1.01) {
      setView(1, 0, 0, true);
      return;
    }
    const c = center();
    const s = DOUBLE_TAP_SCALE;
    const t = clamp(s, (cx - c.x) * (1 - s), (cy - c.y) * (1 - s));
    setView(s, t.x, t.y, true);
  };

  // Settle setelah gesture: di bawah 1x → balik 1x, di atas → rapikan ke batas.
  const settle = () => {
    const { s, x, y } = view.current;
    if (s <= 1) {
      setView(1, 0, 0, true);
      return;
    }
    const t = clamp(s, x, y);
    setView(s, t.x, t.y, t.x !== x || t.y !== y);
  };

  // Foto diganti / jadi nggak aktif (album) → reset zoom.
  useEffect(() => {
    if (active) return;
    view.current = { s: 1, x: 0, y: 0 };
    paint(false);
  }, [active, paint]);
  useEffect(() => {
    view.current = { s: 1, x: 0, y: 0 };
    paint(false);
  }, [src, paint]);

  function onTouchStart(e: React.TouchEvent) {
    lastTouchRef.current = Date.now();
    const st = g.current;
    if (e.touches.length >= 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      st.mode = "pinch";
      st.multi = true;
      st.d0 = Math.max(1, dist(a, b));
      st.s0 = view.current.s;
      st.m0 = mid(a, b);
      st.t0 = { x: view.current.x, y: view.current.y };
      return;
    }
    const t = e.touches[0];
    st.multi = false;
    st.moved = false;
    st.tapStart = { x: t.clientX, y: t.clientY };
    st.tapTime = Date.now();
    if (view.current.s > 1.01) {
      st.mode = "pan";
      st.p0 = { x: t.clientX, y: t.clientY };
      st.t0 = { x: view.current.x, y: view.current.y };
    } else {
      st.mode = "none"; // 1x → biarin parent (swipe album) yang pegang
    }
  }

  function onTouchMove(e: React.TouchEvent) {
    const st = g.current;
    const t = e.touches[0];
    if (t && Math.hypot(t.clientX - st.tapStart.x, t.clientY - st.tapStart.y) > TAP_SLOP) st.moved = true;
    if (st.mode === "pinch" && e.touches.length >= 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      const s = Math.max(MIN_PINCH, Math.min(MAX_SCALE, (st.s0 * dist(a, b)) / st.d0));
      const c = center();
      const m = mid(a, b);
      // Titik foto yang tadinya di bawah tengah jari tetap di bawah jari.
      const px = (st.m0.x - c.x - st.t0.x) / st.s0;
      const py = (st.m0.y - c.y - st.t0.y) / st.s0;
      setView(s, m.x - c.x - s * px, m.y - c.y - s * py, false);
      return;
    }
    if (st.mode === "pan" && t) {
      const { s } = view.current;
      const next = clamp(s, st.t0.x + (t.clientX - st.p0.x), st.t0.y + (t.clientY - st.p0.y));
      setView(s, next.x, next.y, false);
    }
  }

  function onTouchEnd(e: React.TouchEvent) {
    const st = g.current;
    if (st.mode === "pinch") {
      if (e.touches.length === 1 && view.current.s > 1.01) {
        // Satu jari diangkat → lanjut pan pakai jari yang tersisa.
        const t = e.touches[0];
        st.mode = "pan";
        st.p0 = { x: t.clientX, y: t.clientY };
        st.t0 = { x: view.current.x, y: view.current.y };
        return;
      }
      if (e.touches.length === 0) {
        st.mode = "none";
        settle();
      }
      return;
    }
    if (e.touches.length > 0) return;
    if (st.mode === "pan") settle();
    st.mode = "none";

    // Double-tap (cuma tap 1 jari yang nggak geser).
    const now = Date.now();
    if (!st.multi && !st.moved && now - st.tapTime < 250) {
      const p = st.tapStart;
      if (now - st.lastTap < DOUBLE_TAP_MS && Math.hypot(p.x - st.lastTapPt.x, p.y - st.lastTapPt.y) < 30) {
        st.lastTap = 0;
        toggleAt(p.x, p.y);
      } else {
        st.lastTap = now;
        st.lastTapPt = p;
      }
    }
  }

  // Desktop: drag mouse buat pan saat ter-zoom.
  function onMouseDown(e: React.MouseEvent) {
    if (e.button !== 0 || view.current.s <= 1.01) return;
    e.preventDefault();
    const p0 = { x: e.clientX, y: e.clientY };
    const t0 = { x: view.current.x, y: view.current.y };
    const move = (ev: MouseEvent) => {
      const { s } = view.current;
      const n = clamp(s, t0.x + (ev.clientX - p0.x), t0.y + (ev.clientY - p0.y));
      setView(s, n.x, n.y, false);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  return (
    <div
      ref={boxRef}
      className="w-full h-full flex items-center justify-center overflow-hidden"
      style={{ touchAction: "none" }}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={imgRef}
        src={src}
        alt={alt ?? ""}
        decoding="async"
        draggable={false}
        className="max-h-full max-w-full object-contain select-none"
        style={{ transformOrigin: "center center", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as React.CSSProperties}
        onClick={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (Date.now() - lastTouchRef.current < 1000) return; // sudah ditangani double-tap
          toggleAt(e.clientX, e.clientY);
        }}
        onMouseDown={onMouseDown}
      />
    </div>
  );
}
