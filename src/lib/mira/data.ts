// READ-ONLY data layer Mira. SELECT only ke tabel keuangan Solit POS.
// Semua tulisan hanya ke ai_cfo_*; TIDAK pernah menulis ke tabel POS.
//
// Mapping SESUAI SCHEMA REAL:
// - public.fund_requests: id, requester_id, requester_name, purpose, amount,
//   is_approved, is_rejected, is_executed, is_cancelled, created_at.
//   (TIDAK ada kolom kategori.)
// - public.cashflow_entries: direction, nominal, category, tanggal, keterangan,
//   cash_location, created_at.
// - public.cashflow_custom_categories: key, label (master kategori; opsional).
// - Anggaran per kategori: TIDAK ADA tabelnya → getSisaBudget() return null.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { AuthUser } from "@/lib/auth";

export type KasPosition = {
  kas: number;
  asOf: string; // ISO
} | null;

export type BudgetInfo = null;

export type RiwayatRow = {
  id: string;
  requester_id: string;
  requester_name: string | null;
  amount: number;
  purpose: string | null;
  status: "pending" | "approved" | "rejected" | "executed" | "cancelled";
  created_at: string;
};

export type RiwayatKategoriRow = {
  tanggal: string;
  nominal: number;
  category: string;
  keterangan: string | null;
  cash_location: string | null;
  direction: string;
};

// ---- Role helpers ----
const APPROVER_ROLES = new Set(["ADMIN", "CEO"]);
const CONFLICT_ROLES = new Set([
  "ADMIN",
  "CEO",
  "ACCOUNTING",
  "PURCHASING",
  "KEPALA_ADMIN_BARANG",
]);
// Visibilitas keuangan — role diambil dari JWT, JANGAN dari isi chat.
// Hanya role keuangan yang boleh lihat angka saldo kas & laporan keuangan.
// Semua role tetap boleh ajukan dana.
const FINANCE_ROLES = ["ADMIN", "ACCOUNTING", "PURCHASING"];

export function canApprove(roles: string[] | string): boolean {
  const arr = Array.isArray(roles) ? roles : [roles];
  return arr.some((r) => APPROVER_ROLES.has(String(r).toUpperCase()));
}
export function isConflictRole(roles: string[] | string): boolean {
  const arr = Array.isArray(roles) ? roles : [roles];
  return arr.some((r) => CONFLICT_ROLES.has(String(r).toUpperCase()));
}
export function canSeeFinance(role: string): boolean {
  return FINANCE_ROLES.includes(String(role ?? "").toUpperCase());
}

// Gate AKSES Mira — hanya ADMIN/CEO/ACCOUNTING/PURCHASING + semua role
// yang diawali "KEPALA". Role lain nggak boleh akses Mira sama sekali.
export function canUseMira(user: { role?: string; roles?: string[] }): boolean {
  const ALLOWED = new Set(["ADMIN", "CEO", "ACCOUNTING", "PURCHASING"]);
  const all = [user.role, ...(user.roles ?? [])]
    .filter(Boolean)
    .map((r) => String(r).toUpperCase());
  return all.some((r) => ALLOWED.has(r) || r.startsWith("KEPALA"));
}

// Gate LIHAT ANGKA KAS — lebih ketat daripada canSeeFinance (yang dipakai
// buat scoping pengajuan). Hanya ADMIN yang boleh lihat angka saldo kas;
// role lain tetap bisa pakai Mira & ajukan dana, tapi angka kas disembunyiin.
// Tambahin ACCOUNTING/PURCHASING ke ALLOWED kalau nanti dibutuhkan.
export function canSeeKas(user: { role?: string; roles?: string[] }): boolean {
  const ALLOWED = new Set(["ADMIN"]);
  const all = [user.role, ...(user.roles ?? [])]
    .filter(Boolean)
    .map((r) => String(r).toUpperCase());
  return all.some((r) => ALLOWED.has(r));
}
// Backwards compat (dipakai di tempat lain)
export function isAdminRole(roles: string[] | string): boolean {
  return isConflictRole(roles);
}

// ---- Deteksi arah direction (masuk vs keluar) sekali per proses ----
let dirCache: { in: Set<string>; out: Set<string>; detectedAt: string } | null = null;
const IN_PATTERN = /(mas\w*|in\b|income|credit|cr\b|penerimaan|pendapatan|revenue|deposit|top.?up|setor)/i;
const OUT_PATTERN = /(kel\w*|out\b|expense|debit|db\b|pengeluaran|penarikan|withdraw|bayar|biaya|cost)/i;

