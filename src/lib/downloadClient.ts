/**
 * Client-side download helper dengan progress tracking via XHR.
 * Pakai XHR karena fetch() di browser belum support download progress yang reliable.
 */

export type DownloadProgress = {
  loaded: number;
  total: number;
  percent: number; // 0–100
};

export function downloadFileSmart(
  url: string,
  filename: string,
  onProgress?: (p: DownloadProgress) => void,
  signal?: AbortSignal
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.responseType = "blob";

    xhr.onprogress = (e) => {
      if (!onProgress) return;
      if (e.lengthComputable && e.total > 0) {
        onProgress({
          loaded: e.loaded,
          total: e.total,
          percent: Math.round((e.loaded / e.total) * 100),
        });
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const blob = xhr.response as Blob;
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        // Delay revoke sedikit biar browser sempet mulai save
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
        resolve();
      } else {
        reject(new Error(`Download gagal: HTTP ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      reject(new Error("Gagal download — cek koneksi internet"));
    };

    xhr.onabort = () => {
      reject(new DOMException("Download dibatalkan", "AbortError"));
    };

    // Handle cancel via AbortSignal
    if (signal) {
      if (signal.aborted) {
        xhr.abort();
        reject(new DOMException("Download dibatalkan", "AbortError"));
        return;
      }
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    xhr.send();
  });
}

/** Label tipe attachment dalam Bahasa Indonesia untuk toast */
export function attachmentTypeLabel(
  type?: string | null,
  name?: string | null
): string {
  if (type === "voice") return "Pesan suara";
  if (type === "video_note") return "Pesan kamera";
  if (type === "gif") return "GIF";
  if (type === "video") return "Video";
  if (type === "image") return "Foto";
  // Fallback dari ekstensi
  if (name) {
    const lower = name.toLowerCase();
    if (/\.(jpe?g|png|webp|heic|heif|bmp|avif|svg|tiff?)$/i.test(lower))
      return "Foto";
    if (/\.gif$/i.test(lower)) return "GIF";
    if (/\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(lower)) return "Video";
  }
  return "Dokumen";
}
