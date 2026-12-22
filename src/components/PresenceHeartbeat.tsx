"use client";
import { usePresenceHeartbeat } from "@/lib/usePresenceHeartbeat";

// BATCH 4a: wrapper untuk pasang heartbeat di (chat) layout. Komponen ini
// render nothing — cuma menyewa lifecycle layout shell.
export default function PresenceHeartbeat() {
  usePresenceHeartbeat(true);
  return null;
}
