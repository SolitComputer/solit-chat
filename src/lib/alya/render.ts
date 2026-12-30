// Tabel & teks berangka dibuat DI SINI oleh kode, bukan oleh AI.
import { compareLabaRugi, labaKotor } from "@/lib/alya/data/compare";
import { totalSide } from "@/lib/alya/data/jurnal";
import { referenceOf } from "@/lib/alya/checks/finding";
import { cell, persen, rp, table } from "@/lib/alya/format";
import { capturedAtLabel, currentPeriod, dateLabel, periodLabel, todayWIB } from "@/lib/alya/period";
import type { BukuBesar, CheckResult, Finding, JournalEntry, LabaRugi, LabaRugiSection, Neraca } from "@/lib/alya/types";

export const MAX_FINDINGS_SHOWN = 10;
export const MAX_ENTRIES_SHOWN = 15;
const MAX_DRIVERS_SHOWN = 5;

function heading(title: string, period: string, periodDefaulted: boolean): string {
  const running = period === currentPeriod() ? ` (berjalan, sampai ${dateLabel(todayWIB())})` : "";
  return [
    `**${title}**`,
    `Periode: ${periodLabel(period)}${running}`,
    `Data diambil: ${capturedAtLabel()}`,
    ...(periodDefaulted ? ["Bulannya tidak disebut, jadi saya pakai bulan berjalan."] : []),
  ].join("\n");
}

export function renderLabaRugi(lr: LabaRugi, periodDefaulted: boolean): string {
  const section = (title: string, s: LabaRugiSection) => [
    ...s.rows.map((r) => [`${r.code} ${cell(r.name)}`, rp(r.nominal)]),
    [`**Total ${title}**`, `**${rp(s.total)}**`],
  ];
  const rows = [
    ...section("Pendapatan", lr.pendapatan),
    ...section("Modal Keluar", lr.modal_keluar),
    ["**Laba Kotor**", `**${rp(labaKotor(lr))}**`],
    ...section("Operasional", lr.operasional),
    ...section("Di Luar Operasional", lr.luar_operasional),
    ["**Laba Bersih**", `**${rp(lr.laba_operasional)}**`],
    ...section("Laba Ditahan", lr.laba_ditahan),
    ["**Total Laba (Akhir)**", `**${rp(lr.total_laba)}**`],
  ];
  return `${heading("Laba Rugi", lr.period, periodDefaulted)}\n\n${table(["Akun", "Nominal"], rows)}`;
}

export function renderComparison(now: LabaRugi, base: LabaRugi, periodDefaulted: boolean): string {
  const { ringkasan, drivers } = compareLabaRugi(now, base);
  const summary = table(
    ["Pos", periodLabel(now.period), periodLabel(base.period), "Selisih", "Perubahan"],
    ringkasan.map((r) => [r.label, rp(r.sekarang), rp(r.pembanding), rp(r.selisih), persen(r.persen)])
  );
  const top = drivers.slice(0, MAX_DRIVERS_SHOWN);
  const driverTable = top.length
    ? `\n\n**Akun yang paling memengaruhi Laba Bersih**\n${table(
        ["Akun", "Selisih", "Dampak ke laba"],
        top.map((d) => [`${d.code} ${cell(d.name)}`, rp(d.selisih), rp(d.dampak_laba)])
      )}`
    : "";
  const partial =
    now.period === currentPeriod() ? `\n\n${periodLabel(now.period)} belum selesai, jadi belum sebanding penuh.` : "";
  return `${heading("Perbandingan Laba Rugi", now.period, periodDefaulted)}\nPembanding: ${periodLabel(base.period)}\n\n${summary}${driverTable}${partial}`;
}

export function renderNeraca(n: Neraca, period: string, periodDefaulted: boolean): string {
  const rows = [
    ...n.rows.map((r) => [`${r.code} ${cell(r.name)}`, rp(r.debit), rp(r.kredit)]),
    ["**Total**", `**${rp(n.totals.debit)}**`, `**${rp(n.totals.kredit)}**`],
  ];
  const status = n.totals.balanced
    ? "Total debit dan kredit sama."
    : `Total debit dan kredit tidak sama, selisih ${rp(n.totals.selisih)}.`;
  return `${heading("Neraca Saldo", period, periodDefaulted)}\n\n${table(["Akun", "Debit", "Kredit"], rows)}\n\n${status}`;
}

