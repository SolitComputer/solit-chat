"use client";
// BATCH 3 #5 — Preview kirim banyak foto sekaligus (ala WhatsApp).
// Modal fullscreen:
//   - Foto aktif besar di atas, caption di bawah.
//   - Rail thumbnail di bawah + tombol "+" buat nambah foto.
//   - Tombol kirim di kanan bawah.
// Kirim: panggil onSendAll(items) → parent loop upload + send per foto.
import { useEffect, useMemo, useRef, useState } from "react";
import ImageCropModal from "@/components/ImageCropModal";
import ImageAnnotateModal from "@/components/ImageAnnotateModal";
import UploadProgressBar, { type UploadStatus } from "@/components/UploadProgressBar";

export type MultiPhotoItem = {
  file: File;
  previewUrl: string;
  caption: string;
};

// Hasil upload 1 item — path di storage + metadata siap kirim ke parent.
export type UploadedMediaItem = {
  url: string;                        // path storage (BUKAN URL eksternal)
  type: "image" | "video";
  name: string;
  size: number;
  caption?: string;                   // caption per foto (opsional, diisi dari input user)
};

type Props = {
  initialFiles: File[];
  onClose: () => void;
  // Upload 1 file — dipanggil berulang (termasuk saat retry per-item).
  // HARUS mem-forward event progress biar bar jalan real-time.
  uploadOne: (
    file: File,
    onProgress: (p: { loaded: number; total: number; percent: number }) => void
  ) => Promise<{ url: string; type: "image" | "video"; name: string; size: number }>;
  // Dipanggil 1x setelah SEMUA item sukses di-upload (dengan caption ter-isi).
  // Parent tinggal kirim ke backend tanpa upload lagi.
  onAllUploaded: (results: UploadedMediaItem[]) => Promise<void>;
};

