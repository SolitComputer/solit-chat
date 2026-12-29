// Badge jumlah pesan baru di tombol scroll-ke-bawah (DM & grup).
export default function NewMsgBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span
      className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 rounded-full bg-[color:var(--brand-600)] text-white text-[11px] font-bold leading-none tabular-nums flex items-center justify-center ring-2 ring-[color:var(--surface-panel)] animate-fade-in"
      aria-hidden="true"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
