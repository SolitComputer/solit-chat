"use client";

export type UploadResult = {
  path: string;
  type: "image" | "video" | "file";
  name: string;
  size: number;
};

export type UploadProgressFn = (p: { loaded: number; total: number; percent: number }) => void;

/**
 * Upload file dengan 2 langkah:
 * 1) Minta signed upload URL ke /api/upload/signed-url (JSON kecil, cepat).
 * 2) PUT file LANGSUNG ke Supabase Storage pakai XHR (biar bisa track progress).
 *
 * Bypass API route Next.js buat body file → aman untuk file besar (video panjang).
 */
export async function uploadFileSmart(
  file: File,
  onProgress?: UploadProgressFn
): Promise<UploadResult> {
  // Langkah 1 — minta izin upload
  const prep = await fetch("/api/upload/signed-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: file.name,
      size: file.size,
      contentType: file.type || "application/octet-stream",
    }),
  });
  const prepJson = await prep.json();
  if (!prepJson.success) {
    throw new Error(prepJson.message || "Gagal menyiapkan upload");
  }
  const { path, signedUrl, type, name, size } = prepJson as {
    path: string;
    signedUrl: string;
    type: "image" | "video" | "file";
    name: string;
    size: number;
  };

  // Langkah 2 — upload langsung ke Supabase pakai XHR (support progress)
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl, true);
    xhr.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "false");

    if (onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          onProgress({
            loaded: e.loaded,
            total: e.total,
            percent: Math.round((e.loaded / e.total) * 100),
          });
        }
      };
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload gagal (status ${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Upload gagal — koneksi terputus"));
    xhr.onabort = () => reject(new Error("Upload dibatalkan"));

    xhr.send(file);
  });

  return { path, type, name, size };
}