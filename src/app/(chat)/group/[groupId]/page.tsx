import GroupRoom from "@/components/GroupRoom";

export default async function Page({
  params,
}: {
  params: Promise<{ groupId: string }>;
}) {
  const { groupId } = await params;
  return <GroupRoom groupId={groupId} />;
}
