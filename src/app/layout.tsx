import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BeatBridge DJ — Dual-Deck YouTube & Offline Console",
  description:
    "Installable Chrome PWA DJ mixer for YouTube & Offline Desktop music with thumbnails, instant pre-buffering, and smooth equal-power crossfading.",
  applicationName: "BeatBridge DJ",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "BeatBridge DJ",
  },
};

export const viewport: Viewport = {
  themeColor: "#0F0F23",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark h-full antialiased">
      <body className="min-h-full bg-[#0F0F23] font-sans text-[#F8FAFC] selection:bg-emerald-500/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
