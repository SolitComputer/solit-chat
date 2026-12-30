"use client";
// Penggambar diagram alur Mira. Spesifikasi datang dari metadata.chart (jenis "diagram"),
// sudah divalidasi server — divalidasi ULANG di sini supaya metadata rusak tidak bikin
// crash; kalau tidak valid, komponen diam. Posisi dihitung dagre, gambarnya SVG biasa.
import { useEffect, useMemo, useRef } from "react";
import { Graph, layout } from "@dagrejs/dagre";
import { validateDiagramSpec, type JenisLangkah, type MiraDiagramSpec } from "@/lib/mira/diagram";

type Titik = { x: number; y: number };
type Kotak = Titik & { id: string; w: number; h: number; jenis: JenisLangkah; baris: string[] };
type Garis = { d: string; kepala: string; label: string; lx: number; ly: number; lw: number };
type Gambar = { w: number; h: number; silang: number; kotak: Kotak[]; garis: Garis[] };

const FONT = 13;
const TINGGI_BARIS = 17;
const LEBAR_HURUF = 7; // perkiraan aman untuk font 13px
const LEBAR_KAPITAL = 8.8; // huruf besar lebih lebar (mis. "MENUNGGU_SPAREPART")
const TEPI = 12;

const WARNA: Record<JenisLangkah, { isi: string; garis: string; teks: string }> = {
  mulai: { isi: "#0d9488", garis: "#0d9488", teks: "#ffffff" },
  proses: { isi: "#ffffff", garis: "#94a3b8", teks: "#1e293b" },
  keputusan: { isi: "#fef3c7", garis: "#d97706", teks: "#78350f" },
  selesai: { isi: "#e2e8f0", garis: "#64748b", teks: "#1e293b" },
};

// Pecah teks per kata supaya muat; kata yang kepanjangan dipotong.
function pecahBaris(teks: string, maks: number): string[] {
  const out: string[] = [];
  let kini = "";
  for (const kata of teks.split(" ").flatMap((k) => k.match(new RegExp(`.{1,${maks}}`, "gu")) ?? [])) {
    const gabung = kini ? `${kini} ${kata}` : kata;
    if (gabung.length <= maks) kini = gabung;
    else {
      out.push(kini);
      kini = kata;
    }
  }
  if (kini) out.push(kini);
  return out;
}

function ukuran(jenis: JenisLangkah, teks: string): { w: number; h: number; baris: string[] } {
  const baris = pecahBaris(teks, jenis === "keputusan" ? 16 : 22);
  const lebar = Math.max(
    ...baris.map((b) => [...b].reduce((n, h) => n + (/[A-Z]/.test(h) ? LEBAR_KAPITAL : LEBAR_HURUF), 0))
  );
  const tinggi = baris.length * TINGGI_BARIS;
  // Belah ketupat: teks harus muat di tengah, jadi kotaknya lebih besar.
  if (jenis === "keputusan") return { w: Math.max(120, lebar * 1.55 + 24), h: tinggi * 1.9 + 28, baris };
  return { w: Math.max(96, lebar + 28), h: tinggi + 20, baris };
}

// Titik potong garis (pusat → arah) dengan tepi belah ketupat.
function tepiKetupat(k: Kotak, arah: Titik): Titik {
  const dx = arah.x - k.x;
  const dy = arah.y - k.y;
  const skala = Math.abs(dx) / (k.w / 2) + Math.abs(dy) / (k.h / 2);
  return skala === 0 ? { x: k.x, y: k.y } : { x: k.x + dx / skala, y: k.y + dy / skala };
}

// Garis patah dengan sudut membulat.
function jalur(t: Titik[]): string {
  let d = `M${t[0].x},${t[0].y}`;
  for (let i = 1; i < t.length - 1; i++) {
    const a = { x: (t[i - 1].x + t[i].x) / 2, y: (t[i - 1].y + t[i].y) / 2 };
    const b = { x: (t[i].x + t[i + 1].x) / 2, y: (t[i].y + t[i + 1].y) / 2 };
    d += ` L${a.x},${a.y} Q${t[i].x},${t[i].y} ${b.x},${b.y}`;
  }
  const akhir = t[t.length - 1];
  return `${d} L${akhir.x},${akhir.y}`;
}

// Kepala panah di ujung garis, searah ruas terakhir.
function kepalaPanah(t: Titik[]): string {
  const b = t[t.length - 1];
  const a = t[t.length - 2] ?? b;
  const sudut = Math.atan2(b.y - a.y, b.x - a.x);
  const sisi = (s: number) => `${b.x - 9 * Math.cos(sudut + s)},${b.y - 9 * Math.sin(sudut + s)}`;
  return `${b.x},${b.y} ${sisi(0.42)} ${sisi(-0.42)}`;
}

// Dua ruas garis berpotongan?
function potong(a: Titik, b: Titik, c: Titik, d: Titik): boolean {
  const sisi = (p: Titik, q: Titik, r: Titik) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return sisi(a, b, c) * sisi(a, b, d) < 0 && sisi(c, d, a) * sisi(c, d, b) < 0;
}

// Berapa kali garis-garis saling menyilang — makin sedikit makin enak dibaca.
function hitungSilang(semua: Titik[][]): number {
  let n = 0;
  semua.forEach((p, i) =>
    semua.slice(i + 1).forEach((q) => {
      for (let a = 1; a < p.length; a++) for (let b = 1; b < q.length; b++) if (potong(p[a - 1], p[a], q[b - 1], q[b])) n++;
    })
  );
  return n;
}

// Urutan panah memengaruhi hasil dagre → coba dua urutan, pakai yang garisnya paling
// sedikit menyilang. Urutan terbalik didahulukan: cabang jadi urut dari kiri ke kanan.
function susun(spec: MiraDiagramSpec): Gambar {
  const [a, b] = [[...spec.panah].reverse(), spec.panah].map((panah) => tata({ ...spec, panah }));
  return a.silang <= b.silang ? a : b;
}

