"use client";
// Profil Mira + halaman Memori. Admin/CEO: lihat, koreksi, hapus semua ingatan.
// Role lain: lihat & hapus ingatan tentang dirinya. Hak akses sebenarnya dijaga
// di /api/mira/memories; di sini hanya mengikuti yang dikirim server.
import { useCallback, useEffect, useState } from "react";
import { useBackCapture } from "@/lib/useBackCapture";

const MAX_ISI = 200; // sama dengan MAX_PANJANG_INGATAN di lib/mira/memory.ts

type Item = { id: string; isi: string; updated_at: string; diubah_nama: string | null };
type Orang = { user_id: string; nama: string; ingatan: Item[] };
type Memori = { admin: boolean; orang: Orang[]; hal: Item[] };
type Mode = { id: string; aksi: "ubah" | "hapus" } | null;

function tanggal(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", year: "numeric" });
}

// Panggil API; kalau gagal, lempar pesan yang bisa langsung ditampilkan.
async function panggil(url: string, init?: RequestInit): Promise<any> {
  let d: any = null;
  try {
    const r = await fetch(url, init);
    d = await r.json();
  } catch {
    throw new Error("Koneksi bermasalah. Coba lagi ya.");
  }
  if (!d?.success) throw new Error(d?.message ?? "Terjadi kendala. Coba lagi ya.");
  return d;
}

// Terapkan perubahan satu ingatan ke seluruh data. null = dihapus.
function gantiItem(m: Memori, id: string, baru: Item | null): Memori {
  const terap = (list: Item[]) => list.flatMap((x) => (x.id !== id ? [x] : baru ? [baru] : []));
  return {
    ...m,
    hal: terap(m.hal),
    orang: m.orang.map((o) => ({ ...o, ingatan: terap(o.ingatan) })).filter((o) => o.ingatan.length > 0),
  };
}

function BarisMemori({
  item,
  bolehUbah,
  mode,
  setMode,
  onSelesai,
}: {
  item: Item;
  bolehUbah: boolean;
  mode: Mode;
  setMode: (m: Mode) => void;
  onSelesai: (id: string, baru: Item | null) => void;
}) {
  const [teks, setTeks] = useState(item.isi);
  const [sibuk, setSibuk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const aksi = mode?.id === item.id ? mode.aksi : null;

  function buka(a: "ubah" | "hapus") {
    setTeks(item.isi);
    setError(null);
    setMode({ id: item.id, aksi: a });
  }

  async function jalankan() {
    setSibuk(true);
    setError(null);
    try {
      if (aksi === "ubah") {
        const d = await panggil("/api/mira/memories", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, isi: teks }),
        });
        onSelesai(item.id, d.ingatan as Item);
      } else {
        await panggil(`/api/mira/memories?id=${encodeURIComponent(item.id)}`, { method: "DELETE" });
        onSelesai(item.id, null);
      }
      setMode(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Terjadi kendala. Coba lagi ya.");
    } finally {
      setSibuk(false);
    }
  }

  const tombol = "rounded-full px-3 py-1.5 text-[13px] font-medium transition disabled:opacity-50";
  return (
    <li className="py-3">
      {aksi === "ubah" ? (
        <>
          <textarea
            value={teks}
            onChange={(e) => setTeks(e.target.value)}
            maxLength={MAX_ISI}
            rows={3}
            autoFocus
            disabled={sibuk}
            aria-label="Isi memori"
            className="w-full resize-none rounded-xl bg-[color:var(--surface-sunken)] px-3 py-2 text-[14px] text-slate-900 outline-none focus:bg-white focus:ring-2 focus:ring-[color:var(--ring-brand)]"
          />
          <div className="text-right text-[11.5px] text-slate-500">
            {teks.length}/{MAX_ISI}
          </div>
        </>
      ) : (
        <div className="break-words text-[14px] leading-snug text-slate-900">{item.isi}</div>
      )}

      {error && <div className="mt-1 text-[12.5px] text-red-600">{error}</div>}

      {aksi ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {aksi === "hapus" && <span className="mr-auto text-[13px] text-slate-700">Hapus memori ini?</span>}
          <button
            type="button"
            onClick={() => setMode(null)}
            disabled={sibuk}
            className={`${tombol} ${aksi === "ubah" ? "ml-auto" : ""} text-slate-600 hover:bg-slate-100`}
          >
            Batal
          </button>
          <button
            type="button"
            onClick={jalankan}
            disabled={sibuk || (aksi === "ubah" && (teks.trim().length < 5 || teks.trim() === item.isi))}
            className={`${tombol} text-white ${aksi === "hapus" ? "bg-red-600 hover:bg-red-700" : "bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)]"}`}
          >
            {sibuk ? "Memproses…" : aksi === "hapus" ? "Hapus" : "Simpan"}
          </button>
        </div>
      ) : (
        <div className="mt-1 flex items-center gap-1">
          <span className="mr-auto text-[12px] text-slate-500">
            {tanggal(item.updated_at)}
            {item.diubah_nama ? ` · dikoreksi ${item.diubah_nama}` : ""}
          </span>
          {bolehUbah && (
            <button type="button" onClick={() => buka("ubah")} className={`${tombol} text-[color:var(--brand-700)] hover:bg-[color:var(--brand-50)]`}>
              Ubah
            </button>
          )}
          <button type="button" onClick={() => buka("hapus")} className={`${tombol} text-red-600 hover:bg-red-50`}>
            Hapus
          </button>
        </div>
      )}
    </li>
  );
}

