// Avatar Alya: buku di atas gradasi indigo, beda dari Mira (teal) & Melody (fuchsia).
export const ALYA_GRADIENT = "linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%)";

export function AlyaIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      <path d="M9 7h7M9 11h5" />
    </svg>
  );
}

export default function AlyaAvatar({ size = 40 }: { size?: number }) {
  return (
    <span
      className="inline-flex items-center justify-center shrink-0 rounded-full text-white shadow-[var(--sh-sm)]"
      style={{ width: size, height: size, background: ALYA_GRADIENT }}
      role="img"
      aria-label="Alya"
    >
      <AlyaIcon size={Math.round(size * 0.52)} />
    </span>
  );
}
