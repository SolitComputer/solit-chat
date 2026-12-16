"use client";
// Wrapper tipis ke realtimeManager — tetap diekspor dengan nama lama
// agar call-site yang belum di-refactor tetap jalan.
// Semua kode baru: pakai `broadcastTopic` dari `./realtimeManager` langsung.
import { broadcastTopic } from "@/lib/realtimeManager";

export async function pingTopic(
  topic: string,
  event: string,
  payload: Record<string, any> = {}
): Promise<void> {
  await broadcastTopic(topic, event, payload);
}
