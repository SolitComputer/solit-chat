"use client";
import { useEffect, useRef, useState } from "react";

export type GifItem = {
  id: string;
  title: string;
  url: string;
  preview: string;
  width: number;
  height: number;
};

type Props = {
  onPick: (gif: GifItem) => void;
  onClose: () => void;
};

export default function GifPicker({ onPick, onClose }: Props) {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<GifItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const debRef = useRef<NodeJS.Timeout | null>(null);

  async function run(query: string) {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch(
        `/api/gif${query ? `?q=${encodeURIComponent(query)}` : ""}`
      );
      const d = await r.json();
      if (!d.success) {
        setErr(d.message || "Gagal memuat GIF");
        setItems([]);
      } else {
        setItems(d.gifs);
      }
    } catch {
      setErr("Gagal memuat GIF");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    run("");
  }, []);

  useEffect(() => {
    if (debRef.current) clearTimeout(debRef.current);
    debRef.current = setTimeout(() => run(q.trim()), 350);
    return () => {
      if (debRef.current) clearTimeout(debRef.current);
    };
  }, [q]);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-xl h-[70vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Pilih GIF</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>
        <div className="p-3 border-b">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari GIF..."
            className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-[#0e7490]/30"
          />
        </div>
        <div className="flex-1 overflow-y-auto p-2">
          {loading && (
            <div className="p-6 text-sm text-slate-500 text-center">Memuat GIF...</div>
          )}
          {err && (
            <div className="m-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">
              {err}
            </div>
          )}
          {!loading && items.length === 0 && !err && (
            <div className="p-6 text-sm text-slate-500 text-center">
              Tidak ada hasil
            </div>
          )}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {items.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => onPick(g)}
                className="aspect-square rounded-lg overflow-hidden bg-slate-100 hover:ring-2 hover:ring-[#0e7490] transition"
                title={g.title}
              >
                <img
                  src={g.preview}
                  alt={g.title}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              </button>
            ))}
          </div>
        </div>
        <div className="px-3 py-1.5 text-[10px] text-slate-400 border-t text-right">
          Powered by GIPHY
        </div>
      </div>
    </div>
  );
}
