"use client";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import AttachPopup from "@/components/AttachPopup";
import ImageCropModal from "@/components/ImageCropModal";
import ImageAnnotateModal from "@/components/ImageAnnotateModal";
import MediaPicker, { GifItem } from "@/components/MediaPicker";
import PollModal from "@/components/PollModal";
import LocationShareModal from "@/components/LocationShareModal";
import ContactShareModal from "@/components/ContactShareModal";
import { attachFallbackLabel, buildContactUrl, buildLocationUrl } from "@/lib/shareAttach";
import VoiceRecorder from "@/components/VoiceRecorder";
import CameraMessageRecorder from "@/components/CameraMessageRecorder";
import MultiPhotoPreview from "@/components/MultiPhotoPreview";
import MentionPicker, { MentionPick } from "@/components/MentionPicker";
import type { GroupMember } from "@/components/GroupInfoPanel";
import { formatBytes } from "@/lib/format";
import { useAutoGrow } from "@/lib/useAutoGrow";
import { isTouchDeviceNow, useIsTouch } from "@/lib/useIsTouch";
import type { BubbleMsg } from "@/lib/chatTypes";
import { avatarColor } from "@/lib/avatar";
import { injectMention } from "@/lib/mentions";
import { getDraft, setDraft } from "@/lib/drafts";
import { uploadFileSmart } from "@/lib/uploadClient";
import UploadProgressBar from "@/components/UploadProgressBar";

export type OutgoingAttachment = {
  url: string; // storage path OR full external URL (gif)
  type: "image" | "file" | "video" | "video_note" | "gif" | "voice" | "location" | "contact";
  name: string;
  size: number;
  duration?: number; // detik — voice note & video note
};

// BATCH ALBUM: 1 item di dalam album (banyak foto/video jadi 1 pesan grid).
// Sama seperti OutgoingAttachment + caption per-foto (opsional).
export type OutgoingAlbumItem = OutgoingAttachment & { caption?: string };

export type ComposerHandle = {
  focus: () => void;
  addFile: (file: File) => void;
};

type Props = {
  disabled?: boolean;
  replyTo: BubbleMsg | null;
  onCancelReply: () => void;
  editing: BubbleMsg | null;
  onCancelEdit: () => void;
  onSaveEdit: (newText: string) => Promise<void>;
  onSend: (
    text: string,
    attachment: OutgoingAttachment | null,
    pollId: string | null,
    // BATCH ALBUM: kalau diisi (banyak foto), kirim sebagai 1 pesan album.
    attachments?: OutgoingAlbumItem[] | null
  ) => Promise<void>;
  // Opsional — kalau ada (mode grup), aktifin autocomplete @mention.
  mentionMembers?: GroupMember[];
  meId?: string | null;
  // Key draft per-chat (mis. "draft:dm:<id>"). Kalau ada → simpan/muat draft (ala WA).
  draftKey?: string;
  // Opsional — dipanggil saat user mulai/berhenti mengetik (indikator "sedang mengetik…").
  onTyping?: (active: boolean) => void;
};

