export interface YTPlayerInstance {
  loadVideoById: (
    options:
      | string
      | { videoId: string; startSeconds?: number; suggestedQuality?: string }
  ) => void;
  cueVideoById: (
    options:
      | string
      | { videoId: string; startSeconds?: number; suggestedQuality?: string }
  ) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  stopVideo: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  mute: () => void;
  unMute: () => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  getCurrentTime: () => number;
  getDuration: () => number;
  getVideoLoadedFraction: () => number;
  getPlayerState: () => number;
  destroy: () => void;
}

export interface YTPlayerOptions {
  width?: string | number;
  height?: string | number;
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: { target: YTPlayerInstance }) => void;
    onStateChange?: (event: {
      target: YTPlayerInstance;
      data: number;
    }) => void;
    onError?: (event: { target: YTPlayerInstance; data: number }) => void;
  };
}

export interface YTNamespace {
  Player: new (
    elementId: string | HTMLElement,
    options: YTPlayerOptions
  ) => YTPlayerInstance;
  PlayerState: {
    UNSTARTED: number;
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiPromise: Promise<YTNamespace> | null = null;

export function ensureYouTubeIframeApi(): Promise<YTNamespace> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("YouTube API requires browser context"));
  }

  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }

  if (apiPromise) return apiPromise;

  apiPromise = new Promise<YTNamespace>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]'
    );

    const timeout = window.setTimeout(() => {
      apiPromise = null;
      reject(new Error("YouTube IFrame API load timeout"));
    }, 15000);

    const prevCallback = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      if (prevCallback) prevCallback();
      if (window.YT) {
        resolve(window.YT);
      } else {
        apiPromise = null;
        reject(new Error("YT global missing after ready"));
      }
    };

    if (!existingScript) {
      const tag = document.createElement("script");
      tag.src = "https://www.youtube.com/iframe_api";
      tag.async = true;
      tag.onerror = () => {
        window.clearTimeout(timeout);
        apiPromise = null;
        reject(new Error("Offline mode: YouTube API unavailable"));
      };
      document.head.appendChild(tag);
    }
  });

  return apiPromise;
}

export function describeYouTubeError(code: number): string {
  switch (code) {
    case 2:
      return "Invalid YouTube video ID";
    case 5:
      return "HTML5 player playback error";
    case 100:
      return "Video removed or private";
    case 101:
    case 150:
      return "Uploader disabled embedding on external sites";
    default:
      return `Playback error (${code})`;
  }
}
