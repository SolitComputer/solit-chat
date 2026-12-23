import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import AndroidBackHandler from "@/components/AndroidBackHandler";
import SplashScreen from "@/components/SplashScreen";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-jakarta",
});

export const metadata: Metadata = {
  title: "Solit Chat",
  description: "Chat internal Solit 03",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,                    // iOS: buka full-screen tanpa chrome Safari
    title: "Solit Chat",
    statusBarStyle: "default",        // teks status bar gelap (kebaca di header putih)
  },
  icons: {
    icon: "/icon-192.png",
    apple: "/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,                    // cegah auto-zoom pas fokus input (rasa native)
  viewportFit: "cover",              // WAJIB: biar env(safe-area-inset-*) jalan
  themeColor: "#0d9488",
};

// BATCH 1: inline script — apply pilihan ukuran teks SEBELUM paint, biar
// nggak kedip waktu halaman pertama ke-render (default "medium" kalau belum
// ada / rusak).
const FONT_SIZE_BOOT = `(function(){try{var s=localStorage.getItem('app-font-size');if(!/^(small|medium|large)$/.test(s||''))s='medium';document.documentElement.setAttribute('data-font-size',s);}catch(e){document.documentElement.setAttribute('data-font-size','medium');}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable} data-font-size="medium" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FONT_SIZE_BOOT }} />
      </head>
      <body suppressHydrationWarning>
        <SplashScreen />
        <AndroidBackHandler />
        {children}
      </body>
    </html>
  );
}
