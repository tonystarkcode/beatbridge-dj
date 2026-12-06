import {
  extractYouTubeVideoId,
  getYouTubeThumbnail,
  parseIsoDurationToSec,
} from "@/lib/youtube";

export interface YouTubeTrackMeta {
  source: "youtube";
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSec?: number;
}

const ENV_API_KEY = (process.env.NEXT_PUBLIC_YOUTUBE_API_KEY || "").trim();

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
  "https://api.piped.private.coffee",
];

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function resolveEffectiveApiKey(userApiKey: string): string {
  return userApiKey.trim() || ENV_API_KEY;
}

/**
 * YouTube autocomplete suggestions directly from Chrome via JSONP (0 API key required).
 */
export function fetchYouTubeSuggestionsJsonp(
  query: string,
  timeoutMs = 3000
): Promise<string[]> {
  if (typeof window === "undefined" || query.trim().length < 2) {
    return Promise.resolve([]);
  }

  return new Promise((resolve) => {
    const callbackName = `__ytSuggestCb_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const script = document.createElement("script");
    let settled = false;
    const win = window as unknown as Record<string, unknown> & {
      google?: { ac?: { h?: (payload: unknown) => void } };
    };
    const prevGoogle = win.google;
    const prevGoogleAcH = win.google?.ac?.h;

    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      delete win[callbackName];
      if (prevGoogle === undefined) {
        delete win.google;
      } else if (win.google?.ac) {
        win.google.ac.h = prevGoogleAcH;
      }
    };

    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve([]);
    }, timeoutMs);

    const handlePayload = (payload: unknown) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();

      const raw =
        Array.isArray(payload) && Array.isArray(payload[1]) ? payload[1] : [];
      const suggestions = raw
        .map((entry) =>
          typeof entry === "string"
            ? entry
            : Array.isArray(entry) && typeof entry[0] === "string"
              ? entry[0]
              : ""
        )
        .filter(Boolean)
        .slice(0, 10);
      resolve(suggestions);
    };

    win[callbackName] = handlePayload;
    win.google = {
      ...(win.google || {}),
      ac: { ...(win.google?.ac || {}), h: handlePayload },
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      cleanup();
      resolve([]);
    };

    script.src = `https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&q=${encodeURIComponent(
      query.trim()
    )}&jsonp=${callbackName}&callback=${callbackName}`;
    document.head.appendChild(script);
  });
}

/**
 * Resolves single YouTube video metadata in browser via noembed (CORS) with thumbnail fallback.
 */
export async function fetchOembedClient(
  videoId: string
): Promise<YouTubeTrackMeta> {
  const fallback: YouTubeTrackMeta = {
    source: "youtube",
    videoId,
    title: `YouTube Track (${videoId})`,
    channel: "YouTube",
    thumbnail: getYouTubeThumbnail(videoId),
  };

  try {
    const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
    const res = await fetch(
      `https://noembed.com/embed?url=${encodeURIComponent(watchUrl)}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return fallback;
    const data = (await res.json()) as {
      title?: string;
      author_name?: string;
      thumbnail_url?: string;
      error?: string;
    };
    if (data.error || !data.title) return fallback;
    return {
      source: "youtube",
      videoId,
      title: data.title,
      channel: data.author_name || "YouTube",
      thumbnail: data.thumbnail_url || fallback.thumbnail,
    };
  } catch {
    return fallback;
  }
}

async function searchWithDataApi(
  query: string,
  apiKey: string
): Promise<YouTubeTrackMeta[]> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("videoEmbeddable", "true");
  url.searchParams.set("maxResults", "30");
  url.searchParams.set("q", query);
  url.searchParams.set("key", apiKey);

  const res = await fetch(url.toString(), {
    signal: AbortSignal.timeout(7000),
  });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody?.error?.message || `YouTube API error (${res.status})`
    );
  }

  const data = (await res.json()) as {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
    }>;
  };

  const rawItems = (data.items || []).filter((i) => i.id?.videoId);
  const videoIds = rawItems.map((i) => i.id!.videoId!).slice(0, 30);
  const durationsMap = new Map<string, number | undefined>();
  const nonEmbeddable = new Set<string>();

  if (videoIds.length > 0) {
    try {
      const vUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      vUrl.searchParams.set("part", "contentDetails,status");
      vUrl.searchParams.set("id", videoIds.join(","));
      vUrl.searchParams.set("key", apiKey);
      const vRes = await fetch(vUrl.toString(), {
        signal: AbortSignal.timeout(5000),
      });
      if (vRes.ok) {
        const vData = (await vRes.json()) as {
          items?: Array<{
            id?: string;
            contentDetails?: { duration?: string };
            status?: { embeddable?: boolean };
          }>;
        };
        for (const v of vData.items || []) {
          if (!v.id) continue;
          if (v.status?.embeddable === false) nonEmbeddable.add(v.id);
          if (v.contentDetails?.duration) {
            durationsMap.set(
              v.id,
              parseIsoDurationToSec(v.contentDetails.duration)
            );
          }
        }
      }
    } catch {
      // Duration enrichment is optional
    }
  }

  return rawItems
    .filter((item) => !nonEmbeddable.has(item.id!.videoId!))
    .map((item) => {
      const videoId = item.id!.videoId!;
      const thumbs = item.snippet?.thumbnails;
      return {
        source: "youtube",
        videoId,
        title: decodeHtmlEntities(item.snippet?.title || "Untitled Track"),
        channel: decodeHtmlEntities(item.snippet?.channelTitle || "YouTube"),
        thumbnail:
          thumbs?.high?.url ||
          thumbs?.medium?.url ||
          thumbs?.default?.url ||
          getYouTubeThumbnail(videoId),
        durationSec: durationsMap.get(videoId),
      };
    });
}

