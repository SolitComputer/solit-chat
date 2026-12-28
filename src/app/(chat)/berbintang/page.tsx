"use client";
// Halaman "Pesan Berbintang" — semua pesan yang kamu beri ⭐ (DM & grup).
// Ketuk item → buka chat & loncat ke pesannya (?msg=&at=, lihat useJumpTarget).
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import { ChatListSkeleton } from "@/components/Skeleton";
import { formatConvTime } from "@/lib/format";

type Item = {
  message_type: "dm" | "group";
  id: string;
  peer_id: string;
  peer_name: string;
  sender_id: string;
  sender_name: string;
  preview: string;
  created_at: string;
  starred_at: string;
};

export default function StarredPage() {
  const router = useRouter();
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/starred");
      const d = await r.json();
      if (d.success) {
        setItems(d.items ?? []);
        setErr(null);
      } else {
        setErr(d.message || "Gagal memuat pesan berbintang");
      }
    } catch {
      setErr("Gagal memuat pesan berbintang");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Tombol back Android → balik ke daftar chat.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      ev.detail.handled.v = true;
      router.push("/");
    }
    window.addEventListener("app:back", onBack);
    return () => window.removeEventListener("app:back", onBack);
  }, [router]);

  async function unstar(it: Item) {
    setItems((prev) => prev.filter((x) => !(x.id === it.id && x.message_type === it.message_type)));
    try {
      const r = await fetch("/api/starred", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_type: it.message_type, message_ids: [it.id], starred: false }),
      });
      const d = await r.json().catch(() => null);
      if (!d?.success) throw new Error(d?.message || "Gagal menghapus bintang");
    } catch (e: any) {
      alert(e?.message || "Gagal menghapus bintang");
      void load();
    }
  }

  function open(it: Item) {
    const base = it.message_type === "dm" ? `/dm/${it.peer_id}` : `/group/${it.peer_id}`;
    router.push(`${base}?msg=${it.id}&at=${encodeURIComponent(it.created_at)}`);
  }

  return (
    <div className="flex flex-col h-full w-full bg-white">
      <div className="bg-white border-b border-slate-100 px-2 py-2.5 flex items-center gap-2 shrink-0 min-h-[60px] safe-top">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center shrink-0 transition-colors"
          aria-label="Kembali"
          title="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="flex-1 min-w-0">
          <div className="text-[17px] font-bold text-slate-900 truncate leading-tight">Pesan Berbintang</div>
          <div className="text-[12px] text-slate-500 truncate">{loading ? "Memuat..." : `${items.length} pesan`}</div>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto">
        {loading ? (
          <ChatListSkeleton rows={6} />
        ) : err ? (
          <div className="m-4 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
              </svg>
            }
            title="Belum ada pesan berbintang"
            subtitle="Tahan (atau klik kanan) sebuah pesan lalu pilih “Beri bintang” supaya gampang dicari lagi."
            size="sm"
          />
        ) : (
          items.map((it) => (
            <div
              key={`${it.message_type}:${it.id}`}
              className="flex items-start gap-3 px-4 py-3 border-b border-slate-100/60 hover:bg-slate-50 cursor-pointer"
              onClick={() => open(it)}
            >
              <Avatar
                id={it.message_type === "dm" ? it.sender_id : `group:${it.peer_id}`}
                name={it.message_type === "dm" ? it.sender_name : it.peer_name}
                size={40}
                shape={it.message_type === "group" ? "square" : "circle"}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <div className="flex-1 min-w-0 text-[13.5px] font-semibold text-slate-900 truncate">
                    {it.sender_name}
                    <span className="text-slate-400 font-normal"> ▸ </span>
                    {it.message_type === "dm" && it.sender_name !== "Anda" ? "Anda" : it.peer_name}
                  </div>
                  <div className="text-[11px] text-slate-400 shrink-0">{formatConvTime(it.created_at)}</div>
                </div>
                <div className="mt-1 inline-block max-w-full bg-slate-100 rounded-lg px-2.5 py-1.5 text-[13.5px] text-slate-800 whitespace-pre-wrap break-words line-clamp-4">
                  {it.preview}
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void unstar(it);
                }}
                className="w-9 h-9 rounded-full hover:bg-slate-200 flex items-center justify-center text-amber-500 shrink-0"
                title="Hapus bintang"
                aria-label="Hapus bintang"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
                  <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                </svg>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
