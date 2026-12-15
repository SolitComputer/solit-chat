import DmRoom from "@/components/DmRoom";

export default async function Page({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  return <DmRoom userId={userId} />;
}
