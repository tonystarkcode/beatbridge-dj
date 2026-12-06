import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BeatBridge DJ — Dual-Deck YouTube & Offline Mixer",
    short_name: "BeatBridge DJ",
    description:
      "Installable Chrome PWA DJ mixer for YouTube & Offline Desktop songs with artwork thumbnails, instant pre-buffering, and smooth crossfading.",
    start_url: "./",
    scope: "./",
    display: "standalone",
    background_color: "#0F0F23",
    theme_color: "#0F0F23",
    orientation: "any",
    categories: ["music", "entertainment", "utilities"],
    icons: [
      {
        src: "./icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "./icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "./icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
