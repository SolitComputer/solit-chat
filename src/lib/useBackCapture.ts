"use client";
import { useEffect, useRef } from "react";

// Overlay paling atas (foto layar penuh, crop foto) yang harus menang dari
// handler back/Esc lain (room, panel info, popup). Listener dipasang di fase
// CAPTURE + stopImmediatePropagation → handler di bawahnya nggak ikut jalan,
// jadi tombol back cuma nutup overlay ini saja.
export function useBackCapture(active: boolean, onBack: () => void, opts: { escape?: boolean } = {}) {
  const cb = useRef(onBack);
  cb.current = onBack;
  const escape = opts.escape ?? true;

  useEffect(() => {
    if (!active) return;
    function handleBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (ev.detail?.handled) ev.detail.handled.v = true;
      e.stopImmediatePropagation();
      cb.current();
    }
    function handleKey(e: KeyboardEvent) {
      if (!escape || e.key !== "Escape") return;
      e.preventDefault();
      e.stopImmediatePropagation();
      cb.current();
    }
    window.addEventListener("app:back", handleBack, true);
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("app:back", handleBack, true);
      window.removeEventListener("keydown", handleKey, true);
    };
  }, [active, escape]);
}
