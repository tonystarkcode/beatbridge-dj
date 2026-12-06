export type DeckId = "A" | "B";

export type TrackSource = "youtube" | "local";

export type BufferHealth =
  | "empty"
  | "loading"
  | "warming"
  | "ready"
  | "playing"
  | "paused"
  | "ended"
  | "error";

export interface Track {
  id: string;
  source?: TrackSource;
  videoId: string;
  title: string;
  channel: string;
  thumbnail: string;
  localUrl?: string;
  localKey?: string;
  fileSize?: number;
  durationSec?: number;
  startOffsetSec?: number;
  addedAt: number;
  embedError?: boolean;
}

export interface MostPlayedTrack extends Track {
  playCount: number;
  lastPlayedAt: number;
}

export interface DeckState {
  deckId: DeckId;
  track: Track | null;
  status: BufferHealth;
  currentTime: number;
  duration: number;
  loadedFraction: number; // 0 to 1
  deckVolume: number; // 0 to 100 trim
  effectiveVolume: number; // 0 to 100 after crossfader & master
  isMuted: boolean;
  errorCode?: number;
  errorMessage?: string;
}

export interface SavedSet {
  id: string;
  name: string;
  tracks: Track[];
  createdAt: number;
}

export interface DjSettings {
  youtubeApiKey: string;
  crossfadeDurationSec: number;
  autoMixEnabled: boolean;
  autoMixLeadSec: number;
  preBufferEnabled: boolean;
  showVideoPreview: boolean;
  consoleTitle: string;
  consoleSubtitle: string;
}

export const DEFAULT_DJ_SETTINGS: DjSettings = {
  youtubeApiKey: "",
  crossfadeDurationSec: 5,
  autoMixEnabled: true,
  autoMixLeadSec: 8,
  preBufferEnabled: true,
  showVideoPreview: false,
  consoleTitle: "BEATBRIDGE DJ",
  consoleSubtitle: "Dual-Deck YouTube & Offline Console • Zero-Gap Pre-Buffer",
};
