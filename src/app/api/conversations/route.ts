import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";
import { previewFrom } from "@/lib/msgPreview";
import { isMutedUntil } from "@/lib/convState";
import { hiddenMessageIds } from "@/lib/hiddenMessages";
import { recentGroupEvents } from "@/lib/groupEvents";
import { groupEventText, isGroupEventVisibleTo, mergeMemberEvents } from "@/lib/groupEventText";

export const runtime = "nodejs";

// Phase 3B: Reaction terbaru per conversation. Kalau lebih baru dari last_message,
// UI sidebar tampilin "You/Nama reacted X to: ..." ala WA Web.
type LastReaction = {
  emoji: string;
  reactor_id: string;
  reactor_name: string;
  is_mine: boolean;              // react dari current user?
  target_msg_content: string;    // preview content pesan yang di-react
  target_msg_sender_id: string;  // buat deteksi "to your message"
  created_at: string;
};

type ConvItem = {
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
  // Tandai belum dibaca (manual) & bisukan notifikasi — per-user.
  marked_unread?: boolean;
  muted_until?: string | null;
  last_outgoing?: boolean;
  last_status?: "sent" | "delivered" | "read";
  last_reaction?: LastReaction | null;
};

// previewFrom dipindah ke src/lib/msgPreview.ts (dipakai bareng notifikasi push).

// Phase 3B: Helper — ambil reaction terbaru per peer DM → attach ke items.
async function attachLastReactionToDM(
  items: ConvItem[],
  dmMsgs: any[],
  userId: string
) {
  if (items.length === 0 || dmMsgs.length === 0) return;
  const ids = dmMsgs.map((m) => m.id);
  const { data: reactions } = await supabaseAdmin
    .from("dm_message_reactions")
    .select("message_id, user_id, emoji, created_at")
    .in("message_id", ids)
    .order("created_at", { ascending: false });
  if (!reactions || reactions.length === 0) return;

  const msgMap = new Map<string, any>();
  dmMsgs.forEach((m) => msgMap.set(m.id, m));
  const reactorIds = Array.from(new Set(reactions.map((r: any) => r.user_id)));
  const { data: reactors } = await supabaseAdmin
    .from("users")
    .select("id, name")
    .in("id", reactorIds);
  const reactorNames = new Map<string, string>();
  (reactors ?? []).forEach((u: any) => reactorNames.set(u.id, u.name ?? ""));

  // Terbaru per peer (karena sudah di-order desc)
  const peerReaction = new Map<string, LastReaction>();
  for (const r of reactions as any[]) {
    const msg = msgMap.get(r.message_id);
    if (!msg) continue;
    const other = msg.sender_id === userId ? msg.receiver_id : msg.sender_id;
    if (!other || peerReaction.has(other)) continue;
    peerReaction.set(other, {
      emoji: r.emoji,
      reactor_id: r.user_id,
      reactor_name: reactorNames.get(r.user_id) ?? "",
      is_mine: r.user_id === userId,
      target_msg_content: previewFrom(msg),
      target_msg_sender_id: msg.sender_id,
      created_at: r.created_at,
    });
  }

  for (const item of items) {
    const reaction = peerReaction.get(item.id);
    if (!reaction) continue;
    // 🐛 FIX BUG: HANYA attach last_reaction kalau reaction lebih baru dari pesan terakhir.
    //
    // Sebelumnya: last_reaction selalu attached meski pesan baru sudah dikirim
    // SETELAH reaction. Hasilnya: Sidebar preview stuck tampil "Kamu reaksi X ke:..."
    // padahal user baru kirim pesan beberapa menit yang lalu.
    //
    // Sekarang: reaction skip attach kalau pesan terakhir lebih baru → Sidebar
    // ternary `c.last_reaction ? ... : ...` otomatis fallback ke preview pesan.
    //
    // Sorting last_time tetap pakai yg lebih baru (sama kayak sebelumnya).
    if (!item.last_time || reaction.created_at > item.last_time) {
      item.last_reaction = reaction;
      item.last_time = reaction.created_at;
    }
    // Else: skip attach — pesan terakhir lebih baru, biarin preview tetap pesan.
  }
}

