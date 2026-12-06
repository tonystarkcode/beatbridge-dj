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
  viewCountText?: string;
  publishedTimeText?: string;
  isVerified?: boolean;
}

function formatCompactViews(rawViews: string | number | undefined): string | undefined {
  const n = typeof rawViews === "string" ? Number(rawViews) : rawViews;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return undefined;
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")}B views`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M views`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}K views`;
  return `${n} views`;
}

function formatRelativePublishedAt(isoDate: string | undefined): string | undefined {
  if (!isoDate) return undefined;
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return undefined;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  const units: Array<[number, string]> = [
    [31_536_000, "year"],
    [2_592_000, "month"],
    [604_800, "week"],
    [86_400, "day"],
    [3_600, "hour"],
    [60, "minute"],
  ];
  for (const [secs, label] of units) {
    const count = Math.floor(diffSec / secs);
    if (count >= 1) return `${count} ${label}${count > 1 ? "s" : ""} ago`;
  }
  return "Just now";
}

const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.adminforge.de",
];

function isLocalDesktopBackend(): boolean {
  if (typeof window === "undefined") return false;
  const h = window.location.hostname;
  return h === "127.0.0.1" || h === "localhost";
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/**
 * Tries local BeatBridgeDJ.exe backend /api/youtube/suggest first,
 * falling back to browser JSONP Google Suggest.
 */
export async function fetchYouTubeSuggestionsClient(
  query: string
): Promise<string[]> {
  if (typeof window === "undefined" || query.trim().length < 2) return [];

  if (isLocalDesktopBackend()) {
    try {
      const localRes = await fetch(
        `/api/youtube/suggest?q=${encodeURIComponent(query.trim())}`,
        { signal: AbortSignal.timeout(2000) }
      );
      if (localRes.ok) {
        const data = (await localRes.json()) as { suggestions?: string[] };
        if (Array.isArray(data.suggestions) && data.suggestions.length > 0) {
          return data.suggestions;
        }
      }
    } catch {
      // Fall back to JSONP
    }
  }

  return fetchYouTubeSuggestionsJsonp(query);
}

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

  if (isLocalDesktopBackend()) {
    try {
      const localRes = await fetch(
        `/api/youtube/oembed?url=${encodeURIComponent(videoId)}`,
        { signal: AbortSignal.timeout(3500) }
      );
      if (localRes.ok) {
        const data = (await localRes.json()) as {
          videoId?: string;
          title?: string;
          channel?: string;
          thumbnail?: string;
          fallback?: boolean;
        };
        if (!data.fallback && data.title) {
          return {
            source: "youtube",
            videoId: data.videoId || videoId,
            title: data.title,
            channel: data.channel || "YouTube",
            thumbnail: data.thumbnail || fallback.thumbnail,
          };
        }
      }
    } catch {
      // Fallback to noembed
    }
  }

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

export interface SearchPageResult {
  items: YouTubeTrackMeta[];
  nextToken?: string;
  apiKey?: string;
  clientVersion?: string;
  mode: "desktop-native" | "api" | "piped";
}

async function searchWithDataApiPage(
  query: string,
  apiKey: string,
  pageToken?: string
): Promise<SearchPageResult> {
  const url = new URL("https://www.googleapis.com/youtube/v3/search");
  url.searchParams.set("part", "snippet");
  url.searchParams.set("type", "video");
  url.searchParams.set("videoEmbeddable", "true");
  url.searchParams.set("maxResults", "50");
  url.searchParams.set("q", query);
  url.searchParams.set("key", apiKey);
  if (pageToken) {
    url.searchParams.set("pageToken", pageToken);
  }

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
    nextPageToken?: string;
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: {
          high?: { url?: string };
          medium?: { url?: string };
          default?: { url?: string };
        };
      };
    }>;
  };

  const rawItems = (data.items || []).filter((i) => i.id?.videoId);
  const videoIds = rawItems.map((i) => i.id!.videoId!).slice(0, 50);
  const durationsMap = new Map<string, number | undefined>();
  const viewsMap = new Map<string, string | undefined>();
  const nonEmbeddable = new Set<string>();

  if (videoIds.length > 0) {
    try {
      const vUrl = new URL("https://www.googleapis.com/youtube/v3/videos");
      vUrl.searchParams.set("part", "contentDetails,status,statistics");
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
            statistics?: { viewCount?: string };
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
          const formattedViews = formatCompactViews(v.statistics?.viewCount);
          if (formattedViews) viewsMap.set(v.id, formattedViews);
        }
      }
    } catch {
      // Optional
    }
  }

  const items: YouTubeTrackMeta[] = rawItems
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
        viewCountText: viewsMap.get(videoId),
        publishedTimeText: formatRelativePublishedAt(item.snippet?.publishedAt),
      };
    });

  return {
    items,
    nextToken: data.nextPageToken,
    mode: "api",
  };
}

