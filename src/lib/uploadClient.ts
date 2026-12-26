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
  // Upload via /api/upload (same-origin → BYPASS CORS Supabase self-hosted).
  // XHR dipakai biar event upload.onprogress tetap jalan real-time
  // (fetch() di browser TIDAK support progress event untuk upload body).
  const fd = new FormData();
  fd.append("file", file);

  return new Promise<UploadResult>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/upload", true);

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
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const json = JSON.parse(xhr.responseText);
          if (json.success) {
            resolve({
              path: json.path,
              type: json.type,
              name: json.name,
              size: json.size,
            });
          } else {
            reject(new Error(json.message || "Upload gagal"));
          }
        } catch {
          reject(new Error("Response server tidak valid"));
        }
      } else {
        // Coba parse error message dari body kalau ada
        try {
          const json = JSON.parse(xhr.responseText);
          reject(new Error(json.message || `Upload gagal (status ${xhr.status})`));
        } catch {
          reject(new Error(`Upload gagal (status ${xhr.status})`));
        }
      }
    };
    xhr.onerror = () => reject(new Error("Upload gagal — koneksi terputus"));
    xhr.onabort = () => reject(new Error("Upload dibatalkan"));

    xhr.send(fd);
  });
}