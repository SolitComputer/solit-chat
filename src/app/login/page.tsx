"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPw, setShowPw] = useState(false);
  const router = useRouter();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    setLoading(true);
    const r = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, password }),
    });
    const d = await r.json();
    setLoading(false);
    if (d.success) {
      router.push("/");
      router.refresh();
    } else {
      setErr(d.message || "Gagal login");
    }
  }

    return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-slate-100 to-[#e6ecf3]">
      {/* Header gradient + ornamen */}
      <div className="relative h-52 overflow-hidden rounded-b-[34px] bg-gradient-to-br from-[#0b3a44] via-[#0e7490] to-[#06b6d4]">
        <div className="absolute -top-12 -right-8 w-40 h-40 rounded-full bg-white/10" />
        <div className="absolute bottom-4 -left-6 w-24 h-24 rounded-full bg-white/[0.07]" />
        <div
          className="absolute inset-0 opacity-50"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,.05) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,.05) 1px,transparent 1px)",
            backgroundSize: "26px 26px",
          }}
        />
      </div>

      {/* Konten */}
      <div className="flex-1 px-5 pb-8 -mt-28">
        <div className="w-full max-w-sm mx-auto">
          {/* Logo asli Solit Chat (melayang) */}
          <img
            src="/solit-chat-logo.png"
            alt="Solit Chat"
            className="w-20 h-20 mx-auto mb-4 rounded-3xl object-cover bg-[#0b1222] ring-4 ring-white shadow-[0_16px_30px_-8px_rgba(6,120,150,0.6)]"
          />

          <form
            onSubmit={submit}
            className="bg-white rounded-3xl p-6 shadow-[0_24px_50px_-24px_rgba(10,40,55,0.4)]"
          >
            <h1 className="text-2xl font-extrabold text-center tracking-tight text-slate-900">
              Selamat Datang
            </h1>
            <p className="text-xs text-slate-500 text-center mt-1.5 mb-6">
              Masuk pakai nomor WA &amp; password Solit POS
            </p>

            {err && (
              <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2 mb-4">
                {err}
              </div>
            )}

            {/* Nomor WA / email */}
            <label className="block text-[11.5px] font-bold text-slate-700 tracking-wide mb-1.5">
              NOMOR WA / EMAIL
            </label>
            <div className="relative mb-4">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8 9.6a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z" />
                </svg>
              </span>
              <input
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="Nomor WA / email"
                className="w-full h-[50px] border-[1.5px] border-slate-200 bg-slate-100 rounded-2xl pl-11 pr-4 text-[14.5px] text-slate-900 outline-none transition focus:border-[#06b6d4] focus:bg-white focus:ring-4 focus:ring-[#06b6d4]/20"
              />
            </div>

            {/* Password + toggle mata */}
            <label className="block text-[11.5px] font-bold text-slate-700 tracking-wide mb-1.5">
              PASSWORD
            </label>
            <div className="relative mb-5">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-[50px] border-[1.5px] border-slate-200 bg-slate-100 rounded-2xl pl-11 pr-11 text-[14.5px] text-slate-900 outline-none transition focus:border-[#06b6d4] focus:bg-white focus:ring-4 focus:ring-[#06b6d4]/20"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 p-1.5"
                aria-label="Tampilkan password"
              >
                {showPw ? (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9.9 4.2A9.1 9.1 0 0 1 12 4c6.5 0 10 7 10 7a13.2 13.2 0 0 1-2.2 3M6.1 6.1A13.3 13.3 0 0 0 2 11s3.5 7 10 7a9.1 9.1 0 0 0 4-.9" />
                    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                    <path d="M2 2l20 20" />
                  </svg>
                ) : (
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
                    <circle cx="12" cy="12" r="3" />
                  </svg>
                )}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-[52px] rounded-2xl text-white text-base font-bold bg-gradient-to-br from-[#0891b2] to-[#06b6d4] shadow-[0_12px_24px_-8px_rgba(6,160,200,0.7)] transition active:scale-[0.99] disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {loading ? (
                "Masuk..."
              ) : (
                <>
                  Masuk
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14" />
                    <path d="M13 6l6 6-6 6" />
                  </svg>
                </>
              )}
            </button>

            <div className="mt-5 flex flex-col items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-400">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                Koneksi terenkripsi &amp; aman
              </span>
              <span className="text-[11px] text-slate-300 tracking-wide">Solit 03 · v1.0.0</span>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
