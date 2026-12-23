"use client";
import { useCallback, useEffect, useRef, useState } from "react";

const PAGE_SIZE = 50; // GIPHY max per request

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
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const debRef = useRef<NodeJS.Timeout | null>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const queryRef = useRef<string>(""); // track current query untuk race protection

  const load = useCallback(async (query: string, offset: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    setErr(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      params.set("limit", String(PAGE_SIZE));
      params.set("offset", String(offset));
      const r = await fetch(`/api/gif?${params.toString()}`);
      const d = await r.json();
      // Race protection: query udah berubah sejak call → drop hasil
      if (queryRef.current !== query) return;
      if (!d.success) {
        setErr(d.message || "Gagal memuat GIF");
        if (!append) setItems([]);
        setHasMore(false);
      } else {
        const newGifs = d.gifs as GifItem[];
        setItems((prev) => (append ? [...prev, ...newGifs] : newGifs));
        const total = d.pagination?.total_count ?? 0;
        // Masih ada data lagi? batch penuh (50) DAN belum habis total
        const nextTotal = (append ? items.length : 0) + newGifs.length;
        setHasMore(newGifs.length === PAGE_SIZE && (total === 0 || nextTotal < total));
      }
    } catch {
      if (queryRef.current !== query) return;
      setErr("Gagal memuat GIF");
      setHasMore(false);
    } finally {
      if (queryRef.current !== query) return;
      if (append) setLoadingMore(false);
      else setLoading(false);
    }
  }, [items.length]);

  // Initial load
  useEffect(() => {
    queryRef.current = "";
    load("", 0, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced search → reset list, scroll ke atas
  useEffect(() => {
    if (debRef.current) clearTimeout(debRef.current);
    debRef.current = setTimeout(() => {
      const query = q.trim();
      queryRef.current = query;
      setItems([]);
      setHasMore(true);
      scrollerRef.current?.scrollTo({ top: 0 });
      load(query, 0, false);
    }, 350);
    return () => {
      if (debRef.current) clearTimeout(debRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  // Infinite scroll via IntersectionObserver di sentinel bawah grid
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && hasMore && !loading && !loadingMore) {
          load(queryRef.current, items.length, true);
        }
      },
      { root: scrollerRef.current, rootMargin: "200px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, loadingMore, items.length, load]);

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
        <div ref={scrollerRef} className="flex-1 overflow-y-auto p-2">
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
          {/* Sentinel untuk infinite scroll */}
          <div ref={sentinelRef} className="h-4" />
          {loadingMore && (
            <div className="py-3 text-center text-xs text-slate-500">Memuat lebih banyak...</div>
          )}
          {!hasMore && !loading && items.length > 0 && (
            <div className="py-3 text-center text-xs text-slate-400">— Akhir hasil —</div>
          )}
        </div>
        <div className="px-3 py-1.5 text-[10px] text-slate-400 border-t text-right">
          Powered by GIPHY
        </div>
      </div>
    </div>
  );
}
