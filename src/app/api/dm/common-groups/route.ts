import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Foto grup disimpan sebagai path storage (bucket private) → ubah ke signed URL 1 jam.
// URL eksternal (http) dilewatkan apa adanya.
async function signAvatar(url: string | null): Promise<string | null> {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const { data } = await supabaseAdmin.storage
    .from(CHAT_BUCKET)
    .createSignedUrl(url, 3600);
  return data?.signedUrl ?? null;
}

// GET /api/dm/common-groups?with=<peerUserId>
// Balikin grup yang DUA-DUANYA (saya + peer) jadi anggota.
export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const peer = searchParams.get("with") ?? "";
  if (!UUID.test(peer)) {
    return NextResponse.json(
      { success: false, message: "Parameter 'with' tidak valid" },
      { status: 400 }
    );
  }
  if (peer === user.id) {
    return NextResponse.json({ success: true, groups: [] });
  }

  // 1) Grup yang diikuti si peer
  const { data: peerRows } = await supabaseAdmin
    .from("chat_group_members")
    .select("group_id")
    .eq("user_id", peer);
  const peerGroupIds = (peerRows ?? []).map((r: any) => r.group_id);
  if (peerGroupIds.length === 0) {
    return NextResponse.json({ success: true, groups: [] });
  }

  // 2) Dari grup peer, ambil yang SAYA juga anggotanya
  const { data: myRows } = await supabaseAdmin
    .from("chat_group_members")
    .select("group_id")
    .eq("user_id", user.id)
    .in("group_id", peerGroupIds);
  const commonIds = (myRows ?? []).map((r: any) => r.group_id);
  if (commonIds.length === 0) {
    return NextResponse.json({ success: true, groups: [] });
  }

  // 3) Detail grup + sign avatar
  const { data: groups } = await supabaseAdmin
    .from("chat_groups")
    .select("id, name, avatar_url")
    .in("id", commonIds)
    .order("name");

  const out = await Promise.all(
    (groups ?? []).map(async (g: any) => ({
      id: g.id,
      name: g.name,
      avatar_url: await signAvatar(g.avatar_url ?? null),
    }))
  );

  return NextResponse.json({ success: true, groups: out });
});