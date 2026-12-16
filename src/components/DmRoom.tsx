"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import Composer, { ComposerHandle, OutgoingAttachment } from "@/components/Composer";
import MessageBubble from "@/components/MessageBubble";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import ForwardModal from "@/components/ForwardModal";
import PinnedBanner from "@/components/PinnedBanner";
import HeaderMenu, { HeaderMenuItem } from "@/components/HeaderMenu";
import InRoomSearch from "@/components/InRoomSearch";
import MobileSelectBar, { SelectAction } from "@/components/MobileSelectBar";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { dmTopic, userTopic } from "@/lib/topics";
import { pingTopic } from "@/lib/clientBroadcast";
import { formatDateSeparator } from "@/lib/format";
import { useIsTouch } from "@/lib/useIsTouch";
import { useMobileBackToHome } from "@/lib/useMobileBack";
import type { BubbleMsg } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";
import type { RealtimeChannel } from "@supabase/supabase-js";

type Other = { id: string; name: string; role: string; profile_photo_url?: string | null };

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

export default function DmRoom({ userId }: { userId: string }) {
  const router = useRouter();
  const isTouch = useIsTouch();
  useMobileBackToHome();
  const [me, setMe] = useState<string | null>(null);
  const [other, setOther] = useState<Other | null>(null);
  const [messages, setMessages] = useState<BubbleMsg[]>([]);
  const [loading, setLoading] = useState(true);

  const [replyTo, setReplyTo] = useState<BubbleMsg | null>(null);
  const [editing, setEditing] = useState<BubbleMsg | null>(null);
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Record<string, boolean>>({});

  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; msg: BubbleMsg } | null>(null);
  const [forwardPayload, setForwardPayload] = useState<any[] | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [searchIdx, setSearchIdx] = useState(0);

  const [atBottom, setAtBottom] = useState(true);

  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/dm?with=${userId}`);
    const d = await r.json();
    if (d.success) {
      setMessages(d.messages);
      // Setiap kali GET ini men-mark messages jadi "read" di DB, kita HARUS kabari
      // ruang pengirim biar ticks 1→2 realtime. Kalau nggak, centang cuma update
      // waktu user keluar-masuk chat.
      if (d.read_changed && me) {
        pingTopic(dmTopic(me, userId), "read", { by: me });
        pingTopic(userTopic(userId), "inbox", { by: me });
        pingTopic(userTopic(me), "inbox", { by: me });
      }
    }
  }, [userId, me]);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user.id);
      });
    fetch("/api/users")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) {
          const u = d.users.find((x: Other) => x.id === userId);
          if (u) setOther(u);
        }
      });
  }, [userId]);

  useEffect(() => {
    setLoading(true);
    load().finally(() => setLoading(false));
  }, [load]);

  // Realtime channel
  useEffect(() => {
    if (!me) return;
    const supabase = getSupabaseClient();
    subscribedRef.current = false;
    const ch = supabase
      .channel(dmTopic(me, userId), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "new" }, () => load())
      .on("broadcast", { event: "read" }, () => load())
      .on("broadcast", { event: "edited" }, () => load())
      .on("broadcast", { event: "deleted" }, () => load())
      .on("broadcast", { event: "pinned" }, () => load())
      .on("broadcast", { event: "voted" }, () => load())
      .subscribe((status) => {
        if (status === "SUBSCRIBED") subscribedRef.current = true;
      });
    channelRef.current = ch;
    return () => {
      subscribedRef.current = false;
      channelRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [me, userId, load]);

  // Auto-scroll
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  // Sinyal "read" + inbox ping sekarang di-fire dari dalam load() tiap kali
  // GET /api/dm nge-mark pesan jadi read (read_changed=true). Jadi nggak cuma
  // pas initial open — tiap pesan baru masuk ke room terbuka juga ter-sync.

  function roomBroadcast(event: string) {
    if (!me) return;
    const ch = channelRef.current;
    const payload = { by: me };
    const topic = dmTopic(me, userId);
    if (ch && subscribedRef.current) {
      // Fire via channel yang sudah subscribed (cepet). Kalau rejected
      // (koneksi flaky, channel belum ready), fallback ke pingTopic.
      Promise.resolve()
        .then(() => ch.send({ type: "broadcast", event, payload }))
        .then((res: unknown) => {
          if (res !== "ok") pingTopic(topic, event, payload);
        })
        .catch(() => pingTopic(topic, event, payload));
    } else {
      pingTopic(topic, event, payload);
    }
  }

  function inboxPing() {
    if (!me) return;
    pingTopic(userTopic(userId), "inbox", { by: me });
    pingTopic(userTopic(me), "inbox", { by: me });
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

  const highlightSet = useMemo(() => new Set(searchHits), [searchHits]);

  async function send(
    text: string,
    attachment: OutgoingAttachment | null,
    pollId: string | null
  ) {
    const body: Record<string, any> = { receiver_id: userId, content: text };
    if (attachment) {
      body.attachment_url = attachment.url;
      body.attachment_type = attachment.type;
      body.attachment_name = attachment.name;
      body.attachment_size = attachment.size;
      if (typeof attachment.duration === "number") body.attachment_duration = attachment.duration;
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

  async function doDelete(ids: string[]) {
    if (ids.length === 0) return;
    if (!confirm(`Hapus ${ids.length} pesan?`)) return;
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

  function doCopy(m: BubbleMsg) {
    const text = m.content || m.attachment_name || "";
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
    } else if (action === "select") {
      setSelectMode(true);
      setSelected({ [msg.id]: true });
    } else if (action === "delete") {
      doDelete([msg.id]);
    }
  }

  function headerMenuItems(): HeaderMenuItem[] {
    return [
      {
        key: "search",
        label: "Cari",
        onClick: () => setSearchOpen(true),
      },
      {
        key: "select",
        label: "Pilih Pesan",
        onClick: () => {
          setSelectMode(true);
          setSelected({});
        },
      },
      {
        key: "close",
        label: "Tutup Chat",
        onClick: () => router.push("/"),
      },
    ];
  }

  function menuItemsFor(msg: BubbleMsg): MenuItem[] {
    const mine = msg.sender_id === me;
    const items: MenuItem[] = [
      { key: "reply", label: "Balas" },
      { key: "copy", label: "Salin" },
      { key: "forward", label: "Teruskan" },
      msg.pinned_at
        ? { key: "unpin", label: "Lepas Pin" }
        : { key: "pin", label: "Pin" },
    ];
    if (mine && !msg.is_deleted && !msg.attachment_url && !msg.poll_id) {
      items.push({ key: "edit", label: "Edit" });
    }
    items.push({ key: "select", label: "Pilih" });
    if (mine && !msg.is_deleted) {
      items.push({ key: "delete", label: "Hapus", danger: true });
    }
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
    el.classList.add("ring-2", "ring-[#0891b2]");
    setTimeout(() => el.classList.remove("ring-2", "ring-[#0891b2]"), 1200);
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
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setAtBottom(dist < 120);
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
    } else if (action === "copy" && selectedMsgs.length === 1) {
      doCopy(selectedMsgs[0]);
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
    } else if (action === "delete") {
      doDelete(selectedMsgs.filter((m) => m.sender_id === me).map((m) => m.id));
    }
  }

  const singleSel = selectedMsgs.length === 1 ? selectedMsgs[0] : null;
  const allMine =
    selectedMsgs.length > 0 && selectedMsgs.every((m) => m.sender_id === me && !m.is_deleted);

  const mobileSelectMode = isTouch && selectMode && selectedMsgs.length > 0;

  return (
    <div className="relative flex flex-col h-full bg-slate-100">
      {/* Header — di HP pas select mode: ganti jadi action bar */}
      {mobileSelectMode ? (
        <MobileSelectBar
          count={selectedMsgs.length}
          canReply={selectedMsgs.length === 1}
          canCopy={
            selectedMsgs.length === 1 &&
            !!(selectedMsgs[0].content || selectedMsgs[0].attachment_name)
          }
          canEdit={
            !!singleSel &&
            singleSel.sender_id === me &&
            !singleSel.is_deleted &&
            !singleSel.attachment_url &&
            !singleSel.poll_id
          }
          canDelete={allMine}
          pinLabel={singleSel ? selectSinglePin(singleSel) : null}
          onAction={handleSelectAction}
          onCancel={() => {
            setSelectMode(false);
            setSelected({});
          }}
        />
      ) : (
        <div className="bg-[#0f172a] text-white px-3 py-2 flex items-center gap-3 shrink-0 shadow-sm">
          <Link
            href="/"
            className="md:hidden w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center"
            title="Kembali"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 18 9 12 15 6" />
            </svg>
          </Link>
          {other ? (
            <Avatar
              id={other.id}
              name={other.name}
              photoUrl={other.profile_photo_url ?? null}
              size={40}
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-white/10" />
          )}
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-medium truncate">{other?.name ?? "..."}</div>
            <div className="text-[11px] text-cyan-200 truncate">{other?.role ?? ""}</div>
          </div>
          <HeaderMenu items={headerMenuItems()} />
        </div>
      )}

      {searchOpen && (
        <InRoomSearch
          value={searchQ}
          total={searchHits.length}
          index={searchHits.length === 0 ? 0 : Math.min(searchIdx, searchHits.length - 1)}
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
      )}

      <PinnedBanner
        pinned={pinned}
        onJump={jumpTo}
        onUnpin={(id) => {
          const m = messageMap.get(id);
          if (m) doPinToggle(m);
        }}
      />

      {/* Select toolbar — desktop only (di HP sudah digantikan MobileSelectBar) */}
      {selectMode && !mobileSelectMode && (
        <div className="bg-cyan-50 border-b border-cyan-200 px-3 py-1.5 flex items-center gap-2">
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
            disabled={selectedIds.length === 0}
            onClick={() =>
              openForward(selectedIds.map((id) => messageMap.get(id)).filter(Boolean) as BubbleMsg[])
            }
            className="text-sm text-[#0e7490] disabled:opacity-40 font-medium"
          >
            Teruskan
          </button>
          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={() => doDelete(selectedIds.filter((id) => messageMap.get(id)?.sender_id === me))}
            className="text-sm text-red-600 disabled:opacity-40 font-medium"
          >
            Hapus
          </button>
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-4 py-3"
      >
        {loading && (
          <div className="text-center text-xs text-slate-500">Memuat pesan...</div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-xs text-slate-500 mt-8">
            Belum ada pesan. Mulai percakapan dengan {other?.name ?? "user ini"}.
          </div>
        )}
        {groupedMsgs.map((g) => (
          <section key={g.key} className="space-y-1 pb-1">
            <div className="sticky top-0 z-10 flex justify-center pointer-events-none py-1">
              <div className="bg-white/90 backdrop-blur text-[11px] text-slate-600 px-2.5 py-1 rounded-md shadow-sm">
                {formatDateSeparator(g.dateIso)}
              </div>
            </div>
            {g.items.map((m) => {
              const replyToMsg = m.reply_to_id ? messageMap.get(m.reply_to_id) ?? null : null;
              return (
                <MessageBubble
                  key={m.id}
                  msg={m}
                  mine={m.sender_id === me}
                  conv="dm"
                  replyTo={replyToMsg}
                  selectMode={selectMode}
                  selected={!!selected[m.id]}
                  highlight={highlightSet.has(m.id)}
                  isTouch={isTouch}
                  onToggleSelect={() =>
                    setSelected((p) => ({ ...p, [m.id]: !p[m.id] }))
                  }
                  onOpenMenu={(x, y) => setCtxMenu({ x, y, msg: m })}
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
                  onPollUpdate={(p) => onPollUpdate(p, m.id)}
                />
              );
            })}
          </section>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* FAB scroll-to-bottom */}
      {!atBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="absolute right-4 bottom-20 z-10 w-11 h-11 rounded-full bg-white shadow-lg ring-1 ring-slate-200 flex items-center justify-center text-[#0e7490] hover:bg-slate-50"
          title="Ke pesan terbaru"
          aria-label="Ke pesan terbaru"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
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
      />

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={menuItemsFor(ctxMenu.msg)}
          onPick={(a) => onMenuPick(a, ctxMenu.msg)}
          onClose={() => setCtxMenu(null)}
        />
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
    </div>
  );
}
