import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { hiddenMessageIds } from "@/lib/hiddenMessages";

export const runtime = "nodejs";

// GET /api/search/messages?q=<kata> — cari pesan teks di SEMUA chat milik user:
//   - DM (messages) di mana user = pengirim/penerima
//   - Grup (group_messages) di grup yang user jadi anggota
// Pesan terhapus (is_deleted), "Hapus untuk saya" & pesan sebelum "Bersihkan Obrolan" (chat_cleared) tidak ikut.
// Read-only — tidak mengubah data apa pun.

const PER_SOURCE = 60;
const MAX_RESULTS = 50;

type Hit = {
  id: string;
  kind: "dm" | "group";
  peer_id: string;
  peer_name: string;
  sender_id: string;
  sender_name: string;
  snippet: string;
  created_at: string;
};

// Escape wildcard LIKE supaya input user dicari apa adanya.
function likePattern(q: string): string {
  return `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
}

// Potong isi pesan di sekitar kata yang dicari (biar konteksnya kelihatan).
function makeSnippet(content: string, q: string): string {
  const text = content.replace(/\s+/g, " ").trim();
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0 || text.length <= 140) return text.slice(0, 140);
  const start = Math.max(0, idx - 40);
  const out = text.slice(start, start + 140);
  return (start > 0 ? "…" : "") + out + (start + 140 < text.length ? "…" : "");
}

export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim().slice(0, 100);
  if (q.length < 2) {
    return NextResponse.json({ success: true, results: [] });
  }
  const pattern = likePattern(q);

  const [clearedRes, membersRes] = await Promise.all([
    supabaseAdmin.from("chat_cleared").select("peer_type, peer_id, cleared_at").eq("user_id", user.id),
    supabaseAdmin.from("chat_group_members").select("group_id").eq("user_id", user.id),
  ]);
  const clearedMap = new Map<string, string>();
  (clearedRes.data ?? []).forEach((r: any) => clearedMap.set(`${r.peer_type}:${r.peer_id}`, r.cleared_at));
  const groupIds = Array.from(new Set((membersRes.data ?? []).map((r: any) => r.group_id as string)));

  const dmPromise = supabaseAdmin
    .from("messages")
    .select("id, sender_id, receiver_id, content, created_at")
    .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`)
    .not("is_deleted", "is", true)
    .ilike("content", pattern)
    .order("created_at", { ascending: false })
    .limit(PER_SOURCE);

  const groupPromise =
    groupIds.length > 0
      ? supabaseAdmin
          .from("group_messages")
          .select("id, group_id, sender_id, sender_name, content, created_at")
          .in("group_id", groupIds)
          .not("is_deleted", "is", true)
          .ilike("content", pattern)
          .order("created_at", { ascending: false })
          .limit(PER_SOURCE)
      : Promise.resolve({ data: [] as any[], error: null });

  const [dmRes, grRes] = await Promise.all([dmPromise, groupPromise]);
  if (dmRes.error || grRes.error) {
    return NextResponse.json(
      { success: false, message: dmRes.error?.message ?? grRes.error?.message ?? "Gagal mencari" },
      { status: 500 }
    );
  }

  const notCleared = (key: string, createdAt: string) => {
    const c = clearedMap.get(key);
    return !c || new Date(createdAt).getTime() > new Date(c).getTime();
  };

  // "Hapus untuk saya" → jangan muncul di hasil pencarian.
  const hidden = await hiddenMessageIds(user.id);
  const dmRows = ((dmRes.data ?? []) as any[]).filter((m) => {
    if (hidden.has(m.id)) return false;
    const peer = m.sender_id === user.id ? m.receiver_id : m.sender_id;
    return notCleared(`dm:${peer}`, m.created_at);
  });
  const grRows = ((grRes.data ?? []) as any[]).filter(
    (m) => !hidden.has(m.id) && notCleared(`group:${m.group_id}`, m.created_at)
  );

  // Lengkapi nama: user (lawan DM + pengirim) & nama grup.
  const userIds = new Set<string>();
  dmRows.forEach((m) => {
    userIds.add(m.sender_id);
    userIds.add(m.receiver_id);
  });
  const gidsUsed = Array.from(new Set(grRows.map((m) => m.group_id as string)));
  const [usersRes, groupsRes] = await Promise.all([
    userIds.size > 0
      ? supabaseAdmin.from("users").select("id, name").in("id", Array.from(userIds))
      : Promise.resolve({ data: [] as any[] }),
    gidsUsed.length > 0
      ? supabaseAdmin.from("chat_groups").select("id, name").in("id", gidsUsed)
      : Promise.resolve({ data: [] as any[] }),
  ]);
  const userName = new Map<string, string>();
  (usersRes.data ?? []).forEach((u: any) => userName.set(u.id, u.name ?? "Pengguna"));
  const groupName = new Map<string, string>();
  (groupsRes.data ?? []).forEach((g: any) => groupName.set(g.id, g.name ?? "Grup"));

  const hits: Hit[] = [
    ...dmRows.map((m): Hit => {
      const peer = m.sender_id === user.id ? m.receiver_id : m.sender_id;
      return {
        id: m.id,
        kind: "dm",
        peer_id: peer,
        peer_name: peer === user.id ? `${user.name} (Anda)` : userName.get(peer) ?? "Pengguna",
        sender_id: m.sender_id,
        sender_name: m.sender_id === user.id ? "Anda" : userName.get(m.sender_id) ?? "Pengguna",
        snippet: makeSnippet(m.content ?? "", q),
        created_at: m.created_at,
      };
    }),
    ...grRows.map((m): Hit => ({
      id: m.id,
      kind: "group",
      peer_id: m.group_id,
      peer_name: groupName.get(m.group_id) ?? "Grup",
      sender_id: m.sender_id,
      sender_name: m.sender_id === user.id ? "Anda" : m.sender_name ?? "Pengguna",
      snippet: makeSnippet(m.content ?? "", q),
      created_at: m.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, MAX_RESULTS);

  return NextResponse.json({ success: true, results: hits });
});
