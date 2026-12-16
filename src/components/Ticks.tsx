"use client";

// Centang solit (bukan ijo WA). Delivered/read pakai aksen cyan.
type Props = { state: "sent" | "delivered" | "read" };

export default function Ticks({ state }: Props) {
  const cyan = "#06b6d4";
  const gray = "#94a3b8";
  const color = state === "read" ? cyan : gray;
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