export interface SearchPageCursor {
  token?: string;
  apiKey?: string;
  clientVersion?: string;
  mode?: "desktop-native" | "api" | "piped";
}

export async function searchYouTubePageClient(
  query: string,
  userApiKey: string,
  cursor?: SearchPageCursor
): Promise<SearchPageResult> {
  const apiKey = userApiKey.trim();
  if (apiKey) {
    return searchWithDataApiPage(query, apiKey, cursor?.token);
  }

  // 1. Try local BeatBridgeDJ.exe / desktop-server backend when running locally
  if (isLocalDesktopBackend()) {
    try {
      const params = new URLSearchParams();
      params.set("q", query);
      if (cursor?.token && cursor?.apiKey) {
        params.set("token", cursor.token);
        params.set("key", cursor.apiKey);
        if (cursor.clientVersion) params.set("ver", cursor.clientVersion);
      }

      const localRes = await fetch(`/api/youtube/search?${params.toString()}`, {
        signal: AbortSignal.timeout(8000),
      });
      if (localRes.ok) {
        const data = (await localRes.json()) as {
          items?: YouTubeTrackMeta[];
          nextToken?: string;
          apiKey?: string;
          clientVersion?: string;
        };
        if (Array.isArray(data.items) && (data.items.length > 0 || cursor?.token)) {
          return {
            items: data.items.map((i) => ({ ...i, source: "youtube" })),
            nextToken: data.nextToken || undefined,
            apiKey: data.apiKey || cursor?.apiKey,
            clientVersion: data.clientVersion || cursor?.clientVersion,
            mode: "desktop-native",
          };
        }
      }
    } catch {
      // Fall back to Piped
    }

    if (cursor?.token) {
      return { items: [], mode: "desktop-native" };
    }
  }

  // 2. Keyless Piped fallback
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
          uploaderVerified?: boolean;
          views?: number;
          uploadedDate?: string;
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
          viewCountText: formatCompactViews(row.views),
          publishedTimeText: row.uploadedDate || undefined,
          isVerified: Boolean(row.uploaderVerified),
        });
      }
      if (items.length > 0) return { items, mode: "piped" };
    } catch {
      // Try next
    }
  }

  const err = new Error("NEEDS_API_KEY");
  err.name = "NEEDS_API_KEY";
  throw err;
}

export async function searchYouTubeClient(
  query: string,
  userApiKey: string
): Promise<YouTubeTrackMeta[]> {
  const res = await searchYouTubePageClient(query, userApiKey);
  return res.items;
}

export async function fetchYouTubePlaylistClient(
  listId: string,
  userApiKey: string
): Promise<{ title: string; items: YouTubeTrackMeta[] }> {
  const apiKey = userApiKey.trim();

  if (!apiKey) {
    try {
      const localRes = await fetch(
        `/api/youtube/playlist?list=${encodeURIComponent(listId)}`,
        { signal: AbortSignal.timeout(7500) }
      );
      if (localRes.ok) {
        const data = (await localRes.json()) as {
          title?: string;
          items?: YouTubeTrackMeta[];
        };
        if (Array.isArray(data.items) && data.items.length > 0) {
          return {
            title: data.title || "YouTube Playlist",
            items: data.items.map((i) => ({ ...i, source: "youtube" })),
          };
        }
      }
    } catch {
      // Fallback below
    }
  }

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
      // Try next
    }
  }

  const err = new Error("NEEDS_API_KEY");
  err.name = "NEEDS_API_KEY";
  throw err;
}
