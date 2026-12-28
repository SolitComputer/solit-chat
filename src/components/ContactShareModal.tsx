"use client";
// Modal "Kirim Kontak" — pilih 1 karyawan untuk dibagikan sebagai kartu kontak.
import { useEffect, useMemo, useState } from "react";
import Avatar from "@/components/Avatar";

type UserLite = { id: string; name: string; role: string; profile_photo_url: string | null };

type Props = {
  onClose: () => void;
  onSend: (user: { id: string; name: string }) => Promise<void>;
};

export default function ContactShareModal({ onClose, onSend }: Props) {
  const [users, setUsers] = useState<UserLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.success) setUsers(d.users ?? []);
        else setErr(d.message || "Gagal memuat kontak");
      })
      .catch(() => alive && setErr("Gagal memuat kontak"))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return users;
    return users.filter((u) => u.name.toLowerCase().includes(s) || (u.role ?? "").toLowerCase().includes(s));
  }, [users, q]);

  async function pick(u: UserLite) {
    if (busyId) return;
    setBusyId(u.id);
    setErr(null);
    try {
      await onSend({ id: u.id, name: u.name });
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Gagal mengirim kontak");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium flex items-center gap-2">👤 Kirim Kontak</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white" aria-label="Tutup">
            ✕
          </button>
        </div>
        <div className="p-3 border-b">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari karyawan..."
            className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
          />
        </div>
        {err && <div className="mx-3 mt-3 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">Memuat...</div>
          ) : filtered.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">Tidak ada karyawan yang cocok.</div>
          ) : (
            filtered.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => pick(u)}
                disabled={!!busyId}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 text-left disabled:opacity-60"
              >
                <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url} size={40} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{u.name}</div>
                  <div className="text-xs text-slate-500 truncate">{u.role}</div>
                </div>
                {busyId === u.id && <span className="text-xs text-slate-400">Mengirim...</span>}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
