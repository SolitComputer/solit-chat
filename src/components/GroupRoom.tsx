"use client";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Avatar from "@/components/Avatar";
import Composer, { ComposerHandle, OutgoingAttachment, OutgoingAlbumItem } from "@/components/Composer";
import MessageBubble from "@/components/MessageBubble";
import ContextMenu, { MenuAction, MenuAnchor, MenuItem } from "@/components/ContextMenu";
import ForwardModal from "@/components/ForwardModal";
import EmojiPickerModal from "@/components/EmojiPickerModal";
import PinnedBanner from "@/components/PinnedBanner";
import HeaderMenu, { HeaderMenuItem } from "@/components/HeaderMenu";
import InRoomSearch from "@/components/InRoomSearch";
import MobileSelectBar, { SelectAction } from "@/components/MobileSelectBar";
import GroupInfoPanel, { GroupDetail, GroupMember } from "@/components/GroupInfoPanel";
import UserProfilePanel from "@/components/UserProfilePanel";
import AvatarPopup from "@/components/AvatarPopup";
import MessageInfoPanel from "@/components/MessageInfoPanel";
import ChatThemePicker from "@/components/ChatThemePicker";
import { getThemeId, getPreset, presetToStyle } from "@/lib/chatTheme";
import { MessageListSkeleton } from "@/components/Skeleton";
import EmptyState from "@/components/EmptyState";
import { groupTopic, userTopic } from "@/lib/topics";
import { acquireTopic, broadcastTopic } from "@/lib/realtimeManager";
import { useTypingIndicator, typingLabel } from "@/lib/useTyping";
import { useJumpTarget } from "@/lib/useJumpTarget";
import { useConvMute } from "@/lib/useConvMute";
import MuteModal from "@/components/MuteModal";
import DeleteMessageDialog from "@/components/DeleteMessageDialog";
import { getCachedMessages, setCachedMessages } from "@/lib/msgCache";
import { formatDateSeparator } from "@/lib/format";
import { canStillEdit } from "@/lib/editWindow";
import { isAdmin as isAdminHelper } from "@/lib/isAdmin";
import { useIsTouch } from "@/lib/useIsTouch";
import { useOverscrollStretch } from "@/lib/useOverscrollStretch";
import { useClearChatNotification, useRefetchOnChatPush } from "@/lib/nativeNotif";
import { findIncoming, useIncomingMessages } from "@/lib/useIncomingMessages";
import NewMsgBadge from "@/components/NewMsgBadge";
import { canCopyMsg } from "@/lib/chatTypes";
import type { BubbleMsg } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";
import type { AuthUser } from "@/lib/auth";

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Cache antar-buka grup (biar gak skeleton tiap masuk) — level modul.
// pesan grup sekarang di localStorage (@/lib/msgCache) → tahan walau app ditutup
const grpDetailCache = new Map<string, { group: GroupDetail; members: GroupMember[]; memberCount: number }>();
let meUserCache: AuthUser | null = null;

