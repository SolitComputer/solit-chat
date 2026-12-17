"use client";

// Centang read ticks — di bubble out (teal) tampil putih; di bubble in abu.
// `inverted` = bubble out (background gelap/teal) → warna di-adjust kontras.
// state=read → aksen cyan terang (readable on teal) / brand-700 (on white).
type Props = { state: "sent" | "delivered" | "read"; inverted?: boolean };

export default function Ticks({ state, inverted }: Props) {
  // Warna:
  // - On teal (inverted): sent/delivered = white soft; read = cyan terang
  // - On white: sent/delivered = slate-400; read = teal brand
  let color: string;
  if (inverted) {
    color = state === "read" ? "#67e8f9" : "rgba(255,255,255,0.85)";
  } else {
    color = state === "read" ? "#0d9488" : "#94a3b8";
  }

  if (state === "sent") {
    return (
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-label="terkirim">
        <path d="M1 5.5L4.5 9L10.5 1.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-label={state === "read" ? "dibaca" : "terkirim"}>
      <path d="M1 5.5L4.5 9L10.5 1.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 5.5L8.5 9L14.5 1.5" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
