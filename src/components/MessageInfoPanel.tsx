"use client";
import { useEffect, useState } from "react";
import Avatar from "@/components/Avatar";
import type { BubbleMsg } from "@/lib/chatTypes";
import { attachFallbackLabel } from "@/lib/shareAttach";

type ReadRow = {
  user_id: string;
  name: string;
  profile_photo_url: string | null;
  read_at?: string | null;
};

type Props = {
  // Grup: isi groupId → daftar "Dibaca oleh / Belum dibaca" per anggota.
  // DM: kosongkan groupId → tampilkan status terkirim/dibaca dari message.is_read.
  groupId?: string;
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
  if (m.attachment_type) return attachFallbackLabel(m.attachment_type, m.attachment_name);
  if (m.poll_id) return "📊 Polling";
  return "...";
}

export default function MessageInfoPanel({ groupId, message, onClose }: Props) {
  const isDm = !groupId;
  const [loading, setLoading] = useState(!isDm);
  const [dibaca, setDibaca] = useState<ReadRow[]>([]);
  const [belum, setBelum] = useState<ReadRow[]>([]);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!groupId) return; // DM: data sudah ada di message (is_read), tidak perlu fetch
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
          {isDm ? (
            <>
              <div className="flex items-center gap-3 px-4 py-3 border-b">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0">
                  <polyline points="18 7 9 17 5 13" />
                  <polyline points="22 7 13 17" />
                </svg>
                <div className="flex-1 text-sm font-medium">Terkirim</div>
                <div className="text-xs text-slate-400 shrink-0">{fmtWhen(message.created_at)}</div>
              </div>
              <div className="flex items-center gap-3 px-4 py-3">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 ${message.is_read ? "text-sky-500" : "text-slate-300"}`}>
                  <polyline points="18 7 9 17 5 13" />
                  <polyline points="22 7 13 17" />
                </svg>
                <div className="flex-1 text-sm font-medium">Dibaca</div>
                <div className={`text-xs shrink-0 ${message.is_read ? "text-sky-600" : "text-slate-400"}`}>
                  {message.is_read ? "Sudah dibaca" : "Belum dibaca"}
                </div>
              </div>
              {message.edited_at && (
                <div className="flex items-center gap-3 px-4 py-3 border-t">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                  </svg>
                  <div className="flex-1 text-sm font-medium">Diedit</div>
                  <div className="text-xs text-slate-400 shrink-0">{fmtWhen(message.edited_at)}</div>
                </div>
              )}
            </>
          ) : loading ? (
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