export default function MiraProfil({ onClose }: { onClose: () => void }) {
  const [memori, setMemori] = useState<Memori | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"orang" | "hal">("orang");
  const [cari, setCari] = useState("");
  const [mode, setMode] = useState<Mode>(null);

  // Tombol back HP / Esc: batalkan ubah/hapus dulu, baru tutup profil.
  useBackCapture(true, () => (mode ? setMode(null) : onClose()));

  const muat = useCallback(async () => {
    setError(null);
    try {
      const d = await panggil("/api/mira/memories");
      setMemori({ admin: d.admin === true, orang: d.orang ?? [], hal: d.hal ?? [] });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memuat memori.");
    }
  }, []);
  useEffect(() => {
    muat();
  }, [muat]);

  const admin = memori?.admin ?? false;
  const kunci = cari.trim().toLowerCase();
  const cocok = (list: Item[]) => list.filter((x) => x.isi.toLowerCase().includes(kunci));
  // Nama cocok → semua ingatan orang itu tampil; kalau tidak, saring isinya.
  const orang = (memori?.orang ?? [])
    .map((o) => (o.nama.toLowerCase().includes(kunci) ? o : { ...o, ingatan: cocok(o.ingatan) }))
    .filter((o) => o.ingatan.length > 0);
  const hal = cocok(memori?.hal ?? []);
  const kosong = tab === "orang" ? orang.length === 0 : hal.length === 0;

  const daftar = (list: Item[]) => (
    <ul className="divide-y divide-[color:var(--border-default)]">
      {list.map((x) => (
        <BarisMemori
          key={x.id}
          item={x}
          bolehUbah={admin}
          mode={mode}
          setMode={setMode}
          onSelesai={(id, baru) => setMemori((m) => (m ? gantiItem(m, id, baru) : m))}
        />
      ))}
    </ul>
  );

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-slate-100" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Profil Mira"
        className="flex h-full w-full flex-col overflow-hidden bg-white md:mx-auto md:max-w-2xl md:shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex min-h-[60px] shrink-0 items-center gap-3 border-b border-slate-100 bg-white px-2 py-2.5 text-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Kembali"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <div className="flex-1 text-[15px] font-semibold">Profil Mira</div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-50">
          <div className="flex flex-col items-center border-b border-slate-100 bg-white px-4 pb-5 pt-6">
            <img src="/mira-avatar.png" alt="Mira" className="h-24 w-24 rounded-full bg-white object-cover ring-1 ring-black/5" />
            <div className="mt-3 text-[20px] font-semibold leading-tight text-slate-900">Mira</div>
            <div className="mt-0.5 text-[13px] text-slate-500">CFO AI · menilai pengajuan dana</div>
          </div>

          <div className="mt-2 border-b border-slate-100 bg-white px-4 py-4">
            <div className="text-[15px] font-semibold text-slate-900">Memori</div>
            <p className="mt-0.5 text-[13px] text-slate-500">
              {admin
                ? "Yang Mira ingat dari obrolan. Memori tidak memengaruhi keputusan ACC atau tolak."
                : "Yang Mira ingat tentang kamu. Kalau ada yang salah, hapus saja atau bilang ke Mira."}
            </p>

            {error ? (
              <div className="py-8 text-center">
                <div className="text-[13.5px] text-slate-700">{error}</div>
                <button
                  type="button"
                  onClick={muat}
                  className="mt-3 rounded-full bg-[color:var(--brand-600)] px-4 py-1.5 text-[13px] font-medium text-white hover:bg-[color:var(--brand-700)]"
                >
                  Coba lagi
                </button>
              </div>
            ) : !memori ? (
              <div className="space-y-3 py-4" aria-label="Memuat memori">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded-lg bg-slate-100" />
                ))}
              </div>
            ) : (
              <>
                {admin && (
                  <>
                    <div className="mt-3 flex gap-2">
                      {(["orang", "hal"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          aria-pressed={tab === t}
                          onClick={() => {
                            setTab(t);
                            setMode(null);
                          }}
                          className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition ${
                            tab === t ? "bg-[color:var(--brand-600)] text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {t === "orang"
                            ? `Tentang orang (${memori.orang.reduce((n, o) => n + o.ingatan.length, 0)})`
                            : `Tentang perusahaan (${memori.hal.length})`}
                        </button>
                      ))}
                    </div>
                    <input
                      type="search"
                      value={cari}
                      onChange={(e) => setCari(e.target.value)}
                      placeholder={tab === "orang" ? "Cari nama atau isi memori" : "Cari isi memori"}
                      aria-label="Cari memori"
                      className="mt-3 w-full rounded-full bg-[color:var(--surface-sunken)] px-4 py-2 text-[14px] text-slate-900 outline-none focus:ring-2 focus:ring-[color:var(--ring-brand)]"
                    />
                  </>
                )}

                {kosong ? (
                  <div className="py-8 text-center text-[13.5px] text-slate-500">
                    {kunci ? "Tidak ada memori yang cocok." : "Belum ada memori."}
                  </div>
                ) : tab === "hal" ? (
                  <div className="mt-1">{daftar(hal)}</div>
                ) : (
                  orang.map((o) => (
                    <div key={o.user_id} className="mt-3">
                      {admin && <div className="text-[13px] font-semibold text-[color:var(--brand-700)]">{o.nama}</div>}
                      {daftar(o.ingatan)}
                    </div>
                  ))
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}