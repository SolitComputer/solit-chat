import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type CommunityRole = "admin" | "member" | null;

// Role user di sebuah komunitas (null = bukan anggota).
export async function communityRole(
  communityId: string,
  userId: string
): Promise<CommunityRole> {
  const { data } = await supabaseAdmin
    .from("chat_community_members")
    .select("role")
    .eq("community_id", communityId)
    .eq("user_id", userId)
    .maybeSingle();
  return ((data as any)?.role as CommunityRole) ?? null;
}

// Bisa kelola grup (approve/tolak permintaan gabung): owner grup ATAU admin komunitas.
export async function canManageGroup(groupId: string, userId: string): Promise<boolean> {
  const { data: gm } = await supabaseAdmin
    .from("chat_group_members")
    .select("role")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  if ((gm as any)?.role === "owner") return true;
  const { data: g } = await supabaseAdmin
    .from("chat_groups")
    .select("community_id")
    .eq("id", groupId)
    .maybeSingle();
  const cid = (g as any)?.community_id;
  if (!cid) return false;
  return (await communityRole(cid, userId)) === "admin";
}