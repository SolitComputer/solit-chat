"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Avatar from "@/components/Avatar";
import ImageCropModal from "@/components/ImageCropModal";
import PhotoViewer from "@/components/PhotoViewer";
import { useBackCapture } from "@/lib/useBackCapture";
import { useIsTouch } from "@/lib/useIsTouch";

export type GroupDetail = {
  id: string;
  name: string;
  description: string | null;
  avatar_url: string | null;
  created_by: string;
  created_at: string;
  is_default?: boolean | null;
  my_role: "owner" | "member" | string;
};

export type GroupMember = {
  user_id: string;
  role: "owner" | "member" | string;
  joined_at: string;
  name: string;
  user_role: string;
  profile_photo_url?: string | null;
};

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };

type Props = {
  group: GroupDetail;
  members: GroupMember[];
  me: string | null;
  // REAL group owner (buat kick member & transfer ownership — strict!)
  isOwner: boolean;
  // Owner OR admin aplikasi (buat edit metadata: rename, foto, add member, deskripsi)
  canManage?: boolean;
  initialMode?: "view" | "add";
  onClose: () => void;
  onChanged: () => void;
  onLeftOrDissolved: () => void;
};

export default function GroupInfoPanel({
  group,
  members,
  me,
  isOwner,
  canManage,
  initialMode = "view",
  onClose,
  onChanged,
  onLeftOrDissolved,
}: Props) {
  const isTouch = useIsTouch();
  // Fallback: kalau parent ga pass canManage, default sama dengan isOwner.
  // Backward-compat buat caller lama. canMgm dipakai buat METADATA (rename,
  // foto, add, deskripsi). Kick/transfer tetap pakai isOwner yg STRICT.
  const canMgm = canManage ?? isOwner;
  const [mode, setMode] = useState<"view" | "rename" | "add" | "desc">(initialMode);
  const [newName, setNewName] = useState(group.name);
  const [newDesc, setNewDesc] = useState(group.description ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [allUsers, setAllUsers] = useState<U[]>([]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const [memberSheet, setMemberSheet] = useState<GroupMember | null>(null);
  const [showAllMembers, setShowAllMembers] = useState(false);
  const groupPhotoRef = useRef<HTMLInputElement>(null);
  // Menu sumber foto grup (ala WA): Kamera / Galeri / Hapus foto.
  const groupCameraRef = useRef<HTMLInputElement>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  useBackCapture(photoMenu, () => setPhotoMenu(false));

  function onPickGroupPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    // GIF tidak di-crop (animasi bakal hilang) → langsung upload.
    if (f.type.startsWith("image/") && f.type !== "image/gif") {
      setCropSrc(URL.createObjectURL(f));
    } else {
      uploadGroupPhoto(f);
    }
  }
  // Foto grup layar penuh + crop persegi sebelum upload (ala WA).
  const [viewPhoto, setViewPhoto] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  function closeCrop() {
    setCropSrc((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }
  // Back Android / Esc saat crop terbuka → cuma batalin crop (panel tetap).
  useBackCapture(cropSrc !== null, closeCrop);
  useEffect(() => () => { if (cropSrc) URL.revokeObjectURL(cropSrc); }, [cropSrc]);

  useEffect(() => {
    if (mode === "add") {
      fetch("/api/users")
        .then((r) => r.json())
        .then((d) => {
          if (d.success) setAllUsers(d.users);
        });
    }
  }, [mode]);

  const memberIdSet = useMemo(
    () => new Set(members.map((m) => m.user_id)),
    [members]
  );

  const addCandidates = useMemo(
    () =>
      allUsers
        .filter((u) => !memberIdSet.has(u.id))
        .filter((u) => u.name.toLowerCase().includes(q.toLowerCase().trim())),
    [allUsers, memberIdSet, q]
  );

  const pickedIds = Object.keys(pick).filter((k) => pick[k]);

  // Owner (termasuk pembuat grup) tampil paling atas, lalu anggota biasa (A→Z).
  const sortedMembers = useMemo(() => {
    const isOwnerM = (m: GroupMember) =>
      m.role === "owner" || m.user_id === group.created_by;
    return [...members].sort((a, b) => {
      const ao = isOwnerM(a) ? 0 : 1;
      const bo = isOwnerM(b) ? 0 : 1;
      if (ao !== bo) return ao - bo;
      // pembuat grup paling atas di antara sesama owner
      const ac = a.user_id === group.created_by ? 0 : 1;
      const bc = b.user_id === group.created_by ? 0 : 1;
      if (ac !== bc) return ac - bc;
      return a.name.localeCompare(b.name);
    });
  }, [members, group.created_by]);

  async function patch(action: string, extra: Record<string, any>) {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/groups/${group.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await r.json();
      if (!d.success) {
        setErr(d.message || "Gagal memperbarui");
        return false;
      }
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function uploadGroupPhoto(file: File) {
    setBusy(true);
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const up = await fetch("/api/upload", { method: "POST", body: fd });
      const ud = await up.json();
      if (!ud.success) {
        setErr(ud.message || "Upload foto gagal");
        return;
      }
      const ok = await patch("set_avatar", { avatar_url: ud.path });
      if (ok) onChanged();
    } finally {
      setBusy(false);
    }
  }

  async function removeGroupPhoto() {
    if (!confirm("Hapus foto grup?")) return;
    const ok = await patch("set_avatar", { avatar_url: null });
    if (ok) onChanged();
  }

  async function doRename() {
    if (!newName.trim()) {
      setErr("Nama kosong");
      return;
    }
    const ok = await patch("rename", { name: newName.trim() });
    if (ok) {
      onChanged();
      setMode("view");
    }
  }

  async function doSaveDesc() {
    const ok = await patch("set_description", { description: newDesc.trim() });
    if (ok) {
      onChanged();
      setMode("view");
    }
  }

  async function doAdd() {
    if (pickedIds.length === 0) return;
    const ok = await patch("add_members", { member_ids: pickedIds });
    if (ok) {
      setPick({});
      onChanged();
      setMode("view");
    }
  }

  async function doRemove(uid: string) {
    if (!confirm("Keluarkan anggota ini?")) return;
    const ok = await patch("remove_member", { user_id: uid });
    if (ok) onChanged();
  }

  // Jadikan / berhentikan owner (model banyak-owner, mirip admin WA)
  async function doSetRole(uid: string, role: "owner" | "member") {
    const ok = await patch("set_role", { user_id: uid, role });
    setMemberSheet(null);
    if (ok) onChanged();
  }

  // Keluarkan dari grup lewat sheet member
  async function doRemoveFromSheet(uid: string) {
    if (!confirm("Keluarkan anggota ini dari grup?")) return;
    const ok = await patch("remove_member", { user_id: uid });
    setMemberSheet(null);
    if (ok) onChanged();
  }

  async function doLeave() {
    const isCreator = group.created_by === me;
    const msg = isCreator
      ? "Kamu pembuat grup ini. Keluar akan membubarkan grup untuk semua anggota. Lanjut?"
      : "Keluar dari grup ini?";
    if (!confirm(msg)) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/groups/${group.id}`, { method: "DELETE" });
      const d = await r.json();
      if (!d.success) {
        setErr(d.message || "Gagal keluar grup");
        return;
      }
      onLeftOrDissolved();
    } finally {
      setBusy(false);
    }
  }
  return (
     <div
      className={
        isTouch
          ? "fixed inset-0 z-40 bg-white flex flex-col"
          : "fixed inset-y-0 right-0 z-40 flex items-stretch"
      }
    >
      <div
        className={
          isTouch
            ? "bg-white w-full h-full flex flex-col overflow-hidden"
            : "bg-white w-[420px] h-full flex flex-col overflow-hidden shadow-2xl slide-from-right border-l border-[color:var(--border-default)]"
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header minimal ala WA Web */}
        <div className="bg-white text-slate-900 px-2 py-2.5 flex items-center gap-3 shrink-0 border-b border-slate-100 min-h-[60px]">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center shrink-0"
            aria-label="Kembali"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <div className="text-[15px] font-semibold flex-1">Info Grup</div>
        </div>

        {/* Identitas grup ala WA: foto bulat besar + nama + "Group · N members" + 4 tombol aksi */}
        <div className="bg-white flex flex-col items-center px-4 pt-8 pb-5 border-b border-slate-100">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (group.avatar_url) setViewPhoto(true);
              }}
              disabled={!group.avatar_url}
              className="block rounded-full ring-1 ring-black/5 overflow-hidden shadow-[var(--sh-sm)] disabled:cursor-default enabled:active:scale-[0.98] transition"
              aria-label={group.avatar_url ? "Lihat foto grup" : group.name}
              title={group.avatar_url ? "Lihat foto grup" : undefined}
            >
              <Avatar
                id={`group:${group.id}`}
                name={group.name}
                photoUrl={group.avatar_url ?? null}
                size={160}
                shape="circle"
              />
            </button>
            {canMgm && (
              <>
                <button
                  type="button"
                  onClick={() => setPhotoMenu(true)}
                  disabled={busy}
                  title="Ganti foto grup"
                  aria-label="Ganti foto grup"
                  className="absolute bottom-1 right-1 w-9 h-9 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white flex items-center justify-center shadow-[var(--sh-sm)] ring-2 ring-white disabled:opacity-50"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
                <input
                  ref={groupPhotoRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={onPickGroupPhoto}
                />
                {/* capture → langsung buka kamera HP (APK: lewat file chooser Capacitor, izin CAMERA sudah ada). */}
                <input
                  ref={groupCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={onPickGroupPhoto}
                />
              </>
            )}
          </div>

          {mode === "rename" ? (
            <div className="w-full max-w-xs mt-4">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={60}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[15px] outline-none focus:border-[color:var(--brand-600)] text-center"
              />
              <div className="flex justify-center gap-2 mt-3">
                <button
                  type="button"
                  onClick={() => { setMode("view"); setNewName(group.name); }}
                  className="px-4 py-1.5 text-sm rounded hover:bg-slate-100 text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={doRename}
                  disabled={busy}
                  className="px-4 py-1.5 text-sm rounded bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white disabled:opacity-50"
                >
                  Simpan
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-4 text-[22px] font-semibold text-center text-slate-900 leading-tight flex items-center gap-2">
                {group.name}
                {canMgm && (
                  <button
                    type="button"
                    onClick={() => setMode("rename")}
                    title="Ubah nama"
                    className="text-slate-400 hover:text-[color:var(--brand-700)] shrink-0"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="text-[13px] text-slate-500 mt-1">
                Grup · <span className="font-semibold text-[color:var(--brand-700)]">{members.length} anggota</span>
              </div>
              {canMgm && group.avatar_url && (
                <button
                  type="button"
                  onClick={removeGroupPhoto}
                  disabled={busy}
                  className="text-[11px] text-red-500 hover:underline mt-1 disabled:opacity-50"
                >
                  Hapus foto grup
                </button>
              )}
            </>
          )}

          {/* Row 4 tombol aksi — Voice / Video / Add / Search */}
          <div className="mt-6 flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => alert("Fitur Voice Call belum tersedia")}
              className="flex flex-col items-center gap-1.5 group"
              title="Voice Call (coming soon)"
            >
              <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-200 group-active:scale-95 transition">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" />
                </svg>
              </span>
              <span className="text-[11px] font-medium text-slate-600">Voice</span>
            </button>
            <button
              type="button"
              onClick={() => alert("Fitur Video Call belum tersedia")}
              className="flex flex-col items-center gap-1.5 group"
              title="Video Call (coming soon)"
            >
              <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-200 group-active:scale-95 transition">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                </svg>
              </span>
              <span className="text-[11px] font-medium text-slate-600">Video</span>
            </button>
            {canMgm && (
              <button
                type="button"
                onClick={() => setMode("add")}
                className="flex flex-col items-center gap-1.5 group"
                title="Tambah anggota"
              >
                <span className="w-12 h-12 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)] flex items-center justify-center group-hover:bg-[color:var(--brand-100)] group-active:scale-95 transition">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                    <circle cx="8.5" cy="7" r="4" />
                    <line x1="20" y1="8" x2="20" y2="14" />
                    <line x1="23" y1="11" x2="17" y2="11" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold text-[color:var(--brand-700)]">Add</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => alert("Fitur cari di grup — gunakan menu ⋮ → Cari di header chat")}
              className="flex flex-col items-center gap-1.5 group"
              title="Cari pesan"
            >
              <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-200 group-active:scale-95 transition">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <span className="text-[11px] font-medium text-slate-600">Search</span>
            </button>
          </div>
        </div>

        {/* Deskripsi grup — tampil kalau ada; owner/admin bisa tambah/ubah (ala WA). */}
        {mode === "desc" ? (
          <div className="bg-white mt-2 px-4 py-4 border-b border-slate-100">
            <label htmlFor="group-desc" className="block text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">
              Deskripsi
            </label>
            <textarea
              id="group-desc"
              autoFocus
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              maxLength={1000}
              rows={4}
              placeholder="Tambahkan deskripsi grup"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-[14px] outline-none focus:border-[color:var(--brand-600)] resize-y bg-white text-slate-900"
            />
            <div className="flex items-center justify-between mt-2">
              <span className="text-[11px] text-slate-400">{newDesc.length}/1000</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => { setMode("view"); setNewDesc(group.description ?? ""); }}
                  className="px-4 py-1.5 text-sm rounded hover:bg-slate-100 text-slate-700"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={doSaveDesc}
                  disabled={busy}
                  className="px-4 py-1.5 text-sm rounded bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white disabled:opacity-50"
                >
                  Simpan
                </button>
              </div>
            </div>
          </div>
        ) : group.description ? (
          <div className="bg-white mt-2 px-4 py-4 border-b border-slate-100">
            <div className="flex items-center justify-between mb-1">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">Deskripsi</div>
              {canMgm && (
                <button
                  type="button"
                  onClick={() => { setNewDesc(group.description ?? ""); setMode("desc"); }}
                  className="text-[12px] font-medium text-[color:var(--brand-700)] hover:underline"
                >
                  Ubah
                </button>
              )}
            </div>
            <div className="text-[14px] text-slate-700 whitespace-pre-wrap break-words">{group.description}</div>
          </div>
        ) : canMgm ? (
          <button
            type="button"
            onClick={() => { setNewDesc(""); setMode("desc"); }}
            className="w-full text-left bg-white mt-2 px-4 py-4 border-b border-slate-100 text-[14px] font-medium text-[color:var(--brand-700)] hover:bg-slate-50"
          >
            Tambahkan deskripsi grup
          </button>
        ) : null}

        <div className="px-4 py-2 text-[11px] text-slate-400">
          Grup dibuat {new Date(group.created_at).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
        </div>

        {/* Anggota / Tambah */}
        {mode !== "add" ? (
          <div className="flex-1 overflow-y-auto bg-slate-50">
            <div className="bg-white mt-2 px-4 pt-4 pb-1 flex items-center justify-between border-t border-slate-100">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                {members.length} Anggota
              </div>
              {canMgm && (
                <button
                  type="button"
                  onClick={() => setMode("add")}
                  className="text-xs text-[#0e7490] font-medium hover:underline"
                >
                  + Tambah Anggota
                </button>
              )}
            </div>
            <div className="divide-y">
              {(showAllMembers ? sortedMembers : sortedMembers.slice(0, 10)).map((m) => {
                const isCreator = m.user_id === group.created_by;
                const isMe = m.user_id === me;
                const memberIsOwner = m.role === "owner" || isCreator;
                const canTap = isOwner && !isMe; // owner pencet anggota → sheet kelola
                return (
                  <div
                    key={m.user_id}
                    onClick={canTap ? () => setMemberSheet(m) : undefined}
                    role={canTap ? "button" : undefined}
                    className={`flex items-center gap-3 px-4 py-2.5 ${
                      canTap ? "cursor-pointer hover:bg-slate-50 active:bg-slate-100" : ""
                    }`}
                  >
                    <Avatar id={m.user_id} name={m.name} photoUrl={m.profile_photo_url ?? null} size={40} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">
                        {m.name} {isMe && <span className="text-gray-400 font-normal">(Kamu)</span>}
                      </div>
                      <div className="text-xs text-gray-500 truncate">{m.user_role}</div>
                    </div>
                    {memberIsOwner && (
                      <span className="text-[10px] font-semibold text-[#0e7490] bg-[#0e7490]/10 px-1.5 py-0.5 rounded">
                        OWNER
                      </span>
                    )}
                    {canTap && (
                      <svg className="text-slate-300" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    )}
                  </div>
                );
              })}
            </div>
            {sortedMembers.length > 10 && (
              <button
                type="button"
                onClick={() => setShowAllMembers((v) => !v)}
                className="w-full text-center py-3 text-sm font-medium text-[#0e7490] hover:bg-slate-50 border-b"
              >
                {showAllMembers
                  ? "Sembunyikan"
                  : `Lihat semua (${sortedMembers.length - 10} lainnya)`}
              </button>
            )}
            {err && (
              <div className="mx-4 my-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">
                {err}
              </div>
            )}
            <div className="px-4 py-4 border-t">
              <button
                type="button"
                onClick={doLeave}
                disabled={busy}
                className="w-full text-sm text-red-600 bg-red-50 hover:bg-red-100 py-2 rounded-lg font-medium disabled:opacity-50"
              >
                {group.created_by === me ? "Bubarkan Grup" : "Keluar Grup"}
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col overflow-hidden">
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
              {addCandidates.length === 0 && (
                <div className="p-4 text-sm text-gray-500 text-center">
                  Semua user sudah jadi anggota.
                </div>
              )}
              {addCandidates.map((u) => (
                <label
                  key={u.id}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-gray-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={!!pick[u.id]}
                    onChange={(e) =>
                      setPick((p) => ({ ...p, [u.id]: e.target.checked }))
                    }
                    className="w-4 h-4 accent-[#0e7490]"
                  />
                  <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={36} />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{u.name}</div>
                    <div className="text-xs text-gray-500 truncate">{u.role}</div>
                  </div>
                </label>
              ))}
            </div>
            {err && (
              <div className="mx-4 my-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">
                {err}
              </div>
            )}
            <div className="p-3 border-t flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode("view");
                  setPick({});
                }}
                className="px-3 py-1.5 text-sm rounded-md text-gray-700 hover:bg-gray-100"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={doAdd}
                disabled={busy || pickedIds.length === 0}
                className="px-4 py-1.5 text-sm rounded-md bg-[#0e7490] text-white disabled:opacity-40"
              >
                Tambah ({pickedIds.length})
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Sheet kelola anggota (owner) — ala WA */}
      {memberSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center"
          onClick={(e) => {
            e.stopPropagation();
            setMemberSheet(null);
          }}
        >
          <div className="absolute inset-0 bg-black/40" />
          <div
            className="relative w-full sm:max-w-sm bg-white rounded-t-2xl sm:rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-center pt-2 sm:hidden">
              <span className="w-10 h-1 rounded-full bg-slate-300" />
            </div>
            <div className="flex flex-col items-center px-4 py-5 border-b">
              <Avatar
                id={memberSheet.user_id}
                name={memberSheet.name}
                photoUrl={memberSheet.profile_photo_url ?? null}
                size={72}
              />
              <div className="mt-2 text-base font-semibold flex items-center gap-2">
                {memberSheet.name}
                {(memberSheet.role === "owner" || memberSheet.user_id === group.created_by) && (
                  <span className="text-[10px] font-semibold text-[#0e7490] bg-[#0e7490]/10 px-1.5 py-0.5 rounded">
                    OWNER
                  </span>
                )}
              </div>
              <div className="text-xs text-gray-500">{memberSheet.user_role}</div>
            </div>

            <div className="py-1">
              {memberSheet.role === "owner" || memberSheet.user_id === group.created_by ? (
                memberSheet.user_id !== group.created_by && (
                  <button
                    type="button"
                    onClick={() => doSetRole(memberSheet.user_id, "member")}
                    disabled={busy}
                    className="w-full flex items-center gap-3 px-5 py-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <line x1="23" y1="11" x2="17" y2="11" />
                    </svg>
                    Berhentikan jadi Owner
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => doSetRole(memberSheet.user_id, "owner")}
                  disabled={busy}
                  className="w-full flex items-center gap-3 px-5 py-3 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <line x1="20" y1="8" x2="20" y2="14" />
                    <line x1="23" y1="11" x2="17" y2="11" />
                  </svg>
                  Jadikan Owner
                </button>
              )}

              {memberSheet.user_id !== group.created_by && (
                <button
                  type="button"
                  onClick={() => doRemoveFromSheet(memberSheet.user_id)}
                  disabled={busy}
                  className="w-full flex items-center gap-3 px-5 py-3 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M18 8l-6 6M12 8l6 6" />
                    <path d="M3 21v-2a4 4 0 014-4h4a4 4 0 014 4" />
                    <circle cx="9" cy="7" r="4" />
                  </svg>
                  Keluarkan dari grup
                </button>
              )}

              {memberSheet.user_id === group.created_by && (
                <div className="px-5 py-3 text-xs text-gray-400 text-center">
                  Pembuat grup — tidak bisa diturunkan atau dikeluarkan.
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setMemberSheet(null)}
              className="w-full py-3 text-sm text-gray-500 border-t hover:bg-slate-50"
            >
              Batal
            </button>
          </div>
        </div>
      )}
      {photoMenu &&
        createPortal(
          // Event dari portal tetap bubble ke parent React → stop biar panel nggak ketutup.
          <div
            className="fixed inset-0 z-[75] bg-black/40 flex items-end sm:items-center justify-center"
            onClick={(e) => {
              e.stopPropagation();
              setPhotoMenu(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Foto grup"
          >
            <div
              className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl pb-[env(safe-area-inset-bottom)] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-4 pb-2 text-[15px] font-semibold text-slate-900">Foto grup</div>
              <div className="grid grid-cols-3 gap-2 px-4 pb-4">
                {isTouch && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMenu(false);
                      groupCameraRef.current?.click();
                    }}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 text-slate-700"
                  >
                    <span className="w-12 h-12 rounded-full ring-1 ring-slate-200 flex items-center justify-center text-[color:var(--brand-700)]">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                    </span>
                    <span className="text-[12px] font-medium">Kamera</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setPhotoMenu(false);
                    groupPhotoRef.current?.click();
                  }}
                  className="flex flex-col items-center gap-1.5 py-3 rounded-xl hover:bg-slate-50 active:bg-slate-100 text-slate-700"
                >
                  <span className="w-12 h-12 rounded-full ring-1 ring-slate-200 flex items-center justify-center text-[color:var(--brand-700)]">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                  </span>
                  <span className="text-[12px] font-medium">{isTouch ? "Galeri" : "Pilih foto"}</span>
                </button>
                {group.avatar_url && (
                  <button
                    type="button"
                    onClick={() => {
                      setPhotoMenu(false);
                      removeGroupPhoto();
                    }}
                    className="flex flex-col items-center gap-1.5 py-3 rounded-xl hover:bg-red-50 active:bg-red-100 text-red-600"
                  >
                    <span className="w-12 h-12 rounded-full ring-1 ring-red-200 flex items-center justify-center">
                      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
                        <path d="M10 11v6M14 11v6" />
                        <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
                      </svg>
                    </span>
                    <span className="text-[12px] font-medium">Hapus foto</span>
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPhotoMenu(false)}
                className="w-full py-3 text-sm text-slate-500 border-t border-slate-100 hover:bg-slate-50"
              >
                Batal
              </button>
            </div>
          </div>,
          document.body
        )}
      {viewPhoto && group.avatar_url && (
        <PhotoViewer
          src={group.avatar_url}
          title={group.name}
          subtitle={`Grup · ${members.length} anggota`}
          onClose={() => setViewPhoto(false)}
        />
      )}
      {cropSrc &&
        createPortal(
          // Event dari portal tetap bubble ke parent React → stop biar panel nggak ketutup.
          <div onClick={(e) => e.stopPropagation()}>
            <ImageCropModal
              src={cropSrc}
              fixedAspect={1}
              title="Potong Foto Grup"
              onCancel={closeCrop}
              onCropped={(blob) => {
                closeCrop();
                uploadGroupPhoto(new File([blob], "foto-grup.jpg", { type: "image/jpeg" }));
              }}
            />
          </div>,
          document.body
        )}
    </div>
  );
}
