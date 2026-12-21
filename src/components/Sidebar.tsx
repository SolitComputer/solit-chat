"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import Ticks from "@/components/Ticks";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import { userTopic } from "@/lib/topics";
import { acquireTopic } from "@/lib/realtimeManager";
import { formatConvTime } from "@/lib/format";
import NewChatModal from "@/components/NewChatModal";
import NewGroupModal from "@/components/NewGroupModal";
import NotifSoundModal from "@/components/NotifSoundModal";
import EmptyState from "@/components/EmptyState";
import { ChatListSkeleton } from "@/components/Skeleton";
import { canUseMira } from "@/lib/mira/access";
import { canUseMelody } from "@/lib/melody/access";
import { getAllDrafts } from "@/lib/drafts";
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
  last_outgoing?: boolean;
  last_status?: "sent" | "delivered" | "read";
};

type Me = { id: string; name: string; role: string; roles?: string[]; profile_photo_url?: string | null };

type Filter = "all" | "unread" | "group";

export default function Sidebar() {
  const [me, setMe] = useState<Me | null>(null);
  const [convs, setConvs] = useState<Conv[]>([]);            // daftar NON-arsip (Chat/Grup)
  const [archivedConvs, setArchivedConvs] = useState<Conv[]>([]); // daftar ARSIP — selalu di-load (buat pager)
  const [archivedCount, setArchivedCount] = useState(0);
  const [viewArchived, setViewArchived] = useState(false);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [showNewChat, setShowNewChat] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
   const [showNotifSound, setShowNotifSound] = useState(false);
  // Pesan terakhir Mira buat preview di baris daftar chat (ganti teks statis).
  const [miraLast, setMiraLast] = useState<{ text: string; time: string | null } | null>(null);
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
  const aiTapStart = useRef<{ x: number; y: number } | null>(null);

  // ===== Pager geser ala WA (mobile) =====
  const trackRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ x: number; y: number; decided: null | "h" | "v"; width: number; lastDx: number } | null>(null);
  const [dragX, setDragX] = useState(0);      // geseran jari (px) saat ditarik
  const [dragging, setDragging] = useState(false); // true = lagi ditarik (matikan transition)
  // Overlay Profil ikut jari (ala WA) — nempel sama Arsip pas transisi
  const profileStart = useRef<{ x: number; y: number; decided: null | "h" | "v"; lastDx: number } | null>(null);
  const [profileDragX, setProfileDragX] = useState(0);        // geseran overlay Profil (px); 0 = posisi diam
  const [profileDragging, setProfileDragging] = useState(false);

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
    () => convs.filter((c) => c.unread_count > 0).length,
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

  // Isi tiap panel pager
  const panelChat = useMemo(
    () => convs.filter((c) => matchesQ(c) && (filter === "unread" ? c.unread_count > 0 : true)),
    [convs, matchesQ, filter]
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
    if (isTouchDevice) return;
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

  // Posisi tab aktif buat indikator meluncur di bottom nav (0=Chat, 1=Grup, 2=Arsip)
  const bottomNavIndex = viewArchived ? 2 : filter === "group" ? 1 : 0;

  // Pindah tab via index (dipakai bottom nav + geser). 3 = Profil (Anda)
  function goToTab(i: number) {
    if (i < 0 || i > 3) return;
    if (i === 3) {
      setShowProfile(true);
      return;
    }
    setShowProfile(false); // tutup profil kalau pindah ke tab daftar
    if (i === 2) {
      setViewArchived(true);
    } else {
      setViewArchived(false);
      setFilter(i === 1 ? "group" : "all");
    }
  }

  // ===== Geser interaktif ala WA: konten ikut jari + snap (mobile) =====
  function onPagerTouchStart(e: React.TouchEvent) {
    didSwipe.current = false;
    if (selectMode) { dragRef.current = null; return; } // jangan geser pas lagi milih
    const t = e.touches[0];
    const w = trackRef.current
      ? trackRef.current.offsetWidth / 3
      : (typeof window !== "undefined" ? window.innerWidth : 360);
    dragRef.current = { x: t.clientX, y: t.clientY, decided: null, width: w, lastDx: 0 };
  }
  function onPagerTouchMove(e: React.TouchEvent) {
    const s = dragRef.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    // Tentukan arah gestur sekali: horizontal (geser tab) vs vertikal (scroll list)
    if (s.decided === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      s.decided = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (s.decided === "h") setDragging(true);
    }
    if (s.decided !== "h") return; // biarin scroll vertikal jalan (touch-action: pan-y)
    s.lastDx = dx; // geseran jari mentah → dipakai buat keputusan pindah tab
    // Arsip (index 2) geser kiri → transisi ke Profil:
    // Arsip ikut geser keluar ke kiri + overlay Profil masuk dari kanan BARENGAN (seam-nya ketemu → mulus kayak pager biasa)
    if (bottomNavIndex === 2 && dx < 0) {
      const d = Math.max(dx, -s.width); // jangan lewat 1 layar
      setProfileDragging(true);
      setProfileDragX(d); // geserin overlay Profil masuk
      setDragX(d);        // geserin track Arsip keluar (nempel sama Profil)
      return;
    }
    let d = dx;
    // Efek "karet" di ujung kiri: index 0 geser-kanan (nggak ada tab sebelum) — cuma visual
    if (bottomNavIndex === 0 && d > 0) d = d / 3;
    setDragX(d);
  }
  function onPagerTouchEnd() {
    const s = dragRef.current;
    dragRef.current = null;
    setDragging(false);
    setDragX(0);
    setProfileDragging(false);
    setProfileDragX(0);
    if (!s || s.decided !== "h") return;
    const threshold = Math.max(48, s.width * 0.22); // lewat ~22% lebar layar → pindah tab
    if (s.lastDx <= -threshold) {
      // geser kiri: Chat → Grup → Arsip → Profil (index 2 + 1 = 3 → goToTab buka Profil)
      didSwipe.current = true;
      goToTab(bottomNavIndex + 1);
    } else if (s.lastDx >= threshold && bottomNavIndex > 0) {
      didSwipe.current = true;
      goToTab(bottomNavIndex - 1);
    }
    // kalau nggak lewat threshold → dragX & profileDragX balik 0 (transition snap-back jalan)
  }
  function onPagerClickCapture(e: React.MouseEvent) {
    // Buang klik sisa setelah geser (biar nggak kebuka chat yang kegeser)
    if (didSwipe.current) {
      e.preventDefault();
      e.stopPropagation();
      didSwipe.current = false;
    }
  }

  // Mira/Melody: di HP, <Link> tanpa handler sentuh sendiri sering nggak dapat
  // event click dari WebView. Jadi navigasi lewat touchend (tap) langsung.
  function aiTapTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    aiTapStart.current = { x: t.clientX, y: t.clientY };
  }
  function aiTapTouchEnd(e: React.TouchEvent, href: string) {
    const s = aiTapStart.current;
    aiTapStart.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = Math.abs(t.clientX - s.x);
    const dy = Math.abs(t.clientY - s.y);
    if (dx < 10 && dy < 10 && !didSwipe.current) router.push(href); // tap murni (bukan scroll/geser)
  }

  // ===== Geser overlay Profil ikut jari (geser kanan buat tutup) =====
  function onProfileTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    profileStart.current = { x: t.clientX, y: t.clientY, decided: null, lastDx: 0 };
  }
  function onProfileTouchMove(e: React.TouchEvent) {
    const s = profileStart.current;
    if (!s) return;
    const t = e.touches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (s.decided === null) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      s.decided = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (s.decided === "h") setProfileDragging(true);
    }
    if (s.decided !== "h") return; // vertikal → biarin scroll (touch-action: pan-y)
    s.lastDx = dx;
    let d = dx;
    if (d < 0) d = d / 3; // geser kiri mentok (Profil udah penuh) → karet
    setProfileDragX(d);   // geser kanan → overlay ikut jari keluar ke kanan
  }
  function onProfileTouchEnd() {
    const s = profileStart.current;
    profileStart.current = null;
    setProfileDragging(false);
    setProfileDragX(0);
    if (!s || s.decided !== "h") return;
    const w = typeof window !== "undefined" ? window.innerWidth : 360;
    if (s.lastDx >= Math.max(48, w * 0.22)) {
      setShowProfile(false); // geser kanan cukup jauh → tutup Profil (balik ke Arsip)
    }
  }

  // ===== Satu baris chat (dipakai semua panel) =====
  const renderRow = (c: Conv) => {
    const href = c.type === "dm" ? `/dm/${c.id}` : `/group/${c.id}`;
    const active = pathname === href;
    return (
      <Link
        key={`${c.type}:${c.id}`}
        href={href}
        onContextMenu={(e) => onRowContextMenu(e, c)}
        onTouchStart={(e) => onRowTouchStart(e, c)}
        onTouchEnd={clearLong}
        onTouchMove={clearLong}
        onTouchCancel={clearLong}
        onClick={(e) => {
          // Buang klik sisa dari long-press / geser (biar nggak ke-toggle balik / navigasi)
          if (didSwipe.current) {
            e.preventDefault();
            return;
          }
          if (longPressedRef.current) {
            e.preventDefault();
            longPressedRef.current = false;
            return;
          }
          // Mode pilih: tap = pilih/batal, bukan buka chat
          if (selectMode) {
            e.preventDefault();
            toggleSelect(c);
          }
        }}
        className={`group relative flex items-center gap-3 px-4 md:px-3 py-3 md:py-2.5 border-b border-slate-100/70 transition select-none ${
          selected.has(`${c.type}:${c.id}`)
            ? "bg-[color:var(--brand-50)]"
            : active
            ? "bg-cyan-50"
            : "hover:bg-slate-50 active:bg-slate-100"
        }`}
        style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none", userSelect: "none" }}
      >
        <div className="relative">
          <Avatar
            id={c.type === "dm" ? c.id : `group:${c.id}`}
            name={c.name}
            photoUrl={c.type === "dm" ? c.profile_photo_url ?? null : c.avatar_url ?? null}
            size={52}
            shape={c.type === "group" ? "square" : "circle"}
          />
          {selected.has(`${c.type}:${c.id}`) && (
            <span className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center ring-2 ring-white z-10">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            </span>
          )}
          {c.type === "group" && (
            <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-[color:var(--border-default)] text-[color:var(--brand-600)]">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2">
            <div className={`text-[15px] truncate flex items-center gap-1 ${c.unread_count > 0 ? "font-semibold text-slate-900" : "font-medium text-slate-800"}`}>
              {c.pinned_at && (
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--brand-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <line x1="12" y1="17" x2="12" y2="22" />
                  <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
                </svg>
              )}
              <span className="truncate">{c.name}</span>
            </div>
            <div className="shrink-0 flex items-center">
              <span
                className={`text-[11px] tabular-nums ${
                  c.unread_count > 0 ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"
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
              <div className="flex items-center gap-1 min-w-0 text-[13px] text-slate-500">
                <span className="shrink-0 text-red-500 font-medium">Draft:</span>
                <span className="truncate">{drafts[`draft:${c.type}:${c.id}`]}</span>
              </div>
            ) : (
              <div className={`flex items-center gap-1 min-w-0 text-[13px] ${c.unread_count > 0 ? "text-slate-700 font-medium" : "text-slate-500"}`}>
                {c.last_outgoing && (
                  <span className="inline-flex shrink-0">
                    <Ticks state={c.last_status === "read" ? "read" : "delivered"} />
                  </span>
                )}
                <span className="truncate">{c.last_message || "—"}</span>
              </div>
            )}
            {c.unread_count > 0 && (
              <span className="bg-[color:var(--brand-600)] text-white text-[11px] font-semibold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center shrink-0 shadow-[var(--sh-xs)] tabular-nums">
                {c.unread_count > 99 ? "99+" : c.unread_count}
              </span>
            )}
          </div>
        </div>
      </Link>
    );
  };

  // ===== Header pinned (Diarsipkan + Mira + Melody) — hanya panel NON-arsip =====
  const renderPinned = (archivedContext: boolean, withArchivedRow: boolean) => {
    if (archivedContext) return null;
    return (
      <>
        {/* Baris "Diarsipkan" di atas (mobile only, ala WA Android) */}
        {withArchivedRow && archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setViewArchived(true)}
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

        {/* ===== Mira · CFO AI — PINNED paling atas (role-gated) ===== */}
        {!loading && me && canUseMira({ role: me.role, roles: me.roles }) && (
          <Link
            href="/mira"
            onTouchStart={aiTapTouchStart}
            onTouchEnd={(e) => aiTapTouchEnd(e, "/mira")}
            onClick={(e) => {
              // Desktop: klik mouse. HP: udah ditangani touchend di atas.
              e.preventDefault();
              if (didSwipe.current) return;
              router.push("/mira");
            }}
            className={`group relative flex items-center gap-3 px-4 md:px-3 py-3 md:py-2.5 border-b border-slate-100/70 transition hover:bg-slate-50 ${
              pathname === "/mira" ? "bg-[color:var(--brand-soft)]" : ""
            }`}
          >
            <div className="relative">
              <img
                src="/mira-avatar.png"
                alt="Mira"
                width={52}
                height={52}
                style={{ width: 52, height: 52 }}
                className="shrink-0 rounded-full object-cover bg-white shadow-[var(--sh-sm)]"
              />
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-[color:var(--border-default)] text-[color:var(--brand-600)]">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l2.6 5.9L21 9l-4.7 4.1L18 20l-6-3.4L6 20l1.7-6.9L3 9l6.4-1.1L12 2z" />
                </svg>
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[15px] font-semibold text-slate-900 truncate flex items-center gap-1">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--brand-600)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <line x1="12" y1="17" x2="12" y2="22" />
                    <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
                  </svg>
                  <span className="truncate">Mira</span>
                  <span className="ml-1 px-1.5 py-0.5 rounded bg-[color:var(--brand-50)] text-[10px] font-semibold text-[color:var(--brand-700)] uppercase tracking-wide">
                    AI
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <div className="text-[13px] text-slate-500 truncate">
                  {miraLast?.text || "CFO AI · nilai pengajuan dana"}
                </div>
                {miraLast?.time && (
                  <span className="shrink-0 text-[11px] text-slate-400 tabular-nums">
                    {formatConvTime(miraLast.time)}
                  </span>
                )}
              </div>
            </div>
          </Link>
        )}

        {/* ===== Melody · AI CEO — PINNED, visible untuk SEMUA karyawan login ===== */}
        {!loading && me && canUseMelody({ role: me.role, roles: me.roles }) && (
          <Link
            href="/melody"
            onTouchStart={aiTapTouchStart}
            onTouchEnd={(e) => aiTapTouchEnd(e, "/melody")}
            onClick={(e) => {
              e.preventDefault();
              if (didSwipe.current) return;
              router.push("/melody");
            }}
            className={`group relative flex items-center gap-3 px-4 md:px-3 py-3 md:py-2.5 border-b border-slate-100/70 transition hover:bg-slate-50 ${
              pathname === "/melody" ? "bg-[color:var(--brand-soft)]" : ""
            }`}
          >
            <div className="relative">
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
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-[color:var(--border-default)] text-fuchsia-600">
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2l2.6 5.9L21 9l-4.7 4.1L18 20l-6-3.4L6 20l1.7-6.9L3 9l6.4-1.1L12 2z" />
                </svg>
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2">
                <div className="text-[15px] font-semibold text-slate-900 truncate flex items-center gap-1">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#ec4899" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M9 18V5l12-2v13" />
                    <circle cx="6" cy="18" r="3" />
                    <circle cx="18" cy="16" r="3" />
                  </svg>
                  <span className="truncate">Melody</span>
                  <span className="ml-1 px-1.5 py-0.5 rounded bg-fuchsia-50 text-[10px] font-semibold text-fuchsia-700 uppercase tracking-wide">
                    AI
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 mt-0.5">
                <div className="text-[13px] text-slate-500 truncate">
                  AI CEO · analisa stok, sales & absen
                </div>
              </div>
            </div>
          </Link>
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

  // Bottom nav (mobile) — dipakai di daftar chat & halaman profil
   const bottomNavBar = (
    <div
      className="md:hidden shrink-0 bg-white border-t border-slate-100 rounded-t-3xl shadow-[0_-8px_28px_rgba(15,23,42,0.08)]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-stretch px-1 pt-1.5">
        {/* Chat */}
        <button
          type="button"
          onClick={() => goToTab(0)}
          className="flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-90 transition-transform"
        >
          <span className={`flex items-center justify-center w-14 h-8 rounded-full transition-all duration-300 ${!showProfile && bottomNavIndex === 0 ? "bg-[color:var(--brand-50)] text-[color:var(--brand-600)]" : "text-slate-400"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
            </svg>
          </span>
          <span className={`text-[11px] transition-colors duration-300 ${!showProfile && bottomNavIndex === 0 ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"}`}>Chat</span>
        </button>

        {/* Grup */}
        <button
          type="button"
          onClick={() => goToTab(1)}
          className="flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-90 transition-transform"
        >
          <span className={`flex items-center justify-center w-14 h-8 rounded-full transition-all duration-300 ${!showProfile && bottomNavIndex === 1 ? "bg-[color:var(--brand-50)] text-[color:var(--brand-600)]" : "text-slate-400"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 00-3-3.87" />
              <path d="M16 3.13a4 4 0 010 7.75" />
            </svg>
          </span>
          <span className={`text-[11px] transition-colors duration-300 ${!showProfile && bottomNavIndex === 1 ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"}`}>Grup</span>
        </button>

        {/* Arsip */}
        <button
          type="button"
          onClick={() => goToTab(2)}
          className="flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-90 transition-transform"
        >
          <span className={`relative flex items-center justify-center w-14 h-8 rounded-full transition-all duration-300 ${!showProfile && bottomNavIndex === 2 ? "bg-[color:var(--brand-50)] text-[color:var(--brand-600)]" : "text-slate-400"}`}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="21 8 21 21 3 21 3 8" />
              <rect x="1" y="3" width="22" height="5" />
              <line x1="10" y1="12" x2="14" y2="12" />
            </svg>
            {archivedCount > 0 && (
              <span className="absolute top-0 right-2 min-w-[16px] h-4 px-1 rounded-full bg-[#06b6d4] text-white text-[10px] font-semibold flex items-center justify-center">
                {archivedCount > 99 ? "99+" : archivedCount}
              </span>
            )}
          </span>
          <span className={`text-[11px] transition-colors duration-300 ${!showProfile && bottomNavIndex === 2 ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"}`}>Arsip</span>
        </button>

        {/* Anda */}
        <button
          type="button"
          onClick={() => goToTab(3)}
          className="flex-1 flex flex-col items-center gap-1 py-1.5 active:scale-90 transition-transform"
        >
          <span className={`flex items-center justify-center w-14 h-8 rounded-full transition-all duration-300 ${showProfile ? "bg-[color:var(--brand-50)]" : ""}`}>
            <span className={`rounded-full transition-all ${showProfile ? "ring-2 ring-[color:var(--brand-600)]" : ""}`}>
              {me ? (
                <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={24} />
              ) : (
                <span className="block w-6 h-6 rounded-full bg-slate-200" />
              )}
            </span>
          </span>
          <span className={`text-[11px] transition-colors duration-300 ${showProfile ? "text-[color:var(--brand-600)] font-semibold" : "text-slate-400"}`}>Anda</span>
        </button>
      </div>
    </div>
  );

  // Transform track pager: geser ke index aktif + geseran jari (dragX)
  const trackStyle: React.CSSProperties = {
    width: "300%",
    touchAction: "pan-y", // horizontal = kita handle (geser tab), vertical = scroll list
    transform: `translateX(calc(${(-bottomNavIndex * 100) / 3}% + ${dragX}px))`,
    transition: dragging ? "none" : "transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)",
  };

  // Overlay Profil: 0% = penuh di layar, 100% = keluar ke kanan. profileDragX = geseran jari.
  const profileStyle: React.CSSProperties = {
    touchAction: "pan-y",
    transform: `translateX(calc(${showProfile ? 0 : 100}% + ${profileDragX}px))`,
    transition: profileDragging ? "none" : "transform 280ms cubic-bezier(0.22, 0.61, 0.36, 1)",
    pointerEvents: showProfile ? "auto" : "none", // pas ketutup, nggak nahan sentuhan
    willChange: "transform",
  };

  return (
    <div className="flex h-full w-full">
      {/* ===== RAIL IKON KIRI — DESKTOP ONLY ===== */}
      <div className="hidden md:flex w-[64px] shrink-0 bg-white flex-col items-center py-3 border-r border-[color:var(--border-default)]">
        {/* Chats */}
        <button
          type="button"
          onClick={() => setViewArchived(false)}
          title="Chats"
          aria-label="Chats"
          className={`w-11 h-11 rounded-xl flex items-center justify-center transition-all ${
            !viewArchived
              ? "bg-[color:var(--brand-600)] text-white shadow-[var(--sh-sm)]"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
          </svg>
        </button>

        {/* Arsip */}
        <button
          type="button"
          onClick={() => setViewArchived(true)}
          title="Arsip"
          aria-label="Arsip"
          className={`relative mt-1 w-11 h-11 rounded-xl flex items-center justify-center transition-all ${
            viewArchived
              ? "bg-[color:var(--brand-600)] text-white shadow-[var(--sh-sm)]"
              : "text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="21 8 21 21 3 21 3 8" />
            <rect x="1" y="3" width="22" height="5" />
            <line x1="10" y1="12" x2="14" y2="12" />
          </svg>
          {archivedCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[color:var(--brand-600)] text-white text-[10px] font-semibold flex items-center justify-center">
              {archivedCount > 99 ? "99+" : archivedCount}
            </span>
          )}
        </button>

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
          <div className="bg-[#0f172a] text-white px-2 md:px-3 py-2.5 flex items-center gap-1 shadow-sm min-h-[60px]">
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

        {/* Header */}
        {!selectMode && (
        <div className="bg-[#0f172a] text-white px-4 md:px-3 py-2.5 flex items-center gap-2 shadow-sm min-h-[60px]">
          <div className="flex-1 min-w-0 flex items-center">
            <div className="md:hidden text-xl font-bold truncate">
              {viewArchived ? "Arsip" : "Solit Chat"}
            </div>
            <div className="hidden md:block text-lg font-semibold truncate">
              {viewArchived ? "Arsip" : "Chats"}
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
                      setShowNewGroup(true);
                    }}
                    className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                  >
                    Grup Baru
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

        {/* Search — pill + ikon (ala WA) */}
        <div className="px-4 md:px-3 py-2.5 md:py-2 bg-white border-b border-slate-100/70">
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
              placeholder={viewArchived ? "Cari di arsip..." : "Cari atau mulai chat"}
              className="w-full bg-slate-100 rounded-full pl-9 pr-3 py-2.5 md:py-2 text-sm outline-none focus:ring-1 focus:ring-[#0e7490]/30"            />
          </div>
        </div>

        {/* Chip filter — mobile & desktop, scroll horizontal */}
        {!viewArchived && (
          <div className="flex items-center gap-2 px-4 md:px-3 py-2.5 md:py-2 bg-white border-b border-slate-100/70 overflow-x-auto [&::-webkit-scrollbar]:hidden">            {chips.map((chip) => {
              const activeChip = filter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => setFilter(chip.key)}
                  className={`shrink-0 px-3 py-1 rounded-full text-[13px] font-medium transition-all active:scale-95 ${
                    activeChip
                      ? "bg-[color:var(--brand-600)] text-white shadow-[var(--sh-xs)]"
                      : "bg-[color:var(--surface-sunken)] text-slate-600 hover:bg-slate-200"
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

        {/* ===== LIST — MOBILE: pager geser ala WA (3 panel) ===== */}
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
            {/* Panel 0 — Chat */}
            <section className="w-1/3 h-full overflow-y-auto overflow-x-hidden bg-white">
              {renderPinned(false, true)}
              {renderRows(panelChat, "chat")}
            </section>
            {/* Panel 1 — Grup */}
            <section className="w-1/3 h-full overflow-y-auto overflow-x-hidden bg-white">
              {renderPinned(false, false)}
              {renderRows(panelGroup, "group")}
            </section>
            {/* Panel 2 — Arsip */}
            <section className="w-1/3 h-full overflow-y-auto overflow-x-hidden bg-white">
              {renderRows(panelArchived, "archived")}
            </section>
          </div>
        </div>

        {/* ===== LIST — DESKTOP: satu daftar (dikontrol rail + chip) ===== */}
        <nav className="hidden md:block flex-1 overflow-y-auto overflow-x-hidden bg-white">
          {renderPinned(viewArchived, false)}
          {renderRows(viewArchived ? panelArchived : panelChat, viewArchived ? "archived" : "chat")}
        </nav>

        {/* FAB + menu (Chat Baru / Grup Baru) — mobile only */}
        {fabOpen && (
          <div
            className="md:hidden fixed inset-0 z-20"
            onClick={() => setFabOpen(false)}
          />
        )}
        <div className={`md:hidden absolute bottom-20 right-5 z-30 flex flex-col items-end gap-3 ${selectMode ? "hidden" : ""}`}>
          {fabOpen && (
            <div className="flex flex-col items-end gap-3 mb-1">
              {/* Chat Baru */}
              <button
                type="button"
                onClick={() => {
                  setFabOpen(false);
                  setShowNewChat(true);
                }}
                className="flex items-center gap-2 active:scale-95 transition"
              >
                <span className="bg-white text-slate-700 text-[13px] font-medium px-3 py-1 rounded-lg shadow-[var(--sh-sm)]">Chat Baru</span>
                <span className="w-11 h-11 rounded-full bg-white text-[color:var(--brand-600)] shadow-[var(--sh-md)] flex items-center justify-center">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  </svg>
                </span>
              </button>
              {/* Grup Baru */}
              <button
                type="button"
                onClick={() => {
                  setFabOpen(false);
                  setShowNewGroup(true);
                }}
                className="flex items-center gap-2 active:scale-95 transition"
              >
                <span className="bg-white text-slate-700 text-[13px] font-medium px-3 py-1 rounded-lg shadow-[var(--sh-sm)]">Grup Baru</span>
                <span className="w-11 h-11 rounded-full bg-white text-[color:var(--brand-600)] shadow-[var(--sh-md)] flex items-center justify-center">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 11h-6M20 8v6" />
                  </svg>
                </span>
              </button>
            </div>
          )}

          {/* Tombol FAB utama (pensil → ✕ pas kebuka) */}
          <button
            type="button"
            onClick={() => setFabOpen((x) => !x)}
            title="Menu"
            aria-label="Menu baru"
            className="w-14 h-14 rounded-2xl bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] active:scale-95 text-white shadow-[var(--sh-fab)] flex items-center justify-center transition"
          >
            {fabOpen ? (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
              </svg>
            )}
          </button>
        </div>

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
            }
          }}
          onClose={() => setRowMenu(null)}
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
      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onCreated={(gid) => {
            setShowNewGroup(false);
            load();
            router.push(`/group/${gid}`);
          }}
        />
      )}

      {showNotifSound && (
        <NotifSoundModal onClose={() => setShowNotifSound(false)} />
      )}

      {/* Halaman "Anda" / Profil — full screen, mobile only (ala WA) — ikut jari */}
      {/* Selalu ke-render: posisi diatur transform (profileStyle). Ketutup = keluar ke kanan (100%). */}
      <div
          className="md:hidden fixed inset-0 z-40 bg-slate-50 flex flex-col"
          style={profileStyle}
          onTouchStart={onProfileTouchStart}
          onTouchMove={onProfileTouchMove}
          onTouchEnd={onProfileTouchEnd}
          onTouchCancel={onProfileTouchEnd}
      >
           {/* Hero — gradient + avatar */}
          <div className="relative shrink-0 bg-gradient-to-br from-[#0e7490] via-[#0891b2] to-[#06b6d4] px-2 pt-3 pb-10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowProfile(false)}
                className="w-10 h-10 rounded-full hover:bg-white/15 active:scale-90 text-white flex items-center justify-center transition"
                aria-label="Kembali"
              >
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="19" y1="12" x2="5" y2="12" />
                  <polyline points="12 19 5 12 12 5" />
                </svg>
              </button>
              <div className="text-lg font-semibold text-white">Profil</div>
            </div>

            <div className="flex flex-col items-center mt-2">
              <div className="rounded-full ring-4 ring-white/30 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
                {me ? (
                  <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={112} />
                ) : (
                  <div className="w-[112px] h-[112px] rounded-full bg-white/20" />
                )}
              </div>
              <div className="mt-3 text-xl font-bold text-white text-center px-6">{me?.name ?? "..."}</div>
              {me?.role && (
                <span className="mt-1.5 text-[11px] font-semibold text-white bg-white/20 px-3 py-0.5 rounded-full backdrop-blur-sm">
                  {me.role}
                </span>
              )}
            </div>
          </div>

          {/* Konten — kartu melengkung naik ke atas hero */}
          <div className="flex-1 overflow-y-auto -mt-5 rounded-t-3xl bg-slate-50 relative z-10 shadow-[0_-8px_24px_rgba(15,23,42,0.06)]">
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

          {/* Bottom nav di halaman profil — biar bisa pindah tab langsung */}
          {bottomNavBar}
      </div>
    </div>
  );
}