export default function GroupRoom({ groupId }: { groupId: string }) {
  const router = useRouter();
  const isTouch = useIsTouch();
   const [meUser, setMeUser] = useState<AuthUser | null>(meUserCache);
  const [group, setGroup] = useState<GroupDetail | null>(() => grpDetailCache.get(groupId)?.group ?? null);
  const [members, setMembers] = useState<GroupMember[]>(() => grpDetailCache.get(groupId)?.members ?? []);
  const [memberCount, setMemberCount] = useState(() => grpDetailCache.get(groupId)?.memberCount ?? 0);
   const [messages, setMessages] = useState<BubbleMsg[]>(() => getCachedMessages<BubbleMsg>(`group:${groupId}`) ?? []);
  const [loading, setLoading] = useState(() => getCachedMessages<BubbleMsg>(`group:${groupId}`) === null);
  const [showInfo, setShowInfo] = useState(false);
  const [infoInitialMode, setInfoInitialMode] = useState<"view" | "add">("view");
  const [notMember, setNotMember] = useState(false);
  // Pesan sistem grup ("X mengubah foto grup ini") — dari API messages (field events).
  const [groupEvents, setGroupEvents] = useState<GroupEventItem[]>([]);
  // Popup foto profil grup (tap avatar di header).
  const [showAvatarPopup, setShowAvatarPopup] = useState(false);

  // Dari Sidebar popup foto grup → /group/<id>?openInfo=1 → buka Info Grup.
  const searchParams = useSearchParams();
  useEffect(() => {
    if (searchParams?.get("openInfo") === "1" && group) {
      setInfoInitialMode("view");
      setShowInfo(true);
    }
  }, [searchParams, group]);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchIdx, setSearchIdx] = useState(0);

  const [replyTo, setReplyTo] = useState<BubbleMsg | null>(null);
  const [editing, setEditing] = useState<BubbleMsg | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; msg: BubbleMsg; anchor?: MenuAnchor } | null>(null);
  // DESKTOP: menu dari right-click / 2-finger tap di area wallpaper chat
  const [wallMenu, setWallMenu] = useState<{ x: number; y: number } | null>(null);
  const [forwardPayload, setForwardPayload] = useState<any[] | null>(null);
  const [infoMsg, setInfoMsg] = useState<BubbleMsg | null>(null);
  // Full emoji picker (klik "+" di baris reaksi context menu) — sama seperti DmRoom.
  const [emojiPicker, setEmojiPicker] = useState<{ msgId: string; x: number; y: number } | null>(null);

  const [atBottom, setAtBottom] = useState(true);
  const [dragOver, setDragOver] = useState(false);

  // BATCH 3 #4: tema obrolan grup.
  const [showThemePicker, setShowThemePicker] = useState(false);
  const themeScope = `group:${groupId}`;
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

  // BATCH 2.3: back button Android — tutup overlay yang lagi kebuka
  // sebelum navigasi balik ke daftar.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (showThemePicker) { setShowThemePicker(false); ev.detail.handled.v = true; return; }
      if (emojiPicker) { setEmojiPicker(null); ev.detail.handled.v = true; return; }
      if (forwardPayload) { setForwardPayload(null); ev.detail.handled.v = true; return; }
      if (infoMsg) { setInfoMsg(null); ev.detail.handled.v = true; return; }
      if (ctxMenu) { setCtxMenu(null); ev.detail.handled.v = true; return; }
      if (showInfo) { setShowInfo(false); ev.detail.handled.v = true; return; }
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
    // DESKTOP: Escape = tutup chat kalo nggak ada overlay / search aktif
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (emojiPicker || showThemePicker || forwardPayload || infoMsg || ctxMenu || showInfo || searchOpen || selectMode || replyTo || editing || showAvatarPopup) return;
      router.push("/");
    }
    window.addEventListener("app:back", onBack);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("app:back", onBack);
      window.removeEventListener("keydown", onKey);
    };
  }, [emojiPicker, forwardPayload, infoMsg, ctxMenu, showInfo, searchOpen, selectMode, replyTo, editing, showThemePicker, showAvatarPopup, router]);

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

  const [profileUser, setProfileUser] = useState<{
    id: string;
    name: string;
    role: string;
    photoUrl: string | null;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  // Efek mentok (overscroll) saat daftar pesan ditarik lewat batas atas.
  const stretchRef = useRef<HTMLDivElement>(null);
  // Scroller baru ada setelah lolos cek anggota → pasang ulang kalau status berubah.
  useOverscrollStretch(scrollerRef, stretchRef, !notMember);
  const composerRef = useRef<ComposerHandle>(null);

  const me = meUser?.id ?? null;
  // Indikator "sedang mengetik…" anggota grup (sinyal realtime, tanpa DB).
  const { typers, notifyTyping } = useTypingIndicator(me ? groupTopic(groupId) : null, me, meUser?.name);
  const typingText = typingLabel(typers);
  // Bisukan notifikasi grup ini (per-user). @mention tetap dikabari.
  const { muted, mutedUntil, mute, unmute } = useConvMute("group", groupId, me);
  const [showMute, setShowMute] = useState(false);

  const loadDetail = useCallback(async () => {
    const r = await fetch(`/api/groups/${groupId}`);
    const d = await r.json();
    if (d.success) {
      setGroup(d.group);
      setMembers(d.members);
      setNotMember(false);
      grpDetailCache.set(groupId, {
        group: d.group,
        members: d.members,
        memberCount: grpDetailCache.get(groupId)?.memberCount ?? 0,
      });
    } else if (r.status === 403 || r.status === 404) {
      setNotMember(true);
    }
  }, [groupId]);

  // Pencarian global: buka grup di posisi pesan tertentu (mode "since").
  const { jump, clearJump } = useJumpTarget();
  const [hasNewer, setHasNewer] = useState(false);
  const [jumpReady, setJumpReady] = useState<string | null>(null);

  // Pesan masuk saat grup terbuka → suara kecil + badge tombol scroll-ke-bawah.
  // Cuma refetch karena sinyal "pesan baru" (loadMessages({ incoming: true })) setelah load awal.
  const incoming = useIncomingMessages(mutedUntil); // dibisukan → tanpa suara, badge tetap
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const initialDoneRef = useRef(false);
  const meIdRef = useRef<string | null>(me);
  meIdRef.current = me;
  useEffect(() => {
    initialDoneRef.current = false;
  }, [groupId]);

  const loadMessages = useCallback(async (opts?: { incoming?: boolean }) => {
    const url = jump
      ? `/api/groups/${groupId}/messages?since=${encodeURIComponent(jump.at)}`
      : `/api/groups/${groupId}/messages`;
    const r = await fetch(url);
    const d = await r.json();
    if (d.success) {
      if (opts?.incoming && initialDoneRef.current) {
        incoming.announce(findIncoming(messagesRef.current, d.messages as BubbleMsg[], meIdRef.current));
      }
      initialDoneRef.current = true;
      setMessages(d.messages);
      setGroupEvents(Array.isArray(d.events) ? d.events : []);
      setMemberCount(d.member_count ?? 0);
      setHasNewer(!!d.has_newer);
      if (jump) setJumpReady(jump.id);
      // Mode loncat = potongan riwayat → jangan timpa cache "pesan terbaru".
      if (!jump) setCachedMessages(`group:${groupId}`, d.messages);
      const _gd = grpDetailCache.get(groupId);
      if (_gd) _gd.memberCount = d.member_count ?? 0;
    } else if (r.status === 403 || r.status === 404) {
      setNotMember(true);
    }
  }, [groupId, jump, incoming.announce]);

  // Notif APK: grup ini dibuka → notifnya hilang; push untuk grup ini saat app
  // di depan → refetch (balasan dari notif HP lain tetap langsung kelihatan).
  useClearChatNotification("group", notMember ? null : groupId);
  useRefetchOnChatPush(notMember ? null : `/group/${groupId}`, () => { void loadMessages({ incoming: true }); });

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


  // me & members disimpan di ref supaya markRead STABIL (nggak berubah tiap
  // members di-refetch). Dulu markRead depend `members` → tiap loadDetail bikin
  // array members baru → markRead berubah → useEffect loading re-run → fetchh
  // lagi → loop "Memuat pesan..." tanpa henti.
  const meRef = useRef<string | null>(null);
  const membersRef = useRef<GroupMember[]>([]);
  useEffect(() => {
    meRef.current = me;
  }, [me]);
  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  const markRead = useCallback(async () => {
    const currentMe = meRef.current;
    const currentMembers = membersRef.current;
    await fetch(`/api/groups/${groupId}/read`, { method: "POST" });
    if (currentMe) {
      broadcastTopic(groupTopic(groupId), "read", { by: currentMe });
      broadcastTopic(userTopic(currentMe), "inbox", { by: currentMe });
      currentMembers.forEach((m) => {
        if (m.user_id !== currentMe)
          broadcastTopic(userTopic(m.user_id), "inbox", { by: currentMe });
      });
    }
  }, [groupId]);

  useEffect(() => {
    if (meUserCache) {
      setMeUser(meUserCache);
      return;
    }
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          meUserCache = d.user;
          setMeUser(d.user);
        }
      });
  }, []);

   useEffect(() => {
    // Ada cache → tampil instan (gak skeleton), refresh di belakang. Belum → skeleton.
    if (getCachedMessages<BubbleMsg>(`group:${groupId}`) === null) setLoading(true);
    // Skeleton ilang BEGITU pesan masuk (1 round-trip) — gak nunggu detail+markRead.
    loadMessages().finally(() => setLoading(false));
    loadDetail().then(() => markRead());
  }, [loadDetail, loadMessages, markRead]);

  useEffect(() => {
    if (!me) return;
    const release = acquireTopic(groupTopic(groupId), {
      new: () => {
        loadMessages({ incoming: true }).then(() => markRead());
      },
      read: () => loadMessages(),
      members: () => {
        loadDetail();
        loadMessages();
      },
      edited: () => loadMessages(),
      deleted: () => loadMessages(),
      pinned: () => loadMessages(),
      voted: () => loadMessages(),
      reaction: () => loadMessages(),
    });
    return () => release();
  }, [me, groupId, loadDetail, loadMessages, markRead]);

  const firstScrollRef = useRef(true);
  useEffect(() => {
    if (messages.length === 0) return;
    // Lagi scroll di atas & yang masuk pesan orang lain → jangan tarik ke bawah
    // (jumlahnya tampil di badge tombol scroll). Pesan sendiri tetap ke bawah.
    if (!firstScrollRef.current && !incoming.atBottomRef.current) {
      const last = messages[messages.length - 1];
      if (last && last.sender_id !== me) return;
    }
    bottomRef.current?.scrollIntoView({ behavior: firstScrollRef.current ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [messages.length]);

  // Broadcast "read" sekarang dilakukan dari dalam markRead() tiap kali dipanggil
  // (setelah initial load + setelah tiap pesan baru masuk ke room terbuka).

  function roomBroadcast(event: string) {
    if (!me) return;
    // Pakai channel room yang sudah dipegang realtimeManager (acquireTopic).
    broadcastTopic(groupTopic(groupId), event, { by: me });
  }

  function inboxPingAll() {
    if (!me) return;
    members.forEach((m) => {
      if (m.user_id !== me) broadcastTopic(userTopic(m.user_id), "inbox", { by: me });
    });
    broadcastTopic(userTopic(me), "inbox", { by: me });
  }

  // Pencet chip @mention / avatar / nama sender → buka profil anggota (Info Kontak).
  function openMemberProfile(uid: string) {
    const m = members.find((x) => x.user_id === uid);
    if (m) {
      setProfileUser({
        id: uid,
        name: m.name,
        role: m.user_role,
        photoUrl: m.profile_photo_url ?? null,
      });
      return;
    }
    // Fallback: user sudah keluar grup atau members belum ter-load
    // Ambil data dari pesan terakhir user ini supaya panel tetap muncul.
    const msg = messages.find((x) => x.sender_id === uid);
    if (msg) {
      setProfileUser({
        id: uid,
        name: msg.sender_name ?? "Pengguna",
        role: "",
        photoUrl: msg.sender_photo_url ?? null,
      });
    }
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
        (m.sender_name ?? "").toLowerCase().includes(q) ||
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

  async function doLeaveGroup() {
    if (!confirm("Keluar dari grup ini?")) return;
    const r = await fetch(`/api/groups/${groupId}`, { method: "DELETE" });
    const d = await r.json();
    if (d.success) {
      roomBroadcast("members");
      inboxPingAll();
      router.push("/");
    }
  }

  function headerMenuItems(): HeaderMenuItem[] {
    // BATCH 3 #3: menu grup = Info Grup, Cari, Tema Obrolan, Bersihkan Obrolan,
    // Keluar/Bubarkan. Pilih Pesan DIHAPUS (long-press tetap bisa select).
    // Bersihkan Obrolan NON-danger (hitam/normal). Keluar/Bubarkan tetap merah
    // karena destructive/irreversible (bubar = hapus grup).
    const isGroupOwner = group ? (group.created_by === me || group.my_role === "owner") : false;
    const items: HeaderMenuItem[] = [];
    if (canManage) {
      items.push({
        key: "add",
        label: "Tambah Anggota",
        onClick: () => {
          setInfoInitialMode("add");
          setShowInfo(true);
        },
      });
    }
    items.push({
      key: "info",
      label: "Info Grup",
      onClick: () => {
        setInfoInitialMode("view");
        setShowInfo(true);
      },
    });
    items.push({
      key: "search",
      label: "Cari",
      onClick: () => setSearchOpen(true),
    });
    items.push({
      key: "mute",
      label: muted ? "Bunyikan notifikasi" : "Bisukan notifikasi",
      onClick: () => {
        if (muted) void unmute();
        else setShowMute(true);
      },
    });
    // Sama seperti chat pribadi: muat ulang pesan saja (bukan reload halaman).
    items.push({
      key: "refresh",
      label: "Refresh",
      onClick: () => { void loadMessages(); },
    });
    items.push({
      key: "theme",
      label: "Tema Obrolan",
      onClick: () => setShowThemePicker(true),
    });
    items.push({
      key: "clear",
      label: "Bersihkan Obrolan",
      onClick: doClearChat,
    });
    // DESKTOP: shortcut cepat tutup chat (mobile pake back arrow di kiri)
    items.push({
      key: "close",
      label: "Tutup Chat",
      onClick: () => router.push("/"),
    });
    items.push({
      key: "leave",
      label: isGroupOwner && group?.created_by === me ? "Bubarkan Grup" : "Keluar Grup",
      danger: true,
      onClick: doLeaveGroup,
    });
    return items;
  }

  async function send(
    text: string,
    attachment: OutgoingAttachment | null,
    pollId: string | null,
    attachments?: OutgoingAlbumItem[] | null
  ) {
    if (jump) clearJump(); // kirim dari mode loncat → balik ke pesan terbaru
    const body: Record<string, any> = { content: text };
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

    const r = await fetch(`/api/groups/${groupId}/messages`, {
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
    inboxPingAll();
  }

  // Balas 1 pesan tertentu langsung (dipakai bar "Balas" di lightbox foto).
  async function sendReplyTo(target: BubbleMsg, text: string) {
    const content = text.trim();
    if (!content) return;
    const r = await fetch(`/api/groups/${groupId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content, reply_to_id: target.id }),
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Gagal");
    setMessages((prev) =>
      prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
    );
    roomBroadcast("new");
    inboxPingAll();
  }

  async function saveEdit(newText: string) {
    if (!editing) return;
    const r = await fetch(`/api/groups/${groupId}/messages/${editing.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "edit", content: newText }),
    });
    const d = await r.json();
    if (!d.success) throw new Error(d.message || "Gagal");
    await loadMessages();
    setEditing(null);
    roomBroadcast("edited");
    inboxPingAll();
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
        body: JSON.stringify({ message_type: "group", message_ids: ids }),
      });
      const d = await r.json().catch(() => null);
      if (!d?.success) throw new Error(d?.message || "Gagal menghapus pesan");
    } catch (e: any) {
      alert(e?.message || "Gagal menghapus pesan");
    }
    await loadMessages();
    // Sidebar sendiri ikut refresh (preview pesan terakhir bisa berubah).
    if (me) broadcastTopic(userTopic(me), "inbox", { by: me });
  }

  async function doDelete(ids: string[]) {
    if (ids.length === 0) return;
    for (const id of ids) {
      await fetch(`/api/groups/${groupId}/messages/${id}`, { method: "DELETE" });
    }
    await loadMessages();
    setSelected({});
    setSelectMode(false);
    roomBroadcast("deleted");
    inboxPingAll();
  }

  // Reaction toggle — POST ke /api/groups/[id]/messages/[msgId]/reactions
  // Backend handle: klik emoji sama = hapus, emoji beda = ganti, belum ada = tambah.
  async function doReact(messageId: string, emoji: string) {
    try {
      const r = await fetch(
        `/api/groups/${groupId}/messages/${messageId}/reactions`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ emoji }),
        }
      );
      const d = await r.json();
      if (!d.success) {
        alert(d.message || "Gagal memberi reaction");
        return;
      }
      // Reload messages supaya chip reaction langsung muncul/update di bubble
      await loadMessages();
      // Broadcast ke anggota lain supaya UI mereka ikut refresh
      roomBroadcast("reaction");
    } catch (e) {
      alert("Gagal memberi reaction: " + String(e));
    }
  }

  async function doPinToggle(m: BubbleMsg) {
    const action = m.pinned_at ? "unpin" : "pin";
    await fetch(`/api/groups/${groupId}/messages/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await loadMessages();
    roomBroadcast("pinned");
  }

  // Bersihkan Obrolan (poin 11) — sembunyikan semua pesan lama di sisi user ini saja.
  async function doClearChat() {
    if (
      !confirm(
        "Bersihkan semua pesan di grup ini? Hanya hilang di perangkat kamu — anggota lain tetap punya salinannya."
      )
    ) {
      return;
    }
    const r = await fetch("/api/conversations/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peer_type: "group", peer_id: groupId }),
    });
    const d = await r.json();
    if (d.success) {
      setMessages([]);
      await loadMessages();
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
        // Forward info (ala Telegram "Forwarded from") — kalau pesan ini
        // sudah hasil forward, PERTAHANKAN original sender (bukan chain user).
        is_forwarded: true,
        forwarded_from_user_id: m.forwarded_from_user_id ?? m.sender_id,
        forwarded_from_name: m.forwarded_from_name ?? m.sender_name ?? null,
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
        body: JSON.stringify({ message_type: "group", message_ids: ids, starred }),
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

  function menuItemsFor(msg: BubbleMsg): MenuItem[] {
    const mine = msg.sender_id === me;
    const amAdmin = meUser ? isAdminHelper(meUser) : false;
    const items: MenuItem[] = [{ key: "reply", label: "Balas" }];
    // Salin cuma untuk pesan ada teks — voice note & foto tidak bisa disalin (poin 5).
    if (canCopyMsg(msg)) items.push({ key: "copy", label: "Salin" });
    items.push({ key: "forward", label: "Teruskan" });
    items.push(
      msg.pinned_at
        ? { key: "unpin", label: "Lepas Pin" }
        : { key: "pin", label: "Pin" }
    );
    if (mine && !msg.is_deleted) {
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
    // Opsi "untuk semua orang" ditentukan di DeleteMessageDialog (pesan sendiri / admin).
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

  const isOwner = useMemo(() => {
    if (!group || !me) return false;
    return group.created_by === me || group.my_role === "owner";
  }, [group, me]);

  // Poin 1: owner ATAU admin aplikasi boleh kelola grup (nama/foto/anggota).
  const canManage = useMemo(
    () => isOwner || (meUser ? isAdminHelper(meUser) : false),
    [isOwner, meUser]
  );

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

  // Pesan sistem ditaruh tepat SEBELUM pesan pertama yang lebih baru darinya;
  // yang lebih baru dari semua pesan → di paling bawah (tailEvents).
  const { eventsBefore, tailEvents } = useMemo(() => {
    const before = new Map<string, GroupEventItem[]>();
    const tail: GroupEventItem[] = [];
    for (const ev of mergeMemberEvents(groupEvents)) {
      const t = Date.parse(ev.created_at);
      const anchor = messages.find((m) => Date.parse(m.created_at) > t);
      if (anchor) before.set(anchor.id, [...(before.get(anchor.id) ?? []), ev]);
      else tail.push(ev);
    }
    return { eventsBefore: before, tailEvents: tail };
  }, [groupEvents, messages]);

  // Event baru di paling bawah (mis. foto grup diganti) → ikut scroll kalau lagi di bawah.
  useEffect(() => {
    if (tailEvents.length === 0 || !incoming.atBottomRef.current) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tailEvents.length]);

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
  }

  function handleSelectAction(action: SelectAction) {
    if (selectedMsgs.length === 0) return;
    const amAdmin = meUser ? isAdminHelper(meUser) : false;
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
    } else if (action === "info" && selectedMsgs.length === 1) {
      setInfoMsg(selectedMsgs[0]);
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
  const amAdminSel = meUser ? isAdminHelper(meUser) : false;

  if (notMember) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-6">
        <EmptyState
          icon={
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
            </svg>
          }
          title="Grup tidak tersedia"
          subtitle="Kamu bukan anggota grup ini (atau grup sudah dibubarkan)."
          action={
            <Link
              href="/"
              className="inline-flex items-center gap-1 text-sm font-medium text-[color:var(--brand-600)] hover:underline"
            >
              ← Kembali ke daftar chat
            </Link>
          }
        />
      </div>
    );
  }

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
          canInfo={!!singleSel && singleSel.sender_id === me && !singleSel.is_deleted}
          pinLabel={singleSel ? (singleSel.pinned_at ? "unpin" : "pin") : null}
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
        // REVISI BATCH 2: in-chat search MENGGANTIKAN header grup (ala WA).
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
          {/* Avatar grup tap → POPUP foto grup. Nama/info area tap → Info Grup. */}
          <button
            type="button"
            onClick={() => {
              if (group) setShowAvatarPopup(true);
            }}
            className="shrink-0 rounded-lg hover:opacity-90 active:scale-95 transition"
            aria-label="Lihat foto grup"
            title="Lihat foto grup"
          >
            <Avatar id={`group:${groupId}`} name={group?.name ?? "G"} photoUrl={group?.avatar_url ?? null} size={40} shape="square" />
          </button>
          <button
            type="button"
            onClick={() => {
              setInfoInitialMode("view");
              setShowInfo(true);
            }}
            className="flex items-center gap-3 flex-1 min-w-0 text-left hover:bg-slate-50 rounded-lg px-1 -mx-1 transition-colors"
          >
            <div className="flex-1 min-w-0">
              <div className="text-[15px] font-semibold text-slate-900 truncate">
                {group?.name ?? "..."}
              </div>
              {typingText ? (
                <div className="text-[12px] text-emerald-600 font-medium truncate">{typingText}</div>
              ) : (
                <div className="text-[12px] text-slate-500 truncate">
                  {memberCount > 0
                    ? `${memberCount} anggota · ketuk untuk info`
                    : "..."}
                </div>
              )}
            </div>
          </button>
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
      />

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
              doCopyMany(
                selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[]
              )
            }
            className="text-sm text-[#0e7490] disabled:opacity-40 font-medium"
          >
            Salin
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() =>
              openForward(
                selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[]
              )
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

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        onContextMenu={(e) => {
          // SELALU preventDefault dulu — biar native menu Chrome NGGAK pernah muncul,
          // apapun posisi klik di dalam area wallpaper (bubble, margin, dll).
          e.preventDefault();
          // Kalau klik di bubble pesan, biarin bubble's own handler yang show menu.
          if ((e.target as HTMLElement).closest('[id^="msg-"]')) return;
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
                <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M23 21v-2a4 4 0 00-3-3.87" />
                <path d="M16 3.13a4 4 0 010 7.75" />
              </svg>
            }
            title="Belum ada pesan di grup ini"
            subtitle="Jadilah yang pertama memulai obrolan."
            className="mt-6"
          />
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
              const evs = eventsBefore.get(m.id);
              return (
                <Fragment key={m.id}>
                {evs?.map((ev) => (
                  <GroupEventRow key={ev.id} ev={ev} me={me} />
                ))}
                <MessageBubble
                  msg={m}
                  mine={m.sender_id === me}
                  conv="group"
                  memberCount={memberCount}
                  showSender={!samePrevSender}
                  consecutive={samePrevSender}
                  replyTo={replyToMsg}
                  selectMode={selectMode}
                  selected={!!selected[m.id]}
                  highlight={searchOpen && searchHits[searchIdx] === m.id}
                  searchQuery={searchOpen ? searchQ : ""}
                  isActiveHit={searchOpen && searchHits[searchIdx] === m.id}
                  isTouch={isTouch}
                  mentionMembers={members}
                  meId={me}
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
                  onOpenMention={openMemberProfile}
                  onReactMessage={(msgId, emoji) => doReact(msgId, emoji)}
                  onSendReply={(text) => sendReplyTo(m, text)}
                  onPollUpdate={(p) => onPollUpdate(p, m.id)}
                />
                </Fragment>
              );
            })}
          </section>
        ))}
        {tailEvents.map((ev) => (
          <GroupEventRow key={ev.id} ev={ev} me={me} />
        ))}
        <div ref={bottomRef} />
        </div>
      </div>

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
        mentionMembers={members}
        meId={me}
        draftKey={`draft:group:${groupId}`}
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
          onReact={(emoji) => doReact(ctxMenu.msg.id, emoji)}
          onOpenMoreEmoji={() => {
            // Buka full emoji picker di posisi context menu (ContextMenu auto-close sendiri).
            setEmojiPicker({ msgId: ctxMenu.msg.id, x: ctxMenu.x, y: ctxMenu.y });
          }}
        />
      )}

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

      {showMute && <MuteModal onPick={mute} onClose={() => setShowMute(false)} />}
      {delTargets && delTargets.length > 0 && (
        <DeleteMessageDialog
          count={delTargets.length}
          canEveryone={delTargets.every(
            (m) => !m.is_deleted && !m.id.startsWith("optimistic-") && (m.sender_id === me || amAdminSel)
          )}
          onEveryone={() => doDelete(delTargets.map((m) => m.id))}
          onMe={() => doHide(delTargets)}
          onClose={() => setDelTargets(null)}
        />
      )}

      {infoMsg && (
        <MessageInfoPanel
          groupId={groupId}
          message={infoMsg}
          onClose={() => setInfoMsg(null)}
        />
      )}

      {showAvatarPopup && group && (
        <AvatarPopup
          kind="group"
          user={{
            id: groupId,
            name: group.name,
            role: memberCount > 0 ? `Grup · ${memberCount} anggota` : "Grup",
            profile_photo_url: group.avatar_url ?? null,
          }}
          onClose={() => setShowAvatarPopup(false)}
          // Tap "Chat" di popup = sudah di grup ini → tutup aja.
          onChat={() => { /* already in this group */ }}
          onInfo={() => {
            setInfoInitialMode("view");
            setShowInfo(true);
          }}
        />
      )}
      {showInfo && group && (
        <GroupInfoPanel
          group={group}
          members={members}
          me={me}
          isOwner={isOwner}
          canManage={canManage}
          initialMode={infoInitialMode}
          onClose={() => {
            setShowInfo(false);
            setInfoInitialMode("view");
          }}
          onChanged={() => {
            loadDetail();
            loadMessages();
            roomBroadcast("members");
            inboxPingAll();
          }}
          onLeftOrDissolved={() => {
            setShowInfo(false);
            roomBroadcast("members");
            inboxPingAll();
            router.push("/");
          }}
        />
      )}

      {profileUser && (
        <UserProfilePanel
          userId={profileUser.id}
          name={profileUser.name}
          role={profileUser.role}
          photoUrl={profileUser.photoUrl}
          onClose={() => setProfileUser(null)}
        />
      )}
      {showThemePicker && (
        <ChatThemePicker scope={themeScope} onClose={() => setShowThemePicker(false)} />
      )}
    </div>
  );
}

// ---- Pesan sistem grup (chat_group_events) ----
type GroupEventItem = {
  id: string;
  actor_id: string | null;
  actor_name: string;
  event_type: string;
  detail?: string | null;
  target_id?: string | null;
  created_at: string;
  // Hasil gabung event anggota yang dicatat bareng (mis. tambah 3 orang sekaligus).
  targets?: Array<{ id: string | null; name: string }>;
};

// Tambah/keluarkan beberapa anggota sekaligus = beberapa baris dengan aktor, tipe,
// dan created_at yang sama → digabung jadi 1 baris pesan sistem.
function mergeMemberEvents(list: GroupEventItem[]): GroupEventItem[] {
  const out: GroupEventItem[] = [];
  for (const ev of list) {
    const isMember = ev.event_type === "member_added" || ev.event_type === "member_removed";
    const target = { id: ev.target_id ?? null, name: ev.detail || "Anggota" };
    const last = out[out.length - 1];
    if (
      isMember &&
      last &&
      last.event_type === ev.event_type &&
      last.actor_id === ev.actor_id &&
      last.created_at === ev.created_at
    ) {
      last.targets = [...(last.targets ?? []), target];
      continue;
    }
    out.push(isMember ? { ...ev, targets: [target] } : ev);
  }
  return out;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")}, dan ${names[names.length - 1]}`;
}

function groupEventText(ev: GroupEventItem, me: string | null): string | null {
  const actor = me && ev.actor_id === me ? "Kamu" : ev.actor_name || "Seseorang";
  if (ev.event_type === "avatar_changed") return `${actor} mengubah foto grup ini`;
  if (ev.event_type === "avatar_removed") return `${actor} menghapus foto grup ini`;
  if (ev.event_type === "member_added" || ev.event_type === "member_removed") {
    const raw = ev.targets ?? [{ id: ev.target_id ?? null, name: ev.detail || "Anggota" }];
    // "Kamu" ditaruh paling depan (gaya WA: "X menambahkan Kamu, A, dan B").
    const names = [
      ...raw.filter((t) => me && t.id === me).map(() => "Kamu"),
      ...raw.filter((t) => !(me && t.id === me)).map((t) => t.name),
    ];
    const verb = ev.event_type === "member_added" ? "menambahkan" : "mengeluarkan";
    return `${actor} ${verb} ${joinNames(names)}`;
  }
  if (ev.event_type === "member_left") return `${actor} keluar`;
  if (ev.event_type === "owner_added" || ev.event_type === "owner_removed") {
    const t = ev.targets?.[0] ?? { id: ev.target_id ?? null, name: ev.detail || "Anggota" };
    const who = me && t.id === me ? "Kamu" : t.name;
    return ev.event_type === "owner_added"
      ? `${actor} menjadikan ${who} owner grup`
      : `${actor} memberhentikan ${who} sebagai owner grup`;
  }
  if (ev.event_type === "group_created") {
    return ev.detail ? `${actor} membuat grup "${ev.detail}"` : `${actor} membuat grup ini`;
  }
  if (ev.event_type === "description_changed") return `${actor} mengubah deskripsi grup`;
  if (ev.event_type === "description_removed") return `${actor} menghapus deskripsi grup`;
  if (ev.event_type === "name_changed") {
    return ev.detail ? `${actor} mengubah nama grup menjadi "${ev.detail}"` : `${actor} mengubah nama grup`;
  }
  return null;
}

function GroupEventRow({ ev, me }: { ev: GroupEventItem; me: string | null }) {
  const text = groupEventText(ev, me);
  if (!text) return null;
  const time = new Date(ev.created_at).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  });
  return (
    <div className="flex justify-center py-1.5" role="note">
      <div
        className="max-w-[85%] text-center bg-white text-[12px] text-slate-600 px-3 py-1 rounded-lg shadow-[var(--sh-xs)] ring-1 ring-[color:var(--border-default)]"
        title={time}
      >
        {text}
      </div>
    </div>
  );
}