async function getDirectionBuckets(): Promise<{ in: Set<string>; out: Set<string> }> {
  if (dirCache) return dirCache;
  const inSet = new Set<string>();
  const outSet = new Set<string>();
  try {
    // Ambil sample distinct direction via LIMIT besar + Set di memory.
    // Supabase JS tidak expose DISTINCT langsung; cukup ambil kolom direction
    // dengan LIMIT yg wajar, lalu uniqueness di memory. Cepat & akurat.
    const { data } = await supabaseAdmin
      .from("cashflow_entries")
      .select("direction")
      .not("direction", "is", null)
      .limit(2000);
    const seen = new Set<string>();
    for (const r of (data ?? []) as any[]) {
      const v = String(r.direction ?? "").trim();
      if (!v || seen.has(v)) continue;
      seen.add(v);
      if (IN_PATTERN.test(v) && !OUT_PATTERN.test(v)) inSet.add(v);
      else if (OUT_PATTERN.test(v) && !IN_PATTERN.test(v)) outSet.add(v);
      else {
        // Ambigu → default ke keluar (defensif: lebih aman menghitung kas
        // under-estimate daripada over-estimate)
        outSet.add(v);
      }
    }
  } catch {
    /* biarkan kosong — caller akan dapat kas null */
  }
  dirCache = { in: inSet, out: outSet, detectedAt: new Date().toISOString() };
  return dirCache;
}

// ---- KAS ----
// JANGAN fetch semua row cashflow_entries ke JS (Supabase default limit 1000
// row → kas salah diam-diam). Pakai RPC `mira_kas_position` yang menghitung
// SUM(masuk) − SUM(keluar) di DB dan return net kas (bigint).
// RPC error → return null → Mira wajib ESKALASI.
export async function getKasPosition(): Promise<KasPosition> {
  try {
    const { data, error } = await supabaseAdmin.rpc("mira_kas_position");
    if (error || data == null) return null;
    return { kas: Number(data), asOf: new Date().toISOString() };
  } catch {
    return null;
  }
}

// ---- BUDGET — TIDAK ADA SISTEMNYA ----
export async function getSisaBudget(_kategori: string): Promise<BudgetInfo> {
  return null;
}

// ---- Riwayat Kategori (dari cashflow_entries) ----
export async function getRiwayatKategori(
  kategori: string,
  limit = 10
): Promise<RiwayatKategoriRow[]> {
  const buckets = await getDirectionBuckets();
  try {
    let q = supabaseAdmin
      .from("cashflow_entries")
      .select("direction,nominal,category,keterangan,cash_location,tanggal")
      .ilike("category", kategori)
      .order("tanggal", { ascending: false })
      .limit(limit);
    // Filter arah keluar kalau buckets.out nggak kosong — pengajuan dana
    // = outflow, jadi gauge kewajaran pakai outflow saja.
    if (buckets.out.size > 0) {
      q = q.in("direction", Array.from(buckets.out));
    }
    const { data } = await q;
    return ((data ?? []) as any[]).map((r) => ({
      tanggal: String(r.tanggal ?? r.created_at ?? ""),
      nominal: Number(r.nominal ?? 0),
      category: String(r.category ?? ""),
      keterangan: r.keterangan ? String(r.keterangan) : null,
      cash_location: r.cash_location ? String(r.cash_location) : null,
      direction: String(r.direction ?? ""),
    }));
  } catch {
    return [];
  }
}

// ---- Riwayat Pengajuan Dana (dari fund_requests) ----
function statusFromBooleans(r: any): RiwayatRow["status"] {
  if (r?.is_cancelled) return "cancelled";
  if (r?.is_rejected) return "rejected";
  if (r?.is_executed) return "executed";
  if (r?.is_approved) return "approved";
  return "pending";
}

export async function getRiwayatPengajuan(
  user: AuthUser,
  limit = 20
): Promise<RiwayatRow[]> {
  try {
    let q = supabaseAdmin
      .from("fund_requests")
      .select(
        "id, requester_id, requester_name, purpose, amount, is_approved, is_rejected, is_executed, is_cancelled, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(limit);
    // Role rendah → scoped ke dirinya sendiri. ADMIN/ACCOUNTING/PURCHASING → semua.
    if (!canSeeFinance(user.role)) {
      q = q.eq("requester_id", user.id);
    }
    const { data } = await q;
    return ((data ?? []) as any[]).map((r) => ({
      id: String(r.id ?? ""),
      requester_id: String(r.requester_id ?? ""),
      requester_name: r.requester_name ? String(r.requester_name) : null,
      amount: Number(r.amount ?? 0),
      purpose: r.purpose ? String(r.purpose) : null,
      status: statusFromBooleans(r),
      created_at: String(r.created_at ?? ""),
    }));
  } catch {
    return [];
  }
}

// ---- Indikasi split: jumlah pengajuan requester sama dalam N hari ----
export async function countSplitPengajuan(
  requesterId: string,
  days = 7
): Promise<number> {
  try {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const { count } = await supabaseAdmin
      .from("fund_requests")
      .select("*", { count: "exact", head: true })
      .eq("requester_id", requesterId)
      .gte("created_at", since.toISOString());
    return count ?? 0;
  } catch {
    return 0;
  }
}

