import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";

export const runtime = "nodejs";

// GET /api/download?url=<storage_url>&name=<filename>
// Proxy fetch file dari Supabase, return dengan Content-Disposition: attachment
// → browser PASTI download (bukan preview di tab baru).
// Diproteksi oleh withAuth + whitelist hostname (anti-SSRF).
export const GET = withAuth(async (req) => {
  const { searchParams } = new URL(req.url);
  const url = searchParams.get("url");
  const name = searchParams.get("name") || "download";

  if (!url) {
    return NextResponse.json(
      { success: false, message: "Parameter 'url' wajib" },
      { status: 400 }
    );
  }

  // Validasi URL + whitelist hostname (cegah SSRF / proxy ke host asing).
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return NextResponse.json(
      { success: false, message: "URL tidak valid" },
      { status: 400 }
    );
  }

  const allowedHosts = ["supabase.solit.id"]; // whitelist storage hosts
  if (!allowedHosts.includes(parsed.hostname)) {
    return NextResponse.json(
      { success: false, message: "Host tidak diizinkan" },
      { status: 403 }
    );
  }

  try {
    const r = await fetch(url);
    if (!r.ok || !r.body) {
      return NextResponse.json(
        { success: false, message: `Gagal fetch file: ${r.status}` },
        { status: 502 }
      );
    }

    const contentType = r.headers.get("content-type") || "application/octet-stream";
    const contentLength = r.headers.get("content-length");

    // RFC 5987 filename encoding — safe untuk karakter Unicode (Indonesia OK)
    const safeName = encodeURIComponent(name);

    const headers: Record<string, string> = {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename*=UTF-8''${safeName}`,
      "Cache-Control": "private, max-age=3600",
      // ↓ CRITICAL buat progress bar — paksa Next.js JANGAN re-encode chunked.
      // Tanpa identity, Next.js strip Content-Length → XHR nggak bisa itung %.
      "Content-Encoding": "identity",
      // Opsional tapi membantu: kasih tahu client transfer bukan chunked
      "Accept-Ranges": "bytes",
    };
    if (contentLength) headers["Content-Length"] = contentLength;

    // Stream body ke client — nggak perlu load whole file ke memory.
    // IMPORTANT: Content-Length wajib di-set EKSPLISIT dari Supabase response
    // biar browser XHR bisa report download progress yang akurat (0→100%).
    return new NextResponse(r.body, { status: 200, headers });
  } catch {
    return NextResponse.json(
      { success: false, message: "Gagal menghubungi storage" },
      { status: 502 }
    );
  }
});