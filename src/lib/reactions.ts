// src/lib/reactions.ts
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type MessageReaction = {
  emoji: string;
  count: number;
  users: string[]; // user IDs yang react dengan emoji ini
  me: boolean;     // apakah current user juga react dengan emoji ini
};

type ReactionTable = "group_message_reactions" | "dm_message_reactions";

/**
 * Ambil semua reaction untuk list message IDs, lalu group by emoji per message.
 * Hasil setiap row dapat field `reactions: MessageReaction[]`.
 */
export async function attachReactions<T extends { id: string }>(
  rows: T[],
  table: ReactionTable,
  currentUserId: string
): Promise<Array<T & { reactions: MessageReaction[] }>> {
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id);
  const { data } = await supabaseAdmin
    .from(table)
    .select("message_id, user_id, emoji")
    .in("message_id", ids);

  // byMessage[msgId] = Array<{emoji, user_id}>
  const byMessage = new Map<string, Array<{ emoji: string; user_id: string }>>();
  (data ?? []).forEach((r: any) => {
    if (!byMessage.has(r.message_id)) byMessage.set(r.message_id, []);
    byMessage.get(r.message_id)!.push({ emoji: r.emoji, user_id: r.user_id });
  });

  return rows.map((r) => {
    const raw = byMessage.get(r.id) ?? [];
    // Group by emoji
    const grouped = new Map<string, string[]>();
    raw.forEach((x) => {
      if (!grouped.has(x.emoji)) grouped.set(x.emoji, []);
      grouped.get(x.emoji)!.push(x.user_id);
    });
    // Konversi ke array, urut berdasarkan count terbanyak
    const reactions: MessageReaction[] = Array.from(grouped.entries())
      .map(([emoji, users]) => ({
        emoji,
        count: users.length,
        users,
        me: users.includes(currentUserId),
      }))
      .sort((a, b) => b.count - a.count);

    return { ...r, reactions };
  });
}