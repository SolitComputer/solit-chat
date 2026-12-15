import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Solit Chat",
  description: "Chat internal Solit 03",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
