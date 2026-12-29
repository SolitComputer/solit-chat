"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { broadcastTopic } from "@/lib/realtimeManager";
import { groupTopic, userTopic } from "@/lib/topics";

type CGroup = {
  id: string;
  name: string;
  avatar_url: string | null;
  is_announcement: boolean;
  joined: boolean;
  my_request: "pending" | null;
  can_manage: boolean;
  pending_count: number;
};
type Community = { id: string; name: string; avatar_url: string | null; my_role: "admin" | "member"; is_admin: boolean };

export default function CommunityDetail({ id }: { id: string }) {
  const router = useRouter();
  const [community, setCommunity] = useState<Community | null>(null);
  const [groups, setGroups] = useState<CGroup[]>([]);
  const [loading, setLoading] = useState(true);
    const [showAdd, setShowAdd] = useState(false);
  const [reqModal, setReqModal] = useState<{ groupId: string; groupName: string } | null>(null);

  async function requestJoin(groupId: string) {
    try {
      const r = await fetch(`/api/groups/${groupId}/join`, { method: "POST" });
      const d = await r.json();
      if (!d.success) { alert(d.message || "Gagal minta gabung"); return; }
      load();
    } catch {
      alert("Gagal minta gabung");
    }
  }

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/communities/${id}`);
      const d = await r.json();
      if (d.success) { setCommunity(d.community); setGroups(d.groups); }
    } finally {
      setLoading(false);
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="flex flex-col h-screen bg-[color:var(--surface-app)]">
      <div className="safe-top bg-white border-b border-[color:var(--border-default)] px-3 py-3 flex items-center gap-3 shrink-0">
        <button type="button" onClick={() => router.push("/communities")} className="md:hidden w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center" aria-label="Kembali">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
        </button>
        {community && (
          <>
            <Avatar id={`community:${community.id}`} name={community.name} photoUrl={community.avatar_url} size={40} shape="square" />
            <div className="flex-1 min-w-0">
              <div className="text-[16px] font-bold text-slate-900 truncate">{community.name}</div>
              <div className="text-[12px] text-slate-500">Komunitas · {groups.length} grup</div>
            </div>
          </>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="p-6 text-center text-sm text-slate-400">Memuat…</div>
        ) : (
          <>
            <div className="px-4 pt-4 pb-1 text-[13px] font-semibold text-slate-500">Grup di komunitas</div>
                      {groups.map((g) => {
              const openable = g.joined || g.is_announcement;
              const subtitle = g.is_announcement
                ? "Pengumuman"
                : g.joined
                  ? "Ketuk untuk buka"
                  : g.my_request === "pending"
                    ? "Menunggu persetujuan"
                    : "Belum gabung";
              return (
                <div key={g.id} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 transition">
                  <button
                    type="button"
                    onClick={() => { if (openable) router.push(`/group/${g.id}`); }}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left"
                  >
                    {g.is_announcement ? (
                      <div className="w-12 h-12 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)] flex items-center justify-center shrink-0">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
                      </div>
                    ) : (
                      <Avatar id={`group:${g.id}`} name={g.name} photoUrl={g.avatar_url} size={48} shape="square" />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[15px] font-semibold text-slate-900 truncate">{g.name}</div>
                      <div className="text-[12.5px] text-slate-500 truncate">{subtitle}</div>
                    </div>
                  </button>

                  {g.can_manage && g.pending_count > 0 ? (
                    <button
                      type="button"
                      onClick={() => setReqModal({ groupId: g.id, groupName: g.name })}
                      className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)] text-[12px] font-semibold"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/></svg>
                      {g.pending_count} permintaan
                    </button>
                  ) : g.is_announcement || g.joined ? (
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-300 shrink-0"><polyline points="9 18 15 12 9 6"/></svg>
                  ) : g.my_request === "pending" ? (
                    <span className="shrink-0 px-3 py-1.5 rounded-full bg-slate-100 text-slate-500 text-[12px] font-semibold">Menunggu</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => requestJoin(g.id)}
                      className="shrink-0 px-3.5 py-1.5 rounded-full bg-[color:var(--brand-600)] text-white text-[12px] font-semibold active:scale-95 transition"
                    >
                      Minta bergabung
                    </button>
                  )}
                </div>
              );
            })}

            {community?.is_admin && (
              <div className="px-4 py-4">
                <button type="button" onClick={() => setShowAdd(true)} className="w-full flex items-center justify-center gap-2 py-3 rounded-full bg-[color:var(--brand-600)] text-white font-semibold text-[15px] active:scale-[0.98] transition">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
                  Tambah grup
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {showAdd && (
        <AddGroupModal communityId={id} existingGroupIds={groups.map((g) => g.id)} onClose={() => setShowAdd(false)} onAdded={() => { setShowAdd(false); load(); }} />
      )}

      {reqModal && (
        <JoinRequestsModal
          groupId={reqModal.groupId}
          groupName={reqModal.groupName}
          onClose={() => { setReqModal(null); load(); }}
        />
      )}
    </div>
  );
}

// ── Modal: masukin grup existing ke komunitas ───────────────────────────
type MyGroup = { id: string; name: string; avatar_url: string | null };

function AddGroupModal({ communityId, existingGroupIds, onClose, onAdded }: { communityId: string; existingGroupIds: string[]; onClose: () => void; onAdded: () => void }) {
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const r = await fetch("/api/groups");
        const d = await r.json();
        if (d.success) {
          const exist = new Set(existingGroupIds);
          setGroups((d.groups as any[]).filter((g) => !exist.has(g.id)));
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [existingGroupIds]);

  const pickedIds = Object.keys(picked).filter((k) => picked[k]);

  async function save() {
    if (pickedIds.length === 0 || saving) return;
    setSaving(true);
    setErr(null);
    try {
      const r = await fetch(`/api/communities/${communityId}/groups`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ group_ids: pickedIds }),
      });
      const d = await r.json();
      if (!d.success) throw new Error(d.message || "Gagal");
      onAdded();
    } catch (e: any) {
      setErr(e?.message || "Gagal menambah grup");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={() => !saving && onClose()}>
      <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-[color:var(--border-default)] text-[17px] font-bold text-slate-900">Tambah grup</div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">Memuat…</div>
          ) : groups.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">Tidak ada grup yang bisa ditambahkan.</div>
          ) : (
            groups.map((g) => (
              <button key={g.id} type="button" onClick={() => setPicked((p) => ({ ...p, [g.id]: !p[g.id] }))} className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 text-left">
                <Avatar id={`group:${g.id}`} name={g.name} photoUrl={g.avatar_url} size={40} shape="square" />
                <div className="flex-1 min-w-0 text-[15px] text-slate-900 truncate">{g.name}</div>
                <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${picked[g.id] ? "bg-[color:var(--brand-600)] border-[color:var(--brand-600)]" : "border-slate-300"}`}>
                  {picked[g.id] && <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3"><polyline points="20 6 9 17 4 12"/></svg>}
                </div>
              </button>
            ))
          )}
        </div>
        {err && <div className="px-5 py-2 text-xs text-red-600">{err}</div>}
        <div className="px-5 py-3 border-t border-[color:var(--border-default)] flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-sm font-medium text-slate-600">Batal</button>
          <button type="button" onClick={save} disabled={pickedIds.length === 0 || saving} className="px-5 py-2 text-sm font-semibold rounded-full bg-[color:var(--brand-600)] text-white disabled:opacity-40">{saving ? "Menambah…" : `Tambah${pickedIds.length ? ` (${pickedIds.length})` : ""}`}</button>
        </div>
      </div>
    </div>
  );
}

