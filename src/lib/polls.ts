import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type PollOption = {
  id: string;
  text: string;
  position: number;
  votes: number;
};

export type Poll = {
  id: string;
  question: string;
  allow_multiple: boolean;
  created_by: string | null;
  created_at: string;
  options: PollOption[];
  total_votes: number;
  my_votes: string[]; // option ids
};

// Ambil detail poll untuk satu set poll_id + votes user saat ini.
export async function loadPolls(pollIds: string[], userId: string): Promise<Map<string, Poll>> {
  const map = new Map<string, Poll>();
  const ids = Array.from(new Set(pollIds.filter((x): x is string => !!x)));
  if (ids.length === 0) return map;

  const [{ data: polls }, { data: opts }, { data: votes }] = await Promise.all([
    supabaseAdmin
      .from("chat_polls")
      .select("id, question, allow_multiple, created_by, created_at")
      .in("id", ids),
    supabaseAdmin
      .from("chat_poll_options")
      .select("id, poll_id, text, position")
      .in("poll_id", ids)
      .order("position", { ascending: true }),
    supabaseAdmin
      .from("chat_poll_votes")
      .select("poll_id, option_id, user_id")
      .in("poll_id", ids),
  ]);

  const voteCount = new Map<string, number>(); // option_id -> count
  const totalPerPoll = new Map<string, number>();
  const mine = new Map<string, Set<string>>(); // poll_id -> set(option_id)
  (votes ?? []).forEach((v: any) => {
    voteCount.set(v.option_id, (voteCount.get(v.option_id) ?? 0) + 1);
    totalPerPoll.set(v.poll_id, (totalPerPoll.get(v.poll_id) ?? 0) + 1);
    if (v.user_id === userId) {
      if (!mine.has(v.poll_id)) mine.set(v.poll_id, new Set());
      mine.get(v.poll_id)!.add(v.option_id);
    }
  });

  const optsByPoll = new Map<string, PollOption[]>();
  (opts ?? []).forEach((o: any) => {
    const arr = optsByPoll.get(o.poll_id) ?? [];
    arr.push({
      id: o.id,
      text: o.text,
      position: o.position,
      votes: voteCount.get(o.id) ?? 0,
    });
    optsByPoll.set(o.poll_id, arr);
  });

  (polls ?? []).forEach((p: any) => {
    const options = (optsByPoll.get(p.id) ?? []).sort((a, b) => a.position - b.position);
    map.set(p.id, {
      id: p.id,
      question: p.question,
      allow_multiple: !!p.allow_multiple,
      created_by: p.created_by,
      created_at: p.created_at,
      options,
      total_votes: totalPerPoll.get(p.id) ?? 0,
      my_votes: Array.from(mine.get(p.id) ?? new Set<string>()),
    });
  });

  return map;
}

// Lampirkan field `poll` ke tiap pesan yang punya `poll_id`.
export async function attachPolls<T extends { poll_id?: string | null }>(
  rows: T[],
  userId: string
): Promise<Array<T & { poll?: Poll | null }>> {
  const ids = rows.map((r) => r.poll_id).filter((x): x is string => !!x);
  if (ids.length === 0) return rows.map((r) => ({ ...r, poll: null }));
  const map = await loadPolls(ids, userId);
  return rows.map((r) => ({
    ...r,
    poll: r.poll_id ? map.get(r.poll_id) ?? null : null,
  }));
}
