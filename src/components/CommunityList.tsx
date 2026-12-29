"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";

type Community = {
  id: string;
  name: string;
  avatar_url: string | null;
  my_role: "admin" | "member";
  group_count: number;
  pending_count: number;
};

// Kotak area yang benar-benar kelihatan (di atas keyboard HP). Browser HP sering
// tidak mengecilkan layout viewport saat keyboard muncul, jadi sheet bawah bisa
// ketutup keyboard kalau cuma pakai "fixed inset-0".
function useVisibleViewport(active: boolean) {
  const [box, setBox] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    if (!active || typeof window === "undefined") return;
    const vv = window.visualViewport;
    const update = () =>
      setBox(vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: window.innerHeight });
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [active]);
  return box;
}

export default function CommunityList({
  embedded = false,
  openCreateKey = 0,
  refreshKey = 0,
}: {
  embedded?: boolean;
  // Berubah (naik) → buka form "Komunitas baru" (dipakai tombol bulat tab Komunitas).
  openCreateKey?: number;
  // Berubah → muat ulang daftar (mis. jumlah permintaan gabung berubah).
  refreshKey?: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function load() {
    try {
      const r = await fetch("/api/communities");
      const d = await r.json();
      if (d.success) setCommunities(d.communities);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, [pathname, refreshKey]);

  // Tombol bulat (FAB) tab Komunitas → buka form yang sama dengan baris "Komunitas baru".
  useEffect(() => {
    if (openCreateKey > 0) {
      setErr(null);
      setShowCreate(true);
    }
  }, [openCreateKey]);

  // Tombol kembali Android → tutup form dulu.
  useEffect(() => {
    if (!showCreate) return;
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (ev.detail?.handled.v) return;
      if (!creating) setShowCreate(false);
      ev.detail.handled.v = true;
    }
    window.addEventListener("app:back", onBack);
    return () => window.removeEventListener("app:back", onBack);
  }, [showCreate, creating]);

  const vbox = useVisibleViewport(showCreate);

  async function createCommunity() {
    const nm = name.trim();
    if (!nm || creating) return;
    setCreating(true);
    setErr(null);
    try {
      const r = await fetch("/api/communities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: nm }),
      });
      const d = await r.json();
      if (!d.success) throw new Error(d.message || "Gagal");
      setShowCreate(false);
      setName("");
      // Langsung masuk daftar (tanpa nunggu reload), lalu buka komunitasnya seperti sebelumnya.
      setCommunities((prev) =>
        prev.some((c) => c.id === d.community.id)
          ? prev
          : [{ pending_count: 0, group_count: 1, ...d.community }, ...prev]
      );
      void load();
      router.push(`/communities/${d.community.id}`);
    } catch (e: any) {
      setErr(e?.message || "Gagal buat komunitas");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className={`flex flex-col ${embedded ? "h-full" : "h-screen"} bg-[color:var(--surface-app)]`}>
      {!embedded && (
        <div className="safe-top bg-white border-b border-[color:var(--border-default)] px-3 py-3 flex items-center gap-3 shrink-0">
          <button type="button" onClick={() => router.push("/")} className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center" aria-label="Kembali">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>
          </button>
          <div className="text-[19px] font-bold text-slate-900 flex-1">Komunitas</div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <button type="button" onClick={() => setShowCreate(true)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100 transition">
          <div className="relative w-14 h-14 rounded-2xl bg-[color:var(--surface-sunken)] flex items-center justify-center text-slate-500 shrink-0">
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center ring-2 ring-white">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            </span>
          </div>
          <div className="text-[16px] font-semibold text-slate-900">Komunitas baru</div>
        </button>

        <div className="h-2 bg-[color:var(--surface-sunken)]" />

        {loading ? (
          <div className="p-6 text-center text-sm text-slate-400">Memuat…</div>
        ) : communities.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">Belum ada komunitas. Buat yang pertama!</div>
        ) : (
          communities.map((c) => (
            <button key={c.id} type="button" onClick={() => router.push(`/communities/${c.id}`)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 active:bg-slate-100 transition text-left">
              <Avatar id={`community:${c.id}`} name={c.name} photoUrl={c.avatar_url} size={52} shape="square" />
              <div className="flex-1 min-w-0">
                <div className="text-[16px] font-semibold text-slate-900 truncate">{c.name}</div>
                <div className="text-[13px] text-slate-500">{c.group_count} grup</div>
              </div>
              {c.pending_count > 0 ? (
                <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-br from-rose-500 to-rose-600 text-white text-[11px] font-bold flex items-center justify-center shadow-[0_2px_6px_rgba(244,63,94,0.4)]">
                  {c.pending_count > 99 ? "99+" : c.pending_count}
                </span>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-slate-400"><polyline points="9 18 15 12 9 6"/></svg>
              )}
            </button>
          ))
        )}
      </div>

      {/* Portal ke <body>: daftar ini ditaruh di dalam pager geser (punya transform),
          dan "position: fixed" di dalam elemen ber-transform ikut kotak pager (lebar 5 tab),
          bukan layar — dulu itu yang bikin form kepotong & ketutup bottom nav. */}
      {showCreate &&
        createPortal(
          <div
            className="fixed inset-x-0 top-0 h-[100dvh] z-[70] bg-black/40 flex items-end sm:items-center justify-center"
            style={vbox ? { top: vbox.top, height: vbox.height } : undefined}
            onClick={() => !creating && setShowCreate(false)}
          >
            <form
              className="bg-white w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl p-5 max-h-full overflow-y-auto"
              style={{ paddingBottom: "max(1.25rem, env(safe-area-inset-bottom))" }}
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                void createCommunity();
              }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="community-new-title"
            >
              <div id="community-new-title" className="text-[17px] font-bold text-slate-900 mb-3">Komunitas baru</div>
              <label htmlFor="community-new-name" className="block text-[13px] font-medium text-slate-600 mb-1.5">
                Nama komunitas
              </label>
              <input
                id="community-new-name"
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mis. Karyawan Solit 03"
                maxLength={60}
                enterKeyHint="done"
                className="w-full bg-[color:var(--surface-sunken)] rounded-xl px-4 py-3 text-[15px] outline-none focus:ring-2 focus:ring-[color:var(--ring-brand)] text-slate-900"
              />
              <div className="mt-1 text-right text-[11px] tabular-nums text-slate-400">{name.length}/60</div>
              {err && <div className="text-xs text-red-600 mt-1">{err}</div>}
              <div className="flex justify-end gap-2 mt-3">
                <button type="button" onClick={() => setShowCreate(false)} disabled={creating} className="px-4 py-2 text-sm font-medium text-slate-600">Batal</button>
                <button type="submit" disabled={!name.trim() || creating} className="px-5 py-2 text-sm font-semibold rounded-full bg-[color:var(--brand-600)] text-white disabled:opacity-40">{creating ? "Membuat…" : "Buat"}</button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}