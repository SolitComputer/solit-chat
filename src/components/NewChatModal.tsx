"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { canUseMira } from "@/lib/mira/access";
import { canUseMelody } from "@/lib/melody/access";
import { canUseAlya } from "@/lib/alya/access";
import AlyaAvatar from "@/components/alya/AlyaAvatar";
import AlyaBadge from "@/components/alya/AlyaBadge";

type U = { id: string; name: string; role: string; profile_photo_url?: string | null };

type Me = { id: string; name: string; role: string; roles?: string[]; profile_photo_url?: string | null };

type Props = {
  onClose: () => void;
  onPick: (userId: string) => void;
};

export default function NewChatModal({ onClose, onPick }: Props) {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);

  // BATCH 1 (revisi): identitas & role dari sesi/JWT, buat gating section AI.
  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user);
      })
      .catch(() => { /* ignore — section AI cuma nggak muncul kalau me gagal */ });
  }, []);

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

  // BATCH 1 (revisi): section AI di atas daftar kontak — tiru pola Meta AI di WA.
  // Role gating pakai helper yang sama dgn Sidebar (identitas selalu dari JWT).
  const showMira = !!me && canUseMira({ role: me.role, roles: me.roles });
  const showMelody = !!me && canUseMelody({ role: me.role, roles: me.roles });
  const showAlya = !!me && canUseAlya({ role: me.role, roles: me.roles });
  const qTerm = q.toLowerCase().trim();
  const aiMatchesQuery = (name: string) => !qTerm || name.toLowerCase().includes(qTerm);
  const aiVisible = (showMira && aiMatchesQuery("Mira")) || (showMelody && aiMatchesQuery("Melody")) || (showAlya && aiMatchesQuery("Alya"));
  // Pesan Anda (catatan pribadi) — biar bisa kecari juga lewat search.
  const selfMatches =
    !!me && (!qTerm || me.name.toLowerCase().includes(qTerm) || "pesan anda catatan pribadi saya".includes(qTerm));

  function openAi(slug: "mira" | "melody" | "alya") {
    onClose();
    router.push(`/${slug}`);
  }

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
          {/* ===== Pesan Anda (catatan pribadi) — chat ke diri sendiri ala WA ===== */}
          {me && selfMatches && (
            <>
              <button
                type="button"
                onClick={() => onPick(me.id)}
                className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition"
              >
                <span className="relative shrink-0">
                  <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={40} />
                  <span className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[#0e7490] text-white flex items-center justify-center ring-2 ring-white">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                    </svg>
                  </span>
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm text-slate-900 truncate">
                    {me.name} <span className="text-slate-500 font-normal">(Anda)</span>
                  </div>
                  <div className="text-xs text-slate-600 truncate">Catatan pribadi · pesan ke diri sendiri</div>
                </div>
              </button>
              <div className="mt-1 mb-1 h-px bg-slate-100" />
            </>
          )}
          {/* ===== AI (Mira / Melody) — mirip "Meta AI" di WA ===== */}
          {aiVisible && (
            <>
              <div className="px-4 pt-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                AI
              </div>
              {showMira && aiMatchesQuery("Mira") && (
                <button
                  type="button"
                  onClick={() => openAi("mira")}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition"
                >
                  <img
                    src="/mira-avatar.png"
                    alt="Mira"
                    width={40}
                    height={40}
                    style={{ width: 40, height: 40 }}
                    className="shrink-0 rounded-full object-cover bg-white"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate flex items-center gap-1.5">
                      <span>Mira</span>
                      <span className="px-1.5 py-0.5 rounded bg-[color:var(--brand-50)] text-[10px] font-semibold text-[color:var(--brand-700)] uppercase tracking-wide">
                        AI
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 truncate">CFO AI · nilai pengajuan dana</div>
                  </div>
                </button>
              )}
              {showMelody && aiMatchesQuery("Melody") && (
                <button
                  type="button"
                  onClick={() => openAi("melody")}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition"
                >
                  <span
                    className="inline-flex items-center justify-center shrink-0 rounded-full text-white"
                    style={{
                      width: 40,
                      height: 40,
                      background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)",
                    }}
                    aria-label="Melody"
                  >
                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 18V5l12-2v13" />
                      <circle cx="6" cy="18" r="3" />
                      <circle cx="18" cy="16" r="3" />
                    </svg>
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate flex items-center gap-1.5">
                      <span>Melody</span>
                      <span className="px-1.5 py-0.5 rounded bg-fuchsia-50 text-[10px] font-semibold text-fuchsia-700 uppercase tracking-wide">
                        AI
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 truncate">AI CEO · analisa stok, sales & absen</div>
                  </div>
                </button>
              )}
              {showAlya && aiMatchesQuery("Alya") && (
                <button
                  type="button"
                  onClick={() => openAi("alya")}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 active:bg-slate-100 text-left transition"
                >
                  <AlyaAvatar size={40} />
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm text-slate-900 truncate flex items-center gap-1.5">
                      <span>Alya</span>
                      <AlyaBadge />
                    </div>
                    <div className="text-xs text-slate-600 truncate">Asisten Akuntansi · laba rugi, neraca & jurnal</div>
                  </div>
                </button>
              )}
              <div className="mt-1 mb-1 h-px bg-slate-100" />
              <div className="px-4 pt-1 pb-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Kontak
              </div>
            </>
          )}

          {loading && <div className="p-4 text-sm text-gray-500">Memuat...</div>}
                   {!loading && filtered.length === 0 && !aiVisible && !selfMatches && (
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
