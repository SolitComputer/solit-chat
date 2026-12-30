"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { canUseMira } from "@/lib/mira/access";
import { canUseMelody } from "@/lib/melody/access";
import { canUseAlya } from "@/lib/alya/access";
import { AlyaIcon } from "@/components/alya/AlyaAvatar";
import ForwardModal from "@/components/ForwardModal";

type Me = { id: string; name: string; role: string; roles?: string[] };

export default function Page() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user);
      });
  }, []);

  // Role-gate: tombol Mira & Melody hanya tampil kalau user punya akses
  const showMira = !!me && canUseMira({ role: me.role, roles: me.roles });
  const showMelody = !!me && canUseMelody({ role: me.role, roles: me.roles });
  const showAlya = !!me && canUseAlya({ role: me.role, roles: me.roles });

  // "Kirim Dokumen" flow — ala WA Web:
  // 1. Klik tombol → buka file picker native OS
  // 2. User pilih file → upload ke /api/upload
  // 3. Buka ForwardModal dengan payload attachment → user centang tujuan
  // 4. ForwardModal handle kirim ke semua tujuan + auto-navigate ke tujuan terakhir
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [forwardPayload, setForwardPayload] = useState<any[] | null>(null);

  function triggerFilePicker() {
    if (uploading) return;
    fileInputRef.current?.click();
  }

  async function handleFileSelected(file: File) {
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const r = await fetch("/api/upload", {
        method: "POST",
        body: formData,
      });
      const d = await r.json();
      if (!d.success) {
        alert(d.message || "Upload gagal");
        return;
      }
      // Tentukan tipe attachment dari MIME file
      const mime = file.type || "";
      const attachType = mime.startsWith("image/")
        ? "image"
        : mime.startsWith("video/")
          ? "video"
          : mime.startsWith("audio/")
            ? "voice"
            : "file";
      // Buka ForwardModal dengan 1 payload berisi file ini
      // ForwardModal sudah handle: pilih tujuan → kirim → auto-navigate
      setForwardPayload([
        {
          content: "",
          attachment_url: d.url,
          attachment_type: attachType,
          attachment_name: file.name,
          attachment_size: file.size,
          attachment_duration: null,
          poll_id: null,
        },
      ]);
    } catch (e) {
      alert("Upload gagal: " + String(e));
    } finally {
      setUploading(false);
    }
  }

  return (
    // Di mobile: sidebar fullscreen jadi page ini nggak kelihatan — hidden
    // Di desktop: tampil sebagai empty state ala WA Web dengan quick actions
    <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-[color:var(--surface-app)] p-8 text-center">
      {/* Logo + Headline */}
      <div className="w-28 h-28 rounded-full bg-gradient-to-br from-[color:var(--brand-600)] to-[color:var(--brand-400)] flex items-center justify-center mb-6 shadow-[var(--sh-md)]">
        <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      </div>
      <div className="text-2xl font-bold text-slate-800 dark:text-slate-100 mb-2">
        Solit Chat
      </div>
      <div className="text-sm max-w-md text-slate-500 dark:text-slate-400 mb-8">
        Pilih percakapan di sebelah kiri, atau pilih aksi cepat di bawah untuk mulai.
      </div>

      {/* Row tombol aksi cepat ala WA Web */}
      <div className="flex items-start justify-center gap-5 flex-wrap max-w-xl">
        {/* Kirim Dokumen — klik buka file picker, lalu modal pilih tujuan */}
        <QuickAction
          label={uploading ? "Mengunggah..." : "Kirim Dokumen"}
          color="brand"
          onClick={triggerFilePicker}
          icon={
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
              <polyline points="14 2 14 8 20 8" />
              <line x1="12" y1="18" x2="12" y2="12" />
              <line x1="9" y1="15" x2="15" y2="15" />
            </svg>
          }
        />

        {/* Grup Baru */}
        <QuickAction
          label="Grup Baru"
          color="emerald"
          onClick={() => router.push("/groups/new")}
          icon={
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M23 21v-2a4 4 0 00-3-3.87" />
              <path d="M16 3.13a4 4 0 010 7.75" />
            </svg>
          }
        />

        {/* Catatan Pribadi — chat ke diri sendiri (ala WA "Message yourself") */}
        {me && (
          <QuickAction
            label="Catatan Pribadi"
            color="amber"
            onClick={() => router.push(`/dm/${me.id}`)}
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21l-7-5-7 5V5a2 2 0 012-2h10a2 2 0 012 2z" />
              </svg>
            }
          />
        )}

        {/* Tanya Mira (role-gated) */}
        {showMira && (
          <QuickAction
            label="Tanya Mira"
            color="brand"
            onClick={() => router.push("/mira")}
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.6 5.9L21 9l-4.7 4.1L18 20l-6-3.4L6 20l1.7-6.9L3 9l6.4-1.1L12 2z" />
              </svg>
            }
          />
        )}

        {/* Tanya Melody (role-gated) */}
        {showMelody && (
          <QuickAction
            label="Tanya Melody"
            color="fuchsia"
            onClick={() => router.push("/melody")}
            icon={
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
            }
          />
        )}

        {/* Tanya Alya (role-gated) */}
        {showAlya && (
          <QuickAction label="Tanya Alya" color="indigo" onClick={() => router.push("/alya")} icon={<AlyaIcon size={26} />} />
        )}
      </div>

      {/* Hidden file input — di-trigger oleh "Kirim Dokumen" */}
      <input
        ref={fileInputRef}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileSelected(f);
          e.target.value = ""; // reset biar bisa pilih file sama lagi
        }}
      />

      {/* Modal pilih tujuan — reuse ForwardModal pattern (support attachment) */}
      {forwardPayload && (
        <ForwardModal
          payloads={forwardPayload}
          onClose={() => setForwardPayload(null)}
          onDone={() => setForwardPayload(null)}
        />
      )}
    </div>
  );
}

// Tombol aksi cepat (bulat + label di bawahnya) — reusable component
function QuickAction({
  label,
  icon,
  color,
  onClick,
}: {
  label: string;
  icon: React.ReactNode;
  color: "brand" | "emerald" | "fuchsia" | "amber" | "indigo";
  onClick: () => void;
}) {
  const colorMap = {
    brand:
      "bg-[color:var(--brand-50)] text-[color:var(--brand-700)] hover:bg-[color:var(--brand-100)] dark:bg-[color:var(--brand-900)]/30 dark:text-[color:var(--brand-300)]",
    emerald:
      "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300 dark:hover:bg-emerald-900/50",
    fuchsia:
      "bg-fuchsia-50 text-fuchsia-700 hover:bg-fuchsia-100 dark:bg-fuchsia-900/30 dark:text-fuchsia-300 dark:hover:bg-fuchsia-900/50",
    amber:
      "bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50",
    indigo:
      "bg-indigo-50 text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:text-indigo-300 dark:hover:bg-indigo-900/50",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col items-center gap-2 group w-[108px] active:scale-95 transition-transform"
      title={label}
    >
      <span
        className={`w-16 h-16 rounded-full flex items-center justify-center transition-all group-hover:scale-110 group-hover:shadow-[var(--sh-md)] ${colorMap[color]}`}
      >
        {icon}
      </span>
      <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200 text-center leading-tight">
        {label}
      </span>
    </button>
  );
}