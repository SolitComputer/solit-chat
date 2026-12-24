"use client";
// Penggambar grafik Mira (recharts). Spesifikasi datang dari metadata.chart pesan
// Mira, sudah divalidasi server — divalidasi ULANG di sini supaya metadata rusak
// tidak bikin crash; kalau tidak valid, komponen diam (tidak menggambar apa pun).
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { validateChartSpec, type MiraChartSatuan } from "@/lib/mira/chart";

const WARNA_SERI = ["#0d9488", "#f59e0b"];
const WARNA_PIE = ["#0d9488", "#f59e0b", "#6366f1", "#ef4444", "#10b981", "#8b5cf6", "#ec4899", "#64748b"];

function formatPenuh(n: number, satuan: MiraChartSatuan): string {
  if (satuan === "rupiah") return "Rp " + Math.round(n).toLocaleString("id-ID");
  if (satuan === "persen") return `${n.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;
  return n.toLocaleString("id-ID", { maximumFractionDigits: 2 });
}

// Versi ringkas buat sumbu Y: 12.500.000 → 12,5 jt.
function formatRingkas(n: number, satuan: MiraChartSatuan): string {
  if (satuan === "persen") return `${n}%`;
  const abs = Math.abs(n);
  const fmt = (v: number, s: string) => `${v.toLocaleString("id-ID", { maximumFractionDigits: 1 })} ${s}`;
  let out: string;
  if (abs >= 1e9) out = fmt(n / 1e9, "M");
  else if (abs >= 1e6) out = fmt(n / 1e6, "jt");
  else if (abs >= 1e3) out = fmt(n / 1e3, "rb");
  else out = n.toLocaleString("id-ID");
  return out;
}

export default function MiraChart({ raw }: { raw: unknown }) {
  const v = validateChartSpec(raw);
  if (!v.ok) return null;
  const { jenis, judul, label, seri, satuan } = v.spec;
  // Grafik batang dengan banyak label → dibuat horizontal supaya SEMUA label terbaca.
  const horizontal = jenis !== "pie" && jenis !== "garis" && label.length > 6;
  const chartHeight = horizontal ? Math.min(560, Math.max(230, label.length * 28 + 40)) : 230;

  const rows = label.map((l, i) => {
    const row: Record<string, string | number> = { label: l };
    seri.forEach((s, si) => {
      row[`s${si}`] = s.nilai[i];
    });
    return row;
  });

  const tooltipFormatter = (value: unknown) =>
    typeof value === "number" ? formatPenuh(value, satuan) : String(value ?? "");
  const axisTick = { fontSize: 11, fill: "#64748b" };

  return (
    <div className="mt-2 w-[min(520px,72vw)] rounded-lg bg-white/70 ring-1 ring-black/5 p-2">
      <div className="text-[12.5px] font-semibold text-slate-700 px-1 pb-1">{judul}</div>
      <div style={{ width: "100%", height: chartHeight }}>
        <ResponsiveContainer width="100%" height="100%">
          {jenis === "pie" ? (
            <PieChart>
              <Pie
                data={rows}
                dataKey="s0"
                nameKey="label"
                outerRadius="75%"
                isAnimationActive={false}
              >
                {rows.map((_, i) => (
                  <Cell key={i} fill={WARNA_PIE[i % WARNA_PIE.length]} />
                ))}
              </Pie>
              <Tooltip formatter={tooltipFormatter} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          ) : jenis === "garis" ? (
            <LineChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" tick={axisTick} interval="preserveStartEnd" />
              <YAxis tick={axisTick} width={56} tickFormatter={(n: number) => formatRingkas(n, satuan)} />
              <Tooltip formatter={tooltipFormatter} />
              {seri.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {seri.map((s, si) => (
                <Line
                  key={si}
                  type="monotone"
                  dataKey={`s${si}`}
                  name={s.nama}
                  stroke={WARNA_SERI[si]}
                  strokeWidth={2}
                  dot={{ r: 2.5 }}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          ) : horizontal ? (
            <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 16, left: 4, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" tick={axisTick} tickFormatter={(n: number) => formatRingkas(n, satuan)} />
              <YAxis
                type="category"
                dataKey="label"
                tick={axisTick}
                width={110}
                interval={0}
                tickFormatter={(s: string) => (s.length > 16 ? s.slice(0, 15) + "…" : s)}
              />
              <Tooltip formatter={tooltipFormatter} />
              {seri.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {seri.map((s, si) => (
                <Bar
                  key={si}
                  dataKey={`s${si}`}
                  name={s.nama}
                  fill={WARNA_SERI[si]}
                  radius={[0, 3, 3, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          ) : (
            <BarChart data={rows} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="label" tick={axisTick} interval="preserveStartEnd" />
              <YAxis tick={axisTick} width={56} tickFormatter={(n: number) => formatRingkas(n, satuan)} />
              <Tooltip formatter={tooltipFormatter} />
              {seri.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
              {seri.map((s, si) => (
                <Bar
                  key={si}
                  dataKey={`s${si}`}
                  name={s.nama}
                  fill={WARNA_SERI[si]}
                  radius={[3, 3, 0, 0]}
                  isAnimationActive={false}
                />
              ))}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </div>
  );
}