import { Track } from "@/types/dj";

const VIDEO_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const PLAYLIST_ID_REGEX = /^[a-zA-Z0-9_-]{12,}$/;

export function extractYouTubePlaylistId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (
    PLAYLIST_ID_REGEX.test(trimmed) &&
    /^(PL|OLAK|RD|UU|LL|FL)/i.test(trimmed)
  ) {
    return trimmed;
  }

  try {
    const normalized =
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const listParam = url.searchParams.get("list");
      if (listParam && PLAYLIST_ID_REGEX.test(listParam)) {
        return listParam;
      }
    }
  } catch {
    // Fall through
  }

  const fallback = trimmed.match(/[?&]list=([a-zA-Z0-9_-]{12,})/);
  return fallback ? fallback[1] : null;
}

export function extractYouTubeVideoId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VIDEO_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  try {
    const normalized =
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? trimmed
        : `https://${trimmed}`;
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, "").toLowerCase();

    if (host === "youtu.be") {
      const candidate = url.pathname.split("/").filter(Boolean)[0];
      return candidate && VIDEO_ID_REGEX.test(candidate) ? candidate : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = url.searchParams.get("v");
      if (vParam && VIDEO_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const segments = url.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        ["embed", "shorts", "live", "v"].includes(segments[0]) &&
        VIDEO_ID_REGEX.test(segments[1])
      ) {
        return segments[1];
      }
    }
  } catch {
    // Fall through
  }

  const fallbackMatch = trimmed.match(
    /(?:v=|youtu\.be\/|\/shorts\/|\/embed\/)([a-zA-Z0-9_-]{11})/
  );
  return fallbackMatch ? fallbackMatch[1] : null;
}

export function extractMultipleVideoIds(input: string): string[] {
  const tokens = input
    .split(/[\s,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const ids: string[] = [];
  for (const token of tokens) {
    const id = extractYouTubeVideoId(token);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export function getYouTubeThumbnail(
  videoId: string,
  quality: "mqdefault" | "hqdefault" | "maxresdefault" = "hqdefault"
): string {
  return `https://i.ytimg.com/vi/${videoId}/${quality}.jpg`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const hrs = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function parseIsoDurationToSec(iso: string): number | undefined {
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return undefined;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

export function createTrackInstance(
  base: Omit<Track, "id" | "addedAt">
): Track {
  return {
    source: "youtube",
    ...base,
    id: `${base.videoId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    addedAt: Date.now(),
  };
}

export const STARTER_CRATE: Omit<Track, "id" | "addedAt">[] = [
  {
    source: "youtube",
    videoId: "jfKfPfyJRdk",
    title: "Lofi Hip Hop Radio — Chill Beats Mix",
    channel: "Lofi Girl",
    thumbnail: getYouTubeThumbnail("jfKfPfyJRdk"),
  },
  {
    source: "youtube",
    videoId: "K4DyBUG242c",
    title: "Cartoon, Jéja - On & On (feat. Daniel Levi) [NCS]",
    channel: "NoCopyrightSounds",
    thumbnail: getYouTubeThumbnail("K4DyBUG242c"),
    durationSec: 208,
  },
];
