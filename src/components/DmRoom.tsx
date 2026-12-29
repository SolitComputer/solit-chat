"use client";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import Avatar from "@/components/Avatar";
import Composer, { ComposerHandle, OutgoingAttachment, OutgoingAlbumItem } from "@/components/Composer";
import MessageBubble from "@/components/MessageBubble";
import ContextMenu, { MenuAction, MenuAnchor, MenuItem } from "@/components/ContextMenu";
import EmojiPickerModal from "@/components/EmojiPickerModal";
import MessageInfoPanel from "@/components/MessageInfoPanel";
import ForwardModal from "@/components/ForwardModal";
import PinnedBanner from "@/components/PinnedBanner";
import HeaderMenu, { HeaderMenuItem } from "@/components/HeaderMenu";
import InRoomSearch from "@/components/InRoomSearch";
import MobileSelectBar, { SelectAction } from "@/components/MobileSelectBar";
import UserProfilePanel from "@/components/UserProfilePanel";
import AvatarPopup, { originFrom, type PopupOrigin } from "@/components/AvatarPopup";
import ChatThemePicker from "@/components/ChatThemePicker";
import { getThemeId, getPreset, presetToStyle } from "@/lib/chatTheme";
import { useRouter, useSearchParams } from "next/navigation";
import PresenceLine from "@/components/PresenceLine";
import { MessageListSkeleton } from "@/components/Skeleton";
import EmptyState from "@/components/EmptyState";
import { dmTopic, userTopic } from "@/lib/topics";
import { acquireTopic, broadcastTopic } from "@/lib/realtimeManager";
import { useTypingIndicator } from "@/lib/useTyping";
import { useJumpTarget } from "@/lib/useJumpTarget";
import { useConvMute } from "@/lib/useConvMute";
import MuteModal from "@/components/MuteModal";
import DeleteMessageDialog from "@/components/DeleteMessageDialog";
import { getCachedMessages, setCachedMessages } from "@/lib/msgCache";
import { formatDateSeparator } from "@/lib/format";
import { canStillEdit } from "@/lib/editWindow";
import { useIsTouch } from "@/lib/useIsTouch";
import { useOverscrollStretch } from "@/lib/useOverscrollStretch";
import { useClearChatNotification, useRefetchOnChatPush } from "@/lib/nativeNotif";
import { findIncoming, useIncomingMessages } from "@/lib/useIncomingMessages";
import NewMsgBadge from "@/components/NewMsgBadge";
import { canCopyMsg } from "@/lib/chatTypes";
import type { BubbleMsg } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";

type Other = { id: string; name: string; role: string; profile_photo_url?: string | null };

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// ── Cache antar-buka chat (biar gak skeleton tiap masuk DM) ──────────────
// Level modul: bertahan selama app hidup, hilang kalau reload halaman.
// pesan DM sekarang di localStorage (@/lib/msgCache) → tahan walau app ditutup
let meCache: string | null = null;                 // id gw (gak berubah 1 sesi)
let usersCache: Other[] | null = null;             // daftar user (jarang berubah)

