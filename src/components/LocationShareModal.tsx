"use client";
// Modal "Kirim Lokasi" — ambil posisi GPS perangkat, tampilkan peta mini, kirim.
import { useCallback, useEffect, useState } from "react";
import MapPreview from "@/components/MapPreview";

type Props = {
  onClose: () => void;
  onSend: (lat: number, lng: number, label: string) => Promise<void>;
};

type Pos = { lat: number; lng: number; accuracy: number };

function geoErrorText(err: GeolocationPositionError): string {
  if (err.code === err.PERMISSION_DENIED) return "Izin lokasi ditolak. Aktifkan izin lokasi untuk aplikasi/browser ini, lalu coba lagi.";
  if (err.code === err.POSITION_UNAVAILABLE) return "Lokasi tidak tersedia. Pastikan GPS/Lokasi di HP menyala.";
  if (err.code === err.TIMEOUT) return "Waktu habis saat mencari lokasi. Coba lagi.";
  return "Gagal mengambil lokasi.";
}

export default function LocationShareModal({ onClose, onSend }: Props) {
  const [pos, setPos] = useState<Pos | null>(null);
  const [locating, setLocating] = useState(true);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const locate = useCallback(() => {
    setErr(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocating(false);
      setErr("Perangkat ini tidak mendukung lokasi.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setPos({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy });
        setLocating(false);
      },
      (e) => {
        setErr(geoErrorText(e));
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 }
    );
  }, []);

  useEffect(() => {
    locate();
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
    try {
      await onSend(pos.lat, pos.lng, label.trim().slice(0, 120));
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Gagal mengirim lokasi");
    } finally {
      setBusy(false);
    }
  }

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
                className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
              />
            </div>
            {err && <div className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>}
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={locate}
                disabled={locating || busy}
                className="px-3 py-2 text-sm rounded-lg border hover:bg-slate-50 disabled:opacity-50"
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
