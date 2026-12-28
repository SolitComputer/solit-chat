"use client";
import { getSupabaseClient } from "@/lib/supabaseClient";
import type { RealtimeChannel } from "@supabase/supabase-js";

// Supabase Realtime: SATU channel per topic, dipakai bersama antar komponen
// via refcount. Mencegah bug lama di mana `supabase.channel(topic)` dipanggil
// berulang-ulang untuk topic yang SUDAH subscribe (DmRoom/GroupRoom/Sidebar)
// lalu `removeChannel` channel transient tersebut merusak subscription
// yang aktif — akibatnya pesan baru tidak masuk & centang baca macet.
//
// Pola pemakaian:
//   const release = acquireTopic("dm:a:b", { new: () => load(), read: () => load() });
//   // ... komponen jalan ...
//   release();            // di cleanup useEffect
//
//   broadcastTopic("dm:a:b", "new", { by: me });  // fire-and-forget
//
// Catatan: isi data tetap diambil via API ter-auth; broadcast hanya sinyal.

type Handler = (payload: Record<string, any>) => void;
export type HandlerSet = Partial<Record<string, Handler>>;

type Entry = {
  channel: RealtimeChannel;
  refCount: number;
  sets: HandlerSet[];
};

// Event names yang dipakai aplikasi (register sekali saat channel dibuat,
// fan-out ke semua handler set — handler set yang baru tinggal nempel ke list).
const EVENTS = [
  "new",
  "read",
  "edited",
  "deleted",
  "pinned",
  "voted",
  "members",
  "inbox",
  "reaction",
  "typing", // indikator "sedang mengetik…" (useTyping.ts) — sinyal saja, tanpa DB
] as const;

const topics = new Map<string, Entry>();

export function acquireTopic(topic: string, handlers: HandlerSet): () => void {
  let entry = topics.get(topic);
  if (!entry) {
    const supabase = getSupabaseClient();
    const channel = supabase.channel(topic, {
      config: { broadcast: { self: false } },
    });
    const sets: HandlerSet[] = [];
    for (const ev of EVENTS) {
      channel.on(
        "broadcast",
        { event: ev },
        (msg: { payload?: Record<string, any> }) => {
          const payload = msg?.payload ?? {};
          // Copy biar aman kalau handler lain memodifikasi sets saat iterasi
          const snapshot = sets.slice();
          for (const s of snapshot) {
            const cb = s[ev];
            if (cb) {
              try {
                cb(payload);
              } catch {
                /* silent — jangan bocor error realtime ke UI */
              }
            }
          }
        }
      );
    }
    channel.subscribe();
    entry = { channel, refCount: 0, sets };
    topics.set(topic, entry);
  }
  entry.sets.push(handlers);
  entry.refCount++;
  const captured = entry;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const idx = captured.sets.indexOf(handlers);
    if (idx !== -1) captured.sets.splice(idx, 1);
    captured.refCount--;
    if (captured.refCount <= 0) {
      try {
        getSupabaseClient().removeChannel(captured.channel);
      } catch {
        /* silent */
      }
      topics.delete(topic);
    }
  };
}

// Kirim sinyal ke topic. Kalau topic SUDAH kita pegang (dari acquireTopic),
// pakai channel yang sama — tidak boleh bikin channel kedua untuk topic yang
// sama karena bisa merusak subscription live. Kalau belum ada, bikin channel
// transient sekali pakai (aman karena tidak ada yang ter-subscribe di sisi
// ini yang bisa rusak).
export async function broadcastTopic(
  topic: string,
  event: string,
  payload: Record<string, any> = {}
): Promise<void> {
  const existing = topics.get(topic);
  if (existing) {
    try {
      const res = await existing.channel.send({
        type: "broadcast",
        event,
        payload,
      });
      if (res === "ok") return;
      // Kalau gagal, JANGAN fallback bikin channel kedua di topic yang sama
      // (itu justru root cause bug lama). Cukup log (silent).
    } catch {
      /* silent */
    }
    return;
  }

  // Topic tidak kita pegang — aman bikin channel transient untuk kirim lalu
  // dilepas. Bisa terjadi misalnya saat ping `userTopic(otherUser)` dari sisi
  // kita yang hanya subscribe `userTopic(me)`.
  try {
    const supabase = getSupabaseClient();
    const ch = supabase.channel(topic);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 3000);
      ch.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          clearTimeout(timer);
          resolve();
        }
      });
    });
    try {
      await ch.send({ type: "broadcast", event, payload });
    } catch {
      /* silent */
    }
    setTimeout(() => {
      try {
        supabase.removeChannel(ch);
      } catch {
        /* silent */
      }
    }, 300);
  } catch {
    /* silent */
  }
}

// Util dev — cek topic dan refcount yang sedang aktif
export function debugTopics(): Array<{ topic: string; refCount: number }> {
  return Array.from(topics.entries()).map(([topic, e]) => ({
    topic,
    refCount: e.refCount,
  }));
}
