import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import AndroidBackHandler from "@/components/AndroidBackHandler";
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
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={jakarta.variable}>
      <body>
        <AndroidBackHandler />
        {children}
      </body>
    </html>
  );
}