// ── Modal: kelola permintaan gabung (Setujui / Tolak) ────────────────────
type JoinReq = { id: string; created_at: string; user: { id: string; name: string; role: string; profile_photo_url: string | null } };

function JoinRequestsModal({ groupId, groupName, onClose }: { groupId: string; groupName: string; onClose: () => void }) {
  const [reqs, setReqs] = useState<JoinReq[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/groups/${groupId}/join-requests`);
      const d = await r.json();
      if (d.success) setReqs(d.requests);
    } finally {
      setLoading(false);
    }
  }, [groupId]);
  useEffect(() => { load(); }, [load]);

  async function decide(requestId: string, action: "approve" | "reject") {
    setBusy(requestId);
    try {
      const r = await fetch(`/api/groups/${groupId}/join-requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ request_id: requestId, action }),
      });
      const d = await r.json();
      if (d.success) {
        setReqs((prev) => prev.filter((x) => x.id !== requestId));
        // ACC → kabari realtime: room grup refetch (pesan sistem + daftar anggota)
        // & daftar chat tiap anggota (anggota baru langsung lihat grupnya).
        if (action === "approve" && typeof d.by === "string") {
          const by = d.by as string;
          broadcastTopic(groupTopic(groupId), "members", { by });
          const ids: string[] = Array.isArray(d.member_ids) ? d.member_ids : [];
          ids.forEach((uid) => broadcastTopic(userTopic(uid), "inbox", { by }));
        }
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-[color:var(--border-default)]">
          <div className="text-[17px] font-bold text-slate-900">Permintaan gabung</div>
          <div className="text-[12.5px] text-slate-500 truncate">{groupName}</div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-400">Memuat…</div>
          ) : reqs.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-400">Tidak ada permintaan.</div>
          ) : (
            reqs.map((r) => (
              <div key={r.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-slate-100/70">
                <Avatar id={r.user.id} name={r.user.name} photoUrl={r.user.profile_photo_url} size={40} />
                <div className="flex-1 min-w-0">
                  <div className="text-[14.5px] font-semibold text-slate-900 truncate">{r.user.name}</div>
                  {r.user.role && <div className="text-[11.5px] text-slate-500 truncate">{r.user.role}</div>}
                </div>
                <button type="button" onClick={() => decide(r.id, "reject")} disabled={busy === r.id} className="shrink-0 w-9 h-9 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center disabled:opacity-40" aria-label="Tolak" title="Tolak">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </button>
                <button type="button" onClick={() => decide(r.id, "approve")} disabled={busy === r.id} className="shrink-0 w-9 h-9 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center disabled:opacity-40" aria-label="Setujui" title="Setujui">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                </button>
              </div>
            ))
          )}
        </div>
        <div className="px-5 py-3 border-t border-[color:var(--border-default)] flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm font-medium text-slate-600">Tutup</button>
        </div>
      </div>
    </div>
  );
}