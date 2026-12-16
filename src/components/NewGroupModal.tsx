"use client";
import { useEffect, useMemo, useState } from "react";
import Avatar from "@/components/Avatar";

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };

type Props = {
  onClose: () => void;
  onCreated: (groupId: string) => void;
};

export default function NewGroupModal({ onClose, onCreated }: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [users, setUsers] = useState<U[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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

  const pickedIds = Object.keys(picked).filter((k) => picked[k]);

  async function submit() {
    setErr(null);
    if (!name.trim()) {
      setErr("Nama grup wajib diisi");
      return;
    }
    if (pickedIds.length < 1) {
      setErr("Pilih minimal 1 anggota");
      return;
    }
    setSubmitting(true);
    try {
      const r = await fetch("/api/groups", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: desc.trim(),
          member_ids: pickedIds,
        }),
      });
      const d = await r.json();
      if (!d.success) {
        setErr(d.message || "Gagal membuat grup");
        return;
      }
      onCreated(d.group.id);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">
            {step === 1 ? "Pilih Anggota Grup" : "Info Grup"}
          </div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>

        {step === 1 && (
          <>
            <div className="p-3 border-b">
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Cari karyawan..."
                className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none"
              />
              {pickedIds.length > 0 && (
                <div className="mt-2 text-xs text-gray-500">
                  {pickedIds.length} anggota dipilih
                </div>
              )}
            </div>
            <div className="flex-1 overflow-y-auto">
              {loading && (
                <div className="p-4 text-sm text-gray-500">Memuat...</div>
              )}
              {!loading && filtered.length === 0 && (
                <div className="p-4 text-sm text-gray-500 text-center">
                  Tidak ada hasil
                </div>
              )}
              {filtered.map((u) => {
                const sel = !!picked[u.id];
                return (
                  <label
                    key={u.id}
                    className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={sel}
                      onChange={(e) =>
                        setPicked((p) => ({ ...p, [u.id]: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#0e7490]"
                    />
                    <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={36} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">{u.name}</div>
                      <div className="text-xs text-gray-500 truncate">{u.role}</div>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="p-3 border-t flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 text-sm rounded-md text-gray-700 hover:bg-gray-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={pickedIds.length === 0}
                className="px-4 py-1.5 text-sm rounded-md bg-[#0e7490] text-white disabled:opacity-40"
              >
                Lanjut
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="p-4 space-y-3 overflow-y-auto">
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Nama grup <span className="text-red-500">*</span>
                </label>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder="Contoh: Tim Kasir Shift Pagi"
                  className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
                />
                <div className="text-right text-[11px] text-gray-400">
                  {name.length}/60
                </div>
              </div>
              <div>
                <label className="block text-xs text-gray-500 mb-1">
                  Deskripsi (opsional)
                </label>
                <textarea
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  rows={2}
                  placeholder="Deskripsi singkat..."
                  className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490] resize-none"
                />
              </div>
              <div>
                <div className="text-xs text-gray-500 mb-2">
                  Anggota ({pickedIds.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {pickedIds.map((uid) => {
                    const u = users.find((x) => x.id === uid);
                    if (!u) return null;
                    return (
                      <div
                        key={uid}
                        className="flex items-center gap-1.5 bg-gray-100 rounded-full pl-1 pr-2 py-1"
                      >
                        <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={22} />
                        <span className="text-xs">{u.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPicked((p) => ({ ...p, [uid]: false }))
                          }
                          className="text-gray-500 hover:text-red-500 ml-0.5"
                        >
                          ✕
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
              {err && (
                <div className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">
                  {err}
                </div>
              )}
            </div>
            <div className="p-3 border-t flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-3 py-1.5 text-sm rounded-md text-gray-700 hover:bg-gray-100"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={submitting}
                className="px-4 py-1.5 text-sm rounded-md bg-[#0e7490] text-white disabled:opacity-40"
              >
                {submitting ? "Membuat..." : "Buat Grup"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
