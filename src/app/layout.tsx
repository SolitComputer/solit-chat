import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import AndroidBackHandler from "@/components/AndroidBackHandler";
import SplashScreen from "@/components/SplashScreen";
import { Toaster } from "sonner";
import "./globals.css";

// Font utama app. Mau ganti font lagi? Cukup ganti import + nama fungsi di sini,
// nama variabel --font-app tetap sama.
const appFont = Figtree({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
  variable: "--font-app",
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
  themeColor: "#0d9488",
};

// BATCH 1: inline script — apply pilihan ukuran teks SEBELUM paint, biar
// nggak kedip waktu halaman pertama ke-render (default "medium" kalau belum
// ada / rusak).
const FONT_SIZE_BOOT = `(function(){try{var s=localStorage.getItem('app-font-size');if(!/^(small|medium|large)$/.test(s||''))s='medium';document.documentElement.setAttribute('data-font-size',s);}catch(e){document.documentElement.setAttribute('data-font-size','medium');}})();`;

// Dark mode — apply SEBELUM paint biar nggak kedip putih.
const THEME_BOOT = `(function(){try{var t=localStorage.getItem('app-theme')||'system';var d=t==='dark'||(t==='system'&&window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={appFont.variable} data-font-size="medium" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: FONT_SIZE_BOOT }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body suppressHydrationWarning>
        <SplashScreen />
        <AndroidBackHandler />
        <Toaster
          position="bottom-center"
          toastOptions={{
            style: { fontSize: "14px" },
            duration: 3000,
          }}
          richColors
        />
        {children}
      </body>
    </html>
  );
}
