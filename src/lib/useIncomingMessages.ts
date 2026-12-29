"use client";
// Pesan masuk di chat yang SEDANG dibuka (DM & grup):
// - suara kecil penanda (sekali per rombongan, tidak beruntun), dan
// - badge jumlah pesan baru di tombol scroll-ke-bawah saat user tidak di paling bawah.
// Pemanggil (DmRoom/GroupRoom) cuma memanggil announce() untuk refetch yang dipicu
// sinyal "pesan baru" (realtime "new" / push), SETELAH load awal selesai. Load awal,
// pagination, Refresh & refetch lain (read/edit/reaction) tidak pernah memanggilnya.
import { useCallback, useRef, useState } from "react";
import { getInChatSound, playInChatWeb } from "./notifSound";
import { isNativeApp, nativeToneAvailable, playNativeTone } from "./nativeNotif";
import { isMutedNow } from "./useConvMute";

type Msg = { id: string; sender_id: string; created_at: string };

/** Pesan orang lain yang BARU (lebih baru dari pesan terbaru sebelumnya). */
export function findIncoming<M extends Msg>(prev: M[], next: M[], me: string | null): M[] {
  if (!me) return [];
  const prevIds = new Set(prev.map((m) => m.id));
  let newest = "";
  for (const m of prev) {
    if (!m.id.startsWith("optimistic-") && m.created_at > newest) newest = m.created_at;
  }
  return next.filter(
    (m) =>
      !prevIds.has(m.id) &&
      !m.id.startsWith("optimistic-") &&
      m.sender_id !== me &&
      m.created_at > newest
  );
}

let webCtx: AudioContext | null = null;

function playInChatSound() {
  if (!getInChatSound()) return;
  if (isNativeApp()) {
    // APK baru: jalur suara notifikasi (volume pilihan user, senyap/Jangan Ganggu dihormati).
    // APK lama tidak punya jalur itu → diam (jangan bunyi saat HP senyap).
    if (nativeToneAvailable()) void playNativeTone("chatin");
    return;
  }
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    if (!webCtx) webCtx = new AC();
    if (webCtx.state === "suspended") webCtx.resume().catch(() => {});
    playInChatWeb(webCtx);
  } catch {
    /* noop */
  }
}

/** mutedUntil = status "Bisukan notifikasi" chat ini → suara ikut diam, badge tetap jalan. */
export function useIncomingMessages(mutedUntil?: string | null) {
  const [newCount, setNewCount] = useState(0);
  const mutedUntilRef = useRef(mutedUntil);
  mutedUntilRef.current = mutedUntil;
  const atBottomRef = useRef(true);
  const announcedRef = useRef<Set<string>>(new Set());
  const lastSoundRef = useRef(0);

  const announce = useCallback((msgs: Msg[]) => {
    const fresh = msgs.filter((m) => !announcedRef.current.has(m.id));
    if (fresh.length === 0) return; // refetch dobel (realtime + push) → tidak dihitung 2x
    fresh.forEach((m) => announcedRef.current.add(m.id));
    if (!atBottomRef.current) setNewCount((c) => c + fresh.length);
    const now = Date.now();
    if (
      document.visibilityState === "visible" &&
      !isMutedNow(mutedUntilRef.current) && // chat dibisukan → tanpa suara (dicek saat ini, biar bisu yang kedaluwarsa ikut)
      now - lastSoundRef.current > 1500
    ) {
      lastSoundRef.current = now;
      playInChatSound();
    }
  }, []);

  /** Dipanggil dari handler scroll. Sampai paling bawah → badge reset. */
  const setAtBottomFlag = useCallback((bottom: boolean) => {
    atBottomRef.current = bottom;
    if (bottom) setNewCount(0);
  }, []);

  const resetNew = useCallback(() => setNewCount(0), []);

  return { newCount, announce, atBottomRef, setAtBottomFlag, resetNew };
}
