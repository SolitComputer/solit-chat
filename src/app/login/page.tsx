"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function LoginPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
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
    <div className="min-h-screen flex flex-col">
      <div className="h-32 bg-gradient-to-br from-[#0f172a] via-[#0e7490] to-[#06b6d4]" />
      <div className="flex-1 bg-slate-100 p-4 flex items-start justify-center -mt-16">
        <form
          onSubmit={submit}
          className="w-full max-w-sm bg-white rounded-xl p-6 space-y-4 shadow-lg"
        >
          <div className="flex flex-col items-center">
            <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#0e7490] to-[#06b6d4] flex items-center justify-center mb-3 shadow">
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
              </svg>
            </div>
            <h1 className="text-lg font-semibold text-center">Solit Chat</h1>
            <p className="text-xs text-slate-500 text-center mt-1">
              Login pakai nomor WA & password Solit POS
            </p>
          </div>
          {err && (
            <div className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
          )}
          <input
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            placeholder="Nomor WA / email"
            className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
          />
          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#0891b2] hover:bg-[#0e7490] text-white rounded-lg py-2 text-sm disabled:opacity-50 font-medium"
          >
            {loading ? "Masuk..." : "Masuk"}
          </button>
        </form>
      </div>
    </div>
  );
}
