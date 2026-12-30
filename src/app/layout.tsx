import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { cookies } from "next/headers";
import { connection } from "next/server";

import "./globals.css";

import { ServiceWorkerRegister } from "@/components/pwa/service-worker-register";
import { Toaster } from "@/components/ui/sonner";
import { getLang } from "@/i18n/server";
import { ACCENT_COOKIE, readAccent, readTheme, THEME_COOKIE } from "@/lib/look";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Petty Cash Fund",
  description: "Petty cash fund and voucher management",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Petty Cash",
  },
};

// One brand-black bar (it matches the app icon) for the light and the dark look.
export const viewport: Viewport = {
  themeColor: "#171717",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Render every page per request: the Content-Security-Policy nonce is
  // different each time, so pages can't be prebuilt.
  await connection();
  const lang = await getLang();
  const jar = await cookies();
  const accent = readAccent(jar.get(ACCENT_COOKIE)?.value);
  const theme = readTheme(jar.get(THEME_COOKIE)?.value);
  return (
    <html
      lang={lang === "tl" ? "fil" : "en"}
      data-accent={accent}
      data-theme={theme}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col print:block print:min-h-0">
        {children}
        <Toaster position="top-center" />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
