"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import Ticks from "@/components/Ticks";
import Composer, { OutgoingAttachment } from "@/components/Composer";
import AttachmentView from "@/components/AttachmentView";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { dmTopic } from "@/lib/topics";
import { formatTime, formatDateSeparator, sameDay } from "@/lib/format";

type Msg = {
  id: string;
  sender_id: string;
  receiver_id: string;
  content: string;
  is_read: boolean;
  is_deleted: boolean;
  edited_at: string | null;
  created_at: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_signed_url?: string | null;
};

type Other = { id: string; name: string; role: string };

export default function DmRoom({ userId }: { userId: string }) {
  const [me, setMe] = useState<string | null>(null);
  const [other, setOther] = useState<Other | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [loading, setLoading] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!me) return;
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel(dmTopic(me, userId), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "new" }, () => load())
      .on("broadcast", { event: "read" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, userId, load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send(content: string, attachment: OutgoingAttachment | null) {
    const body: Record<string, any> = { receiver_id: userId, content };
    if (attachment) {
      body.attachment_url = attachment.path;
      body.attachment_type = attachment.type;
      body.attachment_name = attachment.name;
      body.attachment_size = attachment.size;
    }
    const r = await fetch("/api/dm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await r.json();
    if (d.success) {
      setMessages((prev) =>
        prev.some((m) => m.id === d.message.id) ? prev : [...prev, d.message]
      );
    } else {
      throw new Error(d.message || "Gagal kirim");
    }
  }

  return (
    <div className="flex flex-col h-full bg-[#efeae2]">
      {/* Header */}
      <div className="bg-[#008069] text-white px-3 py-2 flex items-center gap-3 shrink-0">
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
          <Avatar id={other.id} name={other.name} size={38} />
        ) : (
          <div className="w-10 h-10 rounded-full bg-white/20" />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-[15px] font-medium truncate">
            {other?.name ?? "..."}
          </div>
          <div className="text-[11px] text-white/80 truncate">
            {other?.role ?? ""}
          </div>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
        {loading && (
          <div className="text-center text-xs text-gray-500">Memuat pesan...</div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-xs text-gray-500 mt-8">
            Belum ada pesan. Mulai percakapan dengan {other?.name ?? "user ini"}.
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.sender_id === me;
          const prev = messages[i - 1];
          const showDate = !prev || !sameDay(prev.created_at, m.created_at);
          return (
            <div key={m.id}>
              {showDate && (
                <div className="flex justify-center my-3">
                  <div className="bg-white/80 text-[11px] text-gray-600 px-2.5 py-1 rounded-md shadow-sm">
                    {formatDateSeparator(m.created_at)}
                  </div>
                </div>
              )}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[75%] rounded-lg px-2 py-1.5 text-[14px] shadow-sm ${
                    mine ? "bg-[#d9fdd3]" : "bg-white"
                  }`}
                >
                  {m.attachment_url && (
                    <AttachmentView
                      url={m.attachment_signed_url ?? null}
                      type={m.attachment_type}
                      name={m.attachment_name}
                      size={m.attachment_size}
                      tone={mine ? "out" : "in"}
                    />
                  )}
                  {m.is_deleted ? (
                    <i className="opacity-60">Pesan dihapus</i>
                  ) : (
                    m.content && (
                      <div className="whitespace-pre-wrap break-words px-1.5">
                        {m.content}
                      </div>
                    )
                  )}
                  <div className="flex items-center justify-end gap-1 pl-2 pr-1 pt-0.5 text-[10px] text-gray-500">
                    <span>{formatTime(m.created_at)}</span>
                    {mine && !m.is_deleted && (
                      <Ticks state={m.is_read ? "read" : "sent"} />
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <Composer onSend={send} />
    </div>
  );
}
