"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Avatar from "@/components/Avatar";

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
  isOwner: boolean;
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
  initialMode = "view",
  onClose,
  onChanged,
  onLeftOrDissolved,
}: Props) {
  const [mode, setMode] = useState<"view" | "rename" | "add">(initialMode);
  const [newName, setNewName] = useState(group.name);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [allUsers, setAllUsers] = useState<U[]>([]);
  const [pick, setPick] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const groupPhotoRef = useRef<HTMLInputElement>(null);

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
      className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Info Grup</div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/90 hover:text-white"
          >
            ✕
          </button>
        </div>

        {/* Header */}
        <div className="px-4 py-5 flex flex-col items-center bg-slate-100 border-b">
          <div className="relative">
            <Avatar
              id={`group:${group.id}`}
              name={group.name}
              photoUrl={group.avatar_url ?? null}
              size={84}
              shape="square"
            />
            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={() => groupPhotoRef.current?.click()}
                  disabled={busy}
                  title="Ganti foto grup"
                  aria-label="Ganti foto grup"
                  className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#0e7490] text-white flex items-center justify-center shadow ring-2 ring-white disabled:opacity-50"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
                <input
                  ref={groupPhotoRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadGroupPhoto(f);
                    e.target.value = "";
                  }}
                />
              </>
            )}
          </div>
          {mode === "rename" ? (
            <div className="w-full mt-3">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                maxLength={60}
                className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490] text-center"
              />
              <div className="flex justify-center gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setMode("view");
                    setNewName(group.name);
                  }}
                  className="px-3 py-1 text-xs rounded hover:bg-gray-100"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={doRename}
                  disabled={busy}
                  className="px-3 py-1 text-xs rounded bg-[#0e7490] text-white disabled:opacity-50"
                >
                  Simpan
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-3 text-lg font-semibold text-center flex items-center gap-2">
                {group.name}
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setMode("rename")}
                    title="Ubah nama"
                    className="text-gray-500 hover:text-[#0e7490]"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
                    </svg>
                  </button>
                )}
              </div>
              {group.description && (
                <div className="text-xs text-gray-500 text-center mt-1">
                  {group.description}
                </div>
              )}
              <div className="text-[11px] text-gray-400 mt-1">
                Dibuat {new Date(group.created_at).toLocaleDateString("id-ID")}
              </div>
              {isOwner && group.avatar_url && (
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
        </div>

        {/* Anggota / Tambah */}
        {mode !== "add" ? (
          <div className="flex-1 overflow-y-auto">
            <div className="px-4 pt-3 pb-1 flex items-center justify-between">
              <div className="text-xs text-gray-500">
                {members.length} Anggota
              </div>
              {isOwner && (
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
              {members.map((m) => {
                const isCreator = m.user_id === group.created_by;
                const isMe = m.user_id === me;
                return (
                  <div key={m.user_id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar id={m.user_id} name={m.name} photoUrl={m.profile_photo_url ?? null} size={40} />
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm truncate">
                        {m.name} {isMe && <span className="text-gray-400 font-normal">(Kamu)</span>}
                      </div>
                      <div className="text-xs text-gray-500 truncate">{m.user_role}</div>
                    </div>
                    {isCreator && (
                      <span className="text-[10px] font-semibold text-[#0e7490] bg-[#0e7490]/10 px-1.5 py-0.5 rounded">
                        OWNER
                      </span>
                    )}
                    {isOwner && !isCreator && !isMe && (
                      <button
                        type="button"
                        onClick={() => doRemove(m.user_id)}
                        className="text-xs text-red-500 hover:underline"
                      >
                        Keluarkan
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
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
    </div>
  );
}
