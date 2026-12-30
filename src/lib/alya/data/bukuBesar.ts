import { getNeraca } from "@/lib/alya/data/neraca";
import { invalidPosData, posGet } from "@/lib/alya/data/posClient";
import { AlyaDataError, safeErrorMessage } from "@/lib/alya/errors";
import type { Account, AlyaActor, BukuBesar, Neraca } from "@/lib/alya/types";

type PosBukuBesar = {
  account: { code: string; name: string };
  saldo_awal: number;
  totals: { debit: number; kredit: number; saldo_akhir: number };
};

// Kode persis → nama persis → nama mengandung kata yang dicari.
export function findAccounts(accounts: Account[], query: string): Account[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const byCode = accounts.filter((a) => a.code === q);
  if (byCode.length > 0) return byCode;
  const exact = accounts.filter((a) => a.name.trim().toLowerCase() === q);
  return exact.length > 0 ? exact : accounts.filter((a) => a.name.toLowerCase().includes(q));
}

async function readBukuBesar(actor: AlyaActor, code: string, period: string): Promise<PosBukuBesar> {
  const { data } = (await posGet(actor, "bukuBesar", { period, account_code: code })) as { data?: PosBukuBesar };
  if (
    !data?.account ||
    data.account.code !== code ||
    ![data.saldo_awal, data.totals?.debit, data.totals?.kredit, data.totals?.saldo_akhir].every(Number.isFinite)
  ) {
    throw invalidPosData();
  }
  return data;
}

function matchesNeraca(ledger: PosBukuBesar, neraca: Neraca): boolean {
  const row = neraca.rows.find((r) => r.code === ledger.account.code);
  const saldoNeraca = row ? row.debit - row.kredit : 0;
  return Math.abs(saldoNeraca - ledger.totals.saldo_akhir) < 1;
}

export async function getBukuBesar(actor: AlyaActor, code: string, period: string): Promise<BukuBesar> {
  // Dicoba dua kali: jurnal baru bisa masuk tepat di antara dua pengambilan.
  for (let attempt = 0; attempt < 2; attempt++) {
    const [ledger, neraca] = await Promise.all([
      readBukuBesar(actor, code, period),
      getNeraca(actor, period).catch((err: unknown) => safeErrorMessage(err)),
    ]);
    if (typeof neraca === "string" || matchesNeraca(ledger, neraca)) {
      return {
        account: ledger.account,
        saldo_awal: ledger.saldo_awal,
        ...ledger.totals,
        belum_dicocokkan: typeof neraca === "string" ? neraca : null,
      };
    }
  }
  throw new AlyaDataError(
    "mismatch",
    `Saldo akhir akun ${code} di Buku Besar tidak sama dengan Neraca POS, jadi angkanya tidak saya tampilkan. Tolong cek kedua halaman itu di POS.`
  );
}
