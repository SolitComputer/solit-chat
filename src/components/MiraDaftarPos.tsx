"use client";
// Daftar baris di kartu Kelompok/Pos Mira (bisa sampai 300), dilipat per pos supaya chat tetap ringkas.
// Datanya dari metadata yang diisi KODE. Nomornya dipakai untuk koreksi ("no 3 itu Marketing").
import { posLabel } from "@/lib/mira/posPengeluaran";

type Baris = { no: number; ringkas: string; alasan: string; lama: string | null };

function kelompokkan(raw: unknown): Array<[string, Baris[]]> {
    const grup = new Map<string, Baris[]>();
    if (!Array.isArray(raw)) return [];
    raw.forEach((it, i) => {
        const label = posLabel(it?.kelompok, it?.pos);
        if (!label) return;
        const isi = grup.get(label) ?? [];
        isi.push({
            no: i + 1,
            ringkas: String(it?.ringkas ?? ""),
            alasan: String(it?.alasan ?? ""),
            lama: posLabel(it?.kelompok_lama, it?.pos_lama),
        });
        grup.set(label, isi);
    });
    return Array.from(grup);
}

export default function MiraDaftarPos({ raw }: { raw: unknown }) {
    const grup = kelompokkan(raw);
    if (grup.length === 0) return null;
    return (
        <div className="mt-2 flex flex-col gap-1.5">
            {grup.map(([label, baris]) => (
                <details key={label} className="rounded-lg ring-1 ring-[color:var(--border-default)]">
                    <summary className="cursor-pointer select-none px-3 py-2 text-[13px] font-semibold text-[color:var(--brand-700)]">
                        {label} ({baris.length} baris)
                    </summary>
                    <ul className="max-h-72 overflow-y-auto overscroll-contain border-t border-[color:var(--border-default)] px-3 py-1 text-[13px] leading-snug">
                        {baris.map((b) => (
                            <li key={b.no} className="flex gap-2 py-1">
                                <span className="w-8 shrink-0 text-right tabular-nums text-slate-500">{b.no}.</span>
                                <span className="min-w-0 break-words">
                                    {b.ringkas}
                                    {b.lama ? <span className="text-slate-500"> (ganti dari {b.lama})</span> : null}
                                    {b.alasan ? <span className="text-slate-500"> — {b.alasan}</span> : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                </details>
            ))}
        </div>
    );
}