export default function MultiPhotoPreview({
  initialFiles,
  onClose,
  uploadOne,
  onAllUploaded,
}: Props) {
  const [items, setItems] = useState<MultiPhotoItem[]>(() =>
    initialFiles
      .filter((f) => f.type.startsWith("image/") || f.type.startsWith("video/"))
      .map((f) => ({ file: f, previewUrl: URL.createObjectURL(f), caption: "" }))
  );
  const [active, setActive] = useState(0);
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showCrop, setShowCrop] = useState(false);
  const [showAnnotate, setShowAnnotate] = useState(false);
  const addInputRef = useRef<HTMLInputElement>(null);
  // State upload per-item — key = index di `items`.
  //   uploadStatus[idx]   : 'uploading' | 'done' | 'error' (undefined = belum mulai)
  //   uploadProgress[idx] : 0..100 (real-time dari XHR onprogress)
  //   uploadResult[idx]   : hasil upload sukses (path + metadata) — dipakai saat rakit `results` final
  //   uploadError[idx]    : pesan error terakhir (buat tooltip + tombol retry)
  const [uploadStatus, setUploadStatus] = useState<Record<number, UploadStatus>>({});
  const [uploadProgress, setUploadProgress] = useState<Record<number, number>>({});
  const [uploadResult, setUploadResult] = useState<Record<number, { url: string; type: "image" | "video"; name: string; size: number }>>({});
  const [uploadError, setUploadError] = useState<Record<number, string>>({});

  // Revoke object URLs saat unmount.
  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back button Android / Esc → tutup. Kalau modal crop/edit lagi kebuka,
  // tutup modal-nya dulu (jangan ikut nutup preview).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (showCrop) { setShowCrop(false); return; }
      if (showAnnotate) { setShowAnnotate(false); return; }
      onClose();
    }
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      if (showCrop) { setShowCrop(false); ev.detail.handled.v = true; return; }
      if (showAnnotate) { setShowAnnotate(false); ev.detail.handled.v = true; return; }
      onClose();
      ev.detail.handled.v = true;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("app:back", onBack as EventListener);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("app:back", onBack as EventListener);
    };
  }, [onClose, showCrop, showAnnotate]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      onClose();
      ev.detail.handled.v = true;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("app:back", onBack as EventListener);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("app:back", onBack as EventListener);
    };
  }, [onClose]);

  const safeActive = Math.min(active, Math.max(0, items.length - 1));
  const current = items[safeActive];

  function setCaption(v: string) {
    setItems((prev) =>
      prev.map((it, i) => (i === safeActive ? { ...it, caption: v } : it))
    );
  }

  function removeAt(idx: number) {
    setItems((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      const removed = prev[idx];
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return next;
    });
    if (safeActive >= idx && safeActive > 0) setActive((a) => a - 1);
  }

  function onAddMore(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).filter((f) =>
      f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    if (files.length === 0) return;
    const add: MultiPhotoItem[] = files.map((f) => ({
      file: f,
      previewUrl: URL.createObjectURL(f),
      caption: "",
    }));
    setItems((prev) => [...prev, ...add]);
    if (addInputRef.current) addInputRef.current.value = "";
  }

  // Hasil crop/edit → gantiin file + preview foto AKTIF (yg lain gak kesentuh).
  function replaceActive(blob: Blob, suffix: string) {
    setItems((prev) =>
      prev.map((it, i) => {
        if (i !== safeActive) return it;
        const base = it.file.name.replace(/\.[^.]+$/, "");
        const f = new File([blob], `${base}-${suffix}.jpg`, { type: "image/jpeg" });
        URL.revokeObjectURL(it.previewUrl);
        return { ...it, file: f, previewUrl: URL.createObjectURL(f) };
      })
    );
  }
  function onCropped(blob: Blob) {
    replaceActive(blob, "crop");
    setShowCrop(false);
  }
  function onAnnotated(blob: Blob) {
    replaceActive(blob, "edit");
    setShowAnnotate(false);
  }
  // Download foto aktif (masih file lokal → langsung dari object URL).
  function downloadActive() {
    if (!current) return;
    const a = document.createElement("a");
    a.href = current.previewUrl;
    a.download = current.file.name || "foto";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  // Upload 1 item ke parent. Return {ok:true, data} kalau sukses, {ok:false} kalau gagal.
  // State progress/status di-sync ke React state juga (untuk UI thumbnail rail).
  async function uploadItem(idx: number): Promise<
    | { ok: true; data: { url: string; type: "image" | "video"; name: string; size: number } }
    | { ok: false }
  > {
    const it = items[idx];
    if (!it) return { ok: false };
    setUploadStatus((p) => ({ ...p, [idx]: "uploading" }));
    setUploadProgress((p) => ({ ...p, [idx]: 0 }));
    setUploadError((p) => {
      const next = { ...p };
      delete next[idx];
      return next;
    });
    try {
      const d = await uploadOne(it.file, (pr) => {
        setUploadProgress((p) => ({ ...p, [idx]: pr.percent }));
      });
      setUploadResult((p) => ({ ...p, [idx]: d }));
      setUploadStatus((p) => ({ ...p, [idx]: "done" }));
      setUploadProgress((p) => ({ ...p, [idx]: 100 }));
      return { ok: true, data: d };
    } catch (e) {
      const msg = (e as Error)?.message || "Upload gagal";
      setUploadStatus((p) => ({ ...p, [idx]: "error" }));
      setUploadError((p) => ({ ...p, [idx]: msg }));
      return { ok: false };
    }
  }

  async function retryItem(idx: number) {
    if (sending) return; // jangan retry saat lagi loop kirim massal
    await uploadItem(idx);
  }

  async function sendAll() {
    if (sending || items.length === 0) return;
    setErr(null);
    setSending(true);
    // Upload tiap item berurutan (hindari saturasi bandwidth upload parallel).
    // Item yang sudah "done" (hasil retry sebelumnya) di-skip — pakai hasilnya langsung.
    const results: UploadedMediaItem[] = [];
    for (let i = 0; i < items.length; i++) {
      const prev = uploadResult[i];
      if (uploadStatus[i] === "done" && prev) {
        results.push({ ...prev, caption: items[i].caption.trim() || undefined });
        continue;
      }
      const r = await uploadItem(i);
      if (!r.ok) {
        setErr("Ada file yang gagal diunggah. Coba lagi item yang gagal, lalu tekan Kirim.");
        setSending(false);
        return;
      }
      results.push({ ...r.data, caption: items[i].caption.trim() || undefined });
    }
    try {
      await onAllUploaded(results);
    } catch (e) {
      setErr((e as Error)?.message || "Gagal kirim");
      setSending(false);
      return;
    }
    setSending(false);
    onClose();
  }

  const totalLabel = useMemo(
    () => `${items.length} media`,
    [items.length]
  );

  if (items.length === 0) {
    onClose();
    return null;
  }

  return (
    <div className="fixed inset-0 z-[70] bg-slate-900 flex flex-col text-white">
      {/* Header */}
      <div className="px-3 py-2 flex items-center gap-2 border-b border-white/10">
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
          aria-label="Tutup"
          disabled={sending}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="flex-1 text-[15px] font-semibold">
          {totalLabel}
        </div>
        {current && !current.file.type.startsWith("video/") && (
          <>
            <button
              type="button"
              onClick={() => setShowCrop(true)}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
              aria-label="Potong foto"
              title="Potong"
              disabled={sending}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2v14a2 2 0 002 2h14" />
                <path d="M18 22V8a2 2 0 00-2-2H2" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => setShowAnnotate(true)}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
              aria-label="Tulis / gambar di foto"
              title="Edit"
              disabled={sending}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={downloadActive}
              className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
              aria-label="Download foto"
              title="Download"
              disabled={sending}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => removeAt(safeActive)}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
          aria-label="Hapus foto ini"
          disabled={sending || items.length === 0}
          title="Hapus foto ini"
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
            <path d="M10 11v6M14 11v6" />
            <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
          </svg>
        </button>
      </div>

      {/* Foto besar */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3">
        {current && (
          current.file.type.startsWith("video/") ? (
            <video
              key={current.previewUrl}
              src={current.previewUrl}
              controls
              playsInline
              className="max-w-full max-h-full object-contain"
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={current.previewUrl}
              alt={current.file.name}
              className="max-w-full max-h-full object-contain"
            />
          )
        )}
      </div>

      {/* Caption */}
      <div className="px-3 py-2">
        <input
          value={current?.caption ?? ""}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Tambahkan caption..."
          className="w-full bg-white/10 rounded-full px-4 py-2.5 text-[14px] outline-none placeholder:text-white/50 border border-white/10 focus:border-white/30"
          disabled={sending}
        />
      </div>

      {/* Thumbnail rail + tombol tambah */}
      <div className="px-3 pb-3 flex items-center gap-2">
        <div className="flex-1 overflow-x-auto flex gap-2">
          {items.map((it, i) => {
            const isVideo = it.file.type.startsWith("video/");
            const status = uploadStatus[i];
            const pct = uploadProgress[i] ?? 0;
            return (
              <button
                key={it.previewUrl}
                type="button"
                onClick={() => setActive(i)}
                className={`relative shrink-0 w-14 h-14 rounded-lg overflow-hidden ring-2 transition ${
                  i === safeActive ? "ring-[color:var(--brand-400)]" : "ring-transparent"
                }`}
                // Thumbnail tetap bisa diklik saat ada error (biar user bisa pilih thumb itu
                // sebelum tekan "Coba lagi"). Kalau lagi upload massal, lock.
                disabled={sending && status !== "error"}
                title={
                  status === "uploading"
                    ? `Mengunggah ${pct}%`
                    : status === "done"
                      ? "Berhasil diunggah"
                      : status === "error"
                        ? uploadError[i] || "Upload gagal"
                        : undefined
                }
              >
                {isVideo ? (
                  <>
                    <video
                      src={it.previewUrl}
                      muted
                      preload="metadata"
                      className="w-full h-full object-cover"
                    />
                    {/* Ikon play video — di-hide kalau ada status upload biar nggak nabrak overlay */}
                    {!status && (
                      <span className="absolute inset-0 flex items-center justify-center bg-black/30">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-white drop-shadow">
                          <polygon points="5 3 19 12 5 21 5 3" />
                        </svg>
                      </span>
                    )}
                  </>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={it.previewUrl}
                    alt=""
                    className="w-full h-full object-cover"
                  />
                )}
                {/* Overlay progress — muncul saat upload / selesai / error.
                    Saat error: UploadProgressBar sendiri yang render tombol "Coba lagi". */}
                {status && (
                  <UploadProgressBar
                    progress={pct}
                    status={status}
                    variant="overlay"
                    onRetry={status === "error" ? () => retryItem(i) : undefined}
                  />
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => addInputRef.current?.click()}
            className="shrink-0 w-14 h-14 rounded-lg bg-white/10 hover:bg-white/15 flex items-center justify-center text-white/80"
            aria-label="Tambah foto"
            disabled={sending}
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
          </button>
          <input
            ref={addInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            hidden
            onChange={onAddMore}
          />
        </div>

        {/* Send FAB */}
        <button
          type="button"
          onClick={sendAll}
          disabled={sending}
          className="shrink-0 w-14 h-14 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white shadow-lg flex items-center justify-center active:scale-95 transition disabled:opacity-40"
          aria-label="Kirim semua"
          title="Kirim semua"
        >
          {sending ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="animate-spin">
              <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
              <path d="M12 2a10 10 0 0110 10" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="22" y1="2" x2="11" y2="13" />
              <polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
          )}
        </button>
      </div>

      {err && (
        <div className="px-3 pb-3 text-[13px] text-red-300 bg-red-900/30 mx-3 rounded-lg py-2">
          {err}
        </div>
      )}

      {showCrop && current && !current.file.type.startsWith("video/") && (
        <ImageCropModal
          src={current.previewUrl}
          onCancel={() => setShowCrop(false)}
          onCropped={onCropped}
        />
      )}
      {showAnnotate && current && !current.file.type.startsWith("video/") && (
        <ImageAnnotateModal
          src={current.previewUrl}
          onCancel={() => setShowAnnotate(false)}
          onDone={onAnnotated}
        />
      )}
    </div>
  );
}
