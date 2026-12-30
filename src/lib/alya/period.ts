// Periode akuntansi ("YYYY-MM") dan waktu WIB.
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const MONTHS = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export function todayWIB(now: Date = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10);
}

export function currentPeriod(): string {
  return todayWIB().slice(0, 7);
}

export function isValidPeriod(p: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(p);
}

export function previousPeriod(period: string): string {
  const [y, m] = period.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function periodLabel(period: string): string {
  const [y, m] = period.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function periodRange(period: string) {
  const [y, m] = period.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  const startDate = `${period}-01`;
  const endDateExclusive = `${next}-01`;
  return {
    startDate,
    endDateExclusive,
    startISO: `${startDate}T00:00:00+07:00`,
    endISO: `${endDateExclusive}T00:00:00+07:00`,
  };
}

export function capturedAtLabel(now: Date = new Date()): string {
  const wib = new Date(now.getTime() + WIB_OFFSET_MS).toISOString();
  return `${dateLabel(wib.slice(0, 10))}, ${wib.slice(11, 16).replace(":", ".")} WIB`;
}

export function dateLabel(date: string): string {
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${Number(d)} ${MONTHS[Number(m) - 1]?.slice(0, 3) ?? m} ${y}`;
}