export function renderBukuBesar(b: BukuBesar, period: string, periodDefaulted: boolean): string {
  const rows = [
    ["Saldo awal", rp(b.saldo_awal)],
    ["Mutasi debit", rp(b.debit)],
    ["Mutasi kredit", rp(b.kredit)],
    ["**Saldo akhir**", `**${rp(b.saldo_akhir)}**`],
  ];
  const note = b.belum_dicocokkan ? `\n\nSaldo akhir ini belum bisa dicocokkan dengan Neraca. ${b.belum_dicocokkan}` : "";
  const title = `Buku Besar ${b.account.code} ${cell(b.account.name)}`;
  return `${heading(title, period, periodDefaulted)}\n\n${table(["Keterangan", "Nominal"], rows)}${note}`;
}

export function renderEntries(
  shown: JournalEntry[],
  total: number,
  hiddenPersonal: number,
  period: string,
  periodDefaulted: boolean
): string {
  const head = heading("Isi Jurnal", period, periodDefaulted);
  const hidden = hiddenPersonal > 0 ? "\n\nJurnal gaji dan kasbon tidak ikut ditampilkan." : "";
  if (total === 0) return `${head}\n\nTidak ada jurnal yang cocok dengan pencarian itu.${hidden}`;
  const rows = shown.map((e) => [
    dateLabel(e.tanggal),
    referenceOf(e),
    cell(e.keterangan, 70),
    e.lines.map((l) => `${l.side === "DEBIT" ? "D" : "K"} ${l.account_code} ${rp(l.nominal)}`).join(", ") || "tanpa baris",
    rp(totalSide(e.lines, "DEBIT")),
  ]);
  const rest = total > shown.length ? ` Ditampilkan ${shown.length} dengan nominal terbesar.` : "";
  return `${head}\n\nDitemukan ${total.toLocaleString("id-ID")} jurnal.${rest}\n\n${table(
    ["Tanggal", "Nomor", "Keterangan", "Baris (D = debit, K = kredit)", "Total debit"],
    rows
  )}${hidden}`;
}

function findingRow(f: Finding): string[] {
  const nominal = f.nominal === null ? "disembunyikan" : rp(f.nominal);
  const base = [dateLabel(f.tanggal), f.referensi, nominal];
  if (f.umur_hari === undefined) return [...base, f.alasan];
  return [...base, `${f.umur_hari} hari${f.perlu_dicek ? ", **perlu dicek**" : ""}`, f.alasan];
}

function renderCheck(c: CheckResult): string {
  const parts = [`**${c.judul}**`];
  if (!c.selesai) parts.push(`**Pengecekan ini belum selesai.** ${c.alasan_belum_selesai.join(" ")}`);
  parts.push(`Yang dicek: ${c.yang_dicek}.`);
  if (c.temuan.length === 0) {
    if (c.selesai) parts.push("Tidak ada temuan dari yang dicek di atas.");
  } else {
    const shown = c.temuan.slice(0, MAX_FINDINGS_SHOWN);
    const order = c.key === "belum_dijurnal" ? "paling lama" : "nominal terbesar";
    const rest = c.temuan.length - shown.length;
    parts.push(
      `${c.selesai ? "Jumlah" : "Yang sudah ketemu sejauh ini"}: ${c.temuan.length.toLocaleString("id-ID")}` +
        (rest > 0 ? `, ditampilkan ${shown.length} ${order}, sisanya ${rest.toLocaleString("id-ID")} lagi.` : ".")
    );
    const header = c.key === "belum_dijurnal"
      ? ["Tanggal", "Nomor", "Nominal", "Umur", "Keterangan"]
      : ["Tanggal", "Nomor", "Nominal", "Alasan"];
    parts.push(`\n${table(header, shown.map(findingRow))}\n`);
  }
  return [...parts, ...c.catatan].join("\n");
}

// Peringatan data terpotong selalu di baris teratas, sebelum judul.
export function renderChecks(checks: CheckResult[], period: string, periodDefaulted: boolean): string {
  const warnings = checks.flatMap((c) => c.peringatan).map((w) => `**⚠️ PERINGATAN: ${w}**`);
  return [...warnings, heading("Hasil Cek Jurnal", period, periodDefaulted), ...checks.map(renderCheck)].join("\n\n");
}
