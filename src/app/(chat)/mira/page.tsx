import { redirect } from "next/navigation";
import MiraRoom from "@/components/MiraRoom";
import { getCurrentUser } from "@/lib/auth";
import { canUseMira } from "@/lib/mira/access";

export const dynamic = "force-dynamic";

export default async function MiraPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canUseMira({ role: user.role, roles: user.roles })) redirect("/");
  return <MiraRoom />;
}
