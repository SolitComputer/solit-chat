"use client";
import { useEffect, useState } from "react";

// Deteksi device touch (HP/tablet). Pakai (pointer: coarse) — paling akurat
// buat bedain mouse vs jari.
export function useIsTouch(): boolean {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(pointer: coarse)");
    const update = () => setTouch(mq.matches);
    update();
    try {
      mq.addEventListener("change", update);
      return () => mq.removeEventListener("change", update);
    } catch {
      // Safari lama
      mq.addListener(update);
      return () => mq.removeListener(update);
    }
  }, []);
  return touch;
}

export function isTouchDeviceNow(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.matchMedia("(pointer: coarse)").matches;
  } catch {
    return false;
  }
}
