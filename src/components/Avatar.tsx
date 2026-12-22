"use client";
import { useState } from "react";
import { avatarColor, avatarInitials } from "@/lib/avatar";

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
  const [broken, setBroken] = useState(false);
  const showPhoto = !!photoUrl && !broken;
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
            src={photoUrl!}
            alt={name}
            className="absolute inset-0 w-full h-full object-cover"
            onError={() => setBroken(true)}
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