// Phase 3B: Helper — ambil reaction terbaru per group → attach ke items.
async function attachLastReactionToGroups(
  items: ConvItem[],
  gMsgs: any[],
  userId: string
) {
  if (items.length === 0 || gMsgs.length === 0) return;
  const ids = gMsgs.map((m) => m.id);
  const { data: reactions } = await supabaseAdmin
    .from("group_message_reactions")
    .select("message_id, user_id, emoji, created_at")
    .in("message_id", ids)
    .order("created_at", { ascending: false });
  if (!reactions || reactions.length === 0) return;

  const msgMap = new Map<string, any>();
  gMsgs.forEach((m) => msgMap.set(m.id, m));
  const reactorIds = Array.from(new Set(reactions.map((r: any) => r.user_id)));
  const { data: reactors } = await supabaseAdmin
    .from("users")
    .select("id, name")
    .in("id", reactorIds);
  const reactorNames = new Map<string, string>();
  (reactors ?? []).forEach((u: any) => reactorNames.set(u.id, u.name ?? ""));

  const groupReaction = new Map<string, LastReaction>();
  for (const r of reactions as any[]) {
    const msg = msgMap.get(r.message_id);
    if (!msg) continue;
    if (groupReaction.has(msg.group_id)) continue;
    groupReaction.set(msg.group_id, {
      emoji: r.emoji,
      reactor_id: r.user_id,
      reactor_name: reactorNames.get(r.user_id) ?? "",
      is_mine: r.user_id === userId,
      target_msg_content: previewFrom(msg),
      target_msg_sender_id: msg.sender_id,
      created_at: r.created_at,
    });
  }

  for (const item of items) {
    const reaction = groupReaction.get(item.id);
    if (!reaction) continue;
    // 🐛 FIX BUG: Logic identik dengan attachLastReactionToDM di atas —
    // reaksi di grup juga HARUS kalah sama pesan grup yang lebih baru.
    // Tanpa fix ini: preview grup juga stuck di reaksi lama padahal ada pesan baru.
    if (!item.last_time || reaction.created_at > item.last_time) {
      item.last_reaction = reaction;
      item.last_time = reaction.created_at;
    }
  }
}

