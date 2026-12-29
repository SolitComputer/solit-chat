"use client";
// Modal "Kirim Lokasi" — ambil posisi GPS perangkat, tampilkan peta mini, kirim.
import { useCallback, useEffect, useRef, useState } from "react";
import MapPreview from "@/components/MapPreview";
import {
  getNativeLocationStatus,
  hasNativeLocationHelper,
  isNativeApp,
  openNativeAppSettings,
  openNativeLocationSettings,
} from "@/lib/nativeLocation";

type Props = {
  onClose: () => void;
  onSend: (lat: number, lng: number, label: string) => Promise<void>;
};

type Pos = { lat: number; lng: number; accuracy: number };

// Jenis gagal ambil lokasi — tiap jenis punya pesan & tombol aksi sendiri.
type GeoErrKind =
  | "denied" // ditolak, tapi dialog izin masih bisa muncul lagi
  | "denied_permanent" // diblokir permanen → harus lewat Pengaturan
  | "app_outdated" // APK lama: belum punya izin lokasi di manifest
  | "gps_off" // GPS / Lokasi perangkat mati
  | "timeout"
  | "unsupported"
  | "other";

type GeoErr = { kind: GeoErrKind; text: string };

// Penolakan yang datang secepat ini hampir pasti tanpa dialog (sudah diblokir).
const INSTANT_DENY_MS = 700;

function geoErrorText(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) return "Izin lokasi ditolak. Aktifkan izin lokasi untuk aplikasi/browser ini, lalu coba lagi.";
  if (err.code === err.POSITION_UNAVAILABLE) return "Lokasi tidak tersedia. Pastikan GPS/Lokasi di HP menyala.";
  if (err.code === err.TIMEOUT) return "Waktu habis saat mencari lokasi. Coba lagi.";
  return "Gagal mengambil lokasi.";
}

function errText(kind: GeoErrKind, native: boolean): string {
  switch (kind) {
    case "denied":
      return "Izin lokasi ditolak. Tekan “Perbarui Lokasi”, lalu pilih “Izinkan” supaya lokasi bisa dikirim.";
    case "denied_permanent":
      return native
        ? "Izin lokasi untuk Solit Chat diblokir. Buka Pengaturan aplikasi → Izin → Lokasi → pilih “Izinkan hanya saat aplikasi digunakan”, lalu kembali ke sini."
        : "Izin lokasi diblokir oleh browser. Ketuk ikon gembok/ⓘ di samping alamat situs → Izin → Lokasi → Izinkan, lalu tekan “Perbarui Lokasi”.";
    case "app_outdated":
      return "Aplikasi Solit Chat di HP ini masih versi lama yang belum punya izin lokasi. Install ulang APK Solit Chat versi terbaru, lalu coba lagi.";
    case "gps_off":
      return "GPS/Lokasi di HP sedang mati. Nyalakan Lokasi, lalu tekan “Perbarui Lokasi”.";
    case "timeout":
      return "Waktu habis saat mencari lokasi. Pastikan GPS menyala dan sinyal bagus (coba dekat jendela atau di luar ruangan), lalu tekan “Perbarui Lokasi”.";
    case "unsupported":
      return "Perangkat ini tidak mendukung lokasi.";
    default:
      return "Gagal mengambil lokasi.";
  }
}

function getPosition(opts: PositionOptions): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, opts));
}

async function browserPermissionDenied(): Promise<boolean> {
  try {
    const perms = (navigator as any).permissions;
    if (!perms?.query) return false;
    const st = await perms.query({ name: "geolocation" });
    return st?.state === "denied";
  } catch {
    return false;
  }
}

