"use client";
import { useLayoutEffect, type RefObject } from "react";

// Tinggi textarea mengikuti isinya, supaya baris baru tidak menutupi baris di
// atasnya. Batas atasnya dari CSS (max-h-*); lewat dari itu baru scroll.
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string): void {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "";
    // Kosong → tinggi bawaan, jangan ikut placeholder yang panjang.
    if (value) el.style.height = `${el.scrollHeight}px`;
  }, [ref, value]);
}
