"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import EmptyState from "@/components/EmptyState";
import { ChatListSkeleton } from "@/components/Skeleton";
import { canUseMira } from "@/lib/mira/access";
import { canUseMelody } from "@/lib/melody/access";
import { canUseAlya } from "@/lib/alya/access";
import AlyaAvatar from "@/components/alya/AlyaAvatar";
import AlyaBadge from "@/components/alya/AlyaBadge";

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };
type Me = { id: string; name: string; role: string; roles?: string[]; profile_photo_url?: string | null };

export default function PilihKontakPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user);
      })
      .catch(() => { /* gating AI cuma nggak muncul kalau me gagal */ });
  }, []);

  useEffect(() => {
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setUsers(d.users);
      })
      .finally(() => setLoading(false));
  }, []);

  const showMira = !!me && canUseMira({ role: me.role, roles: me.roles });
  const showMelody = !!me && canUseMelody({ role: me.role, roles: me.roles });
  const showAlya = !!me && canUseAlya({ role: me.role, roles: me.roles });

  const term = q.toLowerCase().trim();
  const filtered = useMemo(
    () => users.filter((u) => !term || u.name.toLowerCase().includes(term)),
    [users, term]
  );

  const totalCount = users.length + (showMira ? 1 : 0) + (showMelody ? 1 : 0) + (showAlya ? 1 : 0);

  const matchesTerm = (name: string) => !term || name.toLowerCase().includes(term);

  return (
    <div className="flex flex-col h-full w-full bg-white dark:bg-slate-900">
      {/* ===== Header ala WA "Pilih kontak" ===== */}
      <div className="bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 px-2 py-2.5 flex items-center gap-2 shrink-0 min-h-[60px] safe-top">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
          aria-label="Kembali"
          title="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="flex-1 min-w-0">
          <div className="text-[17px] font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
            Pilih Kontak
          </div>
          <div className="text-[12px] text-slate-500 dark:text-slate-400 truncate">
            {totalCount} pengguna
          </div>
        </div>
        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          title="Cari"
          aria-label="Cari"
          className="w-10 h-10 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 transition-colors"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </button>
      </div>

      {/* ===== Search field (collapsible, tap icon kaca pembesar) ===== */}
      {searchOpen && (
        <div className="px-4 py-2.5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari nama kontak..."
              className="w-full bg-slate-100 dark:bg-slate-800 rounded-full pl-9 pr-10 py-2.5 text-[13.5px] font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-[color:var(--brand-600)]/25 transition-all"
            />
            {q.length > 0 && (
              <button
                type="button"
                onClick={() => setQ("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-300 dark:bg-slate-600 hover:bg-slate-400 dark:hover:bg-slate-500 flex items-center justify-center text-white active:scale-90 transition-all"
                aria-label="Hapus pencarian"
                title="Hapus pencarian"
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== Scroll area ===== */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
        {/* Quick Action: Grup Baru (hide kalau sedang search) */}
        {!term && (
          <button
            type="button"
            onClick={() => router.push("/groups/new")}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors border-b border-slate-100/60 dark:border-slate-800/60"
          >
            <span className="w-12 h-12 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center shrink-0 shadow-[var(--sh-sm)]">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 11h-6M20 8v6" />
              </svg>
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                Grup Baru
              </div>
            </div>
          </button>
        )}

        {/* Pesan Anda (catatan pribadi) — chat ke diri sendiri ala WA */}
        {me && (!term || me.name.toLowerCase().includes(term) || "pesan anda catatan pribadi saya".includes(term)) && (
          <button
            type="button"
            onClick={() => router.push(`/dm/${me.id}`)}
            className="w-full flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors border-b border-slate-100/60 dark:border-slate-800/60"
          >
            <span className="relative shrink-0">
              <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={48} />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center ring-2 ring-white dark:ring-slate-900">
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
              </span>
            </span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                {me.name} <span className="text-slate-500 dark:text-slate-400 font-normal">(Anda)</span>
              </div>
              <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                Catatan pribadi · pesan ke diri sendiri
              </div>
            </div>
          </button>
        )}

        {/* AI Section */}
        {(showMira || showMelody || showAlya) && (
          <>
            <div className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              AI
            </div>
            {showMira && matchesTerm("Mira") && (
              <button
                type="button"
                onClick={() => router.push("/mira")}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors"
              >
                <img
                  src="/mira-avatar.png"
                  alt="Mira"
                  width={48}
                  height={48}
                  style={{ width: 48, height: 48 }}
                  className="shrink-0 rounded-full object-cover bg-white shadow-[var(--sh-sm)]"
                />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                    <span>Mira</span>
                    <span className="px-1.5 py-0.5 rounded bg-[color:var(--brand-50)] text-[10px] font-semibold text-[color:var(--brand-700)] uppercase tracking-wide">
                      AI
                    </span>
                  </div>
                  <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                    CFO AI · nilai pengajuan dana
                  </div>
                </div>
              </button>
            )}
            {showMelody && matchesTerm("Melody") && (
              <button
                type="button"
                onClick={() => router.push("/melody")}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors"
              >
                <span
                  className="inline-flex items-center justify-center shrink-0 rounded-full text-white shadow-[var(--sh-sm)]"
                  style={{
                    width: 48,
                    height: 48,
                    background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)",
                  }}
                  aria-label="Melody"
                >
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                    <span>Melody</span>
                    <span className="px-1.5 py-0.5 rounded bg-fuchsia-50 text-[10px] font-semibold text-fuchsia-700 uppercase tracking-wide">
                      AI
                    </span>
                  </div>
                  <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                    AI CEO · analisa stok, sales & absen
                  </div>
                </div>
              </button>
            )}
            {showAlya && matchesTerm("Alya") && (
              <button
                type="button"
                onClick={() => router.push("/alya")}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors"
              >
                <AlyaAvatar size={48} />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                    <span>Alya</span>
                    <AlyaBadge />
                  </div>
                  <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                    Asisten Akuntansi · laba rugi, neraca & jurnal
                  </div>
                </div>
              </button>
            )}
          </>
        )}

        {/* Section header: Pengguna */}
        <div className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Pengguna di Solit Chat
        </div>

        {loading && <ChatListSkeleton rows={8} />}

        {!loading && filtered.length === 0 && (
          <EmptyState
            icon={
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            }
            title={term ? "Tidak ada hasil" : "Belum ada kontak"}
            subtitle={
              term
                ? `Tidak menemukan kontak dengan kata "${q}".`
                : "Daftar pengguna akan muncul di sini."
            }
            size="sm"
          />
        )}

        {filtered.map((u) => (
          <button
            key={u.id}
            type="button"
            onClick={() => router.push(`/dm/${u.id}`)}
            className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800 active:bg-slate-100 dark:active:bg-slate-700 text-left transition-colors"
          >
            <Avatar id={u.id} name={u.name} photoUrl={u.profile_photo_url ?? null} size={48} />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-[15px] text-slate-900 dark:text-slate-100 truncate">
                {u.name}
              </div>
              <div className="text-[13px] text-slate-500 dark:text-slate-400 truncate">
                {u.role}
              </div>
            </div>
          </button>
        ))}

        <div className="h-4" style={{ paddingBottom: "env(safe-area-inset-bottom)" }} />
      </div>
    </div>
  );
}