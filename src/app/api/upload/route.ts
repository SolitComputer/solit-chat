import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET, ensureChatBucket } from "@/lib/storage";

export const runtime = "nodejs";

const MAX_SIZE_DEFAULT = 20 * 1024 * 1024; // 20 MB untuk gambar/dokumen/audio
const MAX_SIZE_VIDEO = 30 * 1024 * 1024; // 30 MB khusus video (video note 60 dtk)

export const POST = withAuth(async (req, _ctx, user) => {
  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const file = fd.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ success: false, message: "File tidak ada" }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ success: false, message: "File kosong" }, { status: 400 });
  }

  const contentType = file.type || "application/octet-stream";
  const isVideo = contentType.toLowerCase().startsWith("video/");
  const maxSize = isVideo ? MAX_SIZE_VIDEO : MAX_SIZE_DEFAULT;
  if (file.size > maxSize) {
    return NextResponse.json(
      { success: false, message: `File terlalu besar (maks ${maxSize / 1024 / 1024} MB)` },
      { status: 400 }
    );
  }

  await ensureChatBucket();

  const safe = (file.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
  const uuid =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  // Path WAJIB diawali "<user.id>/" — bikin storage per-user, anti akses file orang lain.
  const path = `${user.id}/${uuid}-${safe}`;

  const buf = Buffer.from(await file.arrayBuffer());
  const { error } = await supabaseAdmin.storage
    .from(CHAT_BUCKET)
    .upload(path, buf, { contentType, upsert: false });
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  const type = contentType.startsWith("image/")
    ? "image"
    : contentType.startsWith("video/")
      ? "video"
      : "file";
  return NextResponse.json({
    success: true,
    path,
    type,
    name: file.name,
    size: file.size,
    content_type: contentType,
  });
});