export default function DmRoom({ userId }: { userId: string }) {
  const router = useRouter();
  const isTouch = useIsTouch();
  const [me, setMe] = useState<string | null>(meCache);
  const [other, setOther] = useState<Other | null>(() => usersCache?.find((u) => u.id === userId) ?? null);
   const [messages, setMessages] = useState<BubbleMsg[]>(() => getCachedMessages<BubbleMsg>(`dm:${userId}`) ?? []);
  const [loading, setLoading] = useState(() => getCachedMessages<BubbleMsg>(`dm:${userId}`) === null);

  const [replyTo, setReplyTo] = useState<BubbleMsg | null>(null);
  const [editing, setEditing] = useState<BubbleMsg | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; msg: BubbleMsg; anchor?: MenuAnchor } | null>(null);
  // DESKTOP: menu dari right-click / 2-finger tap di area wallpaper chat
  const [wallMenu, setWallMenu] = useState<{ x: number; y: number } | null>(null);
  const [forwardPayload, setForwardPayload] = useState<any[] | null>(null);
  // Info Pesan (status terkirim/dibaca) — pesan milik sendiri.
  const [infoMsg, setInfoMsg] = useState<BubbleMsg | null>(null);
  // BARU: full emoji picker (muncul saat klik "+" di reaction row context menu).
  // Posisi x/y dipake buat render picker di tempat yang sama dgn ContextMenu yg
  // baru ditutup, biar interaksi user feel smooth (ga pindah ke tengah layar).
  const [emojiPicker, setEmojiPicker] = useState<{
    msgId: string;
    x: number;
    y: number;
  } | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchIdx, setSearchIdx] = useState(0);

  const [atBottom, setAtBottom] = useState(true);
  const [showProfile, setShowProfile] = useState(false);
  // BATCH 3 #2: popup foto profil (tap avatar).
  const [showAvatarPopup, setShowAvatarPopup] = useState(false);
  const [avatarOrigin, setAvatarOrigin] = useState<PopupOrigin | null>(null);
  // BATCH 3 #4: tema obrolan (wallpaper) — scope "dm:<uid>".
  const [showThemePicker, setShowThemePicker] = useState(false);
  const themeScope = `dm:${userId}`;
  const [themeId, setThemeId] = useState<string>(() => getThemeId(themeScope));
  useEffect(() => {
    setThemeId(getThemeId(themeScope));
    function onChange() {
      setThemeId(getThemeId(themeScope));
    }
    window.addEventListener("chat-theme-change", onChange);
    return () => window.removeEventListener("chat-theme-change", onChange);
  }, [themeScope]);
  const wpStyle = useMemo(() => presetToStyle(getPreset(themeId)), [themeId]);

  // Dari Sidebar avatar popup → /dm/<uid>?openProfile=1 → buka UserProfilePanel.
  const searchParams = useSearchParams();
  useEffect(() => {
    if (searchParams?.get("openProfile") === "1" && other) {
      setShowProfile(true);
    }
  }, [searchParams, other]);
  const [dragOver, setDragOver] = useState(false);

  // BATCH 4a: presence lawan chat — fetch pas buka DM + poll ~30 detik.
  // isOnline = (now - last_seen) ≤ 60s; selain itu pakai last_seen buat
  // "terakhir dilihat" (PresenceLine yang handle format WIB).
  const [otherLastSeen, setOtherLastSeen] = useState<string | null>(null);
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    async function fetchPresence() {
      try {
        const r = await fetch(`/api/presence?userIds=${encodeURIComponent(userId)}`, { credentials: "same-origin" });
        const d = await r.json();
        if (cancelled) return;
        if (d?.success && d.presence) {
          setOtherLastSeen(d.presence[userId] ?? null);
        }
      } catch {
        /* jaringan mati — tunggu polling berikut */
      }
    }
    fetchPresence();
    const t = setInterval(() => {
      if (document.visibilityState === "visible") fetchPresence();
    }, 30_000);
    const onVis = () => { if (document.visibilityState === "visible") fetchPresence(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [userId]);

  const otherOnline = useMemo(() => {
    if (!otherLastSeen) return false;
    const diff = Date.now() - new Date(otherLastSeen).getTime();
    return diff >= 0 && diff <= 60_000;
  }, [otherLastSeen]);

  // Self-chat "Pesan Anda" (catatan pribadi) — lawan chat = diri sendiri.
  const isSelf = me === userId;

  // Indikator "sedang mengetik…" (sinyal realtime, tanpa DB). Self-chat → nonaktif.
  const { typers, notifyTyping } = useTypingIndicator(me && !isSelf ? dmTopic(me, userId) : null, me);
  const otherTyping = typers.some((t) => t.id === userId);

  // Bisukan notifikasi chat ini (per-user, disimpan di chat_conversation_states).
  const { muted, mutedUntil, mute, unmute } = useConvMute("dm", userId, me);
  const [showMute, setShowMute] = useState(false);

  // BATCH 2.3: tutup overlay (profil user, search, select mode, forward,
  // context menu) via back button Android — sebelum navigasi balik.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (showThemePicker) { setShowThemePicker(false); ev.detail.handled.v = true; return; }
      // BARU: tutup emoji picker lebih dulu dari forward/ctxMenu — stack overlay-nya
      // paling atas, jadi back button Android harus tutup dia duluan.
      if (emojiPicker) { setEmojiPicker(null); ev.detail.handled.v = true; return; }
      if (infoMsg) { setInfoMsg(null); ev.detail.handled.v = true; return; }
      if (forwardPayload) { setForwardPayload(null); ev.detail.handled.v = true; return; }
      if (ctxMenu) { setCtxMenu(null); ev.detail.handled.v = true; return; }
      if (showProfile) { setShowProfile(false); ev.detail.handled.v = true; return; }
      if (searchOpen) { setSearchOpen(false); setSearchQ(""); ev.detail.handled.v = true; return; }
      if (selectMode) {
        setSelectMode(false);
        setSelected({});
        ev.detail.handled.v = true;
        return;
      }
      if (replyTo) { setReplyTo(null); ev.detail.handled.v = true; return; }
      if (editing) { setEditing(null); ev.detail.handled.v = true; return; }
    }
    // DESKTOP: Escape = tutup chat (kalo nggak lagi ada overlay / search)
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      // Jangan intercept kalo lagi ada overlay / search / select — biarin
      // handler masing-masing yang handle Escape-nya.
      // BARU: emoji picker juga dianggap overlay — Escape saat picker kebuka
      // tidak push ke "/", biar EmojiPickerModal yg handle Escape-nya sendiri.
      if (emojiPicker || infoMsg || forwardPayload || ctxMenu || showProfile || searchOpen || selectMode || replyTo || editing || showThemePicker) return;
      router.push("/");
    }
    window.addEventListener("app:back", onBack);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("app:back", onBack);
      window.removeEventListener("keydown", onKey);
    };
  }, [emojiPicker, infoMsg, forwardPayload, ctxMenu, showProfile, searchOpen, selectMode, replyTo, editing, showThemePicker, router]);

  // Drag & drop file dari File Explorer (poin 8) — desktop/web only.
  function onDropFiles(e: React.DragEvent) {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) composerRef.current?.addFile(f);
  }
  function onDragOverFiles(e: React.DragEvent) {
    if (e.dataTransfer?.types?.includes("Files")) {
      e.preventDefault();
      setDragOver(true);
    }
  }
  function onDragLeaveFiles(e: React.DragEvent) {
    if (e.currentTarget === e.target) setDragOver(false);
  }

  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Efek mentok (overscroll) saat daftar pesan ditarik lewat batas atas.
  const stretchRef = useRef<HTMLDivElement>(null);
  useOverscrollStretch(scrollerRef, stretchRef);
  const composerRef = useRef<ComposerHandle>(null);
  // Pagination "muat pesan lebih lama".
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const prependRef = useRef<{ h: number; t: number } | null>(null);
  // Pencarian global: buka chat di posisi pesan tertentu (mode "since").
  const { jump, clearJump } = useJumpTarget();
  const [hasNewer, setHasNewer] = useState(false);
  const [jumpReady, setJumpReady] = useState<string | null>(null);

  // Pesan masuk saat chat terbuka → suara kecil + badge tombol scroll-ke-bawah.
  // Cuma refetch karena sinyal "pesan baru" (load({ incoming: true })) setelah load awal.
  const incoming = useIncomingMessages(mutedUntil); // dibisukan → tanpa suara, badge tetap
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const initialDoneRef = useRef(false);
  useEffect(() => {
    initialDoneRef.current = false;
  }, [userId]);

  const load = useCallback(async (opts?: { incoming?: boolean }) => {
    const url = jump
      ? `/api/dm?with=${userId}&since=${encodeURIComponent(jump.at)}`
      : `/api/dm?with=${userId}`;
    const r = await fetch(url);
    const d = await r.json();
    if (d.success) {
      if (opts?.incoming && initialDoneRef.current) {
        incoming.announce(findIncoming(messagesRef.current, d.messages as BubbleMsg[], me));
      }
      initialDoneRef.current = true;
      setMessages(d.messages);
      setHasMore(!!d.has_more);
      setHasNewer(!!d.has_newer);
      if (jump) setJumpReady(jump.id);
      // Mode loncat = potongan riwayat → jangan timpa cache "pesan terbaru".
      if (!jump) setCachedMessages(`dm:${userId}`, d.messages); // simpan ke localStorage → buka lagi instan
      // Setiap kali GET ini men-mark messages jadi "read" di DB, kita HARUS kabari
      // ruang pengirim biar ticks 1→2 realtime. Kalau nggak, centang cuma update
      // waktu user keluar-masuk chat.
      if (d.read_changed && me) {
        broadcastTopic(dmTopic(me, userId), "read", { by: me });
        broadcastTopic(userTopic(userId), "inbox", { by: me });
        broadcastTopic(userTopic(me), "inbox", { by: me });
      }
    }
  }, [userId, me, jump, incoming.announce]);

  // Notif APK: chat ini dibuka → notifnya hilang; push untuk chat ini saat app
  // di depan → refetch (balasan dari notif HP lain tetap langsung kelihatan).
  useClearChatNotification("dm", userId);
  useRefetchOnChatPush(`/dm/${userId}`, () => { void load({ incoming: true }); });

  // Loncat ke pesan hasil pencarian global (?msg=&at=) begitu pesannya sudah termuat.
  const jumpedRef = useRef<string | null>(null);
  useEffect(() => {
    // Tunggu data mode "since" datang (jumpReady) — kalau loncat dari cache lama,
    // auto-scroll ke bawah saat data baru masuk bakal narik posisi lagi.
    if (!jump || jumpReady !== jump.id || jumpedRef.current === jump.id) return;
    if (!messages.some((m) => m.id === jump.id)) return;
    jumpedRef.current = jump.id;
    const t = setTimeout(() => jumpTo(jump.id), 150);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, jump, jumpReady]);


  // Muat batch pesan lebih lama (scroll mentok atas / klik tombol).
  const loadOlder = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    const oldest = messages[0];
    if (!oldest || oldest.id.startsWith("optimistic-")) return;
    setLoadingMore(true);
    const scroller = scrollerRef.current;
    const prevH = scroller ? scroller.scrollHeight : 0;
    const prevT = scroller ? scroller.scrollTop : 0;
    try {
      const r = await fetch(
        `/api/dm?with=${userId}&limit=40&before=${encodeURIComponent(oldest.created_at)}`
      );
      const d = await r.json();
      if (d.success && Array.isArray(d.messages)) {
        setHasMore(!!d.has_more);
        if (d.messages.length > 0) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const older = (d.messages as BubbleMsg[]).filter((m) => !seen.has(m.id));
            if (older.length === 0) return prev;
            prependRef.current = { h: prevH, t: prevT };
            return [...older, ...prev];
          });
        }
      }
    } catch {
      /* jaringan mati — biarin, bisa dicoba lagi */
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, messages, userId]);

  useEffect(() => {
    // /api/me gak pernah berubah 1 sesi → fetch sekali, sisanya dari cache.
    if (meCache) {
      setMe(meCache);
    } else {
      fetch("/api/me")
        .then((r) => r.json())
        .then((d) => {
          if (d.success) {
            meCache = d.user.id;
            setMe(d.user.id);
          }
        });
    }
    // Daftar user jarang berubah → fetch sekali, cari "other" dari cache.
    if (usersCache) {
      const u = usersCache.find((x) => x.id === userId);
      if (u) setOther(u);
    } else {
      fetch("/api/users")
        .then((r) => r.json())
        .then((d) => {
          if (d.success) {
            usersCache = d.users;
            const u = d.users.find((x: Other) => x.id === userId);
            if (u) setOther(u);
          }
        });
    }
  }, [userId]);

  // Self-chat: /api/users exclude diri sendiri, jadi ambil profil sendiri
  // dari /api/me biar header (nama + avatar) tetap keisi.
  useEffect(() => {
    if (me !== userId) return; // bukan self-chat
    if (other) return; // udah keisi
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.user?.id === userId) {
          setOther({
            id: d.user.id,
            name: d.user.name,
            role: d.user.role,
            profile_photo_url: d.user.profile_photo_url ?? null,
          });
        }
      })
      .catch(() => {});
  }, [me, userId, other]);

  useEffect(() => {
    // Ada di cache → tampil instan (gak skeleton), fetch terbaru jalan di belakang.
    // Belum ada → baru skeleton.
      const cached = getCachedMessages<BubbleMsg>(`dm:${userId}`);
    if (cached) {
      setMessages(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    load().finally(() => setLoading(false));
  }, [load]);

  // Realtime channel — pakai realtimeManager (satu channel per topic + refcount)
  useEffect(() => {
    if (!me) return;
    const release = acquireTopic(dmTopic(me, userId), {
      new: () => load({ incoming: true }),
      read: () => load(),
      edited: () => load(),
      deleted: () => load(),
      pinned: () => load(),
      voted: () => load(),
      // BARU: event "reaction" di-broadcast tiap doReact() berhasil (sisi gw atau lawan).
      // Reload messages supaya chip reaction + count sinkron di dua sisi tanpa refresh.
      reaction: () => load(),
    });
    return () => release();
  }, [me, userId, load]); 
  // Auto-scroll: pertama buka chat LANGSUNG ke bawah (tanpa animasi),
  // pesan baru berikutnya baru smooth.
  const firstScrollRef = useRef(true);
  useLayoutEffect(() => {
    if (messages.length === 0) return;
    const scroller = scrollerRef.current;
    // Habis prepend pesan lama → pertahankan posisi scroll (jangan loncat ke bawah).
    if (prependRef.current && scroller) {
      const { h, t } = prependRef.current;
      prependRef.current = null;
      scroller.scrollTop = scroller.scrollHeight - h + t;
      return;
    }
    // Lagi scroll di atas & yang masuk pesan orang lain → jangan tarik ke bawah
    // (jumlahnya tampil di badge tombol scroll). Pesan sendiri tetap ke bawah.
    if (!firstScrollRef.current && !incoming.atBottomRef.current) {
      const last = messages[messages.length - 1];
      if (last && last.sender_id !== me) return;
    }
    // Pesan baru / pertama buka → ke bawah.
    bottomRef.current?.scrollIntoView({ behavior: firstScrollRef.current ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [messages.length]);

  function roomBroadcast(event: string) {
    if (!me) return;
    broadcastTopic(dmTopic(me, userId), event, { by: me });
  }

  function inboxPing() {
    if (!me) return;
    broadcastTopic(userTopic(userId), "inbox", { by: me });
    broadcastTopic(userTopic(me), "inbox", { by: me });
  }

  const messageMap = useMemo(() => {
    const m = new Map<string, BubbleMsg>();
    messages.forEach((x) => m.set(x.id, x));
    return m;
  }, [messages]);

  const pinned = useMemo(
    () => messages.filter((m) => m.pinned_at && !m.is_deleted),
    [messages]
  );

  const searchHits = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return [] as string[];
    return messages
      .filter((m) => !m.is_deleted && (
        (m.content ?? "").toLowerCase().includes(q) ||
        (m.attachment_name ?? "").toLowerCase().includes(q)
      ))
      .map((m) => m.id);
  }, [messages, searchQ]);

  useEffect(() => {
    if (searchIdx >= searchHits.length) setSearchIdx(0);
  }, [searchHits.length, searchIdx]);

  useEffect(() => {
    if (!searchOpen || searchHits.length === 0) return;
    const id = searchHits[searchIdx];
    const el = document.getElementById(`msg-${id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [searchOpen, searchIdx, searchHits]);

  async function send(
    text: string,
    attachment: OutgoingAttachment | null,
    pollId: string | null,
    attachments?: OutgoingAlbumItem[] | null
  ) {
    if (jump) clearJump(); // kirim dari mode loncat → balik ke pesan terbaru
    const body: Record<string, any> = { receiver_id: userId, content: text };
    if (attachment) {
      body.attachment_url = attachment.url;
      body.attachment_type = attachment.type;
      body.attachment_name = attachment.name;
      body.attachment_size = attachment.size;
      if (typeof attachment.duration === "number") body.attachment_duration = attachment.duration;
    }
    // BATCH ALBUM: banyak foto → kirim array attachments (1 pesan = album grid).
    if (attachments && attachments.length > 0) {
      body.attachments = attachments.map((a) => ({
        url: a.url,
        type: a.type,
        name: a.name,
        size: a.size,
        caption: a.caption ?? null,
      }));
    }
    if (pollId) body.poll_id = pollId;
    if (replyTo) body.reply_to_id = replyTo.id;

    const r = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Gagal");
    setMessages((prev) =>
      prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
    );
    setReplyTo(null);
    roomBroadcast("new");
    inboxPing();
  }

  // Balas 1 pesan tertentu langsung (dipakai bar "Balas" di lightbox foto).
  // Nggak nyentuh state replyTo/composer — kirim teks dgn reply_to_id target.
  async function sendReplyTo(target: BubbleMsg, text: string) {
    const content = text.trim();
    if (!content) return;
    const r = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ receiver_id: userId, content, reply_to_id: target.id }),
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Gagal");
    setMessages((prev) =>
      prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
    );
    roomBroadcast("new");
    inboxPing();
  }

  async function saveEdit(newText: string) {
    if (!editing) return;
    const r = await fetch(`/api/dm/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "edit", content: newText }),
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Gagal");
    await load();
    setEditing(null);
    roomBroadcast("edited");
    inboxPing();
  }

  // Dialog hapus ala WA: "Hapus untuk semua orang" / "Hapus untuk saya".
  const [delTargets, setDelTargets] = useState<BubbleMsg[] | null>(null);

  // "Hapus untuk saya" — sembunyikan pesan HANYA dari tampilan user ini (pesan asli utuh,
  // lawan bicara & POS tetap lihat). Per-user → tidak perlu broadcast ke room.
  async function doHide(msgs: BubbleMsg[]) {
    setSelected({});
    setSelectMode(false);
    const ids = msgs.filter((m) => !m.id.startsWith("optimistic-")).map((m) => m.id);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    setMessages((prev) => prev.filter((m) => !idSet.has(m.id)));
    try {
      const r = await fetch("/api/hidden", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_type: "dm", message_ids: ids }),
      });
      const d = await r.json().catch(() => null);
      if (!d?.success) throw new Error(d?.message || "Gagal menghapus pesan");
    } catch (e: any) {
      alert(e?.message || "Gagal menghapus pesan");
    }
    await load();
    // Sidebar sendiri ikut refresh (preview pesan terakhir bisa berubah).
    if (me) broadcastTopic(userTopic(me), "inbox", { by: me });
  }

  async function doDelete(ids: string[]) {
    if (ids.length === 0) return;
    for (const id of ids) {
      await fetch(`/api/dm/${id}`, { method: "DELETE" });
    }
    await load();
    setSelected({});
    setSelectMode(false);
    roomBroadcast("deleted");
    inboxPing();
  }

  async function doPinToggle(m: BubbleMsg) {
    const action = m.pinned_at ? "unpin" : "pin";
    await fetch(`/api/dm/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await load();
    roomBroadcast("pinned");
  }

  // BARU: toggle reaction emoji ala WA Web (mirror pattern GroupRoom.doReact).
  // - Sama user + sama emoji = toggle off (hapus reaksi).
  // - Sama user + beda emoji = ganti ke emoji baru (unique constraint di DB).
  // - Dipanggil dari 2 entry point:
  //     1. ContextMenu reaction row → klik emoji di popup menu
  //     2. Chip reaction di bubble → klik chip buat remove/toggle
  async function doReact(messageId: string, emoji: string) {
    const r = await fetch(`/api/dm/${messageId}/reactions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emoji }),
    });
    const d = await r.json();
    if (!d.success) {
      console.warn("Gagal react:", d.message);
      return;
    }
    await load();
    // Broadcast ke sisi lawan → chip reaction + count mereka sync realtime.
    roomBroadcast("reaction");
    // Kasih tau sidebar biar preview "You reacted X to: ..." muncul (per [[solit-chat-reactions]] Phase 3B).
    inboxPing();
  }

  // Bersihkan Obrolan (poin 11) — sembunyikan semua pesan lama di sisi user ini saja.
  async function doClearChat() {
    if (
      !confirm(
        "Bersihkan semua pesan di obrolan ini? Hanya hilang di perangkat kamu — lawan chat tetap punya salinannya."
      )
    ) {
      return;
    }
    const r = await fetch("/api/conversations/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peer_type: "dm", peer_id: userId }),
    });
    const d = await r.json();
    if (d.success) {
      setMessages([]);
      await load();
    }
  }

  function doCopy(m: BubbleMsg) {
    const text = m.content || m.attachment_name || "";
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
  }

  // Salin banyak pesan sekaligus (poin 12) — gabung per baris, urut waktu kirim.
  function doCopyMany(msgs: BubbleMsg[]) {
    const text = msgs
      .filter((m) => !m.is_deleted)
      .slice()
      .sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      )
      .map((m) => (m.content || m.attachment_name || "").trim())
      .filter(Boolean)
      .join("\n");
    if (!text) return;
    navigator.clipboard?.writeText(text).catch(() => {});
  }

  function openForward(msgs: BubbleMsg[]) {
    const payloads = msgs
      .filter((m) => !m.is_deleted)
      .map((m) => ({
        content: m.content,
        attachment_url: m.attachment_url,
        attachment_type: m.attachment_type,
        attachment_name: m.attachment_name,
        attachment_size: m.attachment_size,
        attachment_duration: m.attachment_duration ?? null,
        poll_id: m.poll_id ?? null,
      }));
    setForwardPayload(payloads);
  }


  // ⭐ Beri / hapus bintang (per-user). Optimistic update, rollback kalau gagal.
  async function doStar(msgs: BubbleMsg[], starred: boolean) {
    const ids = msgs.filter((m) => !m.is_deleted && !m.id.startsWith("optimistic-")).map((m) => m.id);
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const before = new Map(messages.filter((m) => idSet.has(m.id)).map((m) => [m.id, !!m.starred]));
    setMessages((prev) => prev.map((m) => (idSet.has(m.id) ? { ...m, starred } : m)));
    try {
      const r = await fetch("/api/starred", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message_type: "dm", message_ids: ids, starred }),
      });
      const d = await r.json().catch(() => null);
      if (!d?.success) throw new Error(d?.message || "Gagal menyimpan bintang");
    } catch (e: any) {
      setMessages((prev) => prev.map((m) => (before.has(m.id) ? { ...m, starred: before.get(m.id) } : m)));
      alert(e?.message || "Gagal menyimpan bintang");
    }
  }

  function onMenuPick(action: MenuAction, msg: BubbleMsg) {
    if (action === "reply") {
      setReplyTo(msg);
      setEditing(null);
      composerRef.current?.focus();
    } else if (action === "copy") {
      doCopy(msg);
    } else if (action === "forward") {
      openForward([msg]);
    } else if (action === "pin" || action === "unpin") {
      doPinToggle(msg);
    } else if (action === "edit") {
      setEditing(msg);
      setReplyTo(null);
    } else if (action === "star" || action === "unstar") {
      void doStar([msg], action === "star");
    } else if (action === "select") {
      setSelectMode(true);
      setSelected({ [msg.id]: true });
    } else if (action === "info") {
      setInfoMsg(msg);
    } else if (action === "delete") {
      setDelTargets([msg]);
    }
  }

  function headerMenuItems(): HeaderMenuItem[] {
    // BATCH 3 #3: menu DM = Lihat Kontak, Cari, Tema Obrolan, Bersihkan Obrolan.
    // Pilih Pesan DIHAPUS (long-press pesan tetap bisa select). Bersihkan NON-danger.
    return [
      {
        key: "contact",
        label: "Lihat Kontak",
        onClick: () => {
          if (other) setShowProfile(true);
        },
      },
      {
        key: "search",
        label: "Cari",
        onClick: () => setSearchOpen(true),
      },
      // Self-chat (Pesan Anda) nggak perlu dibisukan.
      ...(isSelf
        ? []
        : [
            {
              key: "mute",
              label: muted ? "Bunyikan notifikasi" : "Bisukan notifikasi",
              onClick: () => {
                if (muted) void unmute();
                else setShowMute(true);
              },
            },
          ]),
      {
        key: "refresh",
        label: "Refresh",
        onClick: () => { void load(); },
      },
      {
        key: "theme",
        label: "Tema Obrolan",
        onClick: () => setShowThemePicker(true),
      },
      {
        key: "clear",
        label: "Bersihkan Obrolan",
        onClick: doClearChat,
      },
      // DESKTOP: shortcut cepat tutup chat (mobile pake back arrow di kiri)
      {
        key: "close",
        label: "Tutup Chat",
        onClick: () => router.push("/"),
      },
    ];
  }

  function menuItemsFor(msg: BubbleMsg): MenuItem[] {
    const mine = msg.sender_id === me;
    const items: MenuItem[] = [{ key: "reply", label: "Balas" }];
    // Salin cuma untuk pesan ada teks — voice note & foto tidak bisa disalin (poin 5).
    if (canCopyMsg(msg)) items.push({ key: "copy", label: "Salin" });
    items.push({ key: "forward", label: "Teruskan" });
    items.push(
      msg.pinned_at
        ? { key: "unpin", label: "Lepas Pin" }
        : { key: "pin", label: "Pin" }
    );
    // Info Pesan: hanya pesan milik sendiri & bukan chat ke diri sendiri.
    if (mine && !msg.is_deleted && !isSelf) {
      items.push({ key: "info", label: "Info" });
    }
    if (mine && !msg.is_deleted && !msg.attachment_url && !msg.poll_id && canStillEdit(msg.created_at)) {
      items.push({ key: "edit", label: "Edit" });
    }
    if (!msg.is_deleted) {
      items.push(msg.starred ? { key: "unstar", label: "Hapus bintang" } : { key: "star", label: "Beri bintang" });
    }
    items.push({ key: "select", label: "Pilih" });
    // Selalu ada: "Hapus untuk saya" boleh untuk pesan siapa pun (termasuk "Pesan dihapus").
    // Opsi "untuk semua orang" ditentukan di DeleteMessageDialog (cuma pesan sendiri).
    items.push({ key: "delete", label: "Hapus", danger: true });
    return items;
  }

  function onPollUpdate(poll: Poll, msgId: string) {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, poll } : m))
    );
    roomBroadcast("voted");
  }

  function jumpTo(id: string) {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("ring-2", "ring-[color:var(--brand-600)]");
    setTimeout(() => el.classList.remove("ring-2", "ring-[color:var(--brand-600)]"), 1200);
  }

  // Loncat ke pesan pertama pada/sesudah tanggal yang dipilih (poin 16).
  function jumpToDate(ymd: string) {
    if (!ymd) return;
    const toKey = (iso: string) => {
      const d = new Date(iso);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
    };
    const target =
      messages.find((m) => toKey(m.created_at) >= ymd) ??
      messages[messages.length - 1];
    if (target) {
      setSearchOpen(false);
      jumpTo(target.id);
    }
  }

  const selectedIds = Object.keys(selected).filter((k) => selected[k]);
  const selectedMsgs = selectedIds
    .map((id) => messageMap.get(id))
    .filter(Boolean) as BubbleMsg[];

  const groupedMsgs = useMemo(() => {
    const out: Array<{ key: string; dateIso: string; items: BubbleMsg[] }> = [];
    for (const m of messages) {
      const key = dayKey(m.created_at);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(m);
      else out.push({ key, dateIso: m.created_at, items: [m] });
    }
    return out;
  }, [messages]);

  function scrollToBottom() {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }
  function handleScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    // Scroll = tutup bar reaksi / menu tekan-lama (ala WA, biar nggak nyangkut).
    if (ctxMenu) setCtxMenu(null);
    if (wallMenu) setWallMenu(null);
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(dist < 120);
    incoming.setAtBottomFlag(dist < 120); // sampai bawah → badge pesan baru reset
    if (el.scrollTop < 80) loadOlder();
  }

  function selectSinglePin(msg: BubbleMsg): "pin" | "unpin" | null {
    return msg.pinned_at ? "unpin" : "pin";
  }

  function handleSelectAction(action: SelectAction) {
    if (selectedMsgs.length === 0) return;
    if (action === "reply" && selectedMsgs.length === 1) {
      setReplyTo(selectedMsgs[0]);
      setSelectMode(false);
      setSelected({});
    } else if (action === "copy") {
      doCopyMany(selectedMsgs);
      setSelectMode(false);
      setSelected({});
    } else if (action === "forward") {
      openForward(selectedMsgs);
    } else if ((action === "pin" || action === "unpin") && selectedMsgs.length === 1) {
      doPinToggle(selectedMsgs[0]);
      setSelectMode(false);
      setSelected({});
    } else if (action === "edit" && selectedMsgs.length === 1) {
      setEditing(selectedMsgs[0]);
      setReplyTo(null);
      setSelectMode(false);
      setSelected({});
    } else if (action === "star" || action === "unstar") {
      void doStar(selectedMsgs, action === "star");
      setSelectMode(false);
      setSelected({});
    } else if (action === "delete") {
      setDelTargets(selectedMsgs);
    }
  }

  const singleSel = selectedMsgs.length === 1 ? selectedMsgs[0] : null;

  const mobileSelectMode = isTouch && selectMode && selectedMsgs.length > 0;

  return (
    <div
      className="relative flex flex-col h-full bg-[color:var(--surface-app)]"
      onDrop={onDropFiles}
      onDragOver={onDragOverFiles}
      onDragLeave={onDragLeaveFiles}
    >
      {dragOver && (
        <div className="absolute inset-0 z-30 bg-[color:var(--brand-600)]/10 border-2 border-dashed border-[color:var(--brand-600)] flex items-center justify-center pointer-events-none">
          <div className="bg-white px-4 py-2 rounded-full shadow text-sm font-medium text-[color:var(--brand-700)]">
            Lepaskan file untuk dikirim
          </div>
        </div>
      )}
      {/* Header — di HP pas select mode: ganti jadi action bar */}
      {mobileSelectMode ? (
        <MobileSelectBar
          count={selectedMsgs.length}
          canReply={selectedMsgs.length === 1}
          canCopy={selectedMsgs.length > 0 && selectedMsgs.every(canCopyMsg)}
          canEdit={
            !!singleSel &&
            singleSel.sender_id === me &&
            !singleSel.is_deleted &&
            !singleSel.attachment_url &&
            !singleSel.poll_id &&
            canStillEdit(singleSel.created_at)
          }
          canDelete={selectedMsgs.length > 0}
          pinLabel={singleSel ? selectSinglePin(singleSel) : null}
          starLabel={
            selectedMsgs.length === 0 || selectedMsgs.some((m) => m.is_deleted)
              ? null
              : selectedMsgs.every((m) => m.starred)
                ? "unstar"
                : "star"
          }
          onAction={handleSelectAction}
          onCancel={() => {
            setSelectMode(false);
            setSelected({});
          }}
        />
      ) : searchOpen ? (
        // REVISI BATCH 2: search di dalam chat MENGGANTIKAN header chat
        // (ala WhatsApp). Pas ditutup lewat panah back → header chat balik.
        <InRoomSearch
          value={searchQ}
          total={searchHits.length}
          index={searchHits.length === 0 ? 0 : Math.min(searchIdx, searchHits.length - 1)}
          onPickDate={jumpToDate}
          onChange={(v) => {
            setSearchQ(v);
            setSearchIdx(0);
          }}
          onPrev={() =>
            setSearchIdx((i) =>
              searchHits.length === 0 ? 0 : (i - 1 + searchHits.length) % searchHits.length
            )
          }
          onNext={() =>
            setSearchIdx((i) => (searchHits.length === 0 ? 0 : (i + 1) % searchHits.length))
          }
          onClose={() => {
            setSearchOpen(false);
            setSearchQ("");
          }}
        />
      ) : (
        <div className="bg-white text-slate-900 px-3 py-2 flex items-center gap-3 shrink-0 border-b border-[color:var(--border-default)]">
          <Link
            href="/"
            className="md:hidden w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center"
            title="Kembali"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Link>
          {/* BATCH 3 #2: Avatar foto profil tap → POPUP (foto zoom + 2 ikon).
              Nama/info area tap → buka profil penuh (perilaku lama). */}
          <div className="flex items-center gap-3 flex-1 min-w-0">
            {other ? (
              <button
                type="button"
                onClick={(e) => {
                  setAvatarOrigin(originFrom(e.currentTarget));
                  setShowAvatarPopup(true);
                }}
                className="shrink-0 rounded-full hover:opacity-90 active:scale-95 transition"
                aria-label="Lihat foto profil"
                title="Lihat foto profil"
              >
                <Avatar
                  id={other.id}
                  name={other.name}
                  photoUrl={other.profile_photo_url ?? null}
                  size={40}
                  // BATCH 4a: titik hijau pas lawan online.
                                onlineDot={isSelf ? false : otherOnline}
                />
              </button>
            ) : (
              <div className="w-10 h-10 rounded-full bg-slate-100 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => other && setShowProfile(true)}
              className="flex-1 min-w-0 text-left hover:opacity-90"
            >
                         <div className="text-[15px] font-semibold text-slate-900 truncate">
                {other?.name ?? "..."}
                {isSelf && <span className="text-slate-500 font-normal"> (Anda)</span>}
              </div>
              {isSelf ? (
                <div className="text-[12px] text-slate-500 truncate">Catatan pribadi</div>
              ) : (
                /* BATCH 4a: subtitle presence pakai data asli. */
                otherTyping ? (
                  <div className="text-[12px] text-emerald-600 font-medium truncate">sedang mengetik…</div>
                ) : (
                  <PresenceLine isOnline={otherOnline} lastSeenAt={otherLastSeen} />
                )
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Cari"
            aria-label="Cari"
            className="hidden md:flex w-9 h-9 rounded-full hover:bg-slate-100 items-center justify-center text-slate-500 hover:text-slate-900 transition"
          >
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </button>
          <HeaderMenu items={headerMenuItems()} />
        </div>
      )}

      <PinnedBanner
        pinned={pinned}
        onJump={jumpTo}
        onUnpin={(id) => {
          const m = messageMap.get(id);
          if (m) doPinToggle(m);
        }}
        // BARU: supplier nama sender buat banner (ala WA Web).
        // DM cuma 2 pihak: pesan gw → "Anda" (handled by myId); pesan lawan → nama other.
        // Self-chat (me === userId): isMine selalu true → label "Anda" (konsisten "Catatan Pribadi").
        myId={me}
        getSenderName={(sid) => {
          if (sid === me) return null; // pesan sendiri → biar banner render "Anda" dari myId handler
          if (sid === other?.id) return other?.name ?? null;
          return null;
        }}
      />

      {/* Select toolbar — desktop only (di HP sudah digantikan MobileSelectBar) */}
      {selectMode && !mobileSelectMode && (
        <div className="bg-[color:var(--brand-50)] border-b border-[color:var(--brand-100)] px-3 py-1.5 flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectMode(false);
              setSelected({});
            }}
            className="text-sm text-slate-600 hover:underline"
          >
            Batal
          </button>
          <div className="text-xs text-slate-600 flex-1">
            {selectedIds.length} dipilih
          </div>
          <button
            type="button"
            disabled={selectedMsgs.length === 0 || !selectedMsgs.every(canCopyMsg)}
            onClick={() =>
              doCopyMany(selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[])
            }
            className="text-sm text-[color:var(--brand-700)] disabled:opacity-40 font-medium"
          >
            Salin
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() =>
              openForward(selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[])
            }
            className="text-sm text-[color:var(--brand-700)] disabled:opacity-40 font-medium"
          >
            Teruskan
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() =>
              setDelTargets(selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[])
            }
            className="text-sm text-red-600 disabled:opacity-40 font-medium"
          >
            Hapus
          </button>
        </div>
      )}

      {/* Messages — BATCH 3 #4: wallpaper dari preset tema. */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onContextMenu={(e) => {
          // Cuma trigger kalo klik di area kosong wallpaper (bukan di bubble pesan).
          // Bubble punya onContextMenu sendiri → biarin itu yang handle.
          if ((e.target as HTMLElement).closest('[id^="msg-"]')) return;
          e.preventDefault();
          setWallMenu({ x: e.clientX, y: e.clientY });
        }}
        className="chat-wallpaper relative flex-1 overflow-y-auto overscroll-y-none px-4 py-3"
        style={wpStyle}
      >
        <div ref={stretchRef}>
        {loading && <MessageListSkeleton rows={6} />}
        {!loading && messages.length === 0 && (
          <EmptyState
            icon={
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
              </svg>
            }
            title="Belum ada pesan"
            subtitle={`Mulai percakapan dengan ${other?.name ?? "user ini"}.`}
            className="mt-6"
          />
        )}
        {hasMore && !loading && (
          <div className="flex justify-center py-2">
            <button
              type="button"
              onClick={loadOlder}
              disabled={loadingMore}
              className="text-[12.5px] font-medium text-[color:var(--brand-700)] bg-white ring-1 ring-[color:var(--border-default)] rounded-full px-3 py-1 hover:bg-slate-50 disabled:opacity-50 transition"
            >
              {loadingMore ? "Memuat…" : "Muat pesan lebih lama"}
            </button>
          </div>
        )}
        {groupedMsgs.map((g) => (
          <section key={g.key} className="pb-1">
            <div className="sticky top-0 z-10 flex justify-center pointer-events-none py-1.5">
              <div className="bg-white text-[11px] font-medium text-slate-600 px-2.5 py-1 rounded-full shadow-[var(--sh-xs)] ring-1 ring-[color:var(--border-default)]">
                {formatDateSeparator(g.dateIso)}
              </div>
            </div>
            {g.items.map((m, i) => {
              const prev = i > 0 ? g.items[i - 1] : null;
              const samePrevSender = !!(prev && prev.sender_id === m.sender_id);
              const replyToMsg = m.reply_to_id ? messageMap.get(m.reply_to_id) ?? null : null;
              return (
                <MessageBubble
                  key={m.id}
                  msg={m}
                  mine={m.sender_id === me}
                  conv="dm"
                  consecutive={samePrevSender}
                  replyTo={replyToMsg}
                  selectMode={selectMode}
                  selected={!!selected[m.id]}
                  highlight={searchOpen && searchHits[searchIdx] === m.id}
                  searchQuery={searchOpen ? searchQ : ""}
                  isActiveHit={searchOpen && searchHits[searchIdx] === m.id}
                  isTouch={isTouch}
                  onToggleSelect={() =>
                    setSelected((p) => ({ ...p, [m.id]: !p[m.id] }))
                  }
                  onOpenMenu={(x, y, anchor) => setCtxMenu({ x, y, msg: m, anchor })}
                  menuOpen={!!ctxMenu?.anchor && ctxMenu.msg.id === m.id}
                  onLongPressSelect={() => {
                    setSelectMode(true);
                    setSelected((p) => ({ ...p, [m.id]: true }));
                  }}
                  onSwipeReply={() => {
                    if (m.is_deleted) return;
                    setReplyTo(m);
                    setEditing(null);
                  }}
                  onJumpReply={jumpTo}
                  onForward={() => openForward([m])}
                  onSendReply={(text) => sendReplyTo(m, text)}
                  onPollUpdate={(p) => onPollUpdate(p, m.id)}
                  // BARU: wire chip reaction di bubble — klik chip = toggle react
                  // (hapus/tambah/ganti emoji) ala WA Web.
                  onReactMessage={doReact}
                />
              );
            })}
          </section>
        ))}
        <div ref={bottomRef} />
        </div>
      </div>

      {/* FAB scroll-to-bottom */}
      {(!atBottom || hasNewer) && (
        <button
          type="button"
          onClick={() => {
            // Mode loncat (hasil pencarian) → balik ke pesan terbaru = muat ulang normal.
            if (jump) clearJump();
            incoming.resetNew();
            scrollToBottom();
          }}
          className="absolute right-4 bottom-20 z-10 w-11 h-11 rounded-full bg-white shadow-[var(--sh-md)] ring-1 ring-[color:var(--border-default)] flex items-center justify-center text-[color:var(--brand-600)] hover:bg-slate-50 transition-transform hover:-translate-y-0.5 animate-fade-in"
          title="Ke pesan terbaru"
          aria-label={!atBottom && incoming.newCount > 0 ? `Ke pesan terbaru (${incoming.newCount} pesan baru)` : "Ke pesan terbaru"}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
          <NewMsgBadge count={atBottom ? 0 : incoming.newCount} />
        </button>
      )}

      <Composer
        ref={composerRef}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        editing={editing}
        onCancelEdit={() => setEditing(null)}
        onSaveEdit={saveEdit}
        onSend={send}
        onTyping={notifyTyping}
        draftKey={`draft:dm:${userId}`}
      />

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={menuItemsFor(ctxMenu.msg)}
          onPick={(a) => onMenuPick(a, ctxMenu.msg)}
          onClose={() => setCtxMenu(null)}
          anchor={ctxMenu.anchor}
          align={ctxMenu.msg.sender_id === me ? "end" : "start"}
          // BARU ⭐ CORE FIX: wire reaction row ala WA Web (👍❤️😂😮😳🙏 +).
          // ContextMenu akan conditionally render reaction row di atas menu items
          // KALAU prop onReact di-pass (kalau undefined, row di-hide — itu kenapa DM
          // sebelumnya nggak punya baris emoji padahal grup punya).
          // Klik emoji → langsung react + auto-close menu (konsisten sama WA).
          onReact={(emoji) => {
            doReact(ctxMenu.msg.id, emoji);
            setCtxMenu(null);
          }}
          // BARU: klik tombol "+" di reaction row → buka full emoji picker di posisi
          // yang sama dengan context menu (smooth, ga pindah). ContextMenu sendiri
          // akan auto-call onClose() setelah onOpenMoreEmoji, jadi di sini cukup
          // setState emojiPicker — close context menu di-handle library internal.
          onOpenMoreEmoji={() => {
            setEmojiPicker({
              msgId: ctxMenu.msg.id,
              x: ctxMenu.x,
              y: ctxMenu.y,
            });
          }}
        />
      )}

      {/* Menu context dari right-click wallpaper chat (ala WA Web) */}
      {wallMenu && (
        <>
          <div className="fixed inset-0 z-[60]" onClick={() => setWallMenu(null)} />
          <div
            className="fixed z-[61] bg-white rounded-xl shadow-[var(--sh-md)] ring-1 ring-black/10 overflow-hidden min-w-[200px] py-1 animate-fade-in-up"
            style={{ top: wallMenu.y, left: wallMenu.x }}
          >
            <button
              type="button"
              onClick={() => {
                setWallMenu(null);
                setSelectMode(true);
              }}
              className="w-full text-left px-4 py-2.5 text-[14px] hover:bg-slate-50 flex items-center gap-3 text-slate-700"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <polyline points="9 12 11 14 15 10" />
              </svg>
              Pilih Pesan
            </button>
            <button
              type="button"
              onClick={() => {
                setWallMenu(null);
                router.push("/");
              }}
              className="w-full text-left px-4 py-2.5 text-[14px] hover:bg-slate-50 flex items-center gap-3 text-slate-700"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              Tutup Chat
            </button>
          </div>
        </>
      )}

      {forwardPayload && (
        <ForwardModal
          payloads={forwardPayload}
          onClose={() => setForwardPayload(null)}
          onDone={() => {
            setForwardPayload(null);
            setSelectMode(false);
            setSelected({});
          }}
        />
      )}

      {/* BARU: Full emoji picker ala WA Web — muncul saat user klik "+" di
          reaction row context menu. Pilih emoji apapun = langsung toggle react
          + picker auto-tutup (handled di dalam EmojiPickerModal.handleEmojiClick). */}
      {emojiPicker && (
        <EmojiPickerModal
          x={emojiPicker.x}
          y={emojiPicker.y}
          onPick={(emoji) => {
            doReact(emojiPicker.msgId, emoji);
          }}
          onClose={() => setEmojiPicker(null)}
        />
      )}

      {infoMsg && <MessageInfoPanel message={infoMsg} onClose={() => setInfoMsg(null)} />}
      {showMute && <MuteModal onPick={mute} onClose={() => setShowMute(false)} />}
      {delTargets && delTargets.length > 0 && (
        <DeleteMessageDialog
          count={delTargets.length}
          canEveryone={delTargets.every(
            (m) => !m.is_deleted && !m.id.startsWith("optimistic-") && m.sender_id === me
          )}
          onEveryone={() => doDelete(delTargets.map((m) => m.id))}
          onMe={() => doHide(delTargets)}
          onClose={() => setDelTargets(null)}
        />
      )}

      {showProfile && other && (
        <UserProfilePanel
          userId={userId}
          name={other.name}
          role={other.role}
          photoUrl={other.profile_photo_url ?? null}
          onClose={() => setShowProfile(false)}
        />
      )}
      {showThemePicker && (
        <ChatThemePicker scope={themeScope} onClose={() => setShowThemePicker(false)} />
      )}
      {showAvatarPopup && other && (
        <AvatarPopup
          origin={avatarOrigin}
          user={{
            id: other.id,
            name: other.name,
            role: other.role,
            profile_photo_url: other.profile_photo_url ?? null,
          }}
          onClose={() => setShowAvatarPopup(false)}
          // Tap "Chat" di popup = sudah di DM-nya → tutup aja.
          onChat={() => { /* already in this DM */ }}
          onInfo={() => setShowProfile(true)}
        />
      )}
    </div>
  );
}