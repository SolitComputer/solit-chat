"use client";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import type { BubbleMsg } from "@/lib/chatTypes";

type ReadRow = {
  user_id: string;
  name: string;
  profile_photo_url: string | null;
  read_at?: string | null;
};

type Props = {
  groupId: string;
  message: BubbleMsg;
  onClose: () => void;
};

function fmtWhen(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const time = `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const yst = new Date(now);
  yst.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Hari ini ${time}`;
  if (sameDay(d, yst)) return `Kemarin ${time}`;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${time}`;
}

function previewOf(m: BubbleMsg): string {
  if (m.content) return m.content;
  if (m.attachment_type === "image") return "📷 Foto";
  if (m.attachment_type === "video") return "🎬 Video";
  if (m.attachment_type === "gif") return "🖼️ GIF";
  if (m.attachment_type === "voice") return "🎙️ Pesan Suara";
  if (m.attachment_type) return `📎 ${m.attachment_name ?? "Lampiran"}`;
  if (m.poll_id) return "📊 Polling";
  return "...";
}

export default function MessageInfoPanel({ groupId, message, onClose }: Props) {
  const [loading, setLoading] = useState(true);
  const [dibaca, setDibaca] = useState<ReadRow[]>([]);
  const [belum, setBelum] = useState<ReadRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/groups/${groupId}/messages/${message.id}/reads`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.success) {
          setDibaca(d.dibaca_oleh ?? []);
          setBelum(d.belum_dibaca ?? []);
        } else {
          setErr(d.message || "Gagal memuat info");
        }
      })
      .catch(() => alive && setErr("Gagal memuat info"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [groupId, message.id]);

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center gap-3">
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white" aria-label="Kembali">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <div className="font-medium">Info Pesan</div>
        </div>

        {/* Preview pesan sendiri */}
        <div className="px-4 py-4 bg-slate-100 border-b flex justify-end">
          <div className="max-w-[80%] bg-[color:var(--brand-600)] text-white rounded-2xl rounded-tr-sm px-3 py-2 text-sm whitespace-pre-wrap break-words">
            {previewOf(message)}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">Memuat...</div>
          ) : err ? (
            <div className="m-4 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
          ) : (
            <>
              {/* Dibaca oleh */}
              <div className="px-4 pt-4 pb-1 flex items-center gap-2 text-[13px] font-semibold text-emerald-600">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="18 7 9 17 5 13" />
                  <polyline points="22 7 13 17" />
                </svg>
                Dibaca oleh{dibaca.length > 0 ? ` · ${dibaca.length}` : ""}
              </div>
              {dibaca.length === 0 ? (
                <div className="px-4 py-2 text-sm text-slate-400">Belum ada yang membaca.</div>
              ) : (
                dibaca.map((u) => (
                  <div key={u.user_id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar id={u.user_id} name={u.name} photoUrl={u.profile_photo_url} size={40} />
                    <div className="flex-1 min-w-0 text-sm font-medium truncate">{u.name}</div>
                    <div className="text-xs text-slate-400 shrink-0">{fmtWhen(u.read_at)}</div>
                  </div>
                ))
              )}

              {/* Belum dibaca */}
              {belum.length > 0 && (
                <>
                  <div className="px-4 pt-4 pb-1 mt-2 border-t flex items-center gap-2 text-[13px] font-semibold text-slate-400">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Belum dibaca · {belum.length}
                  </div>
                  {belum.map((u) => (
                    <div key={u.user_id} className="flex items-center gap-3 px-4 py-2.5">
                      <Avatar id={u.user_id} name={u.name} photoUrl={u.profile_photo_url} size={40} />
                      <div className="flex-1 min-w-0 text-sm font-medium truncate">{u.name}</div>
                    </div>
                  ))}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}