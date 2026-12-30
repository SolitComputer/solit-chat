// Aturan akses Alya. WAJIB bebas import server: file ini juga dipakai komponen
// client (Sidebar dll). Sumber role = JWT, bukan isi chat.
const ALYA_ROLES = new Set(["ADMIN", "CEO", "ACCOUNTING"]);

export function canUseAlya(
  user: { role?: string; roles?: string[] } | null | undefined
): boolean {
  if (!user) return false;
  return [user.role, ...(user.roles ?? [])]
    .filter(Boolean)
    .some((r) => ALYA_ROLES.has(String(r).toUpperCase()));
}
