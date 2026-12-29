// Teks pesan sistem grup (chat_group_events) — pure (tanpa import server),
// dipakai bareng di GroupRoom (baris info di chat) & /api/conversations
// (preview di daftar chat) supaya teksnya selalu sama.

export type GroupEventItem = {
  id: string;
  actor_id: string | null;
  actor_name: string;
  event_type: string;
  detail?: string | null;
  target_id?: string | null;
  created_at: string;
  // Hasil gabung event anggota yang dicatat bareng (mis. tambah 3 orang sekaligus).
  targets?: Array<{ id: string | null; name: string }>;
};

// Tambah/keluarkan beberapa anggota sekaligus = beberapa baris dengan aktor, tipe,
// dan created_at yang sama → digabung jadi 1 baris pesan sistem.
export function mergeMemberEvents(list: GroupEventItem[]): GroupEventItem[] {
  const out: GroupEventItem[] = [];
  for (const ev of list) {
    const isMember = ev.event_type === "member_added" || ev.event_type === "member_removed";
    const target = { id: ev.target_id ?? null, name: ev.detail || "Anggota" };
    const last = out[out.length - 1];
    if (
      isMember &&
      last &&
      last.event_type === ev.event_type &&
      last.actor_id === ev.actor_id &&
      last.created_at === ev.created_at
    ) {
      last.targets = [...(last.targets ?? []), target];
      continue;
    }
    out.push(isMember ? { ...ev, targets: [target] } : ev);
  }
  return out;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")}, dan ${names[names.length - 1]}`;
}

export function groupEventText(ev: GroupEventItem, me: string | null): string | null {
  const actor = me && ev.actor_id === me ? "Kamu" : ev.actor_name || "Seseorang";
  if (ev.event_type === "avatar_changed") return `${actor} mengubah foto grup ini`;
  if (ev.event_type === "avatar_removed") return `${actor} menghapus foto grup ini`;
  if (ev.event_type === "member_added" || ev.event_type === "member_removed") {
    const raw = ev.targets ?? [{ id: ev.target_id ?? null, name: ev.detail || "Anggota" }];
    // "Kamu" ditaruh paling depan (gaya WA: "X menambahkan Kamu, A, dan B").
    const names = [
      ...raw.filter((t) => me && t.id === me).map(() => "Kamu"),
      ...raw.filter((t) => !(me && t.id === me)).map((t) => t.name),
    ];
    const verb = ev.event_type === "member_added" ? "menambahkan" : "mengeluarkan";
    return `${actor} ${verb} ${joinNames(names)}`;
  }
  if (ev.event_type === "member_left") return `${actor} keluar`;
  if (ev.event_type === "owner_added" || ev.event_type === "owner_removed") {
    // Server cuma mengirim event ini ke orangnya sendiri (ala WA "Kamu sekarang admin").
    return ev.event_type === "owner_added" ? "Kamu sekarang owner grup" : "Kamu bukan lagi owner grup";
  }
  if (ev.event_type === "group_created") {
    return ev.detail ? `${actor} membuat grup "${ev.detail}"` : `${actor} membuat grup ini`;
  }
  if (ev.event_type === "description_changed") return `${actor} mengubah deskripsi grup`;
  if (ev.event_type === "description_removed") return `${actor} menghapus deskripsi grup`;
  if (ev.event_type === "name_changed") {
    return ev.detail ? `${actor} mengubah nama grup menjadi "${ev.detail}"` : `${actor} mengubah nama grup`;
  }
  return null;
}

/**
 * Event yang boleh dilihat user ini. Ala WA: kabar jadi/berhenti owner cuma
 * untuk orang yang bersangkutan.
 */
export function isGroupEventVisibleTo(
  ev: { event_type: string; target_id?: string | null },
  userId: string
): boolean {
  if (ev.event_type === "owner_added" || ev.event_type === "owner_removed") return ev.target_id === userId;
  return true;
}
