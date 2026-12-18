import { redirect } from "next/navigation";
import MelodyRoom from "@/components/MelodyRoom";
import { getCurrentUser } from "@/lib/auth";
import { canUseMelody } from "@/lib/melody/access";

export const dynamic = "force-dynamic";

export default async function MelodyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canUseMelody({ role: user.role, roles: user.roles })) redirect("/");
  return <MelodyRoom />;
}
