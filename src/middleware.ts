import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Halaman/route yang boleh diakses tanpa login
// Route cron dibuka dari cek cookie login, TAPI tetap aman: masing-masing route
// wajib header x-cron-secret === CRON_SECRET (dicek di route-nya sendiri).
const PUBLIC = [
  "/login",
  "/api/auth/login",
  "/api/auth/logout",
  "/api/mira/weekly-report",
  "/api/mira/alerts",
];

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const token = req.cookies.get("token")?.value;
  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico)).*)",
  ],
};