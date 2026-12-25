import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET, ensureChatBucket } from "@/lib/storage";

export const runtime = "nodejs";

// Batas ukuran file — video dinaikin biar video panjang bisa dikirim.
// Pastikan juga setting bucket di Supabase dashboard >= angka ini.
const MAX_SIZE_DEFAULT = 20 * 1024 * 1024; // 20 MB untuk gambar/dokumen/audio
const MAX_SIZE_VIDEO = 500 * 1024 * 1024;  // 500 MB untuk video

export const POST = withAuth(async (req, _ctx, user) => {
  let body: { name?: string; size?: number; contentType?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }

  const name = (body.name || "file").toString();
  const size = Number(body.size) || 0;
  const contentType = (body.contentType || "application/octet-stream").toString();

  if (size <= 0) {
    return NextResponse.json({ success: false, message: "Ukuran file tidak valid" }, { status: 400 });
  }

  const isVideo = contentType.toLowerCase().startsWith("video/");
  const maxSize = isVideo ? MAX_SIZE_VIDEO : MAX_SIZE_DEFAULT;
  if (size > maxSize) {
    return NextResponse.json(
      { success: false, message: `File terlalu besar (maks ${Math.round(maxSize / 1024 / 1024)} MB)` },
      { status: 400 }
    );
  }

  await ensureChatBucket();

  const safe = name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  // Path WAJIB diawali "<user.id>/" — bikin storage per-user, anti akses file orang lain.
  const path = `${user.id}/${uuid}-${safe}`;

  const { data, error } = await supabaseAdmin.storage
    .from(CHAT_BUCKET)
    .createSignedUploadUrl(path);

  if (error || !data) {
    return NextResponse.json(
      { success: false, message: error?.message || "Gagal membuat URL upload" },
      { status: 500 }
    );
  }

  const type = contentType.startsWith("image/")
    ? "image"
    : contentType.startsWith("video/")
      ? "video"
      : "file";

  return NextResponse.json({
    success: true,
    path,
    token: data.token,
    signedUrl: data.signedUrl,
    type,
    name,
    size,
    content_type: contentType,
  });
});