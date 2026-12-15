"use client";
import { avatarColor, avatarInitials } from "@/lib/avatar";

type Props = {
  id: string;
  name: string;
  size?: number; // px
  className?: string;
};

export default function Avatar({ id, name, size = 40, className = "" }: Props) {
  const bg = avatarColor(id);
  const txt = avatarInitials(name);
  const fontSize = Math.max(11, Math.floor(size * 0.4));
  return (
    <div
      className={`flex items-center justify-center rounded-full text-white font-semibold select-none shrink-0 ${className}`}
      style={{ width: size, height: size, background: bg, fontSize }}
      aria-label={name}
    >
      {txt}
    </div>
  );
}