function tata(spec: MiraDiagramSpec): Gambar {
  const g = new Graph();
  g.setGraph({ rankdir: "TB", nodesep: 28, ranksep: 34, edgesep: 16, marginx: TEPI, marginy: TEPI });
  g.setDefaultEdgeLabel(() => ({}));
  const isi = new Map(spec.langkah.map((l) => [l.id, { ...ukuran(l.jenis, l.teks), jenis: l.jenis }]));
  for (const [id, u] of isi) g.setNode(id, { width: u.w, height: u.h });
  for (const p of spec.panah) {
    g.setEdge(p.dari, p.ke, p.label ? { width: p.label.length * 6.4 + 12, height: 18, labelpos: "c" } : {});
  }
  layout(g);

  const kotak: Kotak[] = [];
  const cari = new Map<string, Kotak>();
  for (const [id, u] of isi) {
    const n = g.node(id) as unknown as Titik;
    const k: Kotak = { id, x: n.x, y: n.y, w: u.w, h: u.h, jenis: u.jenis, baris: u.baris };
    kotak.push(k);
    cari.set(id, k);
  }
  const titik: Titik[][] = [];
  const garis = spec.panah.map((p): Garis => {
    const e = g.edge(p.dari, p.ke) as unknown as { points: Titik[]; x?: number; y?: number };
    const t = [...e.points];
    const asal = cari.get(p.dari);
    const tujuan = cari.get(p.ke);
    if (asal?.jenis === "keputusan" && t.length > 1) t[0] = tepiKetupat(asal, t[1]);
    if (tujuan?.jenis === "keputusan" && t.length > 1) t[t.length - 1] = tepiKetupat(tujuan, t[t.length - 2]);
    titik.push(t);
    return { d: jalur(t), kepala: kepalaPanah(t), label: p.label, lx: e.x ?? 0, ly: e.y ?? 0, lw: p.label.length * 6.4 + 12 };
  });
  const ukuranGraf = g.graph() as unknown as { width: number; height: number };
  return { w: ukuranGraf.width, h: ukuranGraf.height, silang: hitungSilang(titik), kotak, garis };
}

function Bentuk({ k }: { k: Kotak }) {
  const w = WARNA[k.jenis];
  const kiri = k.x - k.w / 2;
  const atas = k.y - k.h / 2;
  if (k.jenis === "keputusan") {
    const titik = `${k.x},${atas} ${kiri + k.w},${k.y} ${k.x},${atas + k.h} ${kiri},${k.y}`;
    return <polygon points={titik} fill={w.isi} stroke={w.garis} strokeWidth={1.3} strokeLinejoin="round" />;
  }
  const bulat = k.jenis === "proses" ? 7 : Math.min(k.h / 2, 20);
  return <rect x={kiri} y={atas} width={k.w} height={k.h} rx={bulat} fill={w.isi} stroke={w.garis} strokeWidth={1.3} />;
}

export default function MiraDiagram({ raw }: { raw: unknown }) {
  const hasil = useMemo(() => {
    const v = validateDiagramSpec(raw);
    if (!v.ok) return null;
    try {
      return { judul: v.spec.judul, gambar: susun(v.spec) };
    } catch (err) {
      console.error("[Mira] diagram gagal digambar:", err);
      return null;
    }
  }, [raw]);
  // Diagram lebih lebar dari layar (HP) → mulai dari posisi kotak pertama, bukan tepi kiri.
  const geserRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = geserRef.current;
    if (!el || !hasil) return;
    el.scrollLeft = (hasil.gambar.kotak[0].x / hasil.gambar.w) * el.scrollWidth - el.clientWidth / 2;
  }, [hasil]);
  if (!hasil) return null;
  const { judul, gambar } = hasil;

  return (
    <div className="mt-2 w-[min(560px,72vw)] max-w-full rounded-lg bg-white ring-1 ring-black/5 p-2">
      <div className="text-[12.5px] font-semibold text-slate-700 px-1 pb-1">{judul}</div>
      <div ref={geserRef} className="overflow-x-auto">
        {/* Boleh mengecil sampai 80%; lebih dari itu digeser supaya teks tetap kebaca. */}
        <svg
          viewBox={`0 0 ${gambar.w} ${gambar.h}`}
          role="img"
          aria-label={judul}
          className="mx-auto block"
          style={{ width: "100%", minWidth: gambar.w * 0.8, maxWidth: gambar.w, height: "auto" }}
        >
          {gambar.garis.map((e, i) => (
            <g key={i}>
              <path d={e.d} fill="none" stroke="#64748b" strokeWidth={1.4} />
              <polygon points={e.kepala} fill="#64748b" />
            </g>
          ))}
          {gambar.kotak.map((k) => (
            <g key={k.id}>
              <Bentuk k={k} />
              <text textAnchor="middle" fontSize={FONT} fill={WARNA[k.jenis].teks}>
                {k.baris.map((b, bi) => (
                  <tspan key={bi} x={k.x} y={k.y + (bi - (k.baris.length - 1) / 2) * TINGGI_BARIS + FONT * 0.35}>
                    {b}
                  </tspan>
                ))}
              </text>
            </g>
          ))}
          {gambar.garis.map((e, i) =>
            e.label ? (
              <g key={i}>
                <rect x={e.lx - e.lw / 2} y={e.ly - 9} width={e.lw} height={18} rx={4} fill="#ffffff" />
                <text x={e.lx} y={e.ly + 4} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#475569">
                  {e.label}
                </text>
              </g>
            ) : null
          )}
        </svg>
      </div>
    </div>
  );
}