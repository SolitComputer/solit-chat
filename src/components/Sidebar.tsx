"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import GlobalMessageResults from "@/components/GlobalMessageResults";
import Ticks from "@/components/Ticks";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import { dmTopic, groupTopic, userTopic } from "@/lib/topics";
import { acquireTopic, broadcastTopic } from "@/lib/realtimeManager";
import MuteModal, { type MuteDuration } from "@/components/MuteModal";
import { isMutedNow, postConvState } from "@/lib/useConvMute";
import { formatConvTime } from "@/lib/format";
import NewChatModal from "@/components/NewChatModal";
import NotifSoundModal from "@/components/NotifSoundModal";
import EmptyState from "@/components/EmptyState";
import FontSizeSetting from "@/components/FontSizeSetting";
import AvatarPopup, { originFrom, type PopupOrigin } from "@/components/AvatarPopup";
import ThemeToggle from "@/components/ThemeToggle";
import { ChatListSkeleton } from "@/components/Skeleton";
import { canUseMira } from "@/lib/mira/access";
import { canUseMelody } from "@/lib/melody/access";
import { canUseAlya } from "@/lib/alya/access";
import AlyaAvatar from "@/components/alya/AlyaAvatar";
import { getAllDrafts } from "@/lib/drafts";
import CommunityList from "@/components/CommunityList";
// a
type Conv = {
  type: "dm" | "group";
  id: string;
  name: string;
  avatar_url?: string | null;
  profile_photo_url?: string | null;
  last_message: string;
  last_time: string | null;
  unread_count: number;
  pinned_at?: string | null;
  archived_at?: string | null;
  marked_unread?: boolean; // "Tandai belum dibaca" manual
  muted_until?: string | null; // "Bisukan notifikasi" (null = tidak)
  last_outgoing?: boolean;
  last_status?: "sent" | "delivered" | "read";
  // BATCH 1: tandai AI row (Mira/Melody) — nggak force-pin lagi, ikut urut
  // by last_time bareng chat biasa. renderRow bakal gambar avatar khusus.
  is_ai?: "mira" | "melody" | "alya";
  // Phase 3B: reaction terbaru di conversation (kalau ada, UI tampilin
  // "You reacted X to: ..." ala WA Web menggantikan last_message)
  last_reaction?: {
    emoji: string;
    reactor_id: string;
    reactor_name: string;
    is_mine: boolean;
    target_msg_content: string;
    target_msg_sender_id: string;
    created_at: string;
  } | null;
};

type Me = { id: string; name: string; role: string; roles?: string[]; profile_photo_url?: string | null };

type Filter = "all" | "unread" | "group";


// Phase 3B: Format text preview reaction untuk sidebar — ala WA Web.
// - react sendiri: "You reacted X to: '...'"
// - orang lain react ke pesan saya: "Nama reacted X to your message"
// - orang lain react ke pesan orang lain (grup): "Nama reacted X to: '...'"
function renderReactionPreview(
  reaction: NonNullable<Conv["last_reaction"]>,
  meId: string | null
): string {
  const emoji = reaction.emoji;
  const targetIsMine = !!meId && reaction.target_msg_sender_id === meId;
  const preview = reaction.target_msg_content
    ? `"${truncateText(reaction.target_msg_content, 24)}"`
    : "pesan";

  if (reaction.is_mine) {
    return `Kamu reaksi ${emoji} ke: ${preview}`;
  }
  if (targetIsMine) {
    return `${reaction.reactor_name} reaksi ${emoji} ke pesanmu`;
  }
  return `${reaction.reactor_name} reaksi ${emoji} ke: ${preview}`;
}

function truncateText(s: string, max: number): string {
  if (s.length <= max) return s;
  return s.slice(0, max) + "...";
}