export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const archivedParam = searchParams.get("archived");
  const wantArchived = archivedParam === "1" || archivedParam === "true";

  // State pin/arsip per-user
  // select("*") → aman walau kolom marked_unread_at / muted_until belum dimigrasi.
  const { data: states } = await supabaseAdmin
    .from("chat_conversation_states")
    .select("*")
    .eq("user_id", user.id);
  const stateMap = new Map<
    string,
    { pinned_at: string | null; archived_at: string | null; marked_unread_at: string | null; muted_until: string | null }
  >();
  (states ?? []).forEach((s: any) => {
    stateMap.set(`${s.peer_type}:${s.peer_id}`, {
      pinned_at: s.pinned_at,
      archived_at: s.archived_at,
      marked_unread_at: s.marked_unread_at ?? null,
      muted_until: isMutedUntil(s.muted_until) ? s.muted_until : null,
    });
  });

  // Penanda "bersihkan obrolan" per-user (poin 11) — sembunyikan pesan lama dari
  // preview & hitungan unread.
  const { data: cleared } = await supabaseAdmin
    .from("chat_cleared")
    .select("peer_type, peer_id, cleared_at")
    .eq("user_id", user.id);
  const clearedMap = new Map<string, string>();
  (cleared ?? []).forEach((c: any) =>
    clearedMap.set(`${c.peer_type}:${c.peer_id}`, c.cleared_at)
  );
  const isCleared = (key: string, createdAt: string): boolean => {
    const t = clearedMap.get(key);
    return !!t && new Date(createdAt) <= new Date(t);
  };
  // "Hapus untuk saya" — pesan yang disembunyikan user tidak jadi preview / unread.
  const hiddenIds = await hiddenMessageIds(user.id);

  // DM
  const { data: dmRows, error: dmErr } = await supabaseAdmin
    .from("messages")
    .select(
      "id, sender_id, receiver_id, content, is_read, is_deleted, created_at, attachment_type, attachment_name, poll_id"
    )
    .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
    .order("created_at", { ascending: false })
    .limit(500);
  if (dmErr) {
    return NextResponse.json({ success: false, message: dmErr.message }, { status: 500 });
  }

  const dmByOther = new Map<string, { last: any; unread: number }>();
  for (const m of dmRows ?? []) {
    const other = m.sender_id === user.id ? m.receiver_id : m.sender_id;
    if (!other) continue;
    if (isCleared(`dm:${other}`, m.created_at)) continue; // disembunyikan oleh "bersihkan obrolan"
    if (hiddenIds.has(m.id)) continue; // "hapus untuk saya"
    const slot = dmByOther.get(other);
    if (!slot) {
      dmByOther.set(other, {
        last: m,
        unread:
          m.receiver_id === user.id && m.sender_id !== user.id && m.is_read === false ? 1 : 0,
      });
    } else if (m.receiver_id === user.id && m.sender_id !== user.id && m.is_read === false) {
      slot.unread += 1;
    }
  }

  const otherIds = Array.from(dmByOther.keys());
  const userMap = new Map<string, { id: string; name: string; role: string; profile_photo_url: string | null }>();
  // Foto profil DM disimpan sebagai STORAGE PATH di private bucket.
  // Tanpa signed URL, <img src="users/xxx/foto.jpg"> di Sidebar → 404 → fallback inisial.
  // Pola ini identik dengan sign avatar grup di bawah — biar konsisten & avatar DM muncul.
  const dmAvatarMap = new Map<string, string>();
  if (otherIds.length > 0) {
    const { data: users } = await supabaseAdmin
      .from("users")
      .select("id, name, role, profile_photo_url")
      .in("id", otherIds);
    (users ?? []).forEach((u: any) => userMap.set(u.id, u));

    // Kumpulin path avatar yang butuh di-sign (skip URL penuh http/https).
    const dmAvatarPaths = (users ?? [])
      .map((u: any) => u.profile_photo_url)
      .filter(
        (u: any): u is string =>
          typeof u === "string" && u.length > 0 && !/^https?:\/\//i.test(u)
      );
    if (dmAvatarPaths.length > 0) {
      const { data: signed } = await supabaseAdmin.storage
        .from(CHAT_BUCKET)
        .createSignedUrls(Array.from(new Set(dmAvatarPaths)), 3600);
      (signed ?? []).forEach((s: any) => {
        if (s?.path && s?.signedUrl) dmAvatarMap.set(s.path, s.signedUrl);
      });
    }
  }
  const resolveDmAvatar = (u: string | null | undefined): string | null => {
    if (!u) return null;
    if (/^https?:\/\//i.test(u)) return u; // URL eksternal → pakai apa adanya
    return dmAvatarMap.get(u) ?? null;     // path → signed URL; nggak ketemu → null
  };

  const dmItems: ConvItem[] = [];
  dmByOther.forEach((v, otherId) => {
    const u = userMap.get(otherId);
    if (!u) return;
    const st = stateMap.get(`dm:${otherId}`);
    dmItems.push({
      type: "dm",
      id: otherId,
      name: u.name,
      profile_photo_url: resolveDmAvatar(u.profile_photo_url),
      last_message: previewFrom(v.last),
      last_time: v.last.created_at,
      unread_count: v.unread,
      pinned_at: st?.pinned_at ?? null,
      archived_at: st?.archived_at ?? null,
      marked_unread: !!st?.marked_unread_at,
      muted_until: st?.muted_until ?? null,
      last_outgoing: v.last.sender_id === user.id,
      last_status:
        v.last.sender_id === user.id ? (v.last.is_read ? "read" : "delivered") : undefined,
    });
  });

  // Phase 3B: attach reaction terbaru per DM
  await attachLastReactionToDM(dmItems, dmRows ?? [], user.id);

  // Group
  const { data: gmRows, error: gmErr } = await supabaseAdmin
    .from("chat_group_members")
    .select(
          "group_id, role, chat_groups!inner(id,name,description,avatar_url,created_by,created_at,is_default,is_announcement)"
    )
    .eq("user_id", user.id);
  if (gmErr) {
    return NextResponse.json({ success: false, message: gmErr.message }, { status: 500 });
  }

   const myGroups = (gmRows ?? [])
    .map((r: any) => ({ ...r.chat_groups, my_role: r.role }))
    .filter((g: any) => g && !g.is_default && !g.is_announcement);

  const groupItems: ConvItem[] = [];
  if (myGroups.length > 0) {
    const gids = myGroups.map((g: any) => g.id);

    // Path foto grup → signed URL 1 jam (poin 2, biar tampil di daftar chat).
    const avatarPaths = myGroups
      .map((g: any) => g.avatar_url)
      .filter(
        (u: any): u is string =>
          typeof u === "string" && u.length > 0 && !/^https?:\/\//i.test(u)
      );
    const avatarMap = new Map<string, string>();
    if (avatarPaths.length > 0) {
      const { data: signed } = await supabaseAdmin.storage
        .from(CHAT_BUCKET)
        .createSignedUrls(Array.from(new Set(avatarPaths)), 3600);
      (signed ?? []).forEach((s: any) => {
        if (s?.path && s?.signedUrl) avatarMap.set(s.path, s.signedUrl);
      });
    }
    const resolveAvatar = (u: string | null): string | null => {
      if (!u) return null;
      if (/^https?:\/\//i.test(u)) return u;
      return avatarMap.get(u) ?? null;
    };

    const { data: lastReads } = await supabaseAdmin
      .from("chat_group_last_read")
      .select("group_id, last_read_at")
      .eq("user_id", user.id)
      .in("group_id", gids);
    const lastReadMap = new Map<string, string>();
    (lastReads ?? []).forEach((r: any) => lastReadMap.set(r.group_id, r.last_read_at));

    const { data: allMsgs } = await supabaseAdmin
      .from("group_messages")
      .select(
        "id, group_id, sender_id, content, is_deleted, created_at, attachment_type, attachment_name, poll_id"
      )
      .in("group_id", gids)
      .order("created_at", { ascending: false })
      .limit(1000);

    const lastPerGroup = new Map<string, any>();
    for (const m of allMsgs ?? []) {
      if (isCleared(`group:${m.group_id}`, m.created_at)) continue;
      if (hiddenIds.has(m.id)) continue; // "hapus untuk saya"
      if (!lastPerGroup.has(m.group_id)) lastPerGroup.set(m.group_id, m);
    }

    const unreadPerGroup = new Map<string, number>();
    for (const m of allMsgs ?? []) {
      if (m.sender_id === user.id) continue;
      if (isCleared(`group:${m.group_id}`, m.created_at)) continue;
      if (hiddenIds.has(m.id)) continue;
      const lr = lastReadMap.get(m.group_id);
      if (!lr || new Date(m.created_at) > new Date(lr)) {
        unreadPerGroup.set(m.group_id, (unreadPerGroup.get(m.group_id) ?? 0) + 1);
      }
    }

    for (const g of myGroups) {
      const last = lastPerGroup.get(g.id);
      const st = stateMap.get(`group:${g.id}`);
      groupItems.push({
        type: "group",
        id: g.id,
        name: g.name,
        avatar_url: resolveAvatar(g.avatar_url ?? null),
        last_message: last ? previewFrom(last) : "",
        last_time: last ? last.created_at : g.created_at,
        unread_count: unreadPerGroup.get(g.id) ?? 0,
        pinned_at: st?.pinned_at ?? null,
        archived_at: st?.archived_at ?? null,
        marked_unread: !!st?.marked_unread_at,
        muted_until: st?.muted_until ?? null,
        last_outgoing: last ? last.sender_id === user.id : false,
        last_status: last && last.sender_id === user.id ? "delivered" : undefined,
      });
    }

    // Phase 3B: attach reaction terbaru per group
    await attachLastReactionToGroups(groupItems, allMsgs ?? [], user.id);

    // Pesan sistem grup ("X mengubah foto grup ini", dll) jadi preview kalau
    // lebih baru dari pesan/reaksi terakhir (ala WA). Nggak nambah unread.
    const evs = (await recentGroupEvents(gids)).filter(
      (e) => isGroupEventVisibleTo(e, user.id) && !isCleared(`group:${e.group_id}`, e.created_at)
    );
    const evByGroup = new Map<string, typeof evs>();
    for (const e of evs) {
      const list = evByGroup.get(e.group_id) ?? [];
      // Cuma event terbaru per grup (+ baris lain yang dicatat bareng, mis. tambah 3 orang).
      if (list.length === 0 || (list[0].created_at === e.created_at && list[0].event_type === e.event_type)) {
        list.push(e);
        evByGroup.set(e.group_id, list);
      }
    }
    for (const item of groupItems) {
      const batch = evByGroup.get(item.id);
      if (!batch || batch.length === 0) continue;
      const evAt = Date.parse(batch[0].created_at);
      const lastAt = item.last_time ? Date.parse(item.last_time) : 0;
      if (!(evAt > lastAt)) continue;
      const merged = mergeMemberEvents([...batch].reverse())[0];
      const text = merged ? groupEventText(merged, user.id) : null;
      if (!text) continue;
      item.last_message = text;
      item.last_time = batch[0].created_at;
      item.last_outgoing = false;
      item.last_status = undefined;
      item.last_reaction = null;
    }
  }

  // Filter berdasarkan arsip/tidak
  const all = [...dmItems, ...groupItems].filter((c) =>
    wantArchived ? !!c.archived_at : !c.archived_at
  );

  // Sort: pin dulu, lalu last_time desc. Di dalam pin: pinned_at desc.
  all.sort((a, b) => {
    const pa = a.pinned_at ? new Date(a.pinned_at).getTime() : 0;
    const pb = b.pinned_at ? new Date(b.pinned_at).getTime() : 0;
    if (pa !== pb) return pb - pa;
    const ta = a.last_time ? new Date(a.last_time).getTime() : 0;
    const tb = b.last_time ? new Date(b.last_time).getTime() : 0;
    return tb - ta;
  });

  // Hitung jumlah arsip (buat badge di sidebar)
  const archivedCount = [...dmItems, ...groupItems].filter((c) => !!c.archived_at).length;

  return NextResponse.json({
    success: true,
    conversations: all,
    archived_count: archivedCount,
  });
});
