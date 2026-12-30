// POS mengambil data sumber draft tanpa paginasi, jadi berhenti di 1.000 baris.
// Di sini hanya DIHITUNG jumlah barisnya (filter sama dengan query POS), supaya
// user tahu kalau daftar draft mungkin terpotong.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { AlyaDataError } from "@/lib/alya/errors";
import { periodRange } from "@/lib/alya/period";

export const POS_ROW_LIMIT = 1000;
// Sama dengan SPAREPART_DRAFT_START_ISO dan REVERSAL_FEATURE_CUTOFF_ISO di POS.
const SPAREPART_START_ISO = "2026-10-21T16:00:00+07:00";
const REVERSAL_START_ISO = "2026-09-29T00:00:00+07:00";
const SERVICE_DATES = ["payment_confirmed_at", "tanggal_diambil", "tanggal_selesai", "tanggal_masuk"];

type CountResult = PromiseLike<{ count: number | null; error: { message: string } | null }>;

function countQueries(period: string): [string, CountResult][] {
  const { startISO, endISO, startDate, endDateExclusive } = periodRange(period);
  const later = (a: string, b: string) => (a > b ? a : b);
  const [year, month] = period.split("-").map(Number);
  const count = (tableName: string) => supabaseAdmin.from(tableName).select("id", { count: "exact", head: true });
  const countTrx = () => supabaseAdmin.from("transactions").select("invoice_number", { count: "exact", head: true });
  return [
    ["penjualan lunas", countTrx().eq("status", "PAID").gte("paid_at", startISO).lt("paid_at", endISO)],
    ["DP/Ambil Dulu/Packing", countTrx().in("status", ["RESERVED", "HELD", "PACKING"]).gte("created_at", startISO).lt("created_at", endISO)],
    ["transaksi batal", countTrx().eq("status", "CANCELLED").gte("restored_at", later(startISO, REVERSAL_START_ISO)).lt("restored_at", endISO)],
    ["pembayaran transaksi", count("transaction_payments").gte("created_at", startISO).lt("created_at", endISO)],
    ["service berbayar", count("service_orders").gt("payment_amount", 0)
      .or(SERVICE_DATES.map((c) => `${c}.gte.${startDate}`).join(","))
      .or(SERVICE_DATES.map((c) => `${c}.lt.${endDateExclusive}`).join(","))],
    ["cashflow dan pengajuan dana", count("cashflow_entries").in("source_type", ["MANUAL", "PENGAJUAN_DANA"]).gte("tanggal", startDate).lt("tanggal", endDateExclusive)],
    ["aksesoris pindah ke laptop", count("item_outflows").eq("outflow_type", "KEBUTUHAN").not("dest_laptop_id", "is", null).not("is_restored", "is", true).gte("created_at", startISO).lt("created_at", endISO)],
    ["pembatalan pindah aksesoris", count("item_outflows").eq("outflow_type", "KEBUTUHAN").not("dest_laptop_id", "is", null).eq("is_restored", true).gte("restored_at", startISO).lt("restored_at", endISO)],
    ["sparepart service", count("accessory_outflows").eq("source_type", "service").eq("status", "active").gte("created_at", later(startISO, SPAREPART_START_ISO)).lt("created_at", endISO)],
    ["sparepart manual", count("service_orders").gt("biaya_sparepart", 0).gte("tanggal_masuk", SPAREPART_START_ISO.slice(0, 10))],
    ["retur supplier", count("item_returns").eq("is_restored", false).gte("created_at", startISO).lt("created_at", endISO)],
    ["pembatalan retur", count("item_returns").eq("is_restored", true).gte("restored_at", startISO).lt("restored_at", endISO)],
    ["slip gaji", count("salary_slips").eq("year", year).eq("month", month).eq("status", "FINALIZED")],
  ];
}

export async function findCappedSources(period: string): Promise<string[]> {
  const queries = countQueries(period);
  const results = await Promise.all(queries.map(([, q]) => q));
  const failed = queries.filter((_, i) => results[i].error || results[i].count === null).map(([label]) => label);
  if (failed.length > 0) {
    console.error("[alya] gagal menghitung data sumber:", failed.join(", "));
    throw new AlyaDataError("db", `Jumlah data ${failed.join(", ")} gagal dihitung, jadi belum pasti daftar draft POS lengkap.`);
  }
  return queries.filter((_, i) => (results[i].count ?? 0) >= POS_ROW_LIMIT).map(([label]) => label);
}
