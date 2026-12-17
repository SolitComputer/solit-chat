import ChatShell from "@/components/ChatShell";
import PushRegister from "@/components/PushRegister";

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PushRegister />
      <ChatShell>{children}</ChatShell>
    </>
  );
}
