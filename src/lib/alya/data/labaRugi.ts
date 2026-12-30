import { invalidPosData, posGet } from "@/lib/alya/data/posClient";
import type { AlyaActor, LabaRugi, LabaRugiSection } from "@/lib/alya/types";

const SECTIONS = ["pendapatan", "modal_keluar", "operasional", "luar_operasional", "laba_ditahan"] as const;

function isSection(v: unknown): v is LabaRugiSection {
  const s = v as LabaRugiSection | null;
  return !!s && Number.isFinite(s.total) && Array.isArray(s.rows) && s.rows.every((r) => Number.isFinite(r?.nominal));
}

export async function getLabaRugi(actor: AlyaActor, period: string): Promise<LabaRugi> {
  const { data } = (await posGet(actor, "labaRugi", { period })) as { data?: LabaRugi };
  if (
    !data ||
    data.period !== period ||
    !SECTIONS.every((k) => isSection(data[k])) ||
    !Number.isFinite(data.laba_operasional) ||
    !Number.isFinite(data.total_laba)
  ) {
    throw invalidPosData();
  }
  return data;
}
