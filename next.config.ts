import type { NextConfig } from "next";

// Thumbnail foto profil/grup lewat optimizer bawaan Next (/_next/image) —
// cuma untuk file dari storage Supabase kita sendiri.
const supabaseHost = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "https://supabase.solit.id").hostname;
  } catch {
    return "supabase.solit.id";
  }
})();

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "fluent-ffmpeg", "ffmpeg-static", "ffprobe-static", "xlsx", "mammoth", "pdf-parse"],
  images: {
    remotePatterns: [{ protocol: "https", hostname: supabaseHost, pathname: "/storage/v1/object/**" }],
    // Dari server, supabase.solit.id mengarah ke IP lokal. Aman selama remotePatterns
    // hanya host itu; jangan tambah wildcard/host lain tanpa meninjau opsi ini (SSRF).
    dangerouslyAllowLocalIP: true,
    // Tujuan redirect tidak dicek ke remotePatterns, jadi redirect tidak diikuti.
    maximumRedirects: 0,
  },
};

export default nextConfig;