export default function LocationShareModal({ onClose, onSend }: Props) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [locating, setLocating] = useState(true);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [errKind, setErrKind] = useState<GeoErrKind | null>(null);
  const aliveRef = useRef(true);
  const runRef = useRef(0); // id percobaan terakhir — hasil percobaan lama diabaikan

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const native = isNativeApp();
  const helper = hasNativeLocationHelper();

  const showErr = useCallback(
    (e: GeoErr) => {
      setErrKind(e.kind);
      setErr(e.text);
    },
    []
  );

  const locate = useCallback(async () => {
    const run = ++runRef.current;
    const stale = () => !aliveRef.current || run !== runRef.current;
    setErr(null);
    setErrKind(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocating(false);
      showErr({ kind: "unsupported", text: errText("unsupported", native) });
      return;
    }
    setLocating(true);

    // APK baru: cek GPS dulu — kalau mati langsung kasih tahu (nggak nunggu timeout).
    if (helper) {
      const st = await getNativeLocationStatus();
      if (stale()) return;
      if (st && !st.enabled) {
        setLocating(false);
        showErr({ kind: "gps_off", text: errText("gps_off", native) });
        return;
      }
    }

    const startedAt = Date.now();
    try {
      let p: GeolocationPosition;
      try {
        p = await getPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
      } catch (e1) {
        const ge = e1 as GeolocationPositionError;
        // GPS lemah / dalam ruangan → coba sekali lagi pakai lokasi jaringan (akurasi rendah).
        if (ge?.code === ge?.TIMEOUT || ge?.code === ge?.POSITION_UNAVAILABLE) {
          p = await getPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 120000 });
        } else {
          throw e1;
        }
      }
      if (stale()) return;
      setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
      setLocating(false);
    } catch (e) {
      if (stale()) return;
      const ge = e as GeolocationPositionError;
      let kind: GeoErrKind = "other";
      if (ge?.code === ge?.PERMISSION_DENIED) {
        if (native && !helper) {
          // APK lama: izin lokasi nggak dideklarasikan di manifest → selalu ditolak.
          kind = "app_outdated";
        } else if (helper) {
          const st = await getNativeLocationStatus();
          if (stale()) return;
          kind = st && !st.granted && !st.canAskAgain ? "denied_permanent" : "denied";
        } else {
          const blocked =
            (await browserPermissionDenied()) || Date.now() - startedAt < INSTANT_DENY_MS;
          if (stale()) return;
          kind = blocked ? "denied_permanent" : "denied";
        }
      } else if (ge?.code === ge?.POSITION_UNAVAILABLE) {
        kind = "gps_off";
      } else if (ge?.code === ge?.TIMEOUT) {
        kind = "timeout";
      }
      if (helper && (kind === "timeout" || kind === "other")) {
        const st = await getNativeLocationStatus();
        if (stale()) return;
        if (st && !st.enabled) kind = "gps_off";
      }
      setLocating(false);
      showErr({
        kind,
        text: kind === "other" && ge && typeof ge.code === "number" ? geoErrorText(ge) : errText(kind, native),
      });
    }
  }, [helper, native, showErr]);

  useEffect(() => {
    void locate();
  }, [locate]);

  // Balik dari halaman Pengaturan (izin / GPS) → otomatis coba lagi.
  const errKindRef = useRef<GeoErrKind | null>(null);
  errKindRef.current = errKind;
  useEffect(() => {
    function onVisible() {
      if (document.visibilityState !== "visible") return;
      const k = errKindRef.current;
      if (k === "denied_permanent" || k === "gps_off" || k === "denied") void locate();
    }
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [locate]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    if (!pos) return;
    setBusy(true);
    setErr(null);
    setErrKind(null);
    try {
      await onSend(pos.lat, pos.lng, label.trim().slice(0, 120));
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Gagal mengirim lokasi");
    } finally {
      setBusy(false);
    }
  }

  // Tombol pintas ke Pengaturan Android (cuma di APK baru).
  const settingsAction =
    helper && errKind === "denied_permanent"
      ? { label: "Buka Pengaturan Aplikasi", run: openNativeAppSettings }
      : helper && errKind === "gps_off"
        ? { label: "Buka Pengaturan Lokasi", run: openNativeLocationSettings }
        : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium flex items-center gap-2">📍 Kirim Lokasi</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white" aria-label="Tutup">
            ✕
          </button>
        </div>

        <div className="overflow-y-auto">
          {pos ? (
            <MapPreview lat={pos.lat} lng={pos.lng} height={200} />
          ) : (
            <div className="h-[200px] bg-slate-100 flex items-center justify-center text-sm text-slate-500">
              {locating ? "Mencari lokasi kamu..." : "Lokasi belum didapat"}
            </div>
          )}

          <div className="p-4 space-y-3">
            {pos && (
              <div className="text-xs text-slate-500">
                {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)} · akurasi ±{Math.round(pos.accuracy)} m
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-500 mb-1">Nama tempat (opsional)</label>
              <input
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={120}
                placeholder="mis. Toko Solit 03"
                className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490] bg-white text-slate-900"
              />
            </div>
            {err && (
              <div className="text-sm text-red-600 bg-red-50 rounded px-3 py-2 space-y-2">
                <div>{err}</div>
                {settingsAction && (
                  <button
                    type="button"
                    onClick={() => void settingsAction.run()}
                    className="text-[13px] font-semibold underline underline-offset-2"
                  >
                    {settingsAction.label}
                  </button>
                )}
              </div>
            )}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => void locate()}
                disabled={locating || busy}
                className="px-3 py-2 text-sm rounded-lg border hover:bg-slate-50 disabled:opacity-50 text-slate-700"
              >
                {locating ? "Mencari..." : "Perbarui Lokasi"}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={!pos || busy}
                className="px-4 py-2 text-sm rounded-lg bg-[#0e7490] text-white font-medium hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Mengirim..." : "Kirim Lokasi Ini"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
