// BATCH 1 (revisi): subtitle header chat → area presence (online / terakhir
// dilihat), format ala WhatsApp dalam Bahasa Indonesia & timezone WIB
// (Asia/Jakarta). Data presence asli nyusul di batch Presence — formatter
// ini sudah disiapkan di depan, fallback "baru saja" tetap jalan.

const TZ = "Asia/Jakarta";

// Komponen cache — Intl.DateTimeFormat agak mahal, bikin sekali biar nggak
// dialokasikan ulang tiap render.
const FMT_TIME = new Intl.DateTimeFormat("id-ID", {
  timeZone: TZ,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});
const FMT_WEEKDAY = new Intl.DateTimeFormat("id-ID", {
  timeZone: TZ,
  weekday: "long",
});
const FMT_DATE = new Intl.DateTimeFormat("id-ID", {
  timeZone: TZ,
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const FMT_YMD = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

type Props = {
  isOnline?: boolean | null;
  lastSeenAt?: string | null; // ISO timestamp
  className?: string;
};

// Jam WIB → "HH.mm" (pakai titik, bukan titik dua — gaya penulisan jam
// Indonesia). Intl id-ID biasanya kasih titik dua, kita replace jadi titik.
function timeWib(d: Date): string {
  return FMT_TIME.format(d).replace(":", ".");
}

// Dapat tanggal kalender (YYYY-MM-DD) di zona WIB — buat pembanding
// "hari ini" / "kemarin" yang BUKAN berdasarkan selisih 24 jam.
function wibYmd(d: Date): string {
  return FMT_YMD.format(d); // en-CA → "YYYY-MM-DD"
}

function wibYesterdayYmd(): string {
  const now = new Date();
  // Trik: geser 24 jam dari sekarang terus format di WIB. Cukup akurat
  // karena WIB offset tetap (+07:00, nggak ada DST).
  const y = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  return wibYmd(y);
}

function formatLastSeen(iso: string | null | undefined): string {
  if (!iso) return "terakhir dilihat baru saja";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "terakhir dilihat baru saja";

  const targetYmd = wibYmd(d);
  const todayYmd = wibYmd(new Date());
  const yesterdayYmd = wibYesterdayYmd();
  const jam = timeWib(d);

  if (targetYmd === todayYmd) {
    return `terakhir dilihat hari ini pukul ${jam}`;
  }
  if (targetYmd === yesterdayYmd) {
    return `terakhir dilihat kemarin pukul ${jam}`;
  }
  const hari = FMT_WEEKDAY.format(d);              // "Sabtu"
  const tgl = FMT_DATE.format(d);                   // "20 Des 2026"
  return `terakhir dilihat ${hari}, ${tgl} pukul ${jam}`;
}

export default function PresenceLine({ isOnline, lastSeenAt, className }: Props) {
  const text = isOnline === true ? "online" : formatLastSeen(lastSeenAt);
  const classes =
    "text-[12px] truncate " +
    (isOnline === true ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-600") +
    (className ? " " + className : "");
  return <div className={classes}>{text}</div>;
}