const Composer = forwardRef<ComposerHandle, Props>(function Composer(
  {
    disabled,
    replyTo,
    onCancelReply,
    editing,
    onCancelEdit,
    onSaveEdit,
    onSend,
    mentionMembers,
    meId,
    draftKey,
    onTyping,
  },
  ref
) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
   const [uploadPct, setUploadPct] = useState<number | null>(null); // 0..100 saat upload file besar
  const [uploadLoaded, setUploadLoaded] = useState<number>(0); // byte sudah terunggah — buat display "1.2 MB / 5 MB"
  const [uploadTotal, setUploadTotal] = useState<number>(0); // total byte file saat ini
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [showAttach, setShowAttach] = useState(false);
  const [showMedia, setShowMedia] = useState(false); // panel gabungan Emoji | GIF
  const [mediaTab, setMediaTab] = useState<"emoji" | "gif">("emoji");
  const [showPoll, setShowPoll] = useState(false);
  const [showLocation, setShowLocation] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const [recording, setRecording] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [showCrop, setShowCrop] = useState(false);
  const [showAnnotate, setShowAnnotate] = useState(false);
  // BATCH 3 #5: buffer multi-foto (semua image, > 1 file sekaligus).
  const [multiPhotos, setMultiPhotos] = useState<File[] | null>(null);

  // Mention @ picker — anchor = index karakter "@" di textarea.
  const [mentionAnchor, setMentionAnchor] = useState<number | null>(null);
  const [mentionQuery, setMentionQuery] = useState("");
  const mentionOpen = mentionAnchor !== null && !!mentionMembers;

  const fileRef = useRef<HTMLInputElement>(null);
  const captureRef = useRef<HTMLInputElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(textRef, text);
  const draftKeyRef = useRef<string | undefined>(undefined);
  // Tombol kamera: tap = kamera foto, tahan = rekam pesan kamera (video note).
  const camPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const camLongFiredRef = useRef(false);

  // Draft ala WA: pas buka/ganti chat, muat draft chat ini ke kolom ketik.
  // Simpan draft dilakukan di onTextChange/insertEmoji/onPickMention (bukan di effect
  // yang watch `text`) biar nggak ada race yang malah ngehapus draft pas ganti chat.
  useEffect(() => {
    if (draftKeyRef.current === draftKey) return;
    draftKeyRef.current = draftKey;
    if (editing) return; // mode edit: biarin text = isi pesan yang diedit
    setText(draftKey ? getDraft(draftKey) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);

  // Simpan teks terbaru ke draft chat ini (dipanggil tiap teks berubah via aksi user).
  function persistDraft(val: string) {
    if (draftKey && !editing) setDraft(draftKey, val);
  }

  const isTouch = useIsTouch();
  // Di HP keyboard JANGAN naik otomatis pas buka chat — user harus tap input dulu.
  // Cek sentuh LANGSUNG saat dipanggil (bukan state isTouch yang bisa telat ke-set
  // di render pertama → keyboard sempat naik sebelum touch kedeteksi).
  const focusDesktop = () => {
    if (typeof window === "undefined") return;
    const isTouchDevice =
      "ontouchstart" in window ||
      (navigator.maxTouchPoints ?? 0) > 0 ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: coarse)").matches);
    if (!isTouchDevice) textRef.current?.focus();
  };

  // Setelah KIRIM: fokusin lagi input DI SEMUA device (termasuk HP) biar keyboard
  // tetap naik & bisa langsung ngetik tanpa tap ulang. Pakai rAF biar jalan SETELAH
  // textarea aktif lagi. Beda dari focusDesktop yang skip HP (buat kasus BUKA chat).
  const focusInput = () => {
    requestAnimationFrame(() => textRef.current?.focus());
  };

  // Enter edit mode → pre-fill text (edit tetap fokus biar langsung bisa ngetik,
  // bahkan di HP — tapi edit biasanya dipicu dari action bar manual).
  useEffect(() => {
    if (editing) {
      setText(editing.content ?? "");
      setFile(null);
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setErr(null);
      focusDesktop();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  // Auto-focus: BUKA chat → desktop only (HP jangan munculin keyboard sendiri).
  // Set REPLY → fokus di SEMUA device (termasuk HP) biar keyboard langsung naik. (poin 1)
  useEffect(() => {
    if (disabled) return;
    if (replyTo) focusInput();
    else focusDesktop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [disabled, replyTo?.id, isTouch]);

  useImperativeHandle(ref, () => ({
    focus: () => textRef.current?.focus(),
    addFile: (f: File) => {
      acceptFile(f); // file dari drag & drop (poin 8)
      focusInput();
    },
  }));

  function pickFileAccept(
    accept: string,
    capture?: "environment" | "user",
    multiple?: boolean
  ) {
    const input = capture ? captureRef.current : fileRef.current;
    if (!input) return;
    input.accept = accept;
    if (capture && input === captureRef.current) {
      input.setAttribute("capture", capture);
    }
    // BATCH 3 #5: Foto & Video pakai multiple. Kamera & Dokumen single file.
    if (multiple) input.setAttribute("multiple", "");
    else input.removeAttribute("multiple");
    input.value = "";
    input.click();
  }

  function acceptFile(f: File) {
    setFile(f);
    setErr(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }

  // Paste (Ctrl+V) gambar/file langsung ke chat (ala WA Web) → masuk ke preview, lalu kirim.
  function onPasteFile(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (editing) return; // mode edit cuma teks
    const dt = e.clipboardData;
    if (!dt) return;
    let f: File | null = null;
    if (dt.files && dt.files.length > 0) {
      f = dt.files[0];
    } else if (dt.items) {
      for (let i = 0; i < dt.items.length; i++) {
        const it = dt.items[i];
        if (it.kind === "file") {
          f = it.getAsFile();
          if (f) break;
        }
      }
    }
    if (f) {
      e.preventDefault(); // ada file → jangan paste teks, langsung lampirin
      acceptFile(f);
      focusInput();
    }
    // nggak ada file (paste teks biasa) → biarin default (teks masuk ke textarea)
  }

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length === 0) return;
    // BATCH: terima campuran foto + video (dulu cuma image-only)
    const allMedia = files.length > 0 && files.every(
      (f) => f.type.startsWith("image/") || f.type.startsWith("video/")
    );
    // Semua media (1+ foto/video) → buka MultiPhotoPreview fullscreen ala WA.
    // Preview kecil di composer cuma untuk dokumen (PDF/docx/dll).
    if (allMedia) {
      setMultiPhotos(files);
      return;
    }
    acceptFile(files[0]);
    focusInput();
  }

  function clearFile() {
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }

  // Crop foto (poin 8) — hasil crop gantiin file + preview, lalu lanjut caption/kirim.
  function onCropped(blob: Blob) {
    const base = (file?.name ?? "foto").replace(/\.[^.]+$/, "");
    const cropped = new File([blob], `${base}-crop.jpg`, { type: "image/jpeg" });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(cropped);
    setPreviewUrl(URL.createObjectURL(cropped));
    setShowCrop(false);
  }

  // Edit foto: teks + bentuk (poin 9 & 10) — hasil edit gantiin file + preview.
  function onAnnotated(blob: Blob) {
    const base = (file?.name ?? "foto").replace(/\.[^.]+$/, "");
    const edited = new File([blob], `${base}-edit.jpg`, { type: "image/jpeg" });
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(edited);
    setPreviewUrl(URL.createObjectURL(edited));
    setShowAnnotate(false);
  }
  // Deteksi apakah ada "@" aktif di depan caret (triggered mention session).
  // Return { anchor, query } atau null.
  function detectMentionAt(value: string, caret: number): { anchor: number; query: string } | null {
    if (!mentionMembers) return null;
    // Cari "@" terdekat ke kiri yg didahului boundary, tanpa newline/whitespace di antaranya.
    let i = caret - 1;
    while (i >= 0) {
      const ch = value[i];
      if (ch === "@") {
        const prev = i === 0 ? "" : value[i - 1];
        const okBoundary = i === 0 || /[\s\(\[\{.,;:!?'"`\-]/.test(prev);
        if (!okBoundary) return null;
        const query = value.slice(i + 1, caret);
        // Batal kalau query udah terlalu panjang (>30) atau mengandung newline/\t.
        if (query.length > 30) return null;
        return { anchor: i, query };
      }
      if (ch === "\n" || ch === " " || ch === "\t") return null;
      i -= 1;
    }
    return null;
  }

  function updateMentionState(value: string, caret: number) {
    const res = detectMentionAt(value, caret);
    if (res) {
      setMentionAnchor(res.anchor);
      setMentionQuery(res.query);
    } else if (mentionAnchor !== null) {
      setMentionAnchor(null);
      setMentionQuery("");
    }
  }

  function onTextChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value;
    setText(val);
    persistDraft(val);
    if (!editing) onTyping?.(val.trim().length > 0);
    const caret = e.target.selectionEnd ?? val.length;
    updateMentionState(val, caret);
  }

  function onPickMention(p: MentionPick) {
    const el = textRef.current;
    const base = el ? el.value : text;
    const caret = el?.selectionEnd ?? base.length;
    if (mentionAnchor === null) return;
    const pickedName = p.kind === "all" ? "all" : p.name;
    const { text: newText, caret: newCaret } = injectMention(
      base,
      mentionAnchor,
      caret,
      pickedName
    );
    setText(newText);
    persistDraft(newText);
    setMentionAnchor(null);
    setMentionQuery("");
    requestAnimationFrame(() => {
      if (!el) return;
      try {
        el.setSelectionRange(newCaret, newCaret);
        el.focus();
      } catch {
        /* noop */
      }
    });
  }

  function insertEmoji(emoji: string) {
    const el = textRef.current;
    const base = el ? el.value : text;
    const start = el?.selectionStart ?? base.length;
    const end = el?.selectionEnd ?? base.length;
    const newVal = base.slice(0, start) + emoji + base.slice(end);
    setText(newVal);
    persistDraft(newVal);
    requestAnimationFrame(() => {
      if (!el) return;
      const pos = start + emoji.length;
      try {
        el.setSelectionRange(pos, pos);
      } catch {
        /* noop */
      }
    });
  }

  async function handleSend() {
    if (sending || uploading || disabled) return;
    const content = text.trim();

    // Mode edit: text only
    if (editing) {
      if (!content) {
        setErr("Pesan kosong");
        return;
      }
      setSending(true);
      try {
        await onSaveEdit(content);
        setText("");
      } catch (e: any) {
        setErr(e?.message || "Gagal menyimpan");
      } finally {
        setSending(false);
      }
      focusDesktop();
      return;
    }

    if (!content && !file) return;

    let attachment: OutgoingAttachment | null = null;
    if (file) {
      setUploading(true);
      setUploadPct(0);
      setUploadLoaded(0);
      setUploadTotal(file.size);
      try {
        // Upload langsung ke Supabase Storage (bypass /api/upload) + progress bar.
        const d = await uploadFileSmart(file, (p) => {
          setUploadPct(p.percent);
          setUploadLoaded(p.loaded);
          setUploadTotal(p.total);
        });
        let kind: OutgoingAttachment["type"] = "file";
        if (file.type.startsWith("image/")) kind = "image";
        else if (file.type.startsWith("video/")) kind = "video";
        attachment = {
          url: d.path,
          type: kind,
          name: d.name,
          size: d.size,
        };
      } catch (e: any) {
        setErr(e?.message || "Upload gagal");
        setUploading(false);
        setUploadPct(null);
        setUploadLoaded(0);
        setUploadTotal(0);
        return;
      }
      setUploading(false);
      setUploadPct(null);
      setUploadLoaded(0);
      setUploadTotal(0);
    }

    setSending(true);
    try {
      await onSend(content, attachment, null);
      onTyping?.(false);
      setText("");
      if (draftKey) setDraft(draftKey, ""); // pesan terkirim → draft dihapus
      clearFile();
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim");
    } finally {
      setSending(false);
    }
    focusInput();
  }

  async function sendGif(g: GifItem) {
    setShowMedia(false);
    setSending(true);
    setErr(null);
    try {
      await onSend("", {
        url: g.url,
        type: "gif",
        name: g.title || "gif",
        size: 0,
      }, null);
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim GIF");
    } finally {
      setSending(false);
      focusDesktop();
    }
  }

  // Lokasi & kontak: lampiran tanpa upload (link disimpan di attachment_url).
  // Error di-throw lagi supaya modal tetap terbuka & menampilkan pesan error.
  async function sendShared(att: OutgoingAttachment) {
    setSending(true);
    setErr(null);
    try {
      await onSend("", att, null);
    } finally {
      setSending(false);
      focusDesktop();
    }
  }

  async function sendLocation(lat: number, lng: number, label: string) {
    await sendShared({ url: buildLocationUrl(lat, lng), type: "location", name: label || "Lokasi", size: 0 });
  }

  async function sendContact(u: { id: string; name: string }) {
    await sendShared({ url: buildContactUrl(window.location.origin, u.id), type: "contact", name: u.name, size: 0 });
  }

  async function sendPoll(pollId: string) {
    setShowPoll(false);
    setSending(true);
    setErr(null);
    try {
      await onSend("", null, pollId);
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim polling");
    } finally {
      setSending(false);
      focusDesktop();
    }
  }

  async function sendVoice(f: File, durationSec: number) {
    setRecording(false);
    setUploading(true);
    setUploadPct(0);
    setUploadLoaded(0);
    setUploadTotal(f.size);
    setErr(null);
    try {
      const d = await uploadFileSmart(f, (p) => {
        setUploadPct(p.percent);
        setUploadLoaded(p.loaded);
        setUploadTotal(p.total);
      });
      setUploading(false);
      setUploadPct(null);
      setUploadLoaded(0);
      setUploadTotal(0);
      setSending(true);
      await onSend(
        "",
        {
          url: d.path,
          type: "voice",
          name: f.name,
          size: f.size,
          duration: durationSec,
        },
        null
      );
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim voice note");
    } finally {
      setUploading(false);
      setUploadPct(null);
      setUploadLoaded(0);
      setUploadTotal(0);
      setSending(false);
      focusDesktop();
    }
  }

  async function sendVideoNote(f: File, durationSec: number) {
    setCameraOpen(false);
    setUploading(true);
    setUploadPct(0);
    setUploadLoaded(0);
    setUploadTotal(f.size);
    setErr(null);
    try {
      const d = await uploadFileSmart(f, (p) => {
        setUploadPct(p.percent);
        setUploadLoaded(p.loaded);
        setUploadTotal(p.total);
      });
      setUploading(false);
      setUploadPct(null);
      setUploadLoaded(0);
      setUploadTotal(0);
      setSending(true);
      await onSend(
        "",
        {
          url: d.path,
          type: "video_note",
          name: f.name,
          size: f.size,
          duration: durationSec,
        },
        null
      );
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim pesan kamera");
    } finally {
      setUploading(false);
      setUploadPct(null);
      setUploadLoaded(0);
      setUploadTotal(0);
      setSending(false);
      focusDesktop();
    }
  }

  const busy = disabled || uploading || sending;

  return (
<div className="bg-white dark:bg-slate-900 border-t border-[color:var(--border-default)] px-3 py-2 relative">
      {/* Reply preview */}
      {replyTo && !editing && (
        <div className="mb-2 bg-[color:var(--brand-50)] rounded-xl px-3 py-2 flex items-start gap-2 shadow-[var(--sh-xs)] border-l-[3px] border-[color:var(--brand-600)]">
          <div className="flex-1 min-w-0">
            <div
              className="text-[11px] font-semibold"
              style={{ color: avatarColor(replyTo.sender_id) }}
            >
              Membalas {replyTo.sender_name ?? "..."}
            </div>
            <div className="text-xs text-slate-600 truncate">
              {replyTo.content ||
                (replyTo.attachment_type === "image"
                  ? "📷 Foto"
                  : replyTo.attachment_type === "video_note"
                  ? "📹 Pesan Kamera"
                  : replyTo.attachment_type === "video"
                  ? "🎬 Video"
                  : replyTo.attachment_type === "gif"
                  ? "🖼️ GIF"
                  : replyTo.attachment_type
                  ? attachFallbackLabel(replyTo.attachment_type, replyTo.attachment_name)
                  : replyTo.poll_id
                  ? "📊 Polling"
                  : "")}
            </div>
          </div>
          <button
            type="button"
            onClick={onCancelReply}
            className="text-slate-400 hover:text-red-500 px-1"
            title="Batal reply"
          >
            ✕
          </button>
        </div>
      )}

      {/* Edit banner */}
      {editing && (
        <div className="mb-2 bg-amber-50 rounded-xl px-3 py-2 flex items-center gap-2 border-l-[3px] border-amber-500">
          <div className="flex-1 min-w-0">
            <div className="text-[11px] font-semibold text-amber-700">
              Mengedit pesan
            </div>
            <div className="text-xs text-slate-600 truncate">{editing.content}</div>
          </div>
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-slate-400 hover:text-red-500 px-1"
            title="Batal edit"
          >
            ✕
          </button>
        </div>
      )}

      {/* File preview */}
      {file && !editing && (
        <div className="mb-2 bg-[color:var(--surface-sunken)] rounded-xl p-2 flex items-center gap-3 ring-1 ring-[color:var(--border-default)]">
          {previewUrl ? (
            <img src={previewUrl} alt="" className="w-14 h-14 rounded-md object-cover" />
          ) : (
            <div className="w-14 h-14 rounded-md bg-slate-100 flex items-center justify-center text-slate-500">
              📎
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm truncate">{file.name}</div>
            {uploading ? (
              <UploadProgressBar
                progress={uploadPct ?? 0}
                status="uploading"
                loaded={uploadLoaded}
                total={uploadTotal || file.size}
                variant="bar"
                className="mt-1"
              />
            ) : (
              <div className="text-xs text-slate-500">{formatBytes(file.size)}</div>
            )}
          </div>
          {previewUrl && (
            <button
              type="button"
              onClick={() => setShowCrop(true)}
              className="text-slate-500 hover:text-[#0e7490] px-2"
              title="Potong foto"
              aria-label="Potong foto"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M6 2v14a2 2 0 002 2h14" />
                <path d="M18 22V8a2 2 0 00-2-2H2" />
              </svg>
            </button>
          )}
          {previewUrl && (
            <button
              type="button"
              onClick={() => setShowAnnotate(true)}
              className="text-slate-500 hover:text-[#0e7490] px-2"
              title="Tulis / gambar di foto"
              aria-label="Edit foto"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
              </svg>
            </button>
          )}
          <button
            type="button"
            onClick={clearFile}
            className="text-slate-400 hover:text-red-500 px-2"
            title="Batal"
          >
            ✕
          </button>
        </div>
      )}

      {err && (
        <div className="mb-2 text-xs text-red-600 bg-red-50 rounded px-2 py-1">{err}</div>
      )}

      {recording ? (
        <VoiceRecorder
          onCancel={() => setRecording(false)}
          onDone={sendVoice}
        />
      ) : (
      <div className="flex items-end gap-1.5 relative">
        {/* HP (< md): satu kolom "pill" ala WhatsApp — emoji kiri, teks, lalu lampiran &
            kamera di kanan, SEMUA di dalam pill. Tombol mic/kirim tetap di luar pill.
            Desktop (md+): wrapper ini `md:contents` → "hilang" dari layout, anak-anaknya
            ikut flex row luar dengan urutan lama (lampiran, emoji, teks, kamera). */}
        <div className="composer-pill flex-1 min-w-0 flex items-end rounded-[24px] bg-[color:var(--surface-sunken)] min-h-[44px] px-0.5 py-0.5 md:contents">
        {/* Attach popup button */}
        {!editing && (
          <div className="relative shrink-0 order-3 md:order-1">
            <button
              type="button"
              onClick={() => setShowAttach((x) => !x)}
              disabled={busy}
              className="w-10 h-10 shrink-0 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 disabled:opacity-40 transition-colors"
              title="Lampirkan"
              aria-label="Lampirkan"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66L9.42 17.4a2 2 0 01-2.83-2.83l8.49-8.49" />
              </svg>
            </button>
            {showAttach && (
              <AttachPopup
                onPickFile={(accept, cap, mult) => pickFileAccept(accept, cap, mult)}
                onPickPoll={() => setShowPoll(true)}
                onPickLocation={() => setShowLocation(true)}
                onPickContact={() => setShowContact(true)}
                onClose={() => setShowAttach(false)}
              />
            )}
          </div>
        )}

        {/* Emoji + GIF button → buka panel gabungan ala WA (toggle Emoji | GIF di dalam) */}
        {!editing && (
          <button
            type="button"
            onClick={() => { setMediaTab("emoji"); setShowMedia((x) => !x); }}
            disabled={busy}
            className="order-1 md:order-2 w-10 h-10 shrink-0 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 disabled:opacity-40 transition-colors"
            title="Emoji & GIF"
            aria-label="Emoji & GIF"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 14s1.5 2 4 2 4-2 4-2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
          </button>
        )}

        <input ref={fileRef} type="file" hidden onChange={onFileChosen} />
        <input ref={captureRef} type="file" hidden onChange={onFileChosen} />

        <textarea
          ref={textRef}
          value={text}
          onChange={onTextChange}
          onPaste={onPasteFile}
          onKeyUp={(e) => {
            // Caret bisa berubah tanpa onChange (panah kiri/kanan) → re-detect mention.
            const el = e.currentTarget;
            updateMentionState(el.value, el.selectionEnd ?? el.value.length);
          }}
          onClick={(e) => {
            const el = e.currentTarget;
            updateMentionState(el.value, el.selectionEnd ?? el.value.length);
          }}
          onKeyDown={(e) => {
            // Picker mention aktif → ↑↓ Enter Esc diteruskan ke picker, bukan send.
            if (mentionOpen) {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent("mention-nav", { detail: { dir: "down" } })
                );
                return;
              }
              if (e.key === "ArrowUp") {
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent("mention-nav", { detail: { dir: "up" } })
                );
                return;
              }
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                window.dispatchEvent(
                  new CustomEvent("mention-nav", { detail: { dir: "enter" } })
                );
                return;
              }
              if (e.key === "Escape") {
                e.preventDefault();
                setMentionAnchor(null);
                setMentionQuery("");
                return;
              }
            }
            // HP: Enter = baris baru, kirim lewat tombol. Laptop: Enter = kirim.
            if (e.key === "Enter" && !e.shiftKey && !isTouchDeviceNow()) {
              e.preventDefault();
              handleSend();
            } else if (e.key === "Escape") {
              if (editing) onCancelEdit();
              else if (replyTo) onCancelReply();
            }
          }}
          placeholder={editing ? "Edit pesan..." : file ? "Tambahkan keterangan..." : "Ketik pesan"}
           rows={1}
          disabled={disabled || uploading}
className="order-2 md:order-3 flex-1 min-w-0 bg-[color:var(--surface-sunken)] rounded-[20px] px-4 py-2 text-sm outline-none resize-none max-h-32 min-h-[40px] max-md:!bg-transparent max-md:!ring-0 max-md:!px-1.5 disabled:opacity-60 ring-1 ring-transparent focus:ring-2 focus:ring-[color:var(--ring-brand)] focus:bg-white dark:focus:bg-slate-800 transition-all text-slate-900 dark:text-slate-100 caret-slate-900 dark:caret-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
        />

        {/* Kamera: cuma saat kolom kosong (mulai ngetik → disembunyikan, ala WA). */}
        {!editing && !text.trim() && !file && (
            <button
              type="button"
              onPointerDown={() => {
                camLongFiredRef.current = false;
                camPressRef.current = setTimeout(() => {
                  camLongFiredRef.current = true; // tahan → rekam pesan kamera
                  if (typeof navigator !== "undefined" && "vibrate" in navigator) {
                    try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
                  }
                  setCameraOpen(true);
                }, 350);
              }}
              onPointerUp={() => { if (camPressRef.current) { clearTimeout(camPressRef.current); camPressRef.current = null; } }}
              onPointerLeave={() => { if (camPressRef.current) { clearTimeout(camPressRef.current); camPressRef.current = null; } }}
              onPointerCancel={() => { if (camPressRef.current) { clearTimeout(camPressRef.current); camPressRef.current = null; } }}
              onClick={() => {
                if (camLongFiredRef.current) { camLongFiredRef.current = false; return; } // barusan tahan → jangan buka kamera foto
                pickFileAccept("image/*", "environment"); // tap → kamera foto langsung
              }}
              disabled={busy}
              className="order-4 w-10 h-10 shrink-0 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 disabled:opacity-40 transition-colors"
              title="Kamera (tahan: pesan kamera)"
              aria-label="Kamera"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </button>
        )}
        </div>

        {!editing && !text.trim() && !file ? (
            <button
              type="button"
              onClick={() => setRecording(true)}
              disabled={busy}
              className="order-5 w-10 h-10 max-md:w-11 max-md:h-11 shrink-0 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white flex items-center justify-center disabled:opacity-40 shadow-[var(--sh-sm)] active:scale-95 transition-all"
              title="Rekam voice note"
              aria-label="Rekam voice note"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3zm5-3a5 5 0 01-10 0H5a7 7 0 006 6.92V21h2v-3.08A7 7 0 0019 11h-2z" />
              </svg>
            </button>
        ) : (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleSend}
            disabled={busy || (editing ? !text.trim() : !text.trim() && !file)}
            className="order-5 w-10 h-10 max-md:w-11 max-md:h-11 shrink-0 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] text-white flex items-center justify-center disabled:opacity-40 shadow-[var(--sh-sm)] active:scale-95 transition-all"
            title={editing ? "Simpan" : "Kirim"}
            aria-label={editing ? "Simpan" : "Kirim"}
          >
            {uploading ? (
              uploadPct !== null && uploadPct > 0 ? (
                <span className="text-[10px] font-bold tabular-nums leading-none">{uploadPct}%</span>
              ) : (
                <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              )
            ) : editing ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            )}
          </button>
        )}
      </div>
      )}

      {mentionOpen && mentionMembers && (
        <MentionPicker
          members={mentionMembers}
          query={mentionQuery}
          meId={meId ?? null}
          onPick={onPickMention}
          onClose={() => {
            setMentionAnchor(null);
            setMentionQuery("");
          }}
        />
      )}

      {showMedia && (
        <MediaPicker
          initialTab={mediaTab}
          onPickEmoji={insertEmoji}
          onPickGif={sendGif}
          onClose={() => setShowMedia(false)}
        />
      )}
      {showPoll && <PollModal onCreated={sendPoll} onClose={() => setShowPoll(false)} />}
      {showLocation && <LocationShareModal onSend={sendLocation} onClose={() => setShowLocation(false)} />}
      {showContact && <ContactShareModal onSend={sendContact} onClose={() => setShowContact(false)} />}
      {cameraOpen && (
        <CameraMessageRecorder
          onCancel={() => setCameraOpen(false)}
          onDone={sendVideoNote}
        />
      )}
      {showCrop && previewUrl && (
        <ImageCropModal
          src={previewUrl}
          onCancel={() => setShowCrop(false)}
          onCropped={onCropped}
        />
      )}
      {showAnnotate && previewUrl && (
        <ImageAnnotateModal
          src={previewUrl}
          onCancel={() => setShowAnnotate(false)}
          onDone={onAnnotated}
        />
      )}
      {/* BATCH 3 #5: overlay kirim banyak foto sekaligus.
          Upload progress ditampilkan per-foto di dalam MultiPhotoPreview — bukan di sini.
          Composer cuma kasih fungsi uploadOne (1 file) + onAllUploaded (dipanggil setelah
          semua item sukses, siap kirim ke backend tanpa upload ulang). */}
      {multiPhotos && (
        <MultiPhotoPreview
          initialFiles={multiPhotos}
          onClose={() => setMultiPhotos(null)}
          uploadOne={async (f, onProgress) => {
            const d = await uploadFileSmart(f, onProgress);
            return {
              url: d.path,
              type: f.type.startsWith("video/") ? "video" : "image",
              name: d.name,
              size: d.size,
            };
          }}
          onAllUploaded={async (results) => {
            // 1 media → kirim sebagai attachment tunggal biasa (bukan album isi 1).
            if (results.length === 1) {
              const only = results[0];
              await onSend(
                only.caption ?? "",
                { url: only.url, type: only.type, name: only.name, size: only.size },
                null
              );
              return;
            }
            // >1 media → KIRIM SEKALI sebagai 1 pesan album (grid ala WA).
            await onSend("", null, null, results);
          }}
        />
      )}
    </div>
  );
});

export default Composer;