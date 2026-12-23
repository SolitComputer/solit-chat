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