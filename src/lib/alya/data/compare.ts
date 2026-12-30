// Perbandingan dihitung DI SINI dari hasil POS, bukan oleh AI.
import type { LabaRugi, LabaRugiSection } from "@/lib/alya/types";

export type Change = { sekarang: number; pembanding: number; selisih: number; persen: number | null };
export type Driver = Change & { code: string; name: string; dampak_laba: number };

export function change(sekarang: number, pembanding: number): Change {
  const selisih = sekarang - pembanding;
  return { sekarang, pembanding, selisih, persen: pembanding === 0 ? null : (selisih / Math.abs(pembanding)) * 100 };
}

export function labaKotor(lr: LabaRugi): number {
  return lr.pendapatan.total - lr.modal_keluar.total;
}

function sectionDrivers(now: LabaRugiSection, base: LabaRugiSection, sign: 1 | -1): Driver[] {
  const codes = new Set([...now.rows, ...base.rows].map((r) => r.code));
  return [...codes].map((code) => {
    const a = now.rows.find((r) => r.code === code);
    const b = base.rows.find((r) => r.code === code);
    const c = change(a?.nominal ?? 0, b?.nominal ?? 0);
    return { ...c, code, name: a?.name ?? b?.name ?? code, dampak_laba: sign * c.selisih };
  });
}

export function compareLabaRugi(now: LabaRugi, base: LabaRugi) {
  const drivers = [
    ...sectionDrivers(now.pendapatan, base.pendapatan, 1),
    ...sectionDrivers(now.modal_keluar, base.modal_keluar, -1),
    ...sectionDrivers(now.operasional, base.operasional, -1),
    ...sectionDrivers(now.luar_operasional, base.luar_operasional, -1),
  ]
    .filter((d) => Math.round(d.dampak_laba) !== 0)
    .sort((a, b) => Math.abs(b.dampak_laba) - Math.abs(a.dampak_laba));

  return {
    ringkasan: [
      { label: "Pendapatan", ...change(now.pendapatan.total, base.pendapatan.total) },
      { label: "Modal Keluar", ...change(now.modal_keluar.total, base.modal_keluar.total) },
      { label: "Laba Kotor", ...change(labaKotor(now), labaKotor(base)) },
      { label: "Operasional", ...change(now.operasional.total, base.operasional.total) },
      { label: "Di Luar Operasional", ...change(now.luar_operasional.total, base.luar_operasional.total) },
      { label: "Laba Bersih", ...change(now.laba_operasional, base.laba_operasional) },
      { label: "Laba Ditahan", ...change(now.laba_ditahan.total, base.laba_ditahan.total) },
      { label: "Total Laba (Akhir)", ...change(now.total_laba, base.total_laba) },
    ],
    drivers,
  };
}
