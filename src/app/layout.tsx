/*
 * layout.tsx — Root Layout Aplikasi
 * ==========================================
 * Layout utama Next.js yang membungkus seluruh halaman.
 * Mengatur font global (Inter, Jakarta, Josefin).
 */

import type { Metadata, Viewport } from "next";
import { RouteProgressBar } from "@/components/RouteProgressBar";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { BlockedWatcher } from "@/components/BlockedWatcher";
import "./globals.css";

import { Inter, Plus_Jakarta_Sans, Josefin_Sans } from "next/font/google";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jakarta",
  weight: ["500", "600", "700"],
});

const josefin = Josefin_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-josefin",
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Politeknik SSR — Manajemen PKL",
  description:
    "Dashboard manajemen PKL siswa, pembimbing, dan admin — Politeknik SSR",
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png", sizes: "any" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#2563eb",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="id"
      className={`${inter.variable} ${jakarta.variable} ${josefin.variable}`}
    >
      <head>
        <link rel="icon" href="/favicon.png" type="image/png" sizes="any" />
        <link rel="shortcut icon" href="/favicon.png" type="image/png" />
        <link rel="apple-touch-icon" href="/favicon.png" />
      </head>
      <body className="font-sans antialiased">
        <ThemeProvider>
          <RouteProgressBar />
          <ServiceWorkerRegister />
          <BlockedWatcher />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
