import { loadAccounts } from "@/lib/alya/data/jurnal";
import { invalidPosData, posGet } from "@/lib/alya/data/posClient";
import { AlyaDataError } from "@/lib/alya/errors";
import { periodLabel } from "@/lib/alya/period";
import type { AlyaActor, Neraca } from "@/lib/alya/types";

const normalizeName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

// GET neraca di POS otomatis MEMBUAT akun "Laba <Bulan>" kalau belum ada. Alya
// hanya boleh membaca, jadi pastikan akun itu sudah ada sebelum memanggilnya.
async function assertLabaAccountExists(period: string): Promise<void> {
  const target = normalizeName(`Laba ${periodLabel(period)}`);
  const accounts = await loadAccounts();
  if (accounts.some((a) => a.type === "MODAL" && normalizeName(a.name) === target)) return;
  throw new AlyaDataError(
    "laba_account_missing",
    `Neraca ${periodLabel(period)} belum pernah dibuka di POS, jadi akun "Laba ${periodLabel(period)}" belum ada. Buka dulu tab Neraca bulan itu di modul Akuntansi POS, lalu tanya saya lagi.`
  );
}

export async function getNeraca(actor: AlyaActor, period: string): Promise<Neraca> {
  await assertLabaAccountExists(period);
  const { data } = (await posGet(actor, "neraca", { period })) as { data?: Neraca };
  if (
    !data ||
    !Array.isArray(data.rows) ||
    !data.rows.every((r) => Number.isFinite(r?.debit) && Number.isFinite(r?.kredit)) ||
    !data.totals ||
    ![data.totals.debit, data.totals.kredit, data.totals.selisih].every(Number.isFinite)
  ) {
    throw invalidPosData();
  }
  return data;
}
