"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import Composer, { ComposerHandle, OutgoingAttachment } from "@/components/Composer";
import MessageBubble from "@/components/MessageBubble";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import ForwardModal from "@/components/ForwardModal";
import PinnedBanner from "@/components/PinnedBanner";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { dmTopic, userTopic } from "@/lib/topics";
import { pingTopic } from "@/lib/clientBroadcast";
import { formatDateSeparator, sameDay } from "@/lib/format";
import type { BubbleMsg } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";
import type { RealtimeChannel } from "@supabase/supabase-js";

type Other = { id: string; name: string; role: string };

export default function DmRoom({ userId }: { userId: string }) {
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

  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const subscribedRef = useRef(false);

  const load = useCallback(async () => {
    const r = await fetch(`/api/dm?with=${userId}`);
    const d = await r.json();
    if (d.success) setMessages(d.messages);
  }, [userId]);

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

  // Setelah load pertama & ada pesan masuk belum terbaca → kirim sinyal read
  useEffect(() => {
    if (!me || loading) return;
    pingTopic(dmTopic(me, userId), "read", { by: me });
    pingTopic(userTopic(userId), "inbox", { by: me });
    pingTopic(userTopic(me), "inbox", { by: me });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  function roomBroadcast(event: string) {
    const ch = channelRef.current;
    if (ch && subscribedRef.current) {
      try {
        ch.send({ type: "broadcast", event, payload: { by: me } });
      } catch {
        /* silent */
      }
    } else if (me) {
      pingTopic(dmTopic(me, userId), event, { by: me });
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
        attachment_url: m.attachment_type === "gif" ? m.attachment_url : m.attachment_url,
        attachment_type: m.attachment_type,
        attachment_name: m.attachment_name,
        attachment_size: m.attachment_size,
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

  return (
    <div className="flex flex-col h-full bg-slate-100">
      {/* Header */}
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
          <Avatar id={other.id} name={other.name} size={40} />
        ) : (
          <div className="w-10 h-10 rounded-full bg-white/10" />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-medium truncate">{other?.name ?? "..."}</div>
          <div className="text-[11px] text-cyan-200 truncate">{other?.role ?? ""}</div>
        </div>
      </div>

      <PinnedBanner
        pinned={pinned}
        onJump={jumpTo}
        onUnpin={(id) => {
          const m = messageMap.get(id);
          if (m) doPinToggle(m);
        }}
      />

      {/* Select toolbar */}
      {selectMode && (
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
      <div ref={scrollerRef} className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
        {loading && (
          <div className="text-center text-xs text-slate-500">Memuat pesan...</div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-xs text-slate-500 mt-8">
            Belum ada pesan. Mulai percakapan dengan {other?.name ?? "user ini"}.
          </div>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const showDate = !prev || !sameDay(prev.created_at, m.created_at);
          const replyToMsg = m.reply_to_id ? messageMap.get(m.reply_to_id) ?? null : null;
          return (
            <div key={m.id}>
              {showDate && (
                <div className="flex justify-center my-3">
                  <div className="bg-white/80 text-[11px] text-slate-600 px-2.5 py-1 rounded-md shadow-sm">
                    {formatDateSeparator(m.created_at)}
                  </div>
                </div>
              )}
              <MessageBubble
                msg={m}
                mine={m.sender_id === me}
                conv="dm"
                replyTo={replyToMsg}
                selectMode={selectMode}
                selected={!!selected[m.id]}
                onToggleSelect={() =>
                  setSelected((p) => ({ ...p, [m.id]: !p[m.id] }))
                }
                onOpenMenu={(x, y) => setCtxMenu({ x, y, msg: m })}
                onJumpReply={jumpTo}
                onPollUpdate={(p) => onPollUpdate(p, m.id)}
              />
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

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
