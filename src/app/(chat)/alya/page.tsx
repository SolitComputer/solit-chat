import { redirect } from "next/navigation";
import AlyaRoom from "@/components/alya/AlyaRoom";
import { canUseAlya } from "@/lib/alya/access";
import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

export default async function AlyaPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canUseAlya(user)) redirect("/");
  return <AlyaRoom />;
}
