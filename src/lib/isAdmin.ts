import type { AuthUser } from "@/lib/auth";

export function isAdmin(user: AuthUser): boolean {
  const roles = (user.roles ?? []).map((r) => r.toUpperCase());
  const role = (user.role ?? "").toUpperCase();
  return role === "ADMIN" || role === "OWNER" || roles.includes("ADMIN") || roles.includes("OWNER");
}