async function searchKeylessPiped(
  query: string
): Promise<YouTubeTrackMeta[] | null> {
  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetch(
        `${base}/search?q=${encodeURIComponent(query)}&filter=videos`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        items?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          thumbnail?: string;
          duration?: number;
        }>;
      };
      const items: YouTubeTrackMeta[] = [];
      for (const row of data.items || []) {
        const videoId = row.url ? extractYouTubeVideoId(row.url) : null;
        if (!videoId) continue;
        items.push({
          source: "youtube",
          videoId,
          title: row.title || `YouTube Track (${videoId})`,
          channel: row.uploaderName || "YouTube",
          thumbnail: getYouTubeThumbnail(videoId),
          durationSec:
            row.duration && row.duration > 0 ? row.duration : undefined,
        });
        if (items.length >= 30) break;
      }
      if (items.length > 0) return items;
    } catch {
      // Try next public instance
    }
  }
  return null;
}

export async function searchYouTubeClient(
  query: string,
  userApiKey: string
): Promise<YouTubeTrackMeta[]> {
  const apiKey = resolveEffectiveApiKey(userApiKey);
  if (apiKey) {
    return searchWithDataApi(query, apiKey);
  }

  const keyless = await searchKeylessPiped(query);
  if (keyless && keyless.length > 0) {
    return keyless;
  }

  const err = new Error("NEEDS_API_KEY");
  err.name = "NEEDS_API_KEY";
  throw err;
}

export async function fetchYouTubePlaylistClient(
  listId: string,
  userApiKey: string
): Promise<{ title: string; items: YouTubeTrackMeta[] }> {
  const apiKey = resolveEffectiveApiKey(userApiKey);
  if (apiKey) {
    const items: YouTubeTrackMeta[] = [];
    let pageToken = "";
    for (let page = 0; page < 2; page++) {
      const url = new URL("https://www.googleapis.com/youtube/v3/playlistItems");
      url.searchParams.set("part", "snippet,contentDetails");
      url.searchParams.set("maxResults", "50");
      url.searchParams.set("playlistId", listId);
      url.searchParams.set("key", apiKey);
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const res = await fetch(url.toString(), {
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody?.error?.message || `Playlist API error (${res.status})`
        );
      }
      const data = (await res.json()) as {
        nextPageToken?: string;
        items?: Array<{
          contentDetails?: { videoId?: string };
          snippet?: {
            title?: string;
            videoOwnerChannelTitle?: string;
            channelTitle?: string;
            thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
          };
        }>;
      };
      for (const row of data.items || []) {
        const videoId = row.contentDetails?.videoId;
        if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue;
        const title = row.snippet?.title || `YouTube Track (${videoId})`;
        if (title === "Private video" || title === "Deleted video") continue;
        items.push({
          source: "youtube",
          videoId,
          title,
          channel:
            row.snippet?.videoOwnerChannelTitle ||
            row.snippet?.channelTitle ||
            "YouTube",
          thumbnail:
            row.snippet?.thumbnails?.high?.url ||
            row.snippet?.thumbnails?.medium?.url ||
            getYouTubeThumbnail(videoId),
        });
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }
    return { title: "YouTube Playlist", items };
  }

  for (const base of PIPED_INSTANCES) {
    try {
      const res = await fetch(
        `${base}/playlists/${encodeURIComponent(listId)}`,
        { signal: AbortSignal.timeout(4500) }
      );
      if (!res.ok) continue;
      const data = (await res.json()) as {
        name?: string;
        relatedStreams?: Array<{
          url?: string;
          title?: string;
          uploaderName?: string;
          duration?: number;
        }>;
      };
      const items: YouTubeTrackMeta[] = [];
      for (const row of data.relatedStreams || []) {
        const videoId = row.url ? extractYouTubeVideoId(row.url) : null;
        if (!videoId) continue;
        items.push({
          source: "youtube",
          videoId,
          title: row.title || `YouTube Track (${videoId})`,
          channel: row.uploaderName || "YouTube",
          thumbnail: getYouTubeThumbnail(videoId),
          durationSec:
            row.duration && row.duration > 0 ? row.duration : undefined,
        });
        if (items.length >= 100) break;
      }
      if (items.length > 0) {
        return { title: data.name || "YouTube Playlist", items };
      }
    } catch {
      // Try next public instance
    }
  }

  const err = new Error("NEEDS_API_KEY");
  err.name = "NEEDS_API_KEY";
  throw err;
}
