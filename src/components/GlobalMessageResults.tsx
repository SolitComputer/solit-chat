"use client";
// Hasil "Pencarian pesan global" di sidebar — muncul di bawah daftar chat
// saat kotak cari diisi ≥ 2 huruf. Klik hasil → buka chat & loncat ke pesannya
// (?msg=<id>&at=<created_at>, ditangani useJumpTarget di DmRoom/GroupRoom).
import { useEffect, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import { formatConvTime } from "@/lib/format";

type Hit = {
  id: string;
  kind: "dm" | "group";
  peer_id: string;
  peer_name: string;
  sender_id: string;
  sender_name: string;
  snippet: string;
  created_at: string;
};

type ConvLite = {
  type: "dm" | "group";
  id: string;
  avatar_url?: string | null;
  profile_photo_url?: string | null;
};

type Props = {
  q: string;
  convs: ConvLite[]; // buat ambil foto avatar yang sudah di-resolve sidebar
};

const MIN_LEN = 2;

function Highlight({ text, q }: { text: string; q: string }) {
  const term = q.trim();
  if (!term) return <>{text}</>;
  const lower = text.toLowerCase();
  const t = term.toLowerCase();
  const parts: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const idx = lower.indexOf(t, i);
    if (idx < 0) {
      parts.push(text.slice(i));
      break;
    }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(
      <mark key={k++} className="bg-amber-200/80 text-inherit rounded-sm px-0.5">
        {text.slice(idx, idx + term.length)}
      </mark>
    );
    i = idx + term.length;
  }
  return <>{parts}</>;
}

export default function GlobalMessageResults({ q, convs }: Props) {
  const term = q.trim();
  const [hits, setHits] = useState<Hit[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (term.length < MIN_LEN) {
      setHits([]);
      setErr(null);
      setLoading(false);
      return;
    }
    let alive = true;
    setLoading(true);
    // Debounce biar nggak nembak API tiap ketukan huruf.
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/search/messages?q=${encodeURIComponent(term)}`);
        const d = await r.json();
        if (!alive) return;
        if (d.success) {
          setHits(d.results ?? []);
          setErr(null);
        } else {
          setErr(d.message || "Gagal mencari pesan");
        }
      } catch {
        if (alive) setErr("Gagal mencari pesan");
      } finally {
        if (alive) setLoading(false);
      }
    }, 350);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [term]);

  if (term.length < MIN_LEN) return null;

  const photoOf = (h: Hit): string | null => {
    const c = convs.find((x) => x.type === h.kind && x.id === h.peer_id);
    if (!c) return null;
    return (h.kind === "dm" ? c.profile_photo_url : c.avatar_url) ?? null;
  };

  return (
    <div className="border-t border-slate-100">
      <div className="px-4 md:px-3 pt-3 pb-1.5 text-[12px] font-bold uppercase tracking-wide text-[color:var(--brand-600)]">
        Pesan{!loading && hits.length > 0 ? ` · ${hits.length}` : ""}
      </div>
      {loading && hits.length === 0 ? (
        <div className="px-4 py-3 text-sm text-slate-400">Mencari pesan...</div>
      ) : err ? (
        <div className="mx-4 my-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
      ) : hits.length === 0 ? (
        <div className="px-4 py-3 text-sm text-slate-400">Tidak ada pesan yang cocok dengan &quot;{term}&quot;.</div>
      ) : (
        hits.map((h) => {
          const href = `/${h.kind === "dm" ? "dm" : "group"}/${h.peer_id}?msg=${h.id}&at=${encodeURIComponent(h.created_at)}`;
          const prefix = h.kind === "group" || h.sender_name === "Anda" ? `${h.sender_name}: ` : "";
          return (
            <Link
              key={`${h.kind}:${h.id}`}
              href={href}
              className="flex items-center gap-3 px-4 md:px-3 py-2.5 border-b border-slate-100/60 hover:bg-slate-50 active:bg-slate-100"
            >
              <Avatar
                id={h.kind === "dm" ? h.peer_id : `group:${h.peer_id}`}
                name={h.peer_name}
                photoUrl={photoOf(h)}
                size={44}
                shape={h.kind === "group" ? "square" : "circle"}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                  <div className="flex-1 min-w-0 text-[14px] font-semibold text-slate-900 truncate">{h.peer_name}</div>
                  <div className="text-[11px] text-slate-400 shrink-0">{formatConvTime(h.created_at)}</div>
                </div>
                <div className="text-[13px] text-slate-600 line-clamp-2 break-words">
                  {prefix && <span className="text-slate-500">{prefix}</span>}
                  <Highlight text={h.snippet} q={term} />
                </div>
              </div>
            </Link>
          );
        })
      )}
    </div>
  );
}
