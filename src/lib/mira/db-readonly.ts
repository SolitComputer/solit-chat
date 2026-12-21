// Read-only database access untuk Mira (AI CFO).
// Pakai koneksi TERPISAH dari env MIRA_RO_DATABASE_URL — Postgres role
// yang HANYA punya SELECT. Bukan supabaseAdmin/service_role.
//
// KEAMANAN:
// - Hanya 1 statement SELECT (atau WITH ... SELECT). INSERT/UPDATE/DELETE/
//   DROP/ALTER/TRUNCATE/GRANT/CREATE/COPY ditolak keras.
// - statement_timeout 8 detik.
// - Auto-LIMIT 500 kalau query tidak punya LIMIT.
// - Kolom sensitif (password/hash/token/secret) dibuang dari schema summary.
// - Gate akses di KODE caller (ADMIN/CEO only), bukan dari LLM.
import { Pool, type PoolClient } from "pg";

// ---- Singleton pool ----
let pool: Pool | null = null;

export function getMiraDb(): Pool | null {
  if (pool) return pool;
  const url = process.env.MIRA_RO_DATABASE_URL;
  if (!url || url.length < 10) return null;
  pool = new Pool({
    connectionString: url,
    max: 3,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  });
  pool.on("error", (err) => {
    console.error("[mira-db-ro] pool error:", err.message);
  });
  return pool;
}

// ---- Validasi query ----
const FORBIDDEN_RE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|GRANT|REVOKE|CREATE|COPY|EXECUTE|CALL|DO|LISTEN|NOTIFY|VACUUM|ANALYZE|REINDEX|CLUSTER|REFRESH|SET\s+ROLE|SET\s+SESSION|RESET)\b/i;

const COMMENT_RE = /--|\/\*|\*\//;

export function validateSelectOnly(sql: string): { ok: boolean; reason?: string } {
  const trimmed = sql.trim().replace(/;\s*$/, "");

  if (trimmed.includes(";")) {
    return { ok: false, reason: "Hanya 1 statement yang diizinkan (tidak boleh ada titik-koma ganda)." };
  }

  if (COMMENT_RE.test(trimmed)) {
    return { ok: false, reason: "Komentar SQL tidak diizinkan." };
  }

  if (FORBIDDEN_RE.test(trimmed)) {
    return { ok: false, reason: "Hanya SELECT yang diizinkan. Statement pengubah data ditolak." };
  }

  const upper = trimmed.toUpperCase().replace(/\s+/g, " ");
  if (!upper.startsWith("SELECT") && !upper.startsWith("WITH")) {
    return { ok: false, reason: "Query harus diawali SELECT atau WITH." };
  }

  return { ok: true };
}

function ensureLimit(sql: string, maxRows = 500): string {
  const upper = sql.toUpperCase().replace(/\s+/g, " ");
  if (/\bLIMIT\s+\d/i.test(upper)) return sql;
  return sql.replace(/;\s*$/, "") + ` LIMIT ${maxRows}`;
}

// ---- Eksekusi read-only ----
const TIMEOUT_MS = 8_000;
const MAX_ROWS = 500;
const MAX_RESULT_CHARS = 32_000;

export type QueryResult = {
  ok: true;
  rows: Record<string, unknown>[];
  rowCount: number;
  truncated: boolean;
} | {
  ok: false;
  error: string;
};

export async function runReadOnlyQuery(sql: string): Promise<QueryResult> {
  const v = validateSelectOnly(sql);
  if (!v.ok) return { ok: false, error: v.reason! };

  const db = getMiraDb();
  if (!db) return { ok: false, error: "Koneksi database read-only belum dikonfigurasi (MIRA_RO_DATABASE_URL)." };

  const finalSql = ensureLimit(sql, MAX_ROWS);

  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query(`SET statement_timeout = '${TIMEOUT_MS}ms'`);
    await client.query("SET TRANSACTION READ ONLY");

    const result = await client.query(finalSql);
    const rows = (result.rows ?? []) as Record<string, unknown>[];

    // Filter kolom sensitif dari hasil
    const filtered = rows.map(stripSensitiveCols);

    // Batasi ukuran result
    let jsonLen = 0;
    let truncated = false;
    const capped: Record<string, unknown>[] = [];
    for (const row of filtered) {
      const s = JSON.stringify(row);
      jsonLen += s.length;
      if (jsonLen > MAX_RESULT_CHARS) {
        truncated = true;
        break;
      }
      capped.push(row);
    }

    return { ok: true, rows: capped, rowCount: rows.length, truncated };
  } catch (err: any) {
    const msg = String(err?.message ?? err);
    if (msg.includes("statement timeout") || msg.includes("canceling statement")) {
      return { ok: false, error: "Query timeout (maks 8 detik). Coba query yang lebih spesifik atau pakai LIMIT." };
    }
    return { ok: false, error: `Query error: ${msg.slice(0, 300)}` };
  } finally {
    client?.release();
  }
}

// ---- Kolom sensitif blacklist ----
const SENSITIVE_COL_RE =
  /\b(password|passwd|pwd|hash|token|secret|api_key|apikey|device_token|refresh_token|access_token|private_key|credentials?)\b/i;

function stripSensitiveCols(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!SENSITIVE_COL_RE.test(k)) out[k] = v;
  }
  return out;
}

// ---- Schema summary (cached) ----
const BLACKLIST_TABLES = new Set([
  "auth.users",
  "auth.sessions",
  "auth.refresh_tokens",
  "auth.mfa_factors",
  "auth.mfa_challenges",
  "auth.mfa_amr_claims",
  "auth.identities",
  "auth.sso_providers",
  "auth.sso_domains",
  "auth.saml_providers",
  "auth.saml_relay_states",
  "auth.flow_state",
  "device_tokens",
  "push_subscriptions",
]);

const BLACKLIST_COLS = SENSITIVE_COL_RE;

let schemaCache: { summary: string; fetchedAt: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000; // 10 menit

export async function getSchemaSummary(): Promise<string | null> {
  if (schemaCache && Date.now() - schemaCache.fetchedAt < CACHE_TTL) {
    return schemaCache.summary;
  }

  const db = getMiraDb();
  if (!db) return null;

  let client: PoolClient | null = null;
  try {
    client = await db.connect();
    await client.query(`SET statement_timeout = '5000ms'`);

    const { rows } = await client.query(`
      SELECT table_schema, table_name, column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_schema IN ('public')
      ORDER BY table_schema, table_name, ordinal_position
    `);

    const tables = new Map<string, string[]>();
    for (const r of rows as any[]) {
      const fqn = `${r.table_schema}.${r.table_name}`;
      if (BLACKLIST_TABLES.has(fqn) || BLACKLIST_TABLES.has(r.table_name)) continue;
      if (BLACKLIST_COLS.test(r.column_name)) continue;

      const key = r.table_name as string;
      if (!tables.has(key)) tables.set(key, []);
      tables.get(key)!.push(r.column_name);
    }

    const lines: string[] = [];
    for (const [tbl, cols] of tables) {
      lines.push(`${tbl}(${cols.join(", ")})`);
    }

    const summary = lines.join("\n");
    schemaCache = { summary, fetchedAt: Date.now() };
    return summary;
  } catch (err: any) {
    console.error("[mira-db-ro] schema summary error:", err?.message ?? err);
    return null;
  } finally {
    client?.release();
  }
}
