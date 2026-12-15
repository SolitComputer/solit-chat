// Nama channel realtime — murni, tanpa secret. Aman dipakai di client & server.
export function dmTopic(a: string, b: string): string {
  const [x, y] = [a, b].sort();
  return `dm:${x}:${y}`;
}
export function groupTopic(groupId: string): string {
  return `group:${groupId}`;
}
export function userTopic(userId: string): string {
  return `user:${userId}`;
}
