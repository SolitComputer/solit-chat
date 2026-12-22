// BATCH 1: subtitle header chat → area presence (Online / Terakhir dilihat).
// Data presence asli nyusul di batch nanti; untuk sekarang komponen cukup
// terima props opsional dan fallback ke "Terakhir dilihat baru saja".
import { formatConvTime } from "@/lib/format";

type Props = {
  isOnline?: boolean | null;
  lastSeenAt?: string | null; // ISO
  className?: string;
};

function formatLastSeen(iso: string | null | undefined): string {
  if (!iso) return "Terakhir dilihat baru saja";
  const d = new Date(iso);
  const now = new Date();
  const diffSec = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 1000));
  if (diffSec < 60) return "Terakhir dilihat baru saja";
  if (diffSec < 60 * 60) {
    const m = Math.floor(diffSec / 60);
    return `Terakhir dilihat ${m} menit lalu`;
  }
  // > 1 jam → pakai format relatif ala daftar chat ("hari ini 09:12" / "Kemarin" / "Senin" / dd/mm/yy)
  return `Terakhir dilihat ${formatConvTime(iso)}`;
}

export default function PresenceLine({ isOnline, lastSeenAt, className }: Props) {
  const text = isOnline === true ? "Online" : formatLastSeen(lastSeenAt);
  const classes =
    "text-[12px] truncate " +
    (isOnline === true ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-600") +
    (className ? " " + className : "");
  return <div className={classes}>{text}</div>;
}