// Tombol ikon di rail kiri (desktop) + badge angka.
function RailButton({
  label,
  active,
  badge = 0,
  onClick,
  children,
}: {
  label: string;
  active: boolean;
  badge?: number;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={badge > 0 ? `${label} (${badge})` : label}
      aria-current={active ? "page" : undefined}
      className={`relative mb-1 w-11 h-11 rounded-full flex items-center justify-center transition-colors ${active
        ? "bg-[color:var(--brand-50)] text-[color:var(--brand-700)]"
        : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        }`}
    >
      {children}
      {badge > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[color:var(--brand-600)] text-white text-[11px] font-bold tabular-nums flex items-center justify-center">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

export default function Sidebar() {
  const [me, setMe] = useState<Me | null>(null);
  const [convs, setConvs] = useState<Conv[]>([]);            // daftar NON-arsip (Chat/Grup)
  const [archivedConvs, setArchivedConvs] = useState<Conv[]>([]); // daftar ARSIP — selalu di-load (buat pager)
  const [archivedCount, setArchivedCount] = useState(0);
  const [communityPending, setCommunityPending] = useState(0); // total permintaan gabung yang perlu di-ACC
  const [viewArchived, setViewArchived] = useState(false);
  const [viewCommunity, setViewCommunity] = useState(false); // desktop: rail Komunitas aktif
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showNewChat, setShowNewChat] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // BATCH: fabOpen dihapus — tombol pensil FAB sekarang navigate langsung ke /pilih-kontak
  const [showProfile, setShowProfile] = useState(false); // desktop-only overlay
  const [showNotifSound, setShowNotifSound] = useState(false);
  // FAB tab Komunitas → naikkan angka ini untuk membuka form "Komunitas baru" di CommunityList.
  const [communityCreateKey, setCommunityCreateKey] = useState(0);
  // BATCH 2.1: pager mobile sekarang 4 panel (Chat/Grup/Arsip/Profil).
  // activeTab = index 0..3, dipakai cuma di mobile. Desktop tetap pakai
  // viewArchived + filter + showProfile (overlay slide-right lama).
  const [activeTab, setActiveTab] = useState<0 | 1 | 2 | 3 | 4>(0);
  // Pesan terakhir Mira buat preview di baris daftar chat (ganti teks statis).
  const [miraLast, setMiraLast] = useState<{ text: string; time: string | null } | null>(null);
  // BATCH 1: pesan terakhir Melody — buat urut row Melody bareng chat lain.
  const [melodyLast, setMelodyLast] = useState<{ text: string; time: string | null } | null>(null);
  // Pesan terakhir Alya, untuk preview & urutan barisnya.
  const [alyaLast, setAlyaLast] = useState<{ text: string; time: string | null } | null>(null);
  // BATCH 4a: presence map (userId → last_seen ISO | null) untuk titik hijau
  // di avatar DM. Hanya untuk type === "dm" & bukan AI.
  const [presenceMap, setPresenceMap] = useState<Record<string, string | null>>({});
  // BATCH 3 #2: popup foto profil dari tap avatar row daftar chat (DM only).
  const [avatarPopupConv, setAvatarPopupConv] = useState<Conv | null>(null);
  const [avatarOrigin, setAvatarOrigin] = useState<PopupOrigin | null>(null);
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; conv: Conv } | null>(null);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [loadingArch, setLoadingArch] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const selectMode = selected.size > 0;
  const longPressedRef = useRef(false);
  const pathname = usePathname();
  const router = useRouter();
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didSwipe = useRef(false);

  // ===== Pager geser ala WA (mobile) — BATCH 2.1: 4 panel =====
  const trackRef = useRef<HTMLDivElement | null>(null);
  // Tambah lastT + lastXRaw untuk hitung flick velocity (BATCH 2.2).
  const dragRef = useRef<{
    x: number; y: number;
    decided: null | "h" | "v";
    width: number;
    lastDx: number;
    lastT: number;
    lastXRaw: number;
    velocity: number; // px/ms, tanda ikut arah (- = ke kiri)
  } | null>(null);
  const [dragX, setDragX] = useState(0);      // geseran jari (px) saat ditarik
  const [dragging, setDragging] = useState(false); // true = lagi ditarik (matikan transition)

  // Load dua-duanya sekaligus: non-arsip + arsip (biar pager mulus & nggak nge-flash)
  const load = useCallback(async () => {
    const [r1, r2] = await Promise.all([
      fetch("/api/conversations"),
      fetch("/api/conversations?archived=1"),
    ]);
    const d1 = await r1.json();
    const d2 = await r2.json();
    if (d1.success) {
      setConvs(d1.conversations);
      setArchivedCount(d1.archived_count ?? 0);
    }
    if (d2.success) {
      setArchivedConvs(d2.conversations);
    }
    setLoading(false);
    setLoadingArch(false);
  }, []);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load, pathname]);

  // Desktop: buka/refresh langsung di /communities/... → rail Komunitas ikut aktif.
  useEffect(() => {
    if (pathname.startsWith("/communities")) setViewCommunity(true);
  }, [pathname]);

  // Desktop: pindah menu lewat rail ikon kiri.
  function openRail(view: "chats" | "community" | "archived") {
    setShowProfile(false);
    setViewCommunity(view === "community");
    setViewArchived(view === "archived");
  }

  // Badge Komunitas: total permintaan gabung yang perlu di-ACC (poll 30 detik).
  useEffect(() => {
    if (!me?.id) return;
    let cancelled = false;
    async function fetchPending() {
      try {
        const r = await fetch("/api/communities");
        const d = await r.json();
        if (cancelled || !d?.success) return;
        const total = (d.communities ?? []).reduce(
          (s: number, c: any) => s + (c.pending_count ?? 0),
          0
        );
        setCommunityPending(total);
      } catch {
        /* diem — poll berikut coba lagi */
      }
    }
    fetchPending();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") fetchPending();
    }, 30_000);
    const onVis = () => { if (document.visibilityState === "visible") fetchPending(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [me?.id, pathname]);

  // BATCH 2.3: back button handling.
  // app:back → tutup overlay yang lagi kebuka (prioritas tinggi ke rendah).
  // app:back-root → pindah ke tab Chat (activeTab 0) kalau belum di situ.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (rowMenu) { setRowMenu(null); ev.detail.handled.v = true; return; }
      if (showNewChat) { setShowNewChat(false); ev.detail.handled.v = true; return; }
      if (showNotifSound) { setShowNotifSound(false); ev.detail.handled.v = true; return; }
      if (menuOpen) { setMenuOpen(false); ev.detail.handled.v = true; return; }
      if (showProfile) { setShowProfile(false); ev.detail.handled.v = true; return; } // desktop overlay
      if (selected.size > 0) { clearSelection(); ev.detail.handled.v = true; return; }
    }
    function onBackRoot(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (activeTab !== 0) {
        goToTab(0);
        ev.detail.handled.v = true;
      }
    }
    window.addEventListener("app:back", onBack);
    window.addEventListener("app:back-root", onBackRoot);
    return () => {
      window.removeEventListener("app:back", onBack);
      window.removeEventListener("app:back-root", onBackRoot);
    };
  }, [rowMenu, showNewChat, showNotifSound, menuOpen, showProfile, selected.size, activeTab]);

  useEffect(() => {
    if (!me?.id) return;
    const release = acquireTopic(userTopic(me.id), {
      inbox: () => load(),
    });
    return () => release();
  }, [me?.id, load]);

  // Preview pesan terakhir Mira di baris daftar chat — ganti teks statis.
  // Di-refresh tiap pindah halaman (mis. keluar dari /mira) & pas me siap.
  useEffect(() => {
    if (!me || !canUseMira({ role: me.role, roles: me.roles })) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/mira/messages?limit=1");
        const d = await r.json();
        if (!alive || !d?.success || !Array.isArray(d.messages) || d.messages.length === 0) return;
        const last = d.messages[d.messages.length - 1];
        const text = String(last.content ?? "")
          .replace(/<pilihan>[\s\S]*?<\/pilihan>/g, "") // buang tag tombol
          .replace(/\*\*/g, "")                          // buang penanda bold
          .replace(/\s+/g, " ")
          .trim();
        setMiraLast({
          text: text || (last.metadata?.image_path ? "📷 Gambar" : ""),
          time: last.created_at ?? null,
        });
      } catch {
        /* role non-Mira / gagal → biarin fallback teks statis */
      }
    })();
    return () => {
      alive = false;
    };
  }, [me, pathname]);

  // BATCH 1: preview pesan terakhir Melody — buat baris Melody urut bareng
  // chat biasa (nggak force-pin lagi).
  useEffect(() => {
    if (!me || !canUseMelody({ role: me.role, roles: me.roles })) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/melody/messages?limit=1");
        const d = await r.json();
        if (!alive || !d?.success || !Array.isArray(d.messages) || d.messages.length === 0) return;
        const last = d.messages[d.messages.length - 1];
        const text = String(last.content ?? "")
          .replace(/<pilihan>[\s\S]*?<\/pilihan>/g, "")
          .replace(/\*\*/g, "")
          .replace(/\s+/g, " ")
          .trim();
        setMelodyLast({
          text: text || "",
          time: last.created_at ?? null,
        });
      } catch {
        /* role non-Melody / gagal → biarin fallback */
      }
    })();
    return () => {
      alive = false;
    };
  }, [me, pathname]);

  // Preview Alya: baris pertama saja (judul laporan), bukan isi tabelnya.
  useEffect(() => {
    if (!me || !canUseAlya({ role: me.role, roles: me.roles })) return;
    let alive = true;
    (async () => {
      try {
        const r = await fetch("/api/alya/messages?limit=1");
        const d = await r.json();
        if (!alive || !d?.success || !Array.isArray(d.messages) || d.messages.length === 0) return;
        const last = d.messages[d.messages.length - 1];
        setAlyaLast({
          text: String(last.content ?? "").trim().split("\n")[0].replace(/\*\*/g, ""),
          time: last.created_at ?? null,
        });
      } catch {
        /* gagal → biarin teks bawaan */
      }
    })();
    return () => {
      alive = false;
    };
  }, [me, pathname]);

  // BATCH 4a: fetch presence batch untuk DM di daftar chat; poll tiap 30s.
  // Kumpulin id user DM (type==="dm" & bukan AI) dari convs + archivedConvs.
  // Satu request batch per putaran — hemat.
  useEffect(() => {
    const ids = Array.from(
      new Set(
        [...convs, ...archivedConvs]
          .filter((c) => c.type === "dm" && !c.is_ai)
          .map((c) => c.id)
      )
    );
    if (ids.length === 0) {
      setPresenceMap({});
      return;
    }
    let cancelled = false;
    async function fetchOnce() {
      try {
        const url = `/api/presence?userIds=${encodeURIComponent(ids.join(","))}`;
        const r = await fetch(url, { credentials: "same-origin" });
        const d = await r.json();
        if (cancelled) return;
        if (d?.success && d.presence) setPresenceMap(d.presence);
      } catch {
        /* jaringan mati — tenang, polling berikut coba lagi */
      }
    }
    fetchOnce();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") fetchOnce();
    }, 30_000);
    const onVis = () => { if (document.visibilityState === "visible") fetchOnce(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [convs, archivedConvs]);

  // Helper: userId ONLINE kalau (now - last_seen) ≤ 60 detik.
  const isOnline = useCallback((userId: string): boolean => {
    const ls = presenceMap[userId];
    if (!ls) return false;
    const diff = Date.now() - new Date(ls).getTime();
    return diff >= 0 && diff <= 60_000;
  }, [presenceMap]);

  // Draft ala WA — baca draft dari localStorage; refresh tiap draft berubah
  // (event dari Composer), pas balik ke tab, atau pas pindah halaman.
  useEffect(() => {
    const read = () => setDrafts(getAllDrafts());
    read();
    window.addEventListener("draftschange", read);
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      window.removeEventListener("draftschange", read);
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [pathname]);

  const unreadChats = useMemo(
    () => convs.filter((c) => c.unread_count > 0 || c.marked_unread).length,
    [convs]
  );

  // Cocokin kata pencarian
  const matchesQ = useCallback(
    (c: Conv) => {
      const term = q.toLowerCase().trim();
      return !term || c.name.toLowerCase().includes(term);
    },
    [q]
  );

  // BATCH 1: Mira & Melody sebagai Conv biasa — nggak force-pin lagi.
  // Di-urut bareng chat lain (by last_time desc). Kalau belum pernah dipakai,
  // last_time = null → dilempar ke paling bawah di sort.
  const aiConvs = useMemo<Conv[]>(() => {
    if (!me) return [];
    const rows: Conv[] = [];
    if (canUseMira({ role: me.role, roles: me.roles })) {
      rows.push({
        type: "dm",
        id: "__mira__",
        name: "Mira",
        profile_photo_url: null,
        last_message: miraLast?.text || "CFO AI · nilai pengajuan dana",
        last_time: miraLast?.time ?? null,
        unread_count: 0,
        pinned_at: null,
        archived_at: null,
        is_ai: "mira",
      });
    }
    if (canUseMelody({ role: me.role, roles: me.roles })) {
      rows.push({
        type: "dm",
        id: "__melody__",
        name: "Melody",
        profile_photo_url: null,
        last_message: melodyLast?.text || "AI CEO · analisa stok, sales & absen",
        last_time: melodyLast?.time ?? null,
        unread_count: 0,
        pinned_at: null,
        archived_at: null,
        is_ai: "melody",
      });
    }
    if (canUseAlya({ role: me.role, roles: me.roles })) {
      rows.push({
        type: "dm",
        id: "__alya__",
        name: "Alya",
        profile_photo_url: null,
        last_message: alyaLast?.text || "Asisten Akuntansi · laba rugi, neraca & jurnal",
        last_time: alyaLast?.time ?? null,
        unread_count: 0,
        pinned_at: null,
        archived_at: null,
        is_ai: "alya",
      });
    }
    return rows;
  }, [me, miraLast, melodyLast, alyaLast]);

  // Sort Conv seperti server: pinned_at desc dulu, lalu last_time desc.
  const sortConvs = useCallback((list: Conv[]): Conv[] => {
    return [...list].sort((a, b) => {
      const pa = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
      const pb = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
      if (pa !== pb) return pb - pa;
      const ta = a.last_time ? new Date(a.last_time).getTime() : 0;
      const tb = b.last_time ? new Date(b.last_time).getTime() : 0;
      return tb - ta;
    });
  }, []);

  // Isi tiap panel pager. Panel "Chat" (semua) & "Grup" dapet AI row —
  // kecuali panel "Grup" jelas-jelas skip (AI bukan grup). Arsip juga nggak
  // kena AI (nggak bisa diarsipkan).
  const panelChat = useMemo(
    () =>
      sortConvs([...aiConvs, ...convs]).filter(
        (c) => matchesQ(c) && (filter === "unread" ? c.unread_count > 0 || !!c.marked_unread : true)
      ),
    [convs, aiConvs, sortConvs, matchesQ, filter]
  );
  const panelGroup = useMemo(
    () => convs.filter((c) => matchesQ(c) && c.type === "group"),
    [convs, matchesQ]
  );
  const panelArchived = useMemo(
    () => archivedConvs.filter((c) => matchesQ(c)),
    [archivedConvs, matchesQ]
  );

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  async function updateState(conv: Conv, action: "pin" | "unpin" | "archive" | "unarchive") {
    await fetch("/api/conversation-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peer_type: conv.type, peer_id: conv.id, action }),
    });
    await load();
  }

  // ===== Tandai belum/sudah dibaca & Bisukan notifikasi =====
  const [muteTargets, setMuteTargets] = useState<Conv[] | null>(null);
  const hasUnread = (c: Conv) => c.unread_count > 0 || !!c.marked_unread;

  // "Tandai sudah dibaca" = baca beneran (sama seperti buka chat) + hapus tanda manual.
  // Endpoint baca yang sudah ada juga otomatis menghapus marked_unread_at.
  async function markConvRead(c: Conv): Promise<string | null> {
    try {
      if (c.type === "group") {
        const r = await fetch(`/api/groups/${c.id}/read`, { method: "POST" });
        const d = await r.json().catch(() => null);
        if (!d?.success) return d?.message || "Gagal menandai dibaca";
        if (me?.id) void broadcastTopic(groupTopic(c.id), "read", { by: me.id });
      } else {
        const r = await fetch(`/api/dm?with=${c.id}&limit=1`);
        const d = await r.json().catch(() => null);
        if (!d?.success) return d?.message || "Gagal menandai dibaca";
        if (d.read_changed && me?.id) {
          void broadcastTopic(dmTopic(me.id, c.id), "read", { by: me.id });
          void broadcastTopic(userTopic(c.id), "inbox", { by: me.id });
        }
      }
      // Jaga-jaga (mis. chat tanpa pesan belum dibaca) → hapus tanda manual eksplisit.
      if (c.marked_unread) return await postConvState(c.type, c.id, "mark_read");
      return null;
    } catch {
      return "Gagal menandai dibaca (cek koneksi)";
    }
  }

  async function applyReadState(targets: Conv[], toUnread: boolean) {
    const errs = await Promise.all(
      targets.map((c) => (toUnread ? postConvState(c.type, c.id, "mark_unread") : markConvRead(c)))
    );
    const err = errs.find((e) => !!e);
    if (err) alert(err);
    await load();
  }

  async function applyMute(targets: Conv[], duration: MuteDuration | null) {
    const errs = await Promise.all(
      targets.map((c) =>
        duration ? postConvState(c.type, c.id, "mute", duration) : postConvState(c.type, c.id, "unmute")
      )
    );
    const err = errs.find((e) => !!e);
    if (err) alert(err);
    await load();
  }

  // ===== Mode pilih (ala WA) =====
  function convKey(c: Conv) {
    return `${c.type}:${c.id}`;
  }
  function toggleSelect(c: Conv) {
    setSelected((prev) => {
      const next = new Set(prev);
      const k = convKey(c);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }
  function enterSelect(c: Conv) {
    setSelected((prev) => new Set(prev).add(convKey(c)));
  }
  function clearSelection() {
    setSelected(new Set());
  }

  // Gabungan non-arsip + arsip buat cari chat terpilih (pilih bisa di panel mana aja)
  const allConvs = useMemo(() => [...convs, ...archivedConvs], [convs, archivedConvs]);
  const selectedConvs = useMemo(
    () => allConvs.filter((c) => selected.has(convKey(c))),
    [allConvs, selected]
  );
  const allPinned = selectedConvs.length > 0 && selectedConvs.every((c) => c.pinned_at);
  const allMuted = selectedConvs.length > 0 && selectedConvs.every((c) => isMutedNow(c.muted_until));
  const anyUnreadSel = selectedConvs.some((c) => c.unread_count > 0 || !!c.marked_unread);

  // Sematkan/Arsipkan banyak chat sekaligus (pakai API yang sudah ada)
  async function applyBulkState(action: "pin" | "unpin" | "archive" | "unarchive") {
    const targets = selectedConvs;
    await Promise.all(
      targets.map((c) =>
        fetch("/api/conversation-state", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peer_type: c.type, peer_id: c.id, action }),
        })
      )
    );
    clearSelection();
    await load();
  }

  // Hapus = bersihkan obrolan (pesan ilang buat kamu) + sembunyikan dari daftar.
  // NB: pakai endpoint /api/conversations/clear yang sudah ada.
  async function deleteSelected() {
    const targets = selectedConvs;
    if (targets.length === 0) return;
    if (!window.confirm(`Hapus ${targets.length} chat? Pesan akan dibersihkan untuk Anda.`)) return;
    const keys = new Set(targets.map(convKey));
    await Promise.all(
      targets.map((c) =>
        fetch("/api/conversations/clear", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ peer_type: c.type, peer_id: c.id }),
        })
      )
    );
    // Optimistic: langsung hilangkan dari kedua daftar (sengaja TIDAK load() biar nggak balik)
    setConvs((prev) => prev.filter((c) => !keys.has(convKey(c))));
    setArchivedConvs((prev) => prev.filter((c) => !keys.has(convKey(c))));
    clearSelection();
  }

  function menuItemsFor(c: Conv): MenuItem[] {
    const items: MenuItem[] = [];
    items.push(
      hasUnread(c)
        ? { key: "mark_read" as MenuAction, label: "Tandai sudah dibaca" }
        : { key: "mark_unread" as MenuAction, label: "Tandai belum dibaca" }
    );
    items.push(
      isMutedNow(c.muted_until)
        ? { key: "unmute" as MenuAction, label: "Bunyikan notifikasi" }
        : { key: "mute" as MenuAction, label: "Bisukan notifikasi" }
    );
    items.push(
      c.pinned_at
        ? { key: "unpin" as MenuAction, label: "Lepas Sematan" }
        : { key: "pin" as MenuAction, label: "Sematkan Chat" }
    );
    items.push(
      c.archived_at
        ? { key: "unarchive" as MenuAction, label: "Keluarkan dari Arsip" }
        : { key: "archive" as MenuAction, label: "Arsipkan", danger: true }
    );
    return items;
  }

  function onRowContextMenu(e: React.MouseEvent, c: Conv) {
    e.preventDefault();
    // Di HP (layar sentuh), long-press sudah masuk mode pilih (action bar atas),
    // jadi JANGAN munculin popup "Sematkan/Arsipkan". Popup ini khusus klik-kanan desktop.
    const isTouchDevice =
      typeof window !== "undefined" &&
      ("ontouchstart" in window ||
        (navigator.maxTouchPoints ?? 0) > 0 ||
        (typeof window.matchMedia === "function" &&
          window.matchMedia("(pointer: coarse)").matches));
    if (isTouchDevice) {
      // Android memicu contextmenu saat tekan lama (pointerType "touch"). Jadikan
      // pemicu mode pilih cadangan, jaga-jaga kalau timer long-press keburu batal.
      // Klik kanan mouse (pointerType "mouse") tetap seperti sebelumnya.
      if ((e.nativeEvent as PointerEvent).pointerType === "touch" && !longPressedRef.current) {
        clearLong();
        longPressedRef.current = true;
        try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
        enterSelect(c);
      }
      return;
    }
    setRowMenu({ x: e.clientX, y: e.clientY, conv: c });
  }

  function onRowTouchStart(_e: React.TouchEvent, c: Conv) {
    longPressedRef.current = false;
    longPressRef.current = setTimeout(() => {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
      }
      longPressedRef.current = true;
      enterSelect(c); // teken lama → masuk mode pilih (ala WA)
    }, 450);
  }
  function clearLong() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }

  function openRowMenu(e: React.MouseEvent, c: Conv) {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    setRowMenu({ x: rect.right, y: rect.bottom, conv: c });
  }

  const chips: { key: Filter; label: string; count?: number }[] = [
    { key: "all", label: "Semua" },
    { key: "unread", label: "Belum Dibaca", count: unreadChats },
  ];

  // Posisi tab aktif buat indikator bottom nav. Di mobile pakai activeTab,
  // di desktop (nggak ada bottom nav) pakai viewArchived/filter.
  const bottomNavIndex = activeTab;

  // Pindah tab via index (dipakai bottom nav + geser pager). 0..3.
  // BATCH 2.1: Profil (3) sekarang panel biasa di pager, BUKAN overlay.
  function goToTab(i: number) {
    if (i < 0 || i > 4) return;
    // Haptic feedback halus saat pindah tab — bikin interaksi kerasa "native".
    // Guard: cuma kalau beda tab & device support Vibration API.
    if (i !== activeTab && typeof navigator !== "undefined" && "vibrate" in navigator) {
      try { (navigator as any).vibrate?.(8); } catch { /* noop */ }
    }
    setActiveTab(i as 0 | 1 | 2 | 3 | 4);
    // Sync filter/viewArchived. Index: 0=Chat 1=Grup 2=Komunitas 3=Arsip 4=Anda.
    if (i === 3) {
      setViewArchived(true);
    } else if (i !== 4 && i !== 2) {
      setViewArchived(false);
      setFilter(i === 1 ? "group" : "all");
    }
  }

  // ===== Geser interaktif ala WA: konten ikut jari + snap (mobile) =====
  // BATCH 2.2: threshold dinaikin + flick velocity biar nggak sensitif.
  function onPagerTouchStart(e: React.TouchEvent) {
    didSwipe.current = false;
    if (selectMode) { dragRef.current = null; return; } // jangan geser pas lagi milih
    const t = e.touches[0];
    const w = trackRef.current
      ? trackRef.current.offsetWidth / 5 // 5 panel sekarang
      : (typeof window !== "undefined" ? window.innerWidth : 360);
    dragRef.current = {
      x: t.clientX, y: t.clientY, decided: null, width: w, lastDx: 0,
      lastT: performance.now(), lastXRaw: t.clientX, velocity: 0,
    };
  }
  function onPagerTouchMove(e: React.TouchEvent) {
    const s = dragRef.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    // Tentukan arah gestur sekali: horizontal (geser tab) vs vertikal (scroll list)
    if (s.decided === null) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return; // dead-zone agak gede biar scroll vertikal lebih dominan
      s.decided = Math.abs(dx) > Math.abs(dy) * 1.2 ? "h" : "v";
      if (s.decided === "h") setDragging(true);
    }
    if (s.decided !== "h") return; // biarin scroll vertikal jalan (touch-action: pan-y)
    // Hitung velocity instan buat flick detection — pakai EMA biar nggak jittery.
    const now = performance.now();
    const dt = Math.max(1, now - s.lastT);
    const instV = (t.clientX - s.lastXRaw) / dt; // px per ms
    s.velocity = s.velocity * 0.6 + instV * 0.4;  // EMA
    s.lastT = now;
    s.lastXRaw = t.clientX;
    s.lastDx = dx;

    let d = dx;
    // Efek "karet" di ujung: mentok di panel pertama (0) geser kanan atau
    // panel terakhir (3) geser kiri — cuma visual.
    if (activeTab === 0 && d > 0) d = d / 3;
    if (activeTab === 4 && d < 0) d = d / 3;
    setDragX(d);
  }
  function onPagerTouchEnd() {
    const s = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    setDragX(0);
    if (!s || s.decided !== "h") return;

    // BATCH 2.2: threshold lebih panjang (~38%) ATAU flick velocity.
    const distThreshold = Math.max(100, s.width * 0.38);
    const vFlick = 0.55; // px/ms — kalau |v| lewat ini, pindah meski jarak pendek
    const passedDist = Math.abs(s.lastDx) >= distThreshold;
    const passedFlick = Math.abs(s.velocity) >= vFlick && Math.sign(s.velocity) === Math.sign(s.lastDx || s.velocity);

    if (passedDist || passedFlick) {
      const dir = (s.lastDx || s.velocity) < 0 ? 1 : -1; // kiri→next, kanan→prev
      const next = activeTab + dir;
      if (next >= 0 && next <= 4) {
        didSwipe.current = true;
        goToTab(next);
        return;
      }
    }
    // Kalau nggak lewat threshold → snap balik (dragX = 0, transition jalan).
  }
  function onPagerClickCapture(e: React.MouseEvent) {
    // Buang klik sisa setelah geser (biar nggak kebuka chat yang kegeser)
    if (didSwipe.current) {
      e.preventDefault();
      e.stopPropagation();
      didSwipe.current = false;
    }
  }

  // ===== Satu baris chat (dipakai semua panel) =====
  const renderRow = (c: Conv) => {
    // BATCH 1: Mira & Melody = row AI biasa (nggak force-pin). href/avatar/
    // badge-nya khusus; pin/arsip/select dimatikan di baris ini.
    const isAi = c.is_ai;
    // Self-chat "Pesan Anda" (catatan pribadi) — label "(Anda)" di nama.
    const isSelfRow = c.type === "dm" && !isAi && !!me && c.id === me.id;
    const href = isAi === "mira"
      ? "/mira"
      : isAi === "melody"
        ? "/melody"
        : isAi === "alya"
          ? "/alya"
          : c.type === "dm"
            ? `/dm/${c.id}`
            : `/group/${c.id}`;
    const active = pathname === href;
    return (
      <Link
        key={`${c.type}:${c.id}`}
        href={href}
        // <a> bawaan bisa di-drag: di Android tekan lama memulai drag link (popup
        // abu-abu nama + URL) & membatalkan touch → mode pilih tidak jalan.
        draggable={false}
        onDragStart={(e) => e.preventDefault()}
        onContextMenu={(e) => {
          if (isAi) { e.preventDefault(); return; }
          onRowContextMenu(e, c);
        }}
        onTouchStart={(e) => { if (!isAi) onRowTouchStart(e, c); }}
        onTouchEnd={clearLong}
        onTouchMove={clearLong}
        onTouchCancel={clearLong}
        onClick={(e) => {
          // Buang klik sisa dari long-press / geser
          if (didSwipe.current) {
            e.preventDefault();
            return;
          }
          if (longPressedRef.current) {
            e.preventDefault();
            longPressedRef.current = false;
            return;
          }
          // AI row: biarin Link navigasi normal; tapi mode pilih aktif →
          // JANGAN ikut toggle (AI nggak bisa dipilih bareng chat biasa).
          if (isAi) {
            if (selectMode) e.preventDefault();
            return;
          }
          if (selectMode) {
            e.preventDefault();
            toggleSelect(c);
          }
        }}
        className={`conv-row-nodrag group relative flex items-center gap-3 px-4 md:px-3 py-3.5 md:py-2.5 border-b border-slate-100/60 transition-colors select-none ${!isAi && selected.has(`${c.type}:${c.id}`)
          ? "bg-[color:var(--brand-50)]"
          : active
            ? "bg-cyan-50"
            : "hover:bg-slate-50 active:bg-slate-100"
          }`}
        style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
      >
        <div className="relative">
          {isAi === "mira" ? (
            <img
              src="/mira-avatar.png"
              alt="Mira"
              width={52}
              height={52}
              style={{ width: 52, height: 52 }}
              className="shrink-0 rounded-full object-cover bg-white shadow-[var(--sh-sm)]"
            />
          ) : isAi === "melody" ? (
            <span
              className="inline-flex items-center justify-center shrink-0 rounded-full text-white shadow-[var(--sh-sm)]"
              style={{
                width: 52,
                height: 52,
                background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)",
              }}
              aria-label="Melody"
            >
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            </span>
          ) : isAi === "alya" ? (
            <AlyaAvatar size={52} />
          ) : c.type === "dm" && !c.is_ai ? (
            // BATCH 3 #2: tap avatar DM → popup foto profil (bukan buka chat).
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (selectMode) return;
                setAvatarOrigin(originFrom(e.currentTarget));
                setAvatarPopupConv(c);
              }}
              className="shrink-0 rounded-full"
              aria-label="Lihat foto profil"
              title="Lihat foto profil"
            >
              <Avatar
                id={c.id}
                name={c.name}
                photoUrl={c.profile_photo_url ?? null}
                size={52}
                onlineDot={isOnline(c.id)}
              />
            </button>
          ) : c.type === "group" ? (
            // Tap avatar GRUP → popup foto profil grup (sama seperti DM).
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (selectMode) return;
                setAvatarOrigin(originFrom(e.currentTarget));
                setAvatarPopupConv(c);
              }}
              className="shrink-0 rounded-lg"
              aria-label="Lihat foto grup"
              title="Lihat foto grup"
            >
              <Avatar
                id={`group:${c.id}`}
                name={c.name}
                photoUrl={c.avatar_url ?? null}
                size={52}
                shape="square"
              />
            </button>
          ) : (
            <Avatar id={c.id} name={c.name} photoUrl={c.profile_photo_url ?? null} size={52} />
          )}
          {!isAi && selected.has(`${c.type}:${c.id}`) && (
            <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center ring-2 ring-white z-10">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
          )}
          {!isAi && c.type === "group" && (
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-[color:var(--border-default)] text-[color:var(--brand-600)]">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            </span>
          )}
          {/* Badge bintang AI (ganti badge grup) */}
          {isAi && (
            <span className={`absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-[color:var(--border-default)] ${isAi === "melody" ? "text-fuchsia-600" : isAi === "alya" ? "text-indigo-600 dark:text-indigo-300" : "text-[color:var(--brand-600)]"}`}>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.6 5.9L21 9l-4.7 4.1L18 20l-6-3.4L6 20l1.7-6.9L3 9l6.4-1.1L12 2z" />
              </svg>
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0 app-text-scale">
          <div className="flex items-baseline justify-between gap-2">
            <div className={`text-[15px] truncate flex items-center gap-1 ${c.unread_count > 0 || c.marked_unread ? "font-bold text-slate-900" : "font-semibold text-slate-900"}`}>
              <span className="truncate">{c.name}{isSelfRow ? " (Anda)" : ""}</span>
              {isAi && (
                <span className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wide ${isAi === "melody" ? "bg-fuchsia-50 text-fuchsia-700" : isAi === "alya" ? "bg-indigo-50 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300" : "bg-[color:var(--brand-50)] text-[color:var(--brand-700)]"}`}>
                  AI
                </span>
              )}
            </div>
            <div className="shrink-0 flex items-center">
              <span
                className={`text-[11px] tabular-nums ${(c.unread_count > 0 || c.marked_unread) && !isMutedNow(c.muted_until) ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"
                  } md:group-hover:hidden`}
              >
                {formatConvTime(c.last_time)}
              </span>
              <button
                type="button"
                onClick={(e) => openRowMenu(e, c)}
                className="hidden md:group-hover:flex w-6 h-6 -mr-1 rounded-full hover:bg-slate-200 items-center justify-center text-slate-500"
                title="Opsi"
                aria-label="Opsi"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M7 10l5 5 5-5z" />
                </svg>
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2 mt-0.5">
             {drafts[`draft:${c.type}:${c.id}`] ? (
              // Ada draft (ketikan belum dikirim) → tampil "Draft: ..." (ala WA)
              <div className="flex items-center gap-1 min-w-0 text-[13px] text-slate-700 font-medium">
                <span className="shrink-0 text-red-500 font-semibold">Draft:</span>
                <span className="truncate">{drafts[`draft:${c.type}:${c.id}`]}</span>
              </div>
            ) : c.last_reaction ? (
              // Phase 3B: reaction preview ala WA Web — "Kamu reaksi X ke: ..."
              // Muncul kalau last_reaction lebih baru dari last_message (udah di-handle backend)
              <div className="flex items-center gap-1 min-w-0 text-[13px] text-slate-500 italic font-medium">
                <span className="truncate">
                  {renderReactionPreview(c.last_reaction, me?.id ?? null)}
                </span>
              </div>
            ) : (
              <div className={`flex items-center gap-1 min-w-0 text-[13px] font-medium ${c.unread_count > 0 ? "text-slate-800 font-semibold" : "text-slate-700"}`}>
                {c.last_outgoing && (
                  <span className="inline-flex shrink-0">
                    <Ticks state={c.last_status === "read" ? "read" : "delivered"} />
                  </span>
                )}
                <span className="truncate">{c.last_message || "—"}</span>
              </div>
            )}
            {/* Pin icon ala WA Web — pojok kanan bawah, sejajar dengan badge unread */}
            {!isAi && c.pinned_at && (
              <span
                className="shrink-0 text-slate-400 dark:text-slate-500"
                title="Chat disematkan"
                aria-label="Disematkan"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M16 12V4h1a1 1 0 000-2H7a1 1 0 000 2h1v8l-2 2v2h5.2v6l.8.8.8-.8v-6H18v-2l-2-2z" />
                </svg>
              </span>
            )}
            {/* Ikon bisu (ala WA) */}
            {!isAi && isMutedNow(c.muted_until) && (
              <span className="text-slate-400 shrink-0" title="Notifikasi dibisukan" aria-label="Notifikasi dibisukan">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.73 21a2 2 0 01-3.46 0" />
                  <path d="M18.63 13A17.9 17.9 0 0118 8" />
                  <path d="M6.26 6.26A5.86 5.86 0 006 8c0 7-3 9-3 9h14" />
                  <path d="M18 8a6 6 0 00-9.33-5" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              </span>
            )}
            {c.unread_count > 0 ? (
              isMutedNow(c.muted_until) ? (
                // Dibisukan → badge abu-abu, tanpa animasi (ala WA)
                <span className="bg-slate-400 text-white text-[11px] font-bold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center shrink-0 tabular-nums">
                  {c.unread_count > 99 ? "99+" : c.unread_count}
                </span>
              ) : (
                <span className="bg-grad-brand text-white text-[11px] font-bold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(13,148,136,0.35)] tabular-nums animate-pulse-badge">
                  {c.unread_count > 99 ? "99+" : c.unread_count}
                </span>
              )
            ) : c.marked_unread ? (
              // "Tandai belum dibaca" manual → titik tanpa angka
              <span
                className={`w-5 h-5 rounded-full shrink-0 ${isMutedNow(c.muted_until) ? "bg-slate-400" : "bg-grad-brand shadow-[0_2px_6px_rgba(13,148,136,0.35)]"}`}
                aria-label="Ditandai belum dibaca"
              />
            ) : null}
          </div>
        </div>
      </Link>
    );
  };

  // ===== Header pinned (Diarsipkan) — hanya panel NON-arsip.
  // BATCH 1: Mira & Melody DIHAPUS dari sini — sekarang mereka ikut urut
  // bareng chat biasa (lihat aiConvs + panelChat).
  const renderPinned = (archivedContext: boolean, withArchivedRow: boolean) => {
    if (archivedContext) return null;
    return (
      <>
        {/* Baris "Diarsipkan" di atas (mobile only, ala WA Android) */}
        {withArchivedRow && archivedCount > 0 && (
          <button
            type="button"
            onClick={() => goToTab(3)} // HP: pindah ke panel Arsip (sama seperti bottom bar)
            className="md:hidden w-full flex items-center gap-3 px-4 py-3 border-b border-slate-100/70 hover:bg-slate-50 active:bg-slate-100 text-left transition-colors"
          >
            <span className="w-11 h-11 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-600)] flex items-center justify-center shrink-0">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="21 8 21 21 3 21 3 8" />
                <rect x="1" y="3" width="22" height="5" />
                <line x1="10" y1="12" x2="14" y2="12" />
              </svg>
            </span>
            <span className="flex-1 text-[15px] font-medium text-slate-700">Diarsipkan</span>
            <span className="text-[12px] font-semibold text-[color:var(--brand-600)] bg-[color:var(--brand-50)] px-2 py-0.5 rounded-full">{archivedCount}</span>
          </button>
        )}

      </>
    );
  };

  // ===== Isi list per panel (skeleton / empty / baris) =====
  const renderRows = (list: Conv[], kind: "chat" | "group" | "archived") => {
    const isArch = kind === "archived";
    const showSkel = isArch
      ? loadingArch && archivedConvs.length === 0
      : loading && convs.length === 0;
    if (showSkel) return <ChatListSkeleton rows={7} />;
    if (list.length === 0) {
      const icon = isArch ? (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="21 8 21 21 3 21 3 8" />
          <rect x="1" y="3" width="22" height="5" />
          <line x1="10" y1="12" x2="14" y2="12" />
        </svg>
      ) : kind === "group" ? (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
          <circle cx="9" cy="7" r="4" />
        </svg>
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      );
      const title = isArch
        ? "Arsip kosong"
        : kind === "group"
          ? "Belum ada grup"
          : filter === "unread"
            ? "Semua chat sudah dibaca"
            : q
              ? "Tidak ada hasil"
              : "Belum ada percakapan";
      const subtitle = q
        ? `Tidak menemukan chat dengan kata "${q}".`
        : isArch
          ? "Chat yang kamu arsipkan akan muncul di sini."
          : kind === "group"
            ? "Buat grup baru untuk mulai berkomunikasi dengan tim."
            : filter === "unread"
              ? "Nggak ada pesan belum dibaca. Mantul."
              : "Mulai chat baru dengan rekan kerjamu.";
      return <EmptyState icon={icon} title={title} subtitle={subtitle} size="sm" />;
    }
    return list.map(renderRow);
  };

  // ===== Chrome per-panel (mobile): header + search ikut geser bareng panel =====
  const panelHeader = (title: string) => (
    <div className="md-header-grad text-white px-4 py-2.5 flex items-center gap-2 shadow-[0_2px_12px_rgba(15,23,42,0.10)] min-h-[60px] shrink-0 relative safe-top">
      <div className="flex-1 min-w-0 text-[20px] font-extrabold truncate tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]">{title}</div>
      <button
        type="button"
        onClick={() => setMenuOpen((x) => !x)}
        title="Menu"
        className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/90 hover:text-white transition shrink-0"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
          <circle cx="12" cy="5" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="12" cy="19" r="2" />
        </svg>
      </button>
    </div>
  );

  const panelSearch = (placeholder: string) => (
    <div className="px-4 py-2.5 bg-white border-b border-slate-100/70 shrink-0">
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
        </span>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={placeholder}
          className="w-full bg-slate-100 rounded-full pl-9 pr-10 py-2.5 text-[13.5px] font-medium text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-[color:var(--brand-600)]/25 focus:shadow-[var(--sh-xs)] transition-all"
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
  );

  // Bottom nav (mobile) — dipakai di daftar chat & halaman profil
  const bottomNavBar = (
    <div
      className="md:hidden shrink-0 relative bg-white border-t border-slate-100/70 rounded-t-[28px] shadow-[var(--sh-nav-top)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {/* FLOATING INDICATOR — bar teal 40×3px yang slide antar tab dengan spring.
          Container 1/4 lebar nav, translateX(activeTab * 100%) = geser per tab. */}
      <div
        aria-hidden
        className="absolute top-0 left-0 w-1/5 h-[3px] pointer-events-none z-10"
        style={{
          // 5 slot & 5 tab: Chat(0) Grup(1) Komunitas(2) Arsip(3) Anda(4).
          transform: `translateX(${[0, 100, 200, 300, 400][activeTab]}%)`,
          transition: "transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1)",
          willChange: "transform",
        }}
      >
        <div className="mx-auto w-10 h-full rounded-full bg-grad-brand shadow-[0_2px_6px_rgba(13,148,136,0.45)]" />
      </div>
      <div className="flex items-stretch px-1 pt-1.5">
        {/* Chat */}
        <button
          type="button"
          onClick={() => goToTab(0)}
          className="relative flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-[0.92] transition-transform duration-150 ease-out"
        >
          <span className={`flex items-center justify-center w-16 h-9 rounded-full transition-all duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${activeTab === 0 ? "bg-gradient-to-b from-[color:var(--brand-100)] to-[color:var(--brand-50)] text-[color:var(--brand-700)] shadow-[0_3px_10px_rgba(13,148,136,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] scale-100" : "text-slate-400 scale-[0.88]"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
            </svg>
          </span>
          <span className={`text-[11px] transition-all duration-300 ${activeTab === 0 ? "text-[color:var(--brand-700)] font-bold scale-105" : "text-slate-400 font-medium"}`}>Chat</span>
        </button>

        {/* Grup */}
        <button
          type="button"
          onClick={() => goToTab(1)}
          className="relative flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-[0.92] transition-transform duration-150 ease-out"
        >
          <span className={`flex items-center justify-center w-16 h-9 rounded-full transition-all duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${activeTab === 1 ? "bg-gradient-to-b from-[color:var(--brand-100)] to-[color:var(--brand-50)] text-[color:var(--brand-700)] shadow-[0_3px_10px_rgba(13,148,136,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] scale-100" : "text-slate-400 scale-[0.88]"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 00-3-3.87" />
              <path d="M16 3.13a4 4 0 010 7.75" />
            </svg>
          </span>
          <span className={`text-[11px] transition-all duration-300 ${activeTab === 1 ? "text-[color:var(--brand-700)] font-bold scale-105" : "text-slate-400 font-medium"}`}>Grup</span>
        </button>

        {/* Komunitas — BATCH: sekarang tab pager ke-3 (index 2), bukan route */}
        <button
          type="button"
          onClick={() => goToTab(2)}
          className="relative flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-[0.92] transition-transform duration-150 ease-out"
        >
          <span className={`relative flex items-center justify-center w-16 h-9 rounded-full transition-all duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${activeTab === 2 ? "bg-gradient-to-b from-[color:var(--brand-100)] to-[color:var(--brand-50)] text-[color:var(--brand-700)] shadow-[0_3px_10px_rgba(13,148,136,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] scale-100" : "text-slate-400 scale-[0.88]"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="4" width="18" height="16" rx="5" />
              <circle cx="12" cy="10" r="2.3" />
              <path d="M8.5 16.5c0-2 1.8-3 3.5-3s3.5 1 3.5 3" />
            </svg>
            {communityPending > 0 && (
              <span className="absolute -top-0.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-br from-rose-500 to-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-[0_2px_6px_rgba(244,63,94,0.4)] ring-2 ring-white">
                {communityPending > 99 ? "99+" : communityPending}
              </span>
            )}
          </span>
          <span className={`text-[11px] transition-all duration-300 ${activeTab === 2 ? "text-[color:var(--brand-700)] font-bold scale-105" : "text-slate-400 font-medium"}`}>Komunitas</span>
        </button>

        {/* Arsip */}
        <button
          type="button"
          onClick={() => goToTab(3)}
          className="relative flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-[0.92] transition-transform duration-150 ease-out"
        >
          <span className={`relative flex items-center justify-center w-16 h-9 rounded-full transition-all duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${activeTab === 3 ? "bg-gradient-to-b from-[color:var(--brand-100)] to-[color:var(--brand-50)] text-[color:var(--brand-700)] shadow-[0_3px_10px_rgba(13,148,136,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] scale-100" : "text-slate-400 scale-[0.88]"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="21 8 21 21 3 21 3 8" />
              <rect x="1" y="3" width="22" height="5" />
              <line x1="10" y1="12" x2="14" y2="12" />
            </svg>
            {archivedCount > 0 && (
              <span className="absolute -top-0.5 right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-gradient-to-br from-rose-500 to-rose-600 text-white text-[10px] font-bold flex items-center justify-center shadow-[0_2px_6px_rgba(244,63,94,0.4)] ring-2 ring-white animate-pulse-badge">
                {archivedCount > 99 ? "99+" : archivedCount}
              </span>
            )}
          </span>
          <span className={`text-[11px] transition-all duration-300 ${activeTab === 3 ? "text-[color:var(--brand-700)] font-bold scale-105" : "text-slate-400 font-medium"}`}>Arsip</span>
        </button>

        {/* Anda */}
        <button
          type="button"
          onClick={() => goToTab(4)}
          className="flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-90 transition-transform"
        >
          <span className={`flex items-center justify-center w-16 h-9 rounded-full transition-all duration-[380ms] ease-[cubic-bezier(0.34,1.56,0.64,1)] ${activeTab === 4 ? "bg-gradient-to-b from-[color:var(--brand-100)] to-[color:var(--brand-50)] shadow-[0_3px_10px_rgba(13,148,136,0.22),inset_0_1px_0_rgba(255,255,255,0.8)] scale-100" : "scale-[0.88]"}`}>
            <span className={`rounded-full transition-all duration-300 ${activeTab === 4 ? "ring-[2.5px] ring-[color:var(--brand-600)] ring-offset-[1.5px] ring-offset-white scale-110" : ""}`}>
              {me ? (
                <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={24} />
              ) : (
                <span className="block w-6 h-6 rounded-full bg-slate-200" />
              )}
            </span>
          </span>
          <span className={`text-[11px] transition-all duration-300 ${activeTab === 4 ? "text-[color:var(--brand-700)] font-bold scale-105" : "text-slate-400 font-medium"}`}>Anda</span>
        </button>
      </div>
    </div>
  );

  // Transform track pager: geser ke index aktif + geseran jari (dragX).
  // BATCH 2.1: 4 panel sekarang (Chat/Grup/Arsip/Profil).
  const trackStyle: React.CSSProperties = {
    width: "500%",
    touchAction: "pan-y", // horizontal = kita handle (geser tab), vertical = scroll list
    transform: `translateX(calc(${(-activeTab * 100) / 5}% + ${dragX}px))`,
    transition: dragging ? "none" : "transform 340ms cubic-bezier(0.32, 0.72, 0, 1)",
  };

  return (
    <div className="flex h-full w-full">
      {/* ===== RAIL IKON KIRI — DESKTOP ONLY ===== */}
      <div className="hidden md:flex w-[64px] shrink-0 bg-white flex-col items-center py-3 border-r border-[color:var(--border-default)]">
        {/* Chats */}
        <RailButton
          label="Chats"
          active={!viewArchived && !viewCommunity}
          badge={unreadChats}
          onClick={() => openRail("chats")}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
          </svg>
        </RailButton>

        {/* Komunitas (desktop) */}
        <RailButton
          label="Komunitas"
          active={viewCommunity}
          badge={communityPending}
          onClick={() => openRail("community")}
        >
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8" r="2.8" />
            <path d="M6.8 18.5v-.8a4 4 0 014-4h2.4a4 4 0 014 4v.8z" />
            <circle cx="4.6" cy="10.2" r="1.8" />
            <path d="M1.5 17.5v-.6a2.8 2.8 0 012.3-2.7" />
            <circle cx="19.4" cy="10.2" r="1.8" />
            <path d="M22.5 17.5v-.6a2.8 2.8 0 00-2.3-2.7" />
          </svg>
        </RailButton>

        {/* Garis pemisah */}
        <div className="my-2 h-px w-10 bg-[color:var(--border-default)]" />

        {/* Arsip (desktop) */}
        <RailButton
          label="Arsip"
          active={viewArchived && !viewCommunity}
          badge={archivedCount}
          onClick={() => openRail("archived")}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="21 8 21 21 3 21 3 8" />
            <rect x="1" y="3" width="22" height="5" />
            <line x1="10" y1="12" x2="14" y2="12" />
          </svg>
        </RailButton>

        <div className="flex-1" />

        {/* Profil user — klik buka profil (desktop) */}
        {me && (
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            title={`${me.name}${me.role ? " · " + me.role : ""}`}
            aria-label="Profil"
            className="mb-2 rounded-full ring-2 ring-transparent hover:ring-[color:var(--brand-600)]/30 active:scale-95 transition"
          >
            <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={38} />
          </button>
        )}
      </div>

      {/* ===== KOLOM DAFTAR CHAT ===== */}
      <div className="relative flex-1 flex flex-col min-w-0 h-full bg-[color:var(--surface-panel)]">
        {/* Action bar mode-pilih (ala WA) — gantikan header pas ada chat terpilih */}
        {selectMode && (
          <div className="bg-[#0f172a] text-white px-2 md:px-3 py-2.5 flex items-center gap-1 shadow-sm min-h-[60px] safe-top">
            <button
              type="button"
              onClick={clearSelection}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label="Batal"
              title="Batal"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <div className="flex-1 min-w-0 text-lg font-semibold tabular-nums">{selected.size}</div>

            {/* Sematkan / Lepas Sematan */}
            <button
              type="button"
              onClick={() => applyBulkState(allPinned ? "unpin" : "pin")}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label={allPinned ? "Lepas Sematan" : "Sematkan"}
              title={allPinned ? "Lepas Sematan" : "Sematkan"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="17" x2="12" y2="22" />
                <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
              </svg>
            </button>

            {/* Arsipkan / Keluarkan dari Arsip */}
            <button
              type="button"
              onClick={() => applyBulkState(viewArchived ? "unarchive" : "archive")}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label={viewArchived ? "Keluarkan dari Arsip" : "Arsipkan"}
              title={viewArchived ? "Keluarkan dari Arsip" : "Arsipkan"}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="21 8 21 21 3 21 3 8" />
                <rect x="1" y="3" width="22" height="5" />
                <line x1="10" y1="12" x2="14" y2="12" />
              </svg>
            </button>

            {/* Bisukan / Bunyikan notifikasi */}
            <button
              type="button"
              onClick={() => {
                if (allMuted) {
                  void applyMute(selectedConvs, null).then(clearSelection);
                } else {
                  setMuteTargets(selectedConvs);
                }
              }}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label={allMuted ? "Bunyikan notifikasi" : "Bisukan notifikasi"}
              title={allMuted ? "Bunyikan notifikasi" : "Bisukan notifikasi"}
            >
              {allMuted ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 01-3.46 0" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M13.73 21a2 2 0 01-3.46 0" />
                  <path d="M18.63 13A17.9 17.9 0 0118 8" />
                  <path d="M6.26 6.26A5.86 5.86 0 006 8c0 7-3 9-3 9h14" />
                  <path d="M18 8a6 6 0 00-9.33-5" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              )}
            </button>

            {/* Tandai belum dibaca / sudah dibaca */}
            <button
              type="button"
              onClick={() => {
                void applyReadState(selectedConvs, !anyUnreadSel).then(clearSelection);
              }}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label={anyUnreadSel ? "Tandai sudah dibaca" : "Tandai belum dibaca"}
              title={anyUnreadSel ? "Tandai sudah dibaca" : "Tandai belum dibaca"}
            >
              {anyUnreadSel ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  <polyline points="8 10 11 13 16 8" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12.5V15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h8.5" />
                  <circle cx="19" cy="5" r="3" fill="currentColor" />
                </svg>
              )}
            </button>

            {/* Hapus */}
            <button
              type="button"
              onClick={deleteSelected}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
              aria-label="Hapus"
              title="Hapus"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
                <path d="M10 11v6M14 11v6" />
                <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
              </svg>
            </button>
          </div>
        )}

        {/* Header. REVISI BATCH 2: di mobile judul ngikut activeTab;
            di tab Profil (3) header disembunyikan supaya nggak nindih
            hero panel Profil. Desktop tetep pakai viewArchived. */}
        {!selectMode && (
          <div className="hidden md:flex md-header-grad md:bg-[#0f172a] text-white px-4 md:px-3 py-2.5 items-center gap-2 shadow-[0_2px_12px_rgba(15,23,42,0.10)] min-h-[60px] relative safe-top">
            <div className="flex-1 min-w-0 flex items-center">
              <div className="md:hidden text-[20px] font-extrabold truncate tracking-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.25)]">
                {activeTab === 0 ? "Solit Chat" : activeTab === 1 ? "Grup" : activeTab === 2 ? "Arsip" : "Profil"}
              </div>
              <div className="hidden md:block text-lg font-semibold truncate">
                {viewCommunity ? "Komunitas" : viewArchived ? "Arsip" : "Chats"}
              </div>
            </div>

            {/* Chat Baru — desktop only (mobile lewat FAB) */}
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              title="Chat Baru"
              className="hidden md:flex w-9 h-9 rounded-full hover:bg-slate-100 items-center justify-center text-slate-500 hover:text-slate-900 transition"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
              </svg>
            </button>

            {/* Menu ⋮ */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((x) => !x)}
                title="Menu"
                className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-900 transition"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>
              {menuOpen && (
                <>
                  <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
                  <div className="absolute right-0 mt-1 w-44 bg-white rounded-lg shadow-[var(--sh-md)] ring-1 ring-[color:var(--border-default)] z-20 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        router.push("/groups/new");
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                    >
                      Grup Baru
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        router.push("/berbintang");
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                    >
                      Pesan Berbintang
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        setShowNotifSound(true);
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                    >
                      Nada Notifikasi
                    </button>
                    <ThemeToggle />
                    <button
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        logout();
                      }}
                      className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-red-600"
                    >
                      Keluar
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Search — pill + ikon (ala WA).
            REVISI BATCH 2: hide di tab Profil (mobile). Placeholder ngikut tab. */}
        <div className={`hidden ${viewCommunity ? "" : "md:block"} px-4 md:px-3 py-2.5 md:py-2 bg-white border-b border-slate-100/70`}>
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={
                activeTab === 1 ? "Cari grup..."
                  : (viewArchived || activeTab === 2) ? "Cari di arsip..."
                    : "Cari atau mulai chat"
              }
              className="w-full bg-slate-100 rounded-full pl-9 pr-10 py-2.5 md:py-2 text-[13.5px] font-medium text-slate-800 placeholder:text-slate-400 outline-none focus:bg-white focus:ring-2 focus:ring-[color:var(--brand-600)]/25 focus:shadow-[var(--sh-xs)] transition-all" />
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

        {/* Chip filter — cuma tab Chat (0) di mobile; desktop ngikut !viewArchived. */}
        {!viewArchived && !viewCommunity && (
          <div className="hidden md:flex items-center gap-2 px-4 md:px-3 py-2.5 md:py-2 bg-white border-b border-slate-100/70 overflow-x-auto [&::-webkit-scrollbar]:hidden">
            {chips.map((chip) => {
              const activeChip = filter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-all active:scale-95 ${activeChip
                    ? "bg-grad-brand text-white shadow-[0_2px_8px_rgba(13,148,136,0.35)]"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200 ring-1 ring-slate-200/60"
                    }`}
                >
                  {chip.label}
                  {chip.count ? (
                    <span className={`ml-1.5 ${activeChip ? "text-teal-100" : "text-[color:var(--brand-600)]"}`}>
                      {chip.count}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        {/* ===== LIST — MOBILE: pager geser ala WA (4 panel) =====
            BATCH 2.1: Profil sekarang panel ke-4, BUKAN overlay baru. */}
        <div className="md:hidden flex-1 min-h-0 overflow-hidden relative">
          <div
            ref={trackRef}
            className="flex h-full"
            style={trackStyle}
            onTouchStart={onPagerTouchStart}
            onTouchMove={onPagerTouchMove}
            onTouchEnd={onPagerTouchEnd}
            onTouchCancel={onPagerTouchEnd}
            onClickCapture={onPagerClickCapture}
          >
            {/* Panel 0 — Chat (header+search+chips ikut geser) */}
            <section className="w-1/5 h-full flex flex-col overflow-hidden bg-white">
              {!selectMode && panelHeader("Solit Chat")}
              {panelSearch("Cari atau mulai chat")}
              <div className="flex items-center gap-2 px-4 py-2.5 bg-white border-b border-slate-100/70 overflow-x-auto [&::-webkit-scrollbar]:hidden shrink-0">
                {chips.map((chip) => {
                  const activeChip = filter === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setFilter(chip.key)}
                      className={`shrink-0 px-3.5 py-1.5 rounded-full text-[13px] font-semibold transition-all active:scale-95 ${activeChip
                          ? "bg-grad-brand text-white shadow-[0_2px_8px_rgba(13,148,136,0.35)]"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200 ring-1 ring-slate-200/60"
                        }`}
                    >
                      {chip.label}
                      {chip.count ? (
                        <span className={`ml-1.5 ${activeChip ? "text-teal-100" : "text-[color:var(--brand-600)]"}`}>
                          {chip.count}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
                {renderPinned(false, true)}
                {renderRows(panelChat, "chat")}
                {/* Pencarian pesan global (≥ 2 huruf) */}
                <GlobalMessageResults q={q} convs={[...convs, ...archivedConvs]} />
              </div>
            </section>
            {/* Panel 1 — Grup */}
            <section className="w-1/5 h-full flex flex-col overflow-hidden bg-white">
              {!selectMode && panelHeader("Grup")}
              {panelSearch("Cari grup...")}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
                {renderPinned(false, false)}
                {renderRows(panelGroup, "group")}
              </div>
            </section>
            {/* Panel 2 — Komunitas (BATCH: panel swipe, bukan route) */}
            <section className="w-1/5 h-full flex flex-col overflow-hidden bg-white">
              {!selectMode && panelHeader("Komunitas")}
              <div className="flex-1 min-h-0 overflow-hidden">
               <CommunityList embedded openCreateKey={communityCreateKey} refreshKey={communityPending} />
              </div>
            </section>
            {/* Panel 2 — Arsip */}
            <section className="w-1/5 h-full flex flex-col overflow-hidden bg-white">
              {!selectMode && panelHeader("Arsip")}
              {panelSearch("Cari di arsip...")}
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden">
                {renderRows(panelArchived, "archived")}
              </div>
            </section>
            {/* Panel 3 — Profil (Anda) — BATCH 2.1 */}
            <section className="w-1/5 h-full overflow-y-auto overflow-x-hidden bg-slate-50">
              {/* Hero gradient + avatar + nama + jabatan */}
              <div className="relative shrink-0 bg-grad-profile px-2 pt-6 pb-12 overflow-hidden safe-top">
                {/* Decorative soft blobs — cuma render pas tab Profil aktif, biar
                    blur gede nggak bebanin composite pager pas swipe tab lain (hemat lag WebView). */}
                {activeTab === 4 && (
                  <>
                    <div aria-hidden className="absolute -top-20 -right-12 w-56 h-56 rounded-full bg-white/10 blur-2xl pointer-events-none" />
                    <div aria-hidden className="absolute -bottom-24 -left-16 w-60 h-60 rounded-full bg-white/[0.08] blur-2xl pointer-events-none" />
                  </>
                )}
                <div className="relative px-3 text-lg font-bold text-white tracking-tight">Profil</div>
                <div className="relative flex flex-col items-center mt-3">
                  <div className="rounded-full p-1 bg-gradient-to-b from-white/40 to-white/5 shadow-[0_12px_28px_rgba(0,0,0,0.22)]">
                    <div className="rounded-full ring-2 ring-white/70 overflow-hidden">
                      {me ? (
                        <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={112} />
                      ) : (
                        <div className="w-[112px] h-[112px] rounded-full bg-white/20" />
                      )}
                    </div>
                  </div>
                  <div className="mt-4 text-[22px] font-bold text-white text-center px-6 tracking-tight drop-shadow-sm">{me?.name ?? "..."}</div>
                  {me?.role && (
                    <span className="mt-2 chip-glass text-[11px] font-bold text-white px-3.5 py-1 rounded-full tracking-wider uppercase">
                      {me.role}
                    </span>
                  )}
                </div>
              </div>

              <div className="-mt-5 rounded-t-3xl bg-slate-50 relative z-10 shadow-[0_-8px_24px_rgba(15,23,42,0.06)]">
                <div className="p-4 space-y-3">
                  {/* Kartu info */}
                  <div className="bg-white rounded-2xl ring-1 ring-black/[0.04] shadow-[var(--sh-xs)] overflow-hidden">
                    {/* Nama */}
                    <div className="flex items-center gap-3 px-4 py-3.5">
                      <span className="w-10 h-10 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-600)] flex items-center justify-center shrink-0">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-slate-400">Nama</div>
                        <div className="text-[15px] font-medium text-slate-900 break-words">{me?.name ?? "—"}</div>
                      </div>
                    </div>
                    <div className="h-px bg-slate-100 ml-[68px]" />
                    {/* Jabatan */}
                    <div className="flex items-center gap-3 px-4 py-3.5">
                      <span className="w-10 h-10 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-600)] flex items-center justify-center shrink-0">
                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="2" y="7" width="20" height="14" rx="2" />
                          <path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" />
                        </svg>
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-slate-400">Jabatan</div>
                        <div className="text-[15px] font-medium text-slate-900 break-words">{me?.role || "—"}</div>
                      </div>
                    </div>
                  </div>

                  {/* BATCH 1: Ukuran teks (Kecil/Sedang/Besar) */}
                  <FontSizeSetting />

                  {/* Keluar */}
                  <button
                    type="button"
                    onClick={logout}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-2xl bg-white text-red-600 font-semibold text-sm ring-1 ring-black/[0.04] shadow-[var(--sh-xs)] hover:bg-red-50 active:scale-[0.98] transition"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                      <polyline points="16 17 21 12 16 7" />
                      <line x1="21" y1="12" x2="9" y2="12" />
                    </svg>
                    Keluar
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>

        {/* ===== LIST — DESKTOP: satu daftar (dikontrol rail + chip) ===== */}
        <nav className="hidden md:block flex-1 overflow-y-auto overflow-x-hidden bg-white">
          {viewCommunity ? (
            <CommunityList embedded refreshKey={communityPending} />
          ) : (
            <>
              {renderPinned(viewArchived, false)}
              {renderRows(viewArchived ? panelArchived : panelChat, viewArchived ? "archived" : "chat")}
              {!viewArchived && <GlobalMessageResults q={q} convs={[...convs, ...archivedConvs]} />}
            </>
          )}
        </nav>

        {/* FAB (mobile) — shortcut sesuai tab, ala WhatsApp. Pakai alur yang sudah ada:
            Chat → /pilih-kontak, Grup → /groups/new, Komunitas → form "Komunitas baru"
            (CommunityList). Arsip & Anda → disembunyikan. */}
        {(() => {
          const fabTab = activeTab <= 2 ? activeTab : null;
          const fab = [
            { label: "Chat Baru", onClick: () => router.push("/pilih-kontak") },
            { label: "Grup Baru", onClick: () => router.push("/groups/new") },
            { label: "Komunitas Baru", onClick: () => setCommunityCreateKey((k) => k + 1) },
          ];
          const iconCls = (i: number) =>
            `absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none ${
              activeTab === i ? "opacity-100 rotate-0 scale-100" : "opacity-0 -rotate-90 scale-50"
            }`;
          return (
            <div className={`md:hidden absolute bottom-20 right-5 z-30 flex flex-col items-end gap-3 ${selectMode ? "hidden" : ""}`}>
              <button
                type="button"
                onClick={() => { if (fabTab !== null) fab[fabTab].onClick(); }}
                title={fabTab !== null ? fab[fabTab].label : undefined}
                aria-label={fabTab !== null ? fab[fabTab].label : undefined}
                aria-hidden={fabTab === null}
                tabIndex={fabTab === null ? -1 : 0}
                className={`relative w-14 h-14 rounded-full bg-grad-brand hover:brightness-110 active:scale-95 text-white shadow-[var(--sh-fab-xl)] ring-2 ring-white/80 flex items-center justify-center transition-[transform,opacity,filter] duration-200 motion-reduce:transition-none ${
                  fabTab === null ? "opacity-0 scale-50 pointer-events-none" : "opacity-100 scale-100"
                }`}
              >
                {/* Chat: pensil (seperti sebelumnya) */}
                <span className={iconCls(0)}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
                  </svg>
                </span>
                {/* Grup: orang + tambah */}
                <span className={iconCls(1)}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <line x1="19" y1="8" x2="19" y2="14" />
                    <line x1="22" y1="11" x2="16" y2="11" />
                  </svg>
                </span>
                {/* Komunitas: grup orang dalam kotak + tambah */}
                <span className={iconCls(2)}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="3" width="15" height="15" rx="4" />
                    <circle cx="9.5" cy="8.5" r="2.3" />
                    <path d="M5.5 15a4 4 0 018 0" />
                    <line x1="19.5" y1="15" x2="19.5" y2="22" />
                    <line x1="23" y1="18.5" x2="16" y2="18.5" />
                  </svg>
                </span>
              </button>
            </div>
          );
        })()}
        {menuOpen && (
          <div className="md:hidden">
            <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} />
            <div className="absolute right-3 top-[58px] w-44 bg-white rounded-lg shadow-[var(--sh-md)] ring-1 ring-[color:var(--border-default)] z-40 overflow-hidden">
              <button type="button" onClick={() => { setMenuOpen(false); router.push("/groups/new"); }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700">
                Grup Baru
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); router.push("/berbintang"); }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700">
                Pesan Berbintang
              </button>
              <button type="button" onClick={() => { setMenuOpen(false); setShowNotifSound(true); }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700">
                Nada Notifikasi
              </button>
              <ThemeToggle />
              <button type="button" onClick={() => { setMenuOpen(false); logout(); }} className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-red-600">
                Keluar
              </button>
            </div>
          </div>
        )}

        {/* Bottom nav (mobile) — daftar chat */}
        {bottomNavBar}

        {/* Profil — desktop panel (nutup kolom chat, ala WA desktop) */}
        {showProfile && (
          <div className="hidden md:flex absolute inset-0 z-30 bg-slate-50 flex-col">
            {/* Header */}
            <div className="bg-white text-slate-900 px-2 py-3 flex items-center gap-4 shrink-0 min-h-[60px] border-b border-[color:var(--border-default)]">
              <button
                type="button"
                onClick={() => setShowProfile(false)}
                className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center"
                aria-label="Kembali"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="19" y1="12" x2="5" y2="12" />
                  <polyline points="12 19 5 12 12 5" />
                </svg>
              </button>
              <div className="text-lg font-semibold">Profil</div>
            </div>

            <div className="flex-1 overflow-y-auto">
              {/* Avatar besar */}
              <div className="flex flex-col items-center py-8 bg-white border-b border-slate-100">
                {me ? (
                  <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={140} />
                ) : (
                  <div className="w-[140px] h-[140px] rounded-full bg-slate-200" />
                )}
                <div className="mt-4 text-xl font-semibold text-slate-900">{me?.name ?? "..."}</div>
                {me?.role && (
                  <span className="mt-1 text-xs font-medium text-[color:var(--brand-700)] bg-[color:var(--brand-50)] px-2.5 py-0.5 rounded-full">
                    {me.role}
                  </span>
                )}
              </div>

              {/* Nama */}
              <div className="flex items-start gap-4 px-5 py-4 bg-white border-b border-slate-100">
                <svg className="mt-0.5 text-slate-400 shrink-0" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" />
                  <circle cx="12" cy="7" r="4" />
                </svg>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Nama</div>
                  <div className="text-[15px] text-slate-900 break-words">{me?.name ?? "—"}</div>
                </div>
              </div>

              {/* Jabatan */}
              <div className="flex items-start gap-4 px-5 py-4 bg-white border-b border-slate-100">
                <svg className="mt-0.5 text-slate-400 shrink-0" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="7" width="20" height="14" rx="2" />
                  <path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" />
                </svg>
                <div className="min-w-0">
                  <div className="text-xs text-slate-500">Jabatan</div>
                  <div className="text-[15px] text-slate-900 break-words">{me?.role || "—"}</div>
                </div>
              </div>

              {/* BATCH 1: Ukuran teks (Kecil/Sedang/Besar) — ala WhatsApp */}
              <div className="px-4 pt-4">
                <FontSizeSetting />
              </div>

              {/* Keluar */}
              <div className="p-4">
                <button
                  type="button"
                  onClick={logout}
                  className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-red-50 text-red-600 font-medium text-sm hover:bg-red-100 active:scale-95 transition"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                  Keluar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          items={menuItemsFor(rowMenu.conv)}
          onPick={(a) => {
            if (a === "pin" || a === "unpin" || a === "archive" || a === "unarchive") {
              updateState(rowMenu.conv, a);
            } else if (a === "mark_unread" || a === "mark_read") {
              void applyReadState([rowMenu.conv], a === "mark_unread");
            } else if (a === "mute") {
              setMuteTargets([rowMenu.conv]);
            } else if (a === "unmute") {
              void applyMute([rowMenu.conv], null);
            }
          }}
          onClose={() => setRowMenu(null)}
        />
      )}

      {muteTargets && (
        <MuteModal
          count={muteTargets.length}
          onPick={async (d) => {
            await applyMute(muteTargets, d);
            clearSelection();
          }}
          onClose={() => setMuteTargets(null)}
        />
      )}

      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onPick={(uid) => {
            setShowNewChat(false);
            router.push(`/dm/${uid}`);
          }}
        />
      )}

      {showNotifSound && (
        <NotifSoundModal onClose={() => setShowNotifSound(false)} />
      )}

      {/* BATCH 3 #2: popup foto profil dari row daftar chat. */}
      {avatarPopupConv && avatarPopupConv.type === "group" && (
        <AvatarPopup
          origin={avatarOrigin}
          kind="group"
          user={{
            id: avatarPopupConv.id,
            name: avatarPopupConv.name,
            role: "Grup",
            profile_photo_url: avatarPopupConv.avatar_url ?? null,
          }}
          onClose={() => setAvatarPopupConv(null)}
          onChat={() => {
            const gid = avatarPopupConv.id;
            setAvatarPopupConv(null);
            router.push(`/group/${gid}`);
          }}
          onInfo={() => {
            const gid = avatarPopupConv.id;
            setAvatarPopupConv(null);
            // Buka grup + Info Grup via query param — GroupRoom bisa deteksi.
            router.push(`/group/${gid}?openInfo=1`);
          }}
        />
      )}
      {avatarPopupConv && avatarPopupConv.type !== "group" && (
        <AvatarPopup
          origin={avatarOrigin}
          user={{
            id: avatarPopupConv.id,
            name: avatarPopupConv.name,
            role: null,
            profile_photo_url: avatarPopupConv.profile_photo_url ?? null,
          }}
          onClose={() => setAvatarPopupConv(null)}
          onChat={() => {
            const uid = avatarPopupConv.id;
            setAvatarPopupConv(null);
            router.push(`/dm/${uid}`);
          }}
          onInfo={() => {
            const uid = avatarPopupConv.id;
            setAvatarPopupConv(null);
            // Buka DM + buka profil panel via query param — DmRoom bisa deteksi.
            router.push(`/dm/${uid}?openProfile=1`);
          }}
        />
      )}

      {/* BATCH 2.1: overlay Profil mobile DIHAPUS. Profil sekarang panel
          ke-4 di dalam pager (lihat section w-1/5 bg-slate-50 di atas). */}
    </div>
  );
}