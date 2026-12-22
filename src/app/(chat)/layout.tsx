import ChatShell from "@/components/ChatShell";
import PushRegister from "@/components/PushRegister";
import PresenceHeartbeat from "@/components/PresenceHeartbeat";

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PushRegister />
      {/* BATCH 4a: heartbeat presence — ping /api/presence/ping tiap 30s
          selama user di app shell & tab visible. */}
      <PresenceHeartbeat />
      <ChatShell>{children}</ChatShell>
    </>
  );
}
