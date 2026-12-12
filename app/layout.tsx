import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import "./globals.css";

export const metadata: Metadata = {
  title: "NIKKA",
  description: "Préproduction et production de films par génération image/vidéo",
  // Added to the phone's home screen, NIKKA opens full screen like an app.
  appleWebApp: { capable: true, title: "NIKKA", statusBarStyle: "black" },
  // Older iPhones (before iOS 16.4) only read this tag, not the manifest.
  other: { "apple-mobile-web-app-capable": "yes" },
};

/** Phones: no automatic zoom when a small text field gets focus (pinch-zoom still works). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0d0d0d",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">{children}</body>
    </html>
  );
}
