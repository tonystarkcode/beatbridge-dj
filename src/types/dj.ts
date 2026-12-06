export type DeckId = "A" | "B";

export type TrackSource = "youtube" | "local";

export type CrossfadeCurve = "equalPower" | "linear" | "fastCut";

export type EqPresetName =
  | "Flat"
  | "Club Bass"
  | "Desi Punch"
  | "Vocal Clear"
  | "Party High"
  | "Custom";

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
  viewCountText?: string;
  publishedTimeText?: string;
  isVerified?: boolean;
  startOffsetSec?: number;
  addedAt: number;
  embedError?: boolean;
}

export interface FavoriteTrack extends Track {
  favoritedAt: number;
}

export interface DeckEq {
  enabled: boolean;
  sub60: number; // -12 to +12 dB
  bass250: number; // -12 to +12 dB
  mid1k: number; // -12 to +12 dB
  high4k: number; // -12 to +12 dB
  air12k: number; // -12 to +12 dB
  killLow: boolean;
  killMid: boolean;
  killHigh: boolean;
  preset: EqPresetName;
}

export interface LoopState {
  enabled: boolean;
  startSec: number;
  endSec: number;
  lengthSec: number;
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
  eq: DeckEq;
  loop: LoopState;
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
  crossfadeCurve: CrossfadeCurve;
  autoMixEnabled: boolean;
  autoMixLeadSec: number;
  preBufferEnabled: boolean;
  showVideoPreview: boolean;
  consoleTitle: string;
  consoleSubtitle: string;
}

export const EQ_PRESETS: Record<
  Exclude<EqPresetName, "Custom">,
  Pick<DeckEq, "sub60" | "bass250" | "mid1k" | "high4k" | "air12k">
> = {
  Flat: { sub60: 0, bass250: 0, mid1k: 0, high4k: 0, air12k: 0 },
  "Club Bass": { sub60: 7, bass250: 4, mid1k: -1, high4k: 2, air12k: 3 },
  "Desi Punch": { sub60: 6, bass250: 3, mid1k: 1, high4k: 4, air12k: 4 },
  "Vocal Clear": { sub60: -3, bass250: -1, mid1k: 5, high4k: 4, air12k: 2 },
  "Party High": { sub60: 4, bass250: 1, mid1k: 0, high4k: 4, air12k: 6 },
};

export const DEFAULT_DJ_EQ: DeckEq = {
  enabled: true,
  sub60: 0,
  bass250: 0,
  mid1k: 0,
  high4k: 0,
  air12k: 0,
  killLow: false,
  killMid: false,
  killHigh: false,
  preset: "Flat",
};

export const DEFAULT_LOOP_STATE: LoopState = {
  enabled: false,
  startSec: 0,
  endSec: 0,
  lengthSec: 8,
};

export const DEFAULT_DJ_SETTINGS: DjSettings = {
  youtubeApiKey: "",
  crossfadeDurationSec: 5,
  crossfadeCurve: "equalPower",
  autoMixEnabled: true,
  autoMixLeadSec: 8,
  preBufferEnabled: true,
  showVideoPreview: false,
  consoleTitle: "BEATBRIDGE DJ",
  consoleSubtitle: "Dual-Deck YouTube & Offline Console • EQ, Favorites & Background Ready",
};
