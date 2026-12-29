// Pesan sistem grup (tabel chat_group_events — BUKAN group_messages, biar POS
// nggak ikut menampilkannya). Server-only (pakai supabaseAdmin).
// Semua fungsi "lunak": kalau tabel/kolom belum dibuat (migrasi belum dijalankan)
// cuma di-log, alur utama (ganti foto/nama, kelola anggota, ambil pesan) tetap jalan.
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const GROUP_EVENT_TYPES = [
  "avatar_changed",
  "avatar_removed",
  "name_changed",
  "member_added",
  "member_removed",
  "member_left",
  "owner_added",
  "owner_removed",
  "group_created",
  "description_changed",
  "description_removed",
] as const;
export type GroupEventType = (typeof GROUP_EVENT_TYPES)[number];

export type GroupEvent = {
  id: string;
  group_id: string;
  actor_id: string | null;
  actor_name: string;
  event_type: GroupEventType;
  detail: string | null; // name_changed/group_created → nama grup; member_* / owner_* → nama anggota target
  target_id: string | null; // member_added/removed, owner_added/removed → user target
  created_at: string;
};

type Actor = { id: string; name: string };

export async function recordGroupEvent(
  groupId: string,
  actor: Actor,
  type: GroupEventType,
  detail: string | null = null
): Promise<void> {
  const row: Record<string, unknown> = {
    group_id: groupId,
    actor_id: actor.id,
    actor_name: actor.name || "Seseorang",
    event_type: type,
  };
  if (detail !== null) row.detail = detail;
  const { error } = await supabaseAdmin.from("chat_group_events").insert(row);
  if (error) console.warn("[groupEvents] gagal mencatat event:", error.message);
}

/**
 * Event anggota (tambah/keluarkan), 1 baris per target dalam SATU insert →
 * created_at sama, jadi di chat digabung jadi 1 baris ("X menambahkan A, B, dan C").
 * Nama target diambil dari tabel users (bukan dari body request).
 */
export async function recordMemberEvents(
  groupId: string,
  actor: Actor,
  type: "member_added" | "member_removed" | "owner_added" | "owner_removed",
  targetIds: string[]
): Promise<void> {
  if (targetIds.length === 0) return;
  const { data: users } = await supabaseAdmin.from("users").select("id, name").in("id", targetIds);
  const nameOf = new Map<string, string>(((users ?? []) as any[]).map((u) => [u.id, u.name]));
  const rows = targetIds.map((tid) => ({
    group_id: groupId,
    actor_id: actor.id,
    actor_name: actor.name || "Seseorang",
    event_type: type,
    target_id: tid,
    detail: nameOf.get(tid) ?? "Anggota",
  }));
  const { error } = await supabaseAdmin.from("chat_group_events").insert(rows);
  if (error) console.warn("[groupEvents] gagal mencatat event anggota:", error.message);
}

/** Bersihkan event saat grup dibubarkan (lunak). */
export async function deleteGroupEvents(groupId: string): Promise<void> {
  const { error } = await supabaseAdmin.from("chat_group_events").delete().eq("group_id", groupId);
  if (error) console.warn("[groupEvents] gagal hapus event:", error.message);
}

const BASE = "id, group_id, actor_id, actor_name, event_type, created_at";
// Kolom tambahan datang dari migrasi terpisah → coba yang terlengkap dulu.
const COLSETS = [`${BASE}, detail, target_id`, `${BASE}, detail`, BASE];

/** Event grup dalam rentang waktu (after < created_at < before, created_at <= until). */
export async function listGroupEvents(
  groupId: string,
  range: { after?: string | null; before?: string | null; until?: string | null }
): Promise<GroupEvent[]> {
  const run = (cols: string) => {
    let q = supabaseAdmin.from("chat_group_events").select(cols).eq("group_id", groupId);
    if (range.after) q = q.gt("created_at", range.after);
    if (range.before) q = q.lt("created_at", range.before);
    if (range.until) q = q.lte("created_at", range.until);
    return q.order("created_at", { ascending: true }).limit(200);
  };
  let data: unknown[] | null = null;
  let lastErr: string | null = null;
  for (const cols of COLSETS) {
    const res = await run(cols);
    if (!res.error) {
      data = (res.data ?? []) as unknown[];
      lastErr = null;
      break;
    }
    lastErr = res.error.message;
  }
  if (lastErr || !data) {
    console.warn("[groupEvents] gagal mengambil event:", lastErr);
    return [];
  }
  return (data as GroupEvent[])
    .filter((e) => (GROUP_EVENT_TYPES as readonly string[]).includes(e.event_type))
    .map((e) => ({ ...e, detail: e.detail ?? null, target_id: e.target_id ?? null }));
}

/**
 * Event terbaru per grup (buat preview daftar chat). Dikembalikan urut
 * terbaru → lama, maks ~300 baris total; pemanggil yang memilih per grup.
 * Lunak: gagal / tabel belum ada → [].
 */
export async function recentGroupEvents(groupIds: string[]): Promise<GroupEvent[]> {
  if (groupIds.length === 0) return [];
  for (const cols of COLSETS) {
    const res = await supabaseAdmin
      .from("chat_group_events")
      .select(cols)
      .in("group_id", groupIds)
      .order("created_at", { ascending: false })
      .limit(300);
    if (!res.error) {
      return ((res.data ?? []) as unknown as GroupEvent[])
        .filter((e) => (GROUP_EVENT_TYPES as readonly string[]).includes(e.event_type))
        .map((e) => ({ ...e, detail: e.detail ?? null, target_id: e.target_id ?? null }));
    }
  }
  return [];
}
