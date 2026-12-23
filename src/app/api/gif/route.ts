import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";

export const runtime = "nodejs";

// GET /api/gif?q=<query>
// Server-only: pakai env GIPHY_API_KEY, key TIDAK dikirim ke client.
export const GET = withAuth(async (req) => {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") ?? "").trim();
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "50"), 50);
  const offset = Math.max(parseInt(searchParams.get("offset") ?? "0"), 0);

  const key = process.env.GIPHY_API_KEY;
  if (!key) {
    return NextResponse.json(
      {
        success: false,
        message: "GIPHY_API_KEY belum diset di .env.local",
      },
      { status: 500 }
    );
  }

  const endpoint = q
    ? "https://api.giphy.com/v1/gifs/search"
    : "https://api.giphy.com/v1/gifs/trending";
  const url =
    `${endpoint}?api_key=${encodeURIComponent(key)}` +
    `&limit=${limit}&offset=${offset}&rating=pg-13` +
    (q ? `&q=${encodeURIComponent(q)}` : "");

  let data: any;
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (!r.ok) {
      return NextResponse.json(
        { success: false, message: `GIPHY error ${r.status}` },
        { status: 502 }
      );
    }
    data = await r.json();
  } catch (err) {
    return NextResponse.json(
      { success: false, message: "Gagal menghubungi GIPHY" },
      { status: 502 }
    );
  }

  const gifs = (data?.data ?? []).map((g: any) => ({
    id: g.id,
    title: g.title ?? "",
    url:
      g.images?.downsized_medium?.url ??
      g.images?.original?.url ??
      g.images?.fixed_height?.url ??
      "",
    preview:
      g.images?.fixed_width_small?.url ??
      g.images?.preview_gif?.url ??
      g.images?.fixed_width?.url ??
      "",
    width: Number(g.images?.original?.width ?? 0),
    height: Number(g.images?.original?.height ?? 0),
  })).filter((g: any) => g.url && g.preview);

  const pagination = data?.pagination ?? {};
  return NextResponse.json({
    success: true,
    gifs,
    pagination: {
      total_count: Number(pagination.total_count ?? 0),
      count: Number(pagination.count ?? gifs.length),
      offset: Number(pagination.offset ?? offset),
    },
  });
});
