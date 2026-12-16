"use client";
import { getSupabaseClient } from "@/lib/supabaseClient";

// Broadcast sinyal (client-side) ke sebuah topic lewat Supabase Realtime.
// Dipakai ketika caller belum/tidak sedang subscribe ke topic itu
// (mis. ping userTopic penerima buat update inbox).
// Berhasil/tidak, ini fire-and-forget — tidak boleh melempar error ke UI.
export async function pingTopic(
  topic: string,
  event: string,
  payload: Record<string, any> = {}
): Promise<void> {
  try {
    const supabase = getSupabaseClient();
    const ch = supabase.channel(topic);
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => resolve(), 4000);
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
    // Lepas channel setelah sedikit tunda biar pesannya sempat terkirim
    setTimeout(() => {
      try {
        supabase.removeChannel(ch);
      } catch {
        /* silent */
      }
    }, 500);
  } catch {
    /* silent */
  }
}
