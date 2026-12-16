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
};

export default function Avatar({
  id,
  name,
  photoUrl,
  size = 40,
  className = "",
  shape = "circle",
}: Props) {
  const [broken, setBroken] = useState(false);
  const showPhoto = !!photoUrl && !broken;
  const bg = avatarColor(id);
  const txt = avatarInitials(name);
  const fontSize = Math.max(11, Math.floor(size * 0.4));
  const radius = shape === "square" ? Math.max(6, Math.floor(size * 0.22)) : size;
  return (
    <div
      className={`relative flex items-center justify-center text-white font-semibold select-none shrink-0 overflow-hidden ${className}`}
      style={{
        width: size,
        height: size,
        background: showPhoto ? "#e5e7eb" : bg,
        fontSize,
        borderRadius: radius,
      }}
      aria-label={name}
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
  );
}
