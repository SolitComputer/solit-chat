// Baca jurnal langsung dari database, HANYA SELECT. Dipakai untuk isi jurnal dan
// pengecekan karena query halaman Jurnal di POS tidak dipaginasi.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { AlyaDataError } from "@/lib/alya/errors";
import type { Account, JournalEntry, JournalLine } from "@/lib/alya/types";

const PAGE_SIZE = 1000;
const MAX_PAGES = 500;
const SOURCE_BATCH = 60;
const ENTRY_SELECT =
  "id, period, tanggal, keterangan, ref, journal_no, source_type, source_id, source_category, branch, is_closing, is_edited, lines:journal_lines(account_code, side, nominal)";

type PageResult = PromiseLike<{ data: unknown; error: { message: string } | null }>;

// Paginasi urut kolom unik: halaman berikutnya mulai SETELAH nilai terakhir, dan
// baru berhenti saat kosong. Error di tengah = gagal total, supaya hasil yang
// belum lengkap tidak pernah dipakai.
async function readAll<T>(label: string, key: keyof T & string, page: (after: string | null) => PageResult): Promise<T[]> {
  const all: T[] = [];
  let after: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const { data, error } = await page(after);
    if (error) {
      console.error(`[alya] gagal membaca ${label}:`, error.message);
      throw new AlyaDataError("db", `Gagal membaca ${label} dari database, jadi hasilnya tidak saya pakai.`);
    }
    const rows = (data ?? []) as T[];
    if (rows.length === 0) return all;
    all.push(...rows);
    after = String(rows[rows.length - 1][key]);
  }
  throw new AlyaDataError("db", `Data ${label} terlalu banyak untuk dibaca sekaligus.`);
}

type RawEntry = Omit<JournalEntry, "lines"> & {
  lines: { account_code: string; side: JournalLine["side"]; nominal: number | string }[] | null;
};

function toEntry(e: RawEntry): JournalEntry {
  return {
    ...e,
    keterangan: e.keterangan ?? "",
    is_closing: e.is_closing === true,
    is_edited: e.is_edited === true,
    lines: (e.lines ?? []).map((l) => ({ ...l, nominal: Number(l.nominal) })),
  };
}

const entriesQuery = () => supabaseAdmin.from("journal_entries").select(ENTRY_SELECT);

async function readEntries(
  filter: (q: ReturnType<typeof entriesQuery>) => ReturnType<typeof entriesQuery>
): Promise<JournalEntry[]> {
  const rows = await readAll<RawEntry>("jurnal", "id", (after) => {
    const q = filter(entriesQuery());
    return (after ? q.gt("id", after) : q).order("id", { ascending: true }).limit(PAGE_SIZE);
  });
  return rows.map(toEntry);
}

export function loadEntriesByPeriod(period: string): Promise<JournalEntry[]> {
  return readEntries((q) => q.eq("period", period));
}

export function loadEntriesByDate(from: string, to: string): Promise<JournalEntry[]> {
  return readEntries((q) => q.gte("tanggal", from).lte("tanggal", to));
}

async function inBatches(ids: string[], read: (batch: string[]) => Promise<JournalEntry[]>): Promise<JournalEntry[]> {
  const unique = [...new Set(ids)];
  const all: JournalEntry[] = [];
  for (let i = 0; i < unique.length; i += SOURCE_BATCH) all.push(...(await read(unique.slice(i, i + SOURCE_BATCH))));
  return all;
}

export function loadEntriesBySource(sourceType: string, sourceIds: string[]): Promise<JournalEntry[]> {
  return inBatches(sourceIds, (batch) =>
    readEntries((q) => q.eq("source_type", sourceType).in("source_id", batch))
  );
}

// Semua jurnal milik satu service: id polos + akhiran __DP1, __PELUNASAN, dst.
export function loadServiceEntries(serviceIds: string[]): Promise<JournalEntry[]> {
  const safeIds = serviceIds.filter((id) => /^[A-Za-z0-9-]+$/.test(id));
  return inBatches(safeIds, (batch) =>
    readEntries((q) =>
      q.eq("source_type", "SERVICE").or(batch.map((id) => `source_id.eq.${id},source_id.like.${id}__*`).join(","))
    )
  );
}

export function loadAccounts(): Promise<Account[]> {
  return readAll<Account>("daftar akun", "code", (after) => {
    const q = supabaseAdmin.from("chart_of_accounts").select("code, name, type");
    return (after ? q.gt("code", after) : q).order("code", { ascending: true }).limit(PAGE_SIZE);
  });
}

export function totalSide(lines: JournalLine[], side: JournalLine["side"]): number {
  return lines.reduce((s, l) => (l.side === side ? s + l.nominal : s), 0);
}
