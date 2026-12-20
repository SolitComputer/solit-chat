// Pure access-control helpers Melody (AI CEO) — WAJIB bebas import server
// (supabaseAdmin, firebase-admin, @anthropic-ai/sdk, dll). File ini di-import
// juga oleh komponen client (Sidebar). Kalau nambah helper di sini, pastikan
// nggak nyentuh module server-only.
//
// Diport dari src/lib/permissions.ts di Solit POS (AI_CEO_ROLES,
// AI_ASSISTANT_ROLES, CASHFLOW_ROLES) + src/lib/aiCeo.ts (ROLE_TOOL_WHITELIST).
// Semua string role di-lowercase/uppercase konsisten saat compare; sumber
// kebenaran role = JWT (withAuth), bukan isi chat.

// ─── Role grouping (mirror POS) ────────────────────────────────────────────

// Mode "full" — semua tool analisa dibuka (port dari AI_CEO_ROLES di POS).
const AI_CEO_ROLES = new Set(["ADMIN", "ASISTEN_CEO", "PROGRAMMER"]);

// Role yang boleh menyuruh Melody meneruskan arahan ke KEPALA divisi.
// Sumber role SELALU dari JWT (user.role + user.roles), BUKAN isi chat.
const COMMAND_RELAY_ROLES = new Set(["ADMIN", "CEO"]);

// Yang boleh lihat data cashflow (port dari CASHFLOW_ROLES di POS).
// Dicek LAGI di tool handler sebelum eksekusi (defense in depth).
const CASHFLOW_ROLES = new Set([
  "ADMIN",
  "PROGRAMMER",
  "ACCOUNTING",
  "PURCHASING",
  "SOLIT_JOGJA",
]);

// ─── Tool whitelist per role (port verbatim dari aiCeo.ts POS) ─────────────
// Mode member_chat: tool yang dikirim ke model + dicek ulang saat eksekusi.
// Fallback PKL → parent role (lihat resolveRoleToolWhitelist di bawah).
export const ROLE_TOOL_WHITELIST: Record<string, string[]> = {
  // Sales family
  CREW_SALES: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  SOTECH: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  ONPOINT: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  KEPALA_SALES: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  KEPALA_ZENITH: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  KEPALA_SOTECH: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  KEPALA_ONPOINT: ["get_ready_stock", "get_ready_units", "get_recent_transactions", "get_accessory_stock"],
  // Teknisi family
  TEKNISI: ["get_minus_stock", "get_ready_stock", "get_ready_units", "get_accessory_stock"],
  KEPALA_TEKNISI: ["get_minus_stock", "get_ready_stock", "get_ready_units", "get_accessory_stock"],
  // Pengelola family
  PENGELOLA_BARANG: ["get_ready_stock", "get_ready_units", "get_minus_stock", "get_accessory_stock"],
  KEPALA_PENGELOLA_BARANG: ["get_ready_stock", "get_ready_units", "get_minus_stock", "get_accessory_stock"],
  // Penyedia family
  PENYEDIA_BARANG: ["get_ready_stock", "get_ready_units", "get_minus_stock"],
  KEPALA_PENYEDIA_BARANG: ["get_ready_stock", "get_ready_units", "get_minus_stock"],
  // Marketing family
  MARKETING: ["get_ready_stock", "get_ready_units", "get_dashboard_stats", "get_accessory_stock"],
  KEPALA_MARKETING: ["get_ready_stock", "get_ready_units", "get_dashboard_stats", "get_accessory_stock"],
  KONTEN: ["get_ready_stock", "get_ready_units", "get_dashboard_stats", "get_accessory_stock"],
  // Finance
  ACCOUNTING: ["get_dashboard_stats", "get_cashflow_summary", "get_recent_transactions", "get_ready_stock"],
  PURCHASING: ["get_dashboard_stats", "get_cashflow_summary", "get_recent_transactions", "get_ready_stock"],
  // Others
  PENGANTARAN: ["get_ready_stock", "get_ready_units"],
  CUSTOMER_SERVICE: ["get_ready_stock", "get_ready_units", "get_accessory_stock", "get_minus_stock"],
  KEBERSIHAN: [],
};

// Tool yang SELALU dapat dipakai siapa saja di mode member_chat (common tools).
// Port verbatim dari aiCeo.ts POS: get_attendance_summary & get_overtime_summary
// dipaksa args.nama = nama user sendiri di engine.
export const MEMBER_COMMON_TOOLS: string[] = [
  "get_attendance_summary",
  "get_overtime_summary",
];

// ─── Helpers ───────────────────────────────────────────────────────────────

function upperRoles(user: { role?: string; roles?: string[] }): string[] {
  return [user.role, ...(user.roles ?? [])]
    .filter(Boolean)
    .map((r) => String(r).toUpperCase());
}

// SEMUA karyawan terautentikasi boleh pakai Melody (port AI_ASSISTANT_ROLES=ALL_ROLES).
// Argumen null → tolak (user belum login).
export function canUseMelody(user: { role?: string; roles?: string[] } | null | undefined): boolean {
  if (!user) return false;
  return upperRoles(user).length > 0;
}

