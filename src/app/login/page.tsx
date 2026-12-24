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
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* =========================================================
          HERO PANEL
          - mobile: strip atas (rounded-b)
          - desktop: kolom kiri full-height
         ========================================================= */}
      <aside
        className="
          relative overflow-hidden text-white
          rounded-b-[32px] md:rounded-none
          px-6 py-12
          md:px-14 md:py-14 lg:px-20
          md:w-[55%] md:min-h-screen md:flex md:flex-col
        "
        style={{
          background:
            "linear-gradient(135deg, #0b3a44 0%, #0e7490 48%, #06b6d4 100%)",
        }}
      >
        {/* Decorative blurs */}
        <div
          aria-hidden
          className="absolute -top-24 -right-20 w-[22rem] h-[22rem] rounded-full bg-white/10 blur-3xl"
        />
        <div
          aria-hidden
          className="absolute -bottom-24 -left-16 w-[20rem] h-[20rem] rounded-full bg-cyan-300/25 blur-3xl"
        />

        {/* Grid pattern */}
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.08]"
          style={{
            backgroundImage:
              "linear-gradient(rgba(255,255,255,1) 1px,transparent 1px),linear-gradient(90deg,rgba(255,255,255,1) 1px,transparent 1px)",
            backgroundSize: "28px 28px",
          }}
        />

        {/* === Brand mark — CENTERED (mobile & desktop) === */}
        <div className="relative flex-1 flex flex-col items-center justify-center text-center">
          {/* Badge */}
          <div className="relative">
            <div
              aria-hidden
              className="absolute -inset-4 rounded-[36px] blur-2xl bg-cyan-200/40"
            />
            <div className="relative w-20 h-20 md:w-24 md:h-24 rounded-[26px] bg-white/15 ring-1 ring-white/35 backdrop-blur-sm flex items-center justify-center shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45)]">
              <svg
                viewBox="0 0 48 48"
                className="w-11 h-11 md:w-[54px] md:h-[54px] drop-shadow-[0_2px_3px_rgba(0,0,0,0.12)]"
                fill="none"
                aria-hidden
              >
                {/* Chat bubble */}
                <path
                  d="M42 28a4 4 0 0 1-4 4H16l-7 7a1 1 0 0 1-1.7-.7V12a4 4 0 0 1 4-4h26.7a4 4 0 0 1 4 4V28Z"
                  fill="white"
                />
                {/* 3 titik dalam bubble */}
                <circle cx="17" cy="20" r="2.4" fill="#0b3a44" />
                <circle cx="24" cy="20" r="2.4" fill="#0b3a44" />
                <circle cx="31" cy="20" r="2.4" fill="#0b3a44" />
              </svg>
            </div>
          </div>

          <div className="mt-5 md:mt-7 text-[10.5px] md:text-[11px] font-bold uppercase tracking-[0.28em] text-white/60">
            Solit 03
          </div>
          <div className="mt-1.5 text-[26px] md:text-[34px] font-black tracking-tight leading-none">
            Solit Chat
          </div>
          <p className="mt-3 md:mt-4 text-[13px] md:text-[14.5px] text-white/75 max-w-xs leading-relaxed">
            Ngobrol internal tim Solit 03 — aman &amp; realtime.
          </p>
        </div>

        {/* === Desktop footer === */}
        <div className="relative hidden md:flex items-center justify-between text-[12px] text-white/55 pt-10">
          <span>© 2026 Solit 03</span>
          <span className="inline-flex items-center gap-1.5">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            Koneksi enkripsi
          </span>
        </div>
      </aside>

      {/* =========================================================
          FORM PANEL
         ========================================================= */}
      <main className="flex-1 flex items-start md:items-center justify-center px-5 md:px-10 py-8 md:py-12 -mt-8 md:mt-0">
        <div className="w-full max-w-[380px]">
          {/* Card: mobile pakai elevated card, desktop flat */}
          <div className="bg-white rounded-3xl p-6 md:p-0 md:bg-transparent shadow-[0_24px_50px_-28px_rgba(10,40,55,0.35)] md:shadow-none">
            <h2 className="text-[22px] md:text-[26px] font-extrabold tracking-tight text-slate-900">
              Masuk ke akun
            </h2>
            <p className="mt-1.5 text-[13.5px] text-slate-500">
              Pakai nomor WA &amp; password Solit POS kamu.
            </p>

            <form onSubmit={submit} className="mt-6 space-y-4">
              {err && (
                <div
                  role="alert"
                  className="flex items-start gap-2 text-[13px] text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2.5"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    className="mt-0.5 shrink-0"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 8v5" />
                    <path d="M12 16h.01" />
                  </svg>
                  <span>{err}</span>
                </div>
              )}

              {/* Identifier */}
              <div>
                <label
                  htmlFor="identifier"
                  className="block text-[11.5px] font-semibold text-slate-600 tracking-wide uppercase mb-1.5"
                >
                  Nomor WA
                </label>
                <div className="group relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-cyan-600 transition-colors">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.3 1.8.6 2.6a2 2 0 0 1-.4 2.1L8 9.6a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.4c.8.3 1.7.5 2.6.6a2 2 0 0 1 1.7 2Z" />
                    </svg>
                  </span>
                  <input
                    id="identifier"
                    autoComplete="tel"
                    inputMode="tel"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full h-[50px] rounded-2xl pl-11 pr-4 text-[14.5px] text-slate-900 bg-slate-50 border border-slate-200 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-cyan-500 focus:bg-white focus:ring-4 focus:ring-cyan-500/15"
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label
                  htmlFor="password"
                  className="block text-[11.5px] font-semibold text-slate-600 tracking-wide uppercase mb-1.5"
                >
                  Password
                </label>
                <div className="group relative">
                  <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-cyan-600 transition-colors">
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect x="3" y="11" width="18" height="11" rx="2" />
                      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                    </svg>
                  </span>
                  <input
                    id="password"
                    autoComplete="current-password"
                    type={showPw ? "text" : "password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-[50px] rounded-2xl pl-11 pr-11 text-[14.5px] text-slate-900 bg-slate-50 border border-slate-200 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-cyan-500 focus:bg-white focus:ring-4 focus:ring-cyan-500/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-2 rounded-lg transition-colors"
                    aria-label={showPw ? "Sembunyikan password" : "Tampilkan password"}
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
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={loading || !identifier || !password}
                className="
                  w-full h-[52px] mt-2 rounded-2xl text-white text-[15px] font-bold
                  bg-gradient-to-br from-[#0891b2] to-[#06b6d4]
                  shadow-[0_14px_28px_-10px_rgba(6,160,200,0.65)]
                  transition active:scale-[0.99]
                  disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none
                  flex items-center justify-center gap-2
                "
              >
                {loading ? (
                  <>
                    <svg
                      className="animate-spin"
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
                      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                    </svg>
                    Masuk…
                  </>
                ) : (
                  <>
                    Masuk
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="M5 12h14" />
                      <path d="M13 6l6 6-6 6" />
                    </svg>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Secondary footer line */}
          <div className="mt-6 flex items-center justify-center gap-1.5 text-[11.5px] text-slate-400">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            Koneksi terenkripsi · v1.0.0
          </div>
        </div>
      </main>
    </div>
  );
}
