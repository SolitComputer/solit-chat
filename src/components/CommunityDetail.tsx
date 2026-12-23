"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";

type CGroup = { id: string; name: string; avatar_url: string | null; is_announcement: boolean; joined: boolean };
type Community = { id: string; name: string; avatar_url: string | null; my_role: "admin" | "member"; is_admin: boolean };

export default function CommunityDetail({ id }: { id: string }) {
  const router = useRouter();
  const [community, setCommunity] = useState<Community | null>(null);
  const [groups, setGroups] = useState<CGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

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
        <button type="button" onClick={() => router.push("/communities")} className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center" aria-label="Kembali">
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
            {groups.map((g) => (
              <button key={g.id} type="button" onClick={() => router.push(`/group/${g.id}`)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100 transition text-left">
                {g.is_announcement ? (
                  <div className="w-12 h-12 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)] flex items-center justify-center shrink-0">
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11l18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></svg>
                  </div>
                ) : (
                  <Avatar id={`group:${g.id}`} name={g.name} photoUrl={g.avatar_url} size={48} shape="square" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="text-[15px] font-semibold text-slate-900 truncate">{g.name}</div>
                  <div className="text-[12.5px] text-slate-500 truncate">{g.is_announcement ? "Pengumuman" : g.joined ? "Ketuk untuk buka" : "Ketuk untuk gabung"}</div>
                </div>
              </button>
            ))}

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