import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { communityRole } from "@/lib/community";
import { sendPushToUsers } from "@/lib/push";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/groups/[id]/join — minta gabung grup (dalam komunitas).
export const POST = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }

  const { data: g } = await supabaseAdmin
    .from("chat_groups")
    .select("community_id, is_announcement")
    .eq("id", id)
    .maybeSingle();
  if (!g || !(g as any).community_id || (g as any).is_announcement) {
    return NextResponse.json({ success: false, message: "Grup ini tidak menerima permintaan gabung" }, { status: 400 });
  }

  // Peminta harus anggota komunitasnya.
  const role = await communityRole((g as any).community_id, user.id);
  if (!role) {
    return NextResponse.json({ success: false, message: "Kamu bukan anggota komunitas ini" }, { status: 403 });
  }

  // Sudah jadi anggota grup?
  const { data: already } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (already) {
    return NextResponse.json({ success: false, message: "Kamu sudah jadi anggota grup ini" }, { status: 400 });
  }

  // Upsert jadi pending (re-request setelah ditolak → pending lagi).
  const { error } = await supabaseAdmin
    .from("chat_group_join_requests")
    .upsert(
      { group_id: id, user_id: user.id, status: "pending", created_at: new Date().toISOString(), decided_at: null, decided_by: null },
      { onConflict: "group_id,user_id" }
    );
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  // Push ke yang bisa meng-ACC: owner grup + admin komunitas (kecuali peminta).
  (async () => {
    try {
      const mgrs = new Set<string>();
      const { data: owners } = await supabaseAdmin
        .from("chat_group_members").select("user_id").eq("group_id", id).eq("role", "owner");
      (owners ?? []).forEach((o: any) => mgrs.add(o.user_id));
      const { data: admins } = await supabaseAdmin
        .from("chat_community_members").select("user_id").eq("community_id", (g as any).community_id).eq("role", "admin");
      (admins ?? []).forEach((a: any) => mgrs.add(a.user_id));
      mgrs.delete(user.id);
      const targets = Array.from(mgrs);
      if (targets.length > 0) {
        const { data: gg } = await supabaseAdmin.from("chat_groups").select("name").eq("id", id).maybeSingle();
        await sendPushToUsers(targets, {
          title: "Permintaan gabung grup",
          body: `${user.name} ingin bergabung ke ${(gg as any)?.name ?? "grup"}`,
          data: { type: "join_request", groupId: id, url: `/communities/${(g as any).community_id}` },
        });
      }
    } catch {
      /* noop — notif gagal jangan ganggu response */
    }
  })();

  return NextResponse.json({ success: true, status: "pending" });
});