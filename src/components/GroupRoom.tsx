"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import Ticks from "@/components/Ticks";
import Composer, { OutgoingAttachment } from "@/components/Composer";
import AttachmentView from "@/components/AttachmentView";
import GroupInfoPanel, { GroupDetail, GroupMember } from "@/components/GroupInfoPanel";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { groupTopic } from "@/lib/topics";
import { avatarColor } from "@/lib/avatar";
import { formatTime, formatDateSeparator, sameDay } from "@/lib/format";

type Msg = {
  id: string;
  group_id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  content: string;
  reply_to_id: string | null;
  is_deleted: boolean;
  edited_at: string | null;
  created_at: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_signed_url?: string | null;
  read_count: number;
};

export default function GroupRoom({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [memberCount, setMemberCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showInfo, setShowInfo] = useState(false);
  const [notMember, setNotMember] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadDetail = useCallback(async () => {
    const r = await fetch(`/api/groups/${groupId}`);
    const d = await r.json();
    if (d.success) {
      setGroup(d.group);
      setMembers(d.members);
      setNotMember(false);
    } else {
      if (r.status === 403 || r.status === 404) setNotMember(true);
    }
  }, [groupId]);

  const loadMessages = useCallback(async () => {
    const r = await fetch(`/api/groups/${groupId}/messages`);
    const d = await r.json();
    if (d.success) {
      setMessages(d.messages);
      setMemberCount(d.member_count ?? 0);
    } else if (r.status === 403 || r.status === 404) {
      setNotMember(true);
    }
  }, [groupId]);

  const markRead = useCallback(async () => {
    await fetch(`/api/groups/${groupId}/read`, { method: "POST" });
  }, [groupId]);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user.id);
      });
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadDetail(), loadMessages()])
      .then(() => markRead())
      .finally(() => setLoading(false));
  }, [loadDetail, loadMessages, markRead]);

  useEffect(() => {
    if (!me) return;
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel(groupTopic(groupId), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: "new" }, () => {
        loadMessages().then(() => markRead());
      })
      .on("broadcast", { event: "read" }, () => loadMessages())
      .on("broadcast", { event: "members" }, () => {
        loadDetail();
        loadMessages();
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, groupId, loadDetail, loadMessages, markRead]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  async function send(content: string, attachment: OutgoingAttachment | null) {
    const body: Record<string, any> = { content };
    if (attachment) {
      body.attachment_url = attachment.path;
      body.attachment_type = attachment.type;
      body.attachment_name = attachment.name;
      body.attachment_size = attachment.size;
    }
    const r = await fetch(`/api/groups/${groupId}/messages`, {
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

  const isOwner = useMemo(() => {
    if (!group || !me) return false;
    return group.created_by === me || group.my_role === "owner";
  }, [group, me]);

  if (notMember) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center text-gray-500 p-6">
        <div className="text-base font-medium mb-2">Grup tidak tersedia</div>
        <div className="text-sm text-center mb-4">
          Kamu bukan anggota grup ini (atau grup sudah dibubarkan).
        </div>
        <Link href="/" className="text-sm text-[#008069] font-medium">
          ← Kembali
        </Link>
      </div>
    );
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
        <button
          type="button"
          onClick={() => setShowInfo(true)}
          className="flex items-center gap-3 flex-1 min-w-0 text-left hover:opacity-90"
        >
          <Avatar
            id={`group:${groupId}`}
            name={group?.name ?? "G"}
            size={38}
          />
          <div className="flex-1 min-w-0">
            <div className="text-[15px] font-medium truncate">
              {group?.name ?? "..."}
            </div>
            <div className="text-[11px] text-white/80 truncate">
              {members.length > 0
                ? members
                    .slice(0, 5)
                    .map((m) => m.name)
                    .join(", ")
                : `${memberCount} anggota`}
            </div>
          </div>
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1">
        {loading && (
          <div className="text-center text-xs text-gray-500">Memuat pesan...</div>
        )}
        {!loading && messages.length === 0 && (
          <div className="text-center text-xs text-gray-500 mt-8">
            Belum ada pesan di grup ini.
          </div>
        )}
        {messages.map((m, i) => {
          const mine = m.sender_id === me;
          const prev = messages[i - 1];
          const showDate = !prev || !sameDay(prev.created_at, m.created_at);
          const samePrevSender =
            prev && prev.sender_id === m.sender_id && sameDay(prev.created_at, m.created_at);

          let tickState: "sent" | "delivered" | "read" | null = null;
          if (mine && !m.is_deleted) {
            const others = Math.max(0, memberCount - 1);
            if (m.read_count === 0) tickState = "sent";
            else if (m.read_count < others) tickState = "delivered";
            else tickState = "read";
          }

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
                  {!mine && !samePrevSender && (
                    <div
                      className="text-[12px] font-semibold px-1.5 pb-0.5"
                      style={{ color: avatarColor(m.sender_id) }}
                    >
                      {m.sender_name}
                    </div>
                  )}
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
                    {tickState && <Ticks state={tickState} />}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <Composer onSend={send} />

      {showInfo && group && (
        <GroupInfoPanel
          group={group}
          members={members}
          me={me}
          isOwner={isOwner}
          onClose={() => setShowInfo(false)}
          onChanged={() => {
            loadDetail();
            loadMessages();
          }}
          onLeftOrDissolved={() => {
            setShowInfo(false);
            router.push("/");
          }}
        />
      )}
    </div>
  );
}
