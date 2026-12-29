"use client";
import { useEffect, useState } from "react";
import { avatarColor, avatarInitials } from "@/lib/avatar";

// Thumbnail (ala WA): avatar kecil (daftar chat, header, anggota) ambil versi
// kecil lewat optimizer Next (/_next/image) — hemat kuota & lebih cepat.
// Cuma untuk file storage Supabase kita (lihat images.remotePatterns di
// next.config.ts). Gagal → otomatis jatuh ke foto asli, lalu ke inisial.
const STORAGE_PREFIX = (() => {
  try {
    const u = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://supabase.solit.id");
    return `${u.origin}/storage/v1/object/`;
  } catch {
    return "https://supabase.solit.id/storage/v1/object/";
  }
})();

function thumbUrl(src: string, size: number): string | null {
  if (size > 128 || !src.startsWith(STORAGE_PREFIX)) return null;
  // ~2x ukuran tampil (layar HP retina), dibulatkan ke lebar yang diizinkan Next.
  const w = size <= 32 ? 64 : size <= 48 ? 96 : 128;
  return `/_next/image?url=${encodeURIComponent(src)}&w=${w}&q=75`;
}

type Props = {
  id: string;
  name: string;
  photoUrl?: string | null;
  size?: number;
  className?: string;
  shape?: "circle" | "square";
  // BATCH 4a: titik hijau "online" di pojok kanan-bawah avatar. Dipakai
  // CUMA buat DM antar-karyawan (bukan grup / AI Mira / AI Melody).
  onlineDot?: boolean;
};

// FIX: dulu nested-div bikin avatar jadi kotak karena <img absolute inset-0>
// containing-block-nya ke OUTER (yang nggak punya border-radius) → overflow
// clip inner lingkaran nggak kena image. Sekarang inner dibikin `absolute
// inset-0` juga (= positioned ancestor) sehingga image clip ke inner yang
// punya `rounded-full` / `rounded-xl`.
export default function Avatar({
  id,
  name,
  photoUrl,
  size = 40,
  className = "",
  shape = "circle",
  onlineDot = false,
}: Props) {
  // "thumb" → coba versi kecil dulu; "full" → foto asli; "broken" → inisial.
  const thumb = photoUrl ? thumbUrl(photoUrl, size) : null;
  const [stage, setStage] = useState<"thumb" | "full" | "broken">(thumb ? "thumb" : "full");
  useEffect(() => {
    setStage(photoUrl && thumbUrl(photoUrl, size) ? "thumb" : "full");
  }, [photoUrl, size]);
  const broken = stage === "broken";
  const showPhoto = !!photoUrl && !broken;
  const imgSrc = stage === "thumb" && thumb ? thumb : photoUrl;
  const bg = avatarColor(id);
  const txt = avatarInitials(name);
  const fontSize = Math.max(11, Math.floor(size * 0.4));
  const radius = shape === "square" ? Math.max(6, Math.floor(size * 0.22)) : size;

  // Dot proporsional: min 10px, max 16px, target ~26% dari ukuran avatar.
  const dotSize = Math.max(10, Math.min(16, Math.round(size * 0.26)));
  const ringPx = Math.max(1, Math.round(dotSize * 0.14));
  // Supaya dot nempel di TEPI lingkaran (bukan sudut kotak), geser sedikit
  // ke dalam. Untuk lingkaran, titik 45° dari pusat ada di radius*cos(45°)
  // — offset ≈ size * (1 - 1/√2) / 2 ≈ 14.6% dari size. Untuk square,
  // offset 0 (pojok langsung).
  const dotInset = shape === "circle" ? Math.max(0, Math.round(size * 0.07)) : 0;

  return (
    <div
      className={`relative flex items-center justify-center shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-label={name}
    >
      <div
        className="absolute inset-0 overflow-hidden flex items-center justify-center text-white font-semibold select-none"
        style={{
          background: showPhoto ? "#e5e7eb" : bg,
          fontSize,
          borderRadius: radius,
        }}
      >
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imgSrc!}
            alt={name}
            className="absolute inset-0 w-full h-full object-cover"
            decoding="async"
            loading="lazy"
            onError={() => setStage((s) => (s === "thumb" ? "full" : "broken"))}
            referrerPolicy="no-referrer"
          />
        ) : (
          <span>{txt}</span>
        )}
      </div>
      {onlineDot && (
        <span
          className="absolute rounded-full bg-emerald-500"
          style={{
            width: dotSize,
            height: dotSize,
            right: dotInset,
            bottom: dotInset,
            boxShadow: `0 0 0 ${ringPx}px #ffffff`,
          }}
          aria-label="Online"
          title="Online"
        />
      )}
    </div>
  );
}
