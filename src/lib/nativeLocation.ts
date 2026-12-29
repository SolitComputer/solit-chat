"use client";
// Jembatan ke plugin native "SolitNative" di APK (project solit-chat-apk).
// Dipakai modal Kirim Lokasi buat: cek GPS nyala/mati, cek izin bisa diminta lagi
// atau sudah diblokir permanen, dan buka halaman Pengaturan Android.
// Semua fungsi aman dipanggil di browser biasa (balik null/false).

type CapacitorLike = {
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  Plugins?: Record<string, any>;
};

export type NativeLocationStatus = {
  enabled: boolean; // Lokasi/GPS perangkat nyala
  granted: boolean; // izin lokasi aplikasi sudah diberikan
  canAskAgain: boolean; // true = pernah ditolak tapi dialog izin masih bisa muncul
};

function cap(): CapacitorLike | null {
  if (typeof window === "undefined") return null;
  return ((window as any).Capacitor as CapacitorLike | undefined) ?? null;
}

function plugin(): any | null {
  const c = cap();
  if (!c?.isNativePlatform?.()) return null;
  const available = c.isPluginAvailable ? c.isPluginAvailable("SolitNative") : !!c.Plugins?.SolitNative;
  return available ? c.Plugins?.SolitNative ?? null : null;
}

/** Jalan di dalam APK (Capacitor WebView). */
export function isNativeApp(): boolean {
  return !!cap()?.isNativePlatform?.();
}

/** APK versi baru (sudah punya plugin SolitNative + izin lokasi di manifest). */
export function hasNativeLocationHelper(): boolean {
  return !!plugin();
}

export async function getNativeLocationStatus(): Promise<NativeLocationStatus | null> {
  const p = plugin();
  if (!p?.getLocationStatus) return null;
  try {
    const r = await p.getLocationStatus();
    return { enabled: !!r?.enabled, granted: !!r?.granted, canAskAgain: !!r?.canAskAgain };
  } catch {
    return null;
  }
}

export async function openNativeAppSettings(): Promise<boolean> {
  const p = plugin();
  if (!p?.openAppSettings) return false;
  try {
    await p.openAppSettings();
    return true;
  } catch {
    return false;
  }
}

export async function openNativeLocationSettings(): Promise<boolean> {
  const p = plugin();
  if (!p?.openLocationSettings) return false;
  try {
    await p.openLocationSettings();
    return true;
  } catch {
    return false;
  }
}
