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

  // Ukuran dot proporsional — min 10px (biar tetep kelihatan di avatar 24px
  // di bottom nav; kalau dot dipasang di situ nanti), max 16px.
  const dotSize = Math.max(10, Math.min(16, Math.round(size * 0.26)));
  const ringPx = Math.max(1, Math.round(dotSize * 0.14));

  return (
    <div
      className={`relative flex items-center justify-center text-white font-semibold select-none shrink-0 ${className}`}
      style={{ width: size, height: size }}
      aria-label={name}
    >
      <div
        className="flex items-center justify-center overflow-hidden"
        style={{
          width: size,
          height: size,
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
            right: 0,
            bottom: 0,
            boxShadow: `0 0 0 ${ringPx}px #ffffff`,
          }}
          aria-label="Online"
          title="Online"
        />
      )}
    </div>
  );
}
