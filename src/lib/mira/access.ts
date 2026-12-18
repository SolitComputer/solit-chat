// Pure access-control helpers Mira — WAJIB bebas import server (supabaseAdmin,
// firebase-admin, @anthropic-ai/sdk, dll). File ini di-import juga oleh
// komponen client (Sidebar, page /mira). Kalau nambah helper di sini,
// pastikan nggak nyentuh module server-only.
//
// Server-side (data.ts, decide.ts, API routes, server pages) tetap boleh
// import helper ini — langsung dari sini, atau via re-export dari data.ts
// untuk kompatibilitas kode lama yang sudah ada.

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
