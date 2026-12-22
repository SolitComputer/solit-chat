"use client";
// BATCH 3 #1 — "Grup Baru" HALAMAN PENUH (bukan popup).
// 2 step ala WhatsApp:
//   Step 1: pilih anggota (search + list kontak + multi-select)
//   Step 2: set nama grup + foto grup opsional → submit
// Pakai pola header slide back + FAB "Next" di kanan bawah, seperti WA.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };

export default function NewGroupPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2>(1);
  const [users, setUsers] = useState<U[]>([]);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => { if (d.success) setUsers(d.users); })
      .finally(() => setLoading(false));
  }, []);

  // Back button Android: step 2 → balik step 1; step 1 → balik ke daftar chat.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (step === 2) {
        setStep(1);
        ev.detail.handled.v = true;
      }
    }
    window.addEventListener("app:back", onBack as EventListener);
    return () => window.removeEventListener("app:back", onBack as EventListener);
  }, [step]);

  const filtered = useMemo(
    () => users.filter((u) => u.name.toLowerCase().includes(q.toLowerCase().trim())),
    [users, q]
  );
  const pickedIds = useMemo(() => Object.keys(picked).filter((k) => picked[k]), [picked]);

  const onPhotoChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(f);
    setPhotoPreview(URL.createObjectURL(f));
  }, [photoPreview]);

  const clearPhoto = useCallback(() => {
    if (photoPreview) URL.revokeObjectURL(photoPreview);
    setPhoto(null);
    setPhotoPreview(null);
    if (photoInputRef.current) photoInputRef.current.value = "";
  }, [photoPreview]);

  async function submit() {
    setErr(null);
    if (!name.trim()) { setErr("Nama grup wajib diisi"); return; }
    if (pickedIds.length < 1) { setErr("Pilih minimal 1 anggota"); return; }
    setSubmitting(true);
    try {
      // 1) Create group (API existing — jangan diubah).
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
      if (!d.success) { setErr(d.message || "Gagal membuat grup"); return; }

      const groupId = d.group.id as string;

      // 2) Opsional: upload foto grup → PATCH set_avatar.
      if (photo) {
        try {
          const fd = new FormData();
          fd.append("file", photo);
          const up = await fetch("/api/upload", { method: "POST", body: fd });
          const ud = await up.json();
          if (ud.success) {
            await fetch(`/api/groups/${groupId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "set_avatar", avatar_url: ud.path }),
            });
          }
        } catch {
          /* foto gagal upload — grup tetap jadi, user bisa set nanti di Info Grup */
        }
      }

      router.replace(`/group/${groupId}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-slate-50 flex flex-col z-30">
      {/* Header */}
      <div className="bg-white text-slate-900 px-2 py-2 flex items-center gap-3 shrink-0 min-h-[60px] border-b border-[color:var(--border-default)]">
        <button
          type="button"
          onClick={() => {
            if (step === 2) setStep(1);
            else router.back();
          }}
          className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center"
          aria-label="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="flex-1 min-w-0">
          <div className="text-[16px] font-semibold text-slate-900">
            {step === 1 ? "Tambah Anggota" : "Grup Baru"}
          </div>
          <div className="text-[12px] text-slate-500">
            {step === 1
              ? (pickedIds.length === 0 ? "Pilih anggota" : `${pickedIds.length} dipilih`)
              : "Beri nama grup ini"}
          </div>
        </div>
      </div>

      {step === 1 ? (
        <>
          {/* Search */}
          <div className="bg-white px-3 py-2 border-b border-[color:var(--border-default)]">
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari karyawan..."
              className="w-full bg-slate-100 rounded-full px-4 py-2 text-[14px] outline-none focus:ring-1 focus:ring-[color:var(--brand-600)]/30"
            />
          </div>

          {/* Chips dipilih */}
          {pickedIds.length > 0 && (
            <div className="bg-white px-3 py-2 border-b border-[color:var(--border-default)] flex gap-2 overflow-x-auto">
              {pickedIds.map((uid) => {
                const u = users.find((x) => x.id === uid);
                if (!u) return null;
                return (
                  <div key={uid} className="flex flex-col items-center shrink-0 w-16">
                    <div className="relative">
                      <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={48} />
                      <button
                        type="button"
                        onClick={() => setPicked((p) => ({ ...p, [uid]: false }))}
                        className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-700 text-white flex items-center justify-center shadow"
                        aria-label="Hapus"
                      >
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                          <line x1="18" y1="6" x2="6" y2="18" />
                          <line x1="6" y1="6" x2="18" y2="18" />
                        </svg>
                      </button>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-700 truncate w-full text-center">
                      {u.name.split(" ")[0]}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* List users */}
          <div className="flex-1 overflow-y-auto bg-white">
            {loading && <div className="p-4 text-sm text-slate-500">Memuat...</div>}
            {!loading && filtered.length === 0 && (
              <div className="p-6 text-sm text-slate-500 text-center">Tidak ada hasil</div>
            )}
            {filtered.map((u) => {
              const sel = !!picked[u.id];
              return (
                <label
                  key={u.id}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer border-b border-slate-100 last:border-0"
                >
                  <input
                    type="checkbox"
                    checked={sel}
                    onChange={(e) => setPicked((p) => ({ ...p, [u.id]: e.target.checked }))}
                    className="w-4 h-4 accent-[color:var(--brand-600)]"
                  />
                  <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={44} />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-[15px] text-slate-900 truncate">{u.name}</div>
                    <div className="text-[12px] text-slate-500 truncate">{u.role}</div>
                  </div>
                </label>
              );
            })}
          </div>

          {/* FAB "Lanjut" */}
          {pickedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white shadow-[var(--sh-fab)] ring-2 ring-white/70 flex items-center justify-center active:scale-95 transition z-40"
              aria-label="Lanjut"
              title="Lanjut"
            >
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round">
                <line x1="5" y1="12" x2="19" y2="12" />
                <polyline points="12 5 19 12 12 19" />
              </svg>
            </button>
          )}
        </>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto bg-white">
            {/* Foto grup opsional */}
            <div className="flex flex-col items-center py-5 gap-3 border-b border-slate-100">
              <div className="relative">
                {photoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photoPreview}
                    alt="Foto grup"
                    className="w-24 h-24 rounded-full object-cover bg-slate-100"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full bg-[color:var(--brand-50)] flex items-center justify-center text-[color:var(--brand-700)]">
                    <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                      <circle cx="12" cy="13" r="4" />
                    </svg>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white flex items-center justify-center shadow-lg ring-2 ring-white"
                  aria-label="Pilih foto"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
                  </svg>
                </button>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={onPhotoChange}
                />
              </div>
              {photoPreview && (
                <button
                  type="button"
                  onClick={clearPhoto}
                  className="text-[12px] text-slate-500 hover:text-red-500"
                >
                  Hapus foto
                </button>
              )}
            </div>

            {/* Nama & deskripsi */}
            <div className="p-4 space-y-4">
              <div>
                <label className="block text-[12px] text-slate-500 mb-1">Nama grup</label>
                <input
                  autoFocus
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={60}
                  placeholder="Contoh: Tim Kasir Shift Pagi"
                  className="w-full border-b border-slate-300 focus:border-[color:var(--brand-600)] px-1 py-2 text-[16px] outline-none bg-transparent"
                />
                <div className="text-right text-[11px] text-slate-400 mt-1">{name.length}/60</div>
              </div>
              <div>
                <label className="block text-[12px] text-slate-500 mb-1">Deskripsi (opsional)</label>
                <textarea
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  rows={2}
                  placeholder="Deskripsi singkat..."
                  className="w-full border-b border-slate-300 focus:border-[color:var(--brand-600)] px-1 py-2 text-[15px] outline-none bg-transparent resize-none"
                />
              </div>

              <div>
                <div className="text-[12px] text-slate-500 mb-2">
                  Anggota ({pickedIds.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {pickedIds.map((uid) => {
                    const u = users.find((x) => x.id === uid);
                    if (!u) return null;
                    return (
                      <div key={uid} className="flex items-center gap-1.5 bg-slate-100 rounded-full pl-1 pr-3 py-1">
                        <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={24} />
                        <span className="text-[13px] text-slate-700">{u.name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {err && (
                <div className="text-[13px] text-red-600 bg-red-50 rounded-lg px-3 py-2">
                  {err}
                </div>
              )}
            </div>
          </div>

          {/* FAB Buat Grup */}
          <button
            type="button"
            onClick={submit}
            disabled={submitting || !name.trim()}
            className="fixed bottom-6 right-6 w-14 h-14 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white shadow-[var(--sh-fab)] ring-2 ring-white/70 flex items-center justify-center active:scale-95 transition disabled:opacity-40 z-40"
            aria-label="Buat Grup"
            title="Buat Grup"
          >
            {submitting ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="animate-spin">
                <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
                <path d="M12 2a10 10 0 0110 10" strokeLinecap="round" />
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.75" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            )}
          </button>
        </>
      )}
    </div>
  );
}
