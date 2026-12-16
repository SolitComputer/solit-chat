"use client";
import { useEffect, useMemo, useState } from "react";
import Avatar from "@/components/Avatar";

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };

type Props = {
  onClose: () => void;
  onPick: (userId: string) => void;
};

export default function NewChatModal({ onClose, onPick }: Props) {
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setUsers(d.users);
      })
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(
    () =>
      users.filter((u) =>
        u.name.toLowerCase().includes(q.toLowerCase().trim())
      ),
    [users, q]
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Chat Baru</div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/90 hover:text-white"
          >
            ✕
          </button>
        </div>
        <div className="p-3 border-b">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari karyawan..."
            className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none"
          />
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading && <div className="p-4 text-sm text-gray-500">Memuat...</div>}
          {!loading && filtered.length === 0 && (
            <div className="p-4 text-sm text-gray-500 text-center">
              Tidak ada hasil
            </div>
          )}
          {filtered.map((u) => (
            <button
              key={u.id}
              type="button"
              onClick={() => onPick(u.id)}
              className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 text-left"
            >
              <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={40} />
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{u.name}</div>
                <div className="text-xs text-gray-500 truncate">{u.role}</div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
