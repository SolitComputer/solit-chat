"use client";

// Centang ala WhatsApp.
// state: "sent" → 1 abu, "delivered" → 2 abu, "read" → 2 biru
type Props = { state: "sent" | "delivered" | "read" };

export default function Ticks({ state }: Props) {
  const blue = "#53bdeb";
  const gray = "#8696a0";
  const color = state === "read" ? blue : gray;
  if (state === "sent") {
    return (
      <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-label="terkirim">
        <path
          d="M1 5.5L4.5 9L10.5 1.5"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg width="16" height="11" viewBox="0 0 16 11" fill="none" aria-label={state === "read" ? "dibaca" : "terkirim"}>
      <path
        d="M1 5.5L4.5 9L10.5 1.5"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M5 5.5L8.5 9L14.5 1.5"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
