import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

type ConvItem = {
  type: "dm" | "group";
  id: string; // dm: other user id, group: group id
  name: string;
  avatar_url?: string | null;
  last_message: string;
  last_time: string | null;
  unread_count: number;
};

function previewFrom(m: {
  content?: string | null;
  attachment_type?: string | null;
  attachment_name?: string | null;
}): string {
  const text = (m.content ?? "").trim();
  if (text) return text;
  if (m.attachment_type === "image") return "📷 Foto";
  if (m.attachment_type) return `📎 ${m.attachment_name ?? "Lampiran"}`;
  return "";
}

export const GET = withAuth(async (_req, _ctx, user) => {
  // ======= DM =======
  const { data: dmRows, error: dmErr } = await supabaseAdmin
    .from("messages")
    .select(
      "id, sender_id, receiver_id, content, is_read, created_at, attachment_type, attachment_name"
    )
    .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(500);
  if (dmErr) {
    return NextResponse.json({ success: false, message: dmErr.message }, { status: 500 });
  }

  const dmByOther = new Map<string, {
    last: { content: string | null; created_at: string; attachment_type: string | null; attachment_name: string | null };
    unread: number;
  }>();
  for (const m of dmRows ?? []) {
    const other = m.sender_id === user.id ? m.receiver_id : m.sender_id;
    if (!other) continue;
    const slot = dmByOther.get(other);
    if (!slot) {
      dmByOther.set(other, {
        last: {
          content: m.content,
          created_at: m.created_at,
          attachment_type: m.attachment_type,
          attachment_name: m.attachment_name,
        },
        unread: m.receiver_id === user.id && m.sender_id !== user.id && m.is_read === false ? 1 : 0,
      });
    } else {
      if (m.receiver_id === user.id && m.sender_id !== user.id && m.is_read === false) {
        slot.unread += 1;
      }
    }
  }

  const otherIds = Array.from(dmByOther.keys());
  let userMap = new Map<string, { id: string; name: string; role: string }>();
  if (otherIds.length > 0) {
    const { data: users } = await supabaseAdmin
      .from("users")
      .select("id, name, role")
      .in("id", otherIds);
    (users ?? []).forEach((u: any) => userMap.set(u.id, u));
  }

  const dmItems: ConvItem[] = [];
  dmByOther.forEach((v, otherId) => {
    const u = userMap.get(otherId);
    if (!u) return; // user hilang/di-soft-delete
    dmItems.push({
      type: "dm",
      id: otherId,
      name: u.name,
      last_message: previewFrom(v.last),
      last_time: v.last.created_at,
      unread_count: v.unread,
    });
  });

  // ======= GROUP =======
  const { data: gmRows, error: gmErr } = await supabaseAdmin
    .from("chat_group_members")
    .select(
      "group_id, role, chat_groups!inner(id,name,description,avatar_url,created_by,created_at,is_default)"
    )
    .eq("user_id", user.id);
  if (gmErr) {
    return NextResponse.json({ success: false, message: gmErr.message }, { status: 500 });
  }

  const myGroups = (gmRows ?? [])
    .map((r: any) => ({ ...r.chat_groups, my_role: r.role }))
    .filter((g: any) => g && !g.is_default);

  const groupItems: ConvItem[] = [];
  if (myGroups.length > 0) {
    const gids = myGroups.map((g: any) => g.id);

    // Last-read per grup
    const { data: lastReads } = await supabaseAdmin
      .from("chat_group_last_read")
      .select("group_id, last_read_at")
      .eq("user_id", user.id)
      .in("group_id", gids);
    const lastReadMap = new Map<string, string>();
    (lastReads ?? []).forEach((r: any) => lastReadMap.set(r.group_id, r.last_read_at));

    // Pesan terakhir per grup (ambil batch lalu reduce)
    const { data: allMsgs } = await supabaseAdmin
      .from("group_messages")
      .select("id, group_id, sender_id, content, created_at, attachment_type, attachment_name")
      .in("group_id", gids)
      .order("created_at", { ascending: false })
      .limit(1000);

    const lastPerGroup = new Map<string, any>();
    for (const m of allMsgs ?? []) {
      if (!lastPerGroup.has(m.group_id)) lastPerGroup.set(m.group_id, m);
    }

    // Unread per grup: created_at > last_read_at AND sender != me
    const unreadPerGroup = new Map<string, number>();
    for (const m of allMsgs ?? []) {
      if (m.sender_id === user.id) continue;
      const lr = lastReadMap.get(m.group_id);
      if (!lr || new Date(m.created_at) > new Date(lr)) {
        unreadPerGroup.set(m.group_id, (unreadPerGroup.get(m.group_id) ?? 0) + 1);
      }
    }

    for (const g of myGroups) {
      const last = lastPerGroup.get(g.id);
      groupItems.push({
        type: "group",
        id: g.id,
        name: g.name,
        avatar_url: g.avatar_url ?? null,
        last_message: last
          ? previewFrom(last)
          : "",
        last_time: last ? last.created_at : g.created_at,
        unread_count: unreadPerGroup.get(g.id) ?? 0,
      });
    }
  }

  const all = [...dmItems, ...groupItems].sort((a, b) => {
    const ta = a.last_time ? new Date(a.last_time).getTime() : 0;
    const tb = b.last_time ? new Date(b.last_time).getTime() : 0;
    return tb - ta;
  });

  return NextResponse.json({ success: true, conversations: all });
});
