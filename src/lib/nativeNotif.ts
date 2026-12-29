"use client";
// Jembatan web ↔ notifikasi native APK (plugin "SolitNative" + PushNotifications
// Capacitor). Semua fungsi aman di browser biasa / APK lama (diam saja).
import { useEffect, useRef } from "react";

type ChatType = "dm" | "group" | "mira";

function capacitor(): any | null {
  if (typeof window === "undefined") return null;
  const c = (window as any).Capacitor;
  return c?.isNativePlatform?.() ? c : null;
}

function solitNative(): any | null {
  const c = capacitor();
  if (!c) return null;
  const ok = c.isPluginAvailable ? c.isPluginAvailable("SolitNative") : !!c.Plugins?.SolitNative;
  return ok ? c.Plugins?.SolitNative ?? null : null;
}

/**
 * Gaya notif yang didukung APK ini. "native_v1" HANYA kalau APK punya method
 * getNotifInfo (APK baru dengan SolitMessagingService). APK lama — termasuk APK
 * yang cuma punya plugin lokasi — balik null → server tetap kirim format lama.
 */
export async function nativeNotifStyle(): Promise<string | null> {
  const p = solitNative();
  if (!p || typeof p.getNotifInfo !== "function") return null;
  try {
    const r = await p.getNotifInfo();
    return r?.style === "native_v1" ? "native_v1" : null;
  } catch {
    return null;
  }
}

/** Hapus notif chat ini dari panel (dipanggil saat chat dibuka di app). */
export function clearChatNotification(type: ChatType, id: string) {
  const p = solitNative();
  if (!p || typeof p.clearChatNotification !== "function") return;
  p.clearChatNotification({ type, id }).catch(() => {});
}

/**
 * Chat sedang dibuka → notif chat itu hilang dari panel. Diulang tiap app
 * kembali ke depan (mis. habis buka panel notif) selama chat masih terbuka.
 */
export function useClearChatNotification(type: ChatType, id: string | null | undefined) {
  useEffect(() => {
    if (!id) return;
    const run = () => {
      if (document.visibilityState === "visible") clearChatNotification(type, id);
    };
    run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, [type, id]);
}

/**
 * App terbuka di depan & ada push untuk chat yang SEDANG dibuka (mis. balasan
 * dari notif HP lain yang tidak bisa broadcast realtime) → refetch chat itu.
 * Tambahan saja: realtime yang sudah ada tidak diubah. Cocokkan via data.url
 * (ada di format push lama maupun baru).
 */
export function useRefetchOnChatPush(url: string | null | undefined, refetch: () => void) {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  useEffect(() => {
    const Push = capacitor()?.Plugins?.PushNotifications;
    if (!url || !Push?.addListener) return;
    let handle: { remove?: () => void } | null = null;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    Promise.resolve(
      Push.addListener("pushNotificationReceived", (n: any) => {
        if (n?.data?.url !== url || document.visibilityState !== "visible") return;
        // Debounce: beberapa push beruntun cukup 1x refetch.
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => refetchRef.current(), 300);
      })
    )
      .then((h: any) => {
        if (cancelled) h?.remove?.();
        else handle = h;
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      handle?.remove?.();
    };
  }, [url]);
}

// ===================== Nada & volume notifikasi (APK) =====================
// Disimpan di APK (SharedPreferences, per perangkat). APK memakai channel notif
// sesuai nada + tingkat volume, jadi berlaku juga saat app ditutup / HP terkunci.

export const NOTIF_VOLUME_LEVELS = [20, 40, 60, 80, 100] as const;

export type NativeTone = { tone: string; level: number; saved: boolean };

/** APK ini mendukung nada & volume notif (APK lama → false). */
export function nativeToneAvailable(): boolean {
  const p = solitNative();
  return !!p && typeof p.setNotifTone === "function" && typeof p.playNotifTone === "function";
}

/** Sedang di dalam APK (lama atau baru). */
export function isNativeApp(): boolean {
  return !!capacitor();
}

export async function getNativeTone(): Promise<NativeTone | null> {
  const p = solitNative();
  if (!p || typeof p.getNotifTone !== "function") return null;
  try {
    const r = await p.getNotifTone();
    return { tone: String(r?.tone ?? "tritone"), level: Number(r?.level ?? 100), saved: !!r?.saved };
  } catch {
    return null;
  }
}

export async function setNativeTone(tone: string, level: number): Promise<void> {
  const p = solitNative();
  if (!p || typeof p.setNotifTone !== "function") return;
  try {
    await p.setNotifTone({ tone, level });
  } catch {
    /* noop */
  }
}

/**
 * Putar nada lewat suara notifikasi HP. Tanpa argumen = pilihan tersimpan.
 * Return null kalau bunyi, selain itu alasan tidak bunyi
 * ("silent" | "vibrate" | "dnd" | "volume0" | "none" | "error").
 */
export async function playNativeTone(tone?: string, level?: number): Promise<string | null> {
  const p = solitNative();
  if (!p || typeof p.playNotifTone !== "function") return "error";
  try {
    const r = await p.playNotifTone(tone ? { tone, level } : {});
    return r?.played ? null : String(r?.reason ?? "error");
  } catch {
    return "error";
  }
}