export type MelodyTier = "full" | "member";

// Mode "full" = AI_CEO_ROLES. Role lain → "member" (tool-tool di-filter).
export function melodyTier(user: { role?: string; roles?: string[] }): MelodyTier {
  const roles = upperRoles(user);
  return roles.some((r) => AI_CEO_ROLES.has(r)) ? "full" : "member";
}

// Boleh akses tool cashflow? Dicek di tool handler (defense in depth).
// Sumber role = argumen (yang dibawa engine dari JWT), BUKAN dari chat text.
export function canUseCashflowTool(roles: string[]): boolean {
  return roles.some((r) => CASHFLOW_ROLES.has(String(r).toUpperCase()));
}

// CEO/Admin/Asisten CEO boleh menyuruh Melody meneruskan arahan ke KEPALA
// divisi. Sumber role = JWT (yang dibawa engine/route), BUKAN dari chat text.
export function canCommandRelay(
  user: { role?: string; roles?: string[] } | null | undefined
): boolean {
  if (!user) return false;
  const roles = upperRoles(user);
  return roles.some((r) => COMMAND_RELAY_ROLES.has(r));
}

// Mapping "divisi/tim" yang disebut user → role KEPALA_* tujuan relay.
// NAMA ROLE HARUS SESUAI YANG BENER-BENER ADA di codebase (lihat
// ROLE_TOOL_WHITELIST di atas + daftar role Mira/POS). Jangan karang nama role.
// Satu divisi boleh punya >1 role target (mis. "sales" bisa include brand-brand
// sales kalau diperluas). Alias dibanding case-insensitive, word-boundary.
export const DIVISION_TO_HEAD_ROLES: {
  aliases: string[];
  roles: string[];
  label: string;
}[] = [
  // Sales family — "sales"/"penjualan" → KEPALA_SALES.
  {
    aliases: ["sales", "tim sales", "team sales", "crew sales", "divisi sales", "penjualan"],
    roles: ["KEPALA_SALES"],
    label: "Sales",
  },
  // Teknisi family
  {
    aliases: ["teknisi", "tim teknisi", "team teknisi", "service", "servis"],
    roles: ["KEPALA_TEKNISI"],
    label: "Teknisi",
  },
  // Marketing family — konten/cc berada di bawah marketing, satu kepala.
  {
    aliases: ["marketing", "tim marketing", "team marketing", "pemasaran"],
    roles: ["KEPALA_MARKETING"],
    label: "Marketing",
  },
  {
    aliases: ["konten", "content", "content creator", "cc", "creative"],
    roles: ["KEPALA_CC"],
    label: "Konten/CC",
  },
  // Barang family — 3 role kepala berbeda.
  {
    aliases: ["pengelola barang", "tim pengelola barang", "team pengelola barang"],
    roles: ["KEPALA_PENGELOLA_BARANG"],
    label: "Pengelola Barang",
  },
  {
    aliases: ["penyedia barang", "tim penyedia barang", "team penyedia barang"],
    roles: ["KEPALA_PENYEDIA_BARANG"],
    label: "Penyedia Barang",
  },
  {
    aliases: ["admin barang", "adbar", "tim admin barang", "team admin barang", "inventory"],
    roles: ["KEPALA_ADMIN_BARANG"],
    label: "Admin Barang",
  },
];

// Return mapping divisi target → role KEPALA + label buat ditampilkan.
// Cari alias terpanjang dulu (misal "pengelola barang" harus menang atas "barang"
// kalau aliasnya diperluas). null kalau tidak ada yang cocok → Melody minta CEO
// klarifikasi, JANGAN broadcast ke role sembarangan.
export function matchDivisionToHeadRoles(
  text: string
): { label: string; roles: string[] } | null {
  const t = String(text ?? "").toLowerCase();
  if (!t) return null;
  const sorted = DIVISION_TO_HEAD_ROLES.slice().sort((a, b) => {
    const maxA = a.aliases.reduce((m, x) => Math.max(m, x.length), 0);
    const maxB = b.aliases.reduce((m, x) => Math.max(m, x.length), 0);
    return maxB - maxA;
  });
  for (const m of sorted) {
    for (const alias of m.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^a-z0-9_])${escaped}([^a-z0-9_]|$)`, "i");
      if (re.test(t)) return { label: m.label, roles: m.roles };
    }
  }
  return null;
}

// Resolve whitelist tool buat 1 role, dengan fallback PKL → parent role
// (port fallback dari aiCeo.ts POS: userRole === "PKL" ? "CREW_SALES" : .replace("PKL_","")).
// Return array baru (bukan reference ke konstanta) biar aman di-mutate caller.
export function resolveRoleToolWhitelist(userRole: string): string[] {
  const direct = ROLE_TOOL_WHITELIST[userRole];
  if (direct) return [...direct];
  if (userRole.startsWith("PKL")) {
    const parent = userRole === "PKL" ? "CREW_SALES" : userRole.replace("PKL_", "");
    const parentList = ROLE_TOOL_WHITELIST[parent];
    if (parentList) return [...parentList];
  }
  return [];
}
