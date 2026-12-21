import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg", "fluent-ffmpeg", "ffmpeg-static", "ffprobe-static", "xlsx", "mammoth", "pdf-parse"],};

export default nextConfig;
