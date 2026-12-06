# BeatBridge DJ (GitHub Pages + Chrome PWA + Offline Desktop Edition)

Pure static Next.js 16 dual-deck DJ mixer designed to host **100% free on GitHub Pages** and install directly from **Chrome** as an offline-capable PWA.

## Features

- **Dual-Deck Hybrid Mixing (YouTube + Offline Desktop):** Load YouTube tracks or local desktop audio files (`MP3`, `WAV`, `M4A`, `FLAC`, `OGG`) & entire folders onto Deck A and Deck B.
- **Guaranteed Thumbnails for Every Song:** Extracts embedded ID3v2 (`APIC`) / MP4 (`covr`) album art, matches folder cover images (`cover.jpg`/`folder.jpg`), or generates crisp vinyl SVG artwork automatically so every song always shows a thumbnail.
- **Offline Persistence (IndexedDB):** Added desktop songs & folders stay saved in Chrome IndexedDB and play even with zero internet.
- **Chrome PWA Installable:** Relative Service Worker (`./sw.js`) & Web Manifest (`./manifest.webmanifest`) work seamlessly on both `localhost` and `https://<user>.github.io/<repo>/`.
- **Pro DJ Controls:** 80% default deck & master volumes, Audio-First Mode default, `-10s` / `+10s` deck buttons + keyboard `←` / `→` (`±10s`), `Space` (Play/Pause), `F` (Auto Fade), Equal-Power Crossfader, Auto-Mix, Most Played tracker, Playlist / Bulk Link importer, Live YouTube Suggestions, and click-to-rename header.

## Publish 100% Free on GitHub Pages

1. Push this folder to a **Public** GitHub repository (`main` branch).
2. On GitHub, open **Settings → Pages → Source** and select **GitHub Actions**.
3. The included `.github/workflows/deploy.yml` automatically builds `./out` and deploys your live public URL (`https://<username>.github.io/<repo-name>/`).
4. *(Recommended for 30-result YouTube keyword search)* Add your free Google Cloud **YouTube Data API v3** key either in the app's **Settings** button (saved privately in browser) or in GitHub **Settings → Secrets and variables → Actions → New repository secret** as `YOUTUBE_API_KEY`.
