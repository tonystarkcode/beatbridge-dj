"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CrossfadeCurve,
  DeckEq,
  DeckId,
  DeckState,
  DEFAULT_DJ_EQ,
  DEFAULT_DJ_SETTINGS,
  DEFAULT_LOOP_STATE,
  DjSettings,
  EQ_PRESETS,
  EqPresetName,
  FavoriteTrack,
  Track,
} from "@/types/dj";
import {
  describeYouTubeError,
  ensureYouTubeIframeApi,
  YTPlayerInstance,
} from "@/lib/youtubeIframeApi";
import { createTrackInstance, STARTER_CRATE } from "@/lib/youtube";
import {
  clearLocalTracksFromDb,
  deleteLocalTrackFromDb,
  loadLocalTracksFromDb,
  processLocalAudioFiles,
  saveLocalTracksToDb,
} from "@/lib/localAudio";

function getTrackIdentityKey(track: Pick<Track, "source" | "localKey" | "videoId">): string {
  return track.source === "local" && track.localKey ? track.localKey : track.videoId;
}

const INITIAL_DECK = (deckId: DeckId): DeckState => ({
  deckId,
  track: null,
  status: "empty",
  currentTime: 0,
  duration: 0,
  loadedFraction: 0,
  deckVolume: 95,
  effectiveVolume: deckId === "A" ? 76 : 0,
  isMuted: false,
  eq: { ...DEFAULT_DJ_EQ },
  loop: { ...DEFAULT_LOOP_STATE },
});

function computeCrossfadeGains(
  crossfader: number,
  curve: CrossfadeCurve
): { a: number; b: number } {
  const t = Math.max(0, Math.min(1, crossfader / 100));
  if (curve === "linear") {
    return { a: 1 - t, b: t };
  }
  if (curve === "fastCut") {
    const a = t <= 0.8 ? 1 : Math.max(0, (1 - t) / 0.2);
    const b = t >= 0.2 ? 1 : Math.max(0, t / 0.2);
    return { a, b };
  }
  return {
    a: Math.cos((t * Math.PI) / 2),
    b: Math.sin((t * Math.PI) / 2),
  };
}

interface DeckAudioEqChain {
  ctx: AudioContext;
  sub60: BiquadFilterNode;
  bass250: BiquadFilterNode;
  mid1k: BiquadFilterNode;
  high4k: BiquadFilterNode;
  air12k: BiquadFilterNode;
}

export interface LoadTrackOptions {
  autoPlay?: boolean;
  preBuffer?: boolean;
}

export function useDjEngine() {
  const [decks, setDecks] = useState<{ A: DeckState; B: DeckState }>({
    A: INITIAL_DECK("A"),
    B: INITIAL_DECK("B"),
  });
  const [activeDeck, setActiveDeck] = useState<DeckId>("A");
  const [crossfader, setCrossfaderState] = useState<number>(0); // 0 = A, 100 = B
  const [masterVolume, setMasterVolumeState] = useState<number>(80);
  const [isCrossfading, setIsCrossfading] = useState<boolean>(false);
  const [crossfadeProgress, setCrossfadeProgress] = useState<number>(0);
  const [queue, setQueue] = useState<Track[]>([]);
  const [favorites, setFavorites] = useState<FavoriteTrack[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [localImportProgress, setLocalImportProgress] = useState<string | null>(
    null
  );
  const [settings, setSettings] = useState<DjSettings>(DEFAULT_DJ_SETTINGS);
  const [ytApiReady, setYtApiReady] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);
  const [powerState, setPowerState] = useState<
    "on" | "off" | "fadingOut" | "fadingIn"
  >("on");

  const playersRef = useRef<{
    A: YTPlayerInstance | null;
    B: YTPlayerInstance | null;
  }>({ A: null, B: null });
  const audioRefs = useRef<{
    A: HTMLAudioElement | null;
    B: HTMLAudioElement | null;
  }>({ A: null, B: null });
  const eqChainsRef = useRef<{
    A: DeckAudioEqChain | null;
    B: DeckAudioEqChain | null;
  }>({ A: null, B: null });
  const playerContainersRef = useRef<{
    A: HTMLElement | null;
    B: HTMLElement | null;
  }>({ A: null, B: null });

  const warmingRef = useRef<{ A: boolean; B: boolean }>({ A: false, B: false });
  const warmTimeoutRef = useRef<{ A: number | null; B: number | null }>({
    A: null,
    B: null,
  });
  const crossfadeTimerRef = useRef<number | null>(null);
  const powerGainRef = useRef<number>(1);
  const powerStateRef = useRef<"on" | "off" | "fadingOut" | "fadingIn">("on");
  const powerRampTimerRef = useRef<number | null>(null);
  const wasPlayingBeforePowerOffRef = useRef<{ A: boolean; B: boolean }>({
    A: false,
    B: false,
  });
  const autoMixTriggeredForTrackRef = useRef<string | null>(null);
  const hasHydratedStorageRef = useRef<boolean>(false);
  const hasAutoLoadedDefaultRef = useRef<boolean>(false);
  const lastSeekAtRef = useRef<{ A: number; B: number }>({ A: 0, B: 0 });
  const intendedPlayingRef = useRef<{ A: boolean; B: boolean }>({
    A: false,
    B: false,
  });
  const keepAliveRef = useRef<{
    ctx: AudioContext;
    osc: OscillatorNode;
    gain: GainNode;
  } | null>(null);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);

  const decksRef = useRef(decks);
  const crossfaderRef = useRef(crossfader);
  const masterVolumeRef = useRef(masterVolume);
  const settingsRef = useRef(settings);
  const queueRef = useRef(queue);
  const favoritesRef = useRef(favorites);
  const localTracksRef = useRef(localTracks);
  const activeDeckRef = useRef(activeDeck);
  const isCrossfadingRef = useRef(isCrossfading);

  useEffect(() => {
    decksRef.current = decks;
    crossfaderRef.current = crossfader;
    masterVolumeRef.current = masterVolume;
    settingsRef.current = settings;
    queueRef.current = queue;
    favoritesRef.current = favorites;
    localTracksRef.current = localTracks;
    activeDeckRef.current = activeDeck;
    isCrossfadingRef.current = isCrossfading;
  }, [
    decks,
    crossfader,
    masterVolume,
    settings,
    queue,
    favorites,
    localTracks,
    activeDeck,
    isCrossfading,
  ]);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  // Keep-alive silent Web Audio signal + Screen WakeLock so Chrome never suspends background audio
  const ensureBackgroundKeepAlive = useCallback(() => {
    if (typeof window === "undefined") return;
    if (!keepAliveRef.current) {
      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (Ctor) {
        try {
          const ctx = new Ctor();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.frequency.value = 1;
          gain.gain.value = 0.00001; // Inaudible keep-alive so tab stays exempt from background freeze
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          keepAliveRef.current = { ctx, osc, gain };
        } catch {
          // Ignore
        }
      }
    } else if (keepAliveRef.current.ctx.state === "suspended") {
      keepAliveRef.current.ctx.resume().catch(() => {});
    }

    const nav = navigator as Navigator & {
      wakeLock?: {
        request: (type: "screen") => Promise<{ release?: () => Promise<void> }>;
      };
    };
    if (nav.wakeLock && !wakeLockRef.current) {
      nav.wakeLock
        .request("screen")
        .then((sentinel) => {
          wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    }
  }, []);

  const syncEqChainValues = useCallback((deckId: DeckId, eq: DeckEq) => {
    const chain = eqChainsRef.current[deckId];
    if (!chain) return;
    if (!eq.enabled) {
      chain.sub60.gain.value = 0;
      chain.bass250.gain.value = 0;
      chain.mid1k.gain.value = 0;
      chain.high4k.gain.value = 0;
      chain.air12k.gain.value = 0;
      return;
    }
    chain.sub60.gain.value = eq.killLow ? -28 : eq.sub60;
    chain.bass250.gain.value = eq.killLow ? -28 : eq.bass250;
    chain.mid1k.gain.value = eq.killMid ? -28 : eq.mid1k;
    chain.high4k.gain.value = eq.killHigh ? -28 : eq.high4k;
    chain.air12k.gain.value = eq.killHigh ? -28 : eq.air12k;
  }, []);

  // Attach 5-band Web Audio EQ chain lazily per local <audio> element
  const ensureDeckEqChain = useCallback(
    (deckId: DeckId) => {
      const audio = audioRefs.current[deckId];
      if (!audio || typeof window === "undefined") return;
      if (eqChainsRef.current[deckId]) {
        if (eqChainsRef.current[deckId]!.ctx.state === "suspended") {
          eqChainsRef.current[deckId]!.ctx.resume().catch(() => {});
        }
        return;
      }

      const Ctor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctor) return;

      try {
        const ctx = new Ctor();
        const source = ctx.createMediaElementSource(audio);

        const sub60 = ctx.createBiquadFilter();
        sub60.type = "lowshelf";
        sub60.frequency.value = 60;

        const bass250 = ctx.createBiquadFilter();
        bass250.type = "peaking";
        bass250.frequency.value = 250;
        bass250.Q.value = 1;

        const mid1k = ctx.createBiquadFilter();
        mid1k.type = "peaking";
        mid1k.frequency.value = 1000;
        mid1k.Q.value = 1;

        const high4k = ctx.createBiquadFilter();
        high4k.type = "peaking";
        high4k.frequency.value = 4000;
        high4k.Q.value = 1;

        const air12k = ctx.createBiquadFilter();
        air12k.type = "highshelf";
        air12k.frequency.value = 12000;

        source.connect(sub60);
        sub60.connect(bass250);
        bass250.connect(mid1k);
        mid1k.connect(high4k);
        high4k.connect(air12k);
        air12k.connect(ctx.destination);

        eqChainsRef.current[deckId] = {
          ctx,
          sub60,
          bass250,
          mid1k,
          high4k,
          air12k,
        };
        syncEqChainValues(deckId, decksRef.current[deckId].eq);
      } catch {
        // Fallback gracefully to plain <audio> output
      }
    },
    [syncEqChainValues]
  );

  // Resume AudioContext cleanly on visibility change so background audio never stalls
  useEffect(() => {
    const onVisibilityChange = () => {
      (["A", "B"] as DeckId[]).forEach((id) => {
        const chain = eqChainsRef.current[id];
        if (chain && chain.ctx.state === "suspended") {
          chain.ctx.resume().catch(() => {});
        }
        const d = decksRef.current[id];
        if (
          intendedPlayingRef.current[id] &&
          powerStateRef.current === "on" &&
          d.track?.source === "local"
        ) {
          const audio = audioRefs.current[id];
          if (audio && audio.paused && !audio.ended) {
            audio.play().catch(() => {});
          }
        }
      });
      if (keepAliveRef.current?.ctx.state === "suspended") {
        keepAliveRef.current.ctx.resume().catch(() => {});
      }
      if (!document.hidden && (decksRef.current.A.status === "playing" || decksRef.current.B.status === "playing")) {
        ensureBackgroundKeepAlive();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (keepAliveRef.current) {
        try {
          keepAliveRef.current.osc.stop();
          keepAliveRef.current.ctx.close();
        } catch {
          // Ignore
        }
      }
      wakeLockRef.current?.release?.().catch(() => {});
    };
  }, [ensureBackgroundKeepAlive]);

  // Hydrate settings, queue, mostPlayed & IndexedDB offline desktop tracks
  useEffect(() => {
    let cancelled = false;
    const id = window.setTimeout(async () => {
      try {
        const localLoaded = await loadLocalTracksFromDb();
        if (cancelled) return;
        const localUrlByKey = new Map<string, string>();
        for (const lt of localLoaded) {
          if (lt.localKey && lt.localUrl) {
            localUrlByKey.set(lt.localKey, lt.localUrl);
          }
        }
        setLocalTracks(localLoaded);
        localTracksRef.current = localLoaded;

        const refreshLocalUrl = <T extends Track>(item: T): T => {
          if (item.source === "local" && item.localKey) {
            const freshUrl = localUrlByKey.get(item.localKey);
            if (freshUrl) return { ...item, localUrl: freshUrl };
          }
          return item;
        };

        const savedSettings = localStorage.getItem("beatbridge_settings_v1");
        if (savedSettings) {
          setSettings({
            ...DEFAULT_DJ_SETTINGS,
            ...JSON.parse(savedSettings),
          });
        }

        const savedQueue = localStorage.getItem("beatbridge_queue_v1");
        if (savedQueue) {
          const parsed = JSON.parse(savedQueue);
          if (Array.isArray(parsed)) {
            setQueue(
              parsed
                .map(refreshLocalUrl)
                .filter((t) => t.source !== "local" || Boolean(t.localUrl))
            );
          }
        }

        const savedFavorites = localStorage.getItem("beatbridge_favorites_v1");
        if (savedFavorites) {
          const parsedFavs = JSON.parse(savedFavorites);
          if (Array.isArray(parsedFavs)) {
            const refreshedFavs = parsedFavs
              .map(refreshLocalUrl)
              .filter((t) => t.source !== "local" || Boolean(t.localUrl));
            favoritesRef.current = refreshedFavs;
            setFavorites(refreshedFavs);
          }
        }
      } catch {
        // Ignore storage errors
      } finally {
        hasHydratedStorageRef.current = true;
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, []);

  useEffect(() => {
    if (!hasHydratedStorageRef.current) return;
    try {
      localStorage.setItem("beatbridge_settings_v1", JSON.stringify(settings));
    } catch {
      // Ignore
    }
  }, [settings]);

  useEffect(() => {
    if (!hasHydratedStorageRef.current) return;
    try {
      localStorage.setItem("beatbridge_queue_v1", JSON.stringify(queue));
    } catch {
      // Ignore
    }
  }, [queue]);

  useEffect(() => {
    if (!hasHydratedStorageRef.current) return;
    try {
      localStorage.setItem(
        "beatbridge_favorites_v1",
        JSON.stringify(favorites)
      );
    } catch {
      // Ignore
    }
  }, [favorites]);

  const toggleFavorite = useCallback(
    (track: Track | null | undefined) => {
      if (!track) return;
      const key = getTrackIdentityKey(track);
      const exists = favoritesRef.current.some(
        (item) => getTrackIdentityKey(item) === key
      );
      if (exists) {
        setFavorites((prev) =>
          prev.filter((item) => getTrackIdentityKey(item) !== key)
        );
        showNotice(`Favorites se hataya: ${track.title}`);
      } else {
        setFavorites((prev) => [
          { ...track, favoritedAt: Date.now() },
          ...prev.filter((item) => getTrackIdentityKey(item) !== key),
        ]);
        showNotice(`Favorites me save hua ♥: ${track.title}`);
      }
    },
    [showNotice]
  );

  const clearFavorites = useCallback(() => {
    setFavorites([]);
    try {
      localStorage.removeItem("beatbridge_favorites_v1");
    } catch {
      // Ignore
    }
    showNotice("Favorites list clear ho gayi.");
  }, [showNotice]);

  const applyVolumes = useCallback(
    (xfade: number, master: number, syncUi = true) => {
      const gains = computeCrossfadeGains(
        xfade,
        settingsRef.current.crossfadeCurve
      );
      const powerScale = powerGainRef.current;
      const volA = Math.round(
        gains.a *
          (master / 100) *
          (decksRef.current.A.deckVolume / 100) *
          powerScale *
          100
      );
      const volB = Math.round(
        gains.b *
          (master / 100) *
          (decksRef.current.B.deckVolume / 100) *
          powerScale *
          100
      );

      const applyToDeck = (deckId: DeckId, vol: number) => {
        const d = decksRef.current[deckId];
        const finalVol = d.isMuted ? 0 : vol;

        if (d.track?.source === "local") {
          const audio = audioRefs.current[deckId];
          if (audio) {
            audio.volume = Math.max(0, Math.min(1, finalVol / 100));
          }
          return;
        }

        const yt = playersRef.current[deckId];
        if (yt && !warmingRef.current[deckId]) {
          try {
            yt.setVolume(finalVol);
          } catch {
            // Player not ready yet
          }
        }
      };

      applyToDeck("A", volA);
      applyToDeck("B", volB);

      if (
        syncUi &&
        (decksRef.current.A.effectiveVolume !== volA ||
          decksRef.current.B.effectiveVolume !== volB)
      ) {
        setDecks((prev) => {
          if (
            prev.A.effectiveVolume === volA &&
            prev.B.effectiveVolume === volB
          ) {
            return prev;
          }
          return {
            A: { ...prev.A, effectiveVolume: volA },
            B: { ...prev.B, effectiveVolume: volB },
          };
        });
      }
    },
    []
  );

  const setCrossfader = useCallback(
    (value: number) => {
      const clamped = Math.max(0, Math.min(100, value));
      crossfaderRef.current = clamped;
      setCrossfaderState(clamped);
      applyVolumes(clamped, masterVolumeRef.current);
      if (clamped <= 25) setActiveDeck("A");
      else if (clamped >= 75) setActiveDeck("B");
    },
    [applyVolumes]
  );

  const setMasterVolume = useCallback(
    (value: number) => {
      const clamped = Math.max(0, Math.min(100, value));
      masterVolumeRef.current = clamped;
      setMasterVolumeState(clamped);
      applyVolumes(crossfaderRef.current, clamped);
    },
    [applyVolumes]
  );

  const setDeckVolume = useCallback(
    (deckId: DeckId, value: number) => {
      const clamped = Math.max(0, Math.min(100, value));
      decksRef.current = {
        ...decksRef.current,
        [deckId]: { ...decksRef.current[deckId], deckVolume: clamped },
      };
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], deckVolume: clamped },
      }));
      applyVolumes(crossfaderRef.current, masterVolumeRef.current);
    },
    [applyVolumes]
  );

  const toggleDeckMute = useCallback(
    (deckId: DeckId) => {
      const nextMuted = !decksRef.current[deckId].isMuted;
      decksRef.current = {
        ...decksRef.current,
        [deckId]: { ...decksRef.current[deckId], isMuted: nextMuted },
      };
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], isMuted: nextMuted },
      }));
      applyVolumes(crossfaderRef.current, masterVolumeRef.current);
    },
    [applyVolumes]
  );

  const setDeckEq = useCallback(
    (deckId: DeckId, patch: Partial<DeckEq>) => {
      const prevEq = decksRef.current[deckId].eq;
      const onlyEnabledToggle =
        typeof patch.enabled === "boolean" && Object.keys(patch).length === 1;
      const nextEq: DeckEq = {
        ...prevEq,
        ...patch,
        preset:
          patch.preset ?? (onlyEnabledToggle ? prevEq.preset : "Custom"),
      };
      decksRef.current = {
        ...decksRef.current,
        [deckId]: { ...decksRef.current[deckId], eq: nextEq },
      };
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], eq: nextEq },
      }));
      const isModified =
        nextEq.enabled &&
        (nextEq.sub60 !== 0 ||
          nextEq.bass250 !== 0 ||
          nextEq.mid1k !== 0 ||
          nextEq.high4k !== 0 ||
          nextEq.air12k !== 0 ||
          nextEq.killLow ||
          nextEq.killMid ||
          nextEq.killHigh);
      if (isModified || eqChainsRef.current[deckId]) {
        if (isModified && decksRef.current[deckId].track?.source === "local") {
          ensureDeckEqChain(deckId);
        }
        syncEqChainValues(deckId, nextEq);
      }
    },
    [ensureDeckEqChain, syncEqChainValues]
  );

  const applyEqPreset = useCallback(
    (deckId: DeckId, preset: Exclude<EqPresetName, "Custom">) => {
      const vals = EQ_PRESETS[preset];
      setDeckEq(deckId, { ...vals, preset });
    },
    [setDeckEq]
  );

  const resetDeckEq = useCallback(
    (deckId: DeckId) => {
      setDeckEq(deckId, { ...DEFAULT_DJ_EQ, preset: "Flat" });
    },
    [setDeckEq]
  );

  const cancelWarming = useCallback((deckId: DeckId) => {
    warmingRef.current[deckId] = false;
    if (warmTimeoutRef.current[deckId]) {
      window.clearTimeout(warmTimeoutRef.current[deckId]!);
      warmTimeoutRef.current[deckId] = null;
    }
  }, []);

  const loadTrackToDeck = useCallback(
    (deckId: DeckId, track: Track, options: LoadTrackOptions = {}) => {
      const {
        autoPlay = false,
        preBuffer = settingsRef.current.preBufferEnabled,
      } = options;

      cancelWarming(deckId);

      const startSeconds = track.startOffsetSec || 0;
      const isLocal = track.source === "local" && Boolean(track.localUrl);

      const updatedDeck: DeckState = {
        ...decksRef.current[deckId],
        track,
        status: isLocal
          ? autoPlay
            ? "loading"
            : "ready"
          : preBuffer && !autoPlay
            ? "warming"
            : "loading",
        currentTime: startSeconds,
        duration: track.durationSec || 0,
        loadedFraction: isLocal ? 1 : 0,
        loop: {
          ...DEFAULT_LOOP_STATE,
          lengthSec: decksRef.current[deckId].loop.lengthSec,
        },
        errorCode: undefined,
        errorMessage: undefined,
      };
      decksRef.current = { ...decksRef.current, [deckId]: updatedDeck };
      setDecks((prev) => ({ ...prev, [deckId]: updatedDeck }));

      const ytPlayer = playersRef.current[deckId];
      const audio = audioRefs.current[deckId];

      if (isLocal && track.localUrl) {
        if (ytPlayer) {
          try {
            ytPlayer.pauseVideo();
          } catch {
            // Ignore
          }
        }
        if (!audio) return;

        try {
          audio.pause();
          audio.src = track.localUrl;
          audio.currentTime = startSeconds;
          audio.load();
          applyVolumes(crossfaderRef.current, masterVolumeRef.current);
          if (autoPlay) {
            intendedPlayingRef.current[deckId] = true;
            ensureBackgroundKeepAlive();
            audio.play().catch(() => {
              setDecks((prev) => ({
                ...prev,
                [deckId]: { ...prev[deckId], status: "ready" },
              }));
            });
          }
        } catch {
          setDecks((prev) => ({
            ...prev,
            [deckId]: {
              ...prev[deckId],
              status: "error",
              errorMessage: "Offline audio file load nahi ho payi",
            },
          }));
        }
        return;
      }

      if (audio) {
        try {
          audio.pause();
          audio.removeAttribute("src");
          audio.load();
        } catch {
          // Ignore
        }
      }

      if (!ytPlayer) return;
      const suggestedQuality = settingsRef.current.showVideoPreview
        ? "default"
        : "small";

      try {
        if (autoPlay) {
          ensureBackgroundKeepAlive();
          ytPlayer.unMute();
          applyVolumes(crossfaderRef.current, masterVolumeRef.current);
          ytPlayer.loadVideoById({
            videoId: track.videoId,
            startSeconds,
            suggestedQuality,
          });
        } else if (preBuffer) {
          warmingRef.current[deckId] = true;
          ytPlayer.mute();
          ytPlayer.setVolume(0);
          ytPlayer.loadVideoById({
            videoId: track.videoId,
            startSeconds,
            suggestedQuality,
          });

          warmTimeoutRef.current[deckId] = window.setTimeout(() => {
            if (!warmingRef.current[deckId]) return;
            warmingRef.current[deckId] = false;
            try {
              ytPlayer.pauseVideo();
              ytPlayer.seekTo(startSeconds, false);
              ytPlayer.unMute();
              applyVolumes(crossfaderRef.current, masterVolumeRef.current);
            } catch {
              // Ignore
            }
            setDecks((prev) => ({
              ...prev,
              [deckId]: {
                ...prev[deckId],
                status: prev[deckId].track ? "ready" : "empty",
              },
            }));
          }, 4500);
        } else {
          ytPlayer.unMute();
          ytPlayer.cueVideoById({
            videoId: track.videoId,
            startSeconds,
            suggestedQuality,
          });
        }
      } catch {
        setDecks((prev) => ({
          ...prev,
          [deckId]: {
            ...prev[deckId],
            status: "error",
            errorMessage: "Player failed to load track",
          },
        }));
      }
    },
    [applyVolumes, cancelWarming, ensureBackgroundKeepAlive, ensureDeckEqChain]
  );

  const preCueStandbyFromQueue = useCallback(
    (standbyDeck: DeckId) => {
      if (decksRef.current[standbyDeck].track !== null) return;
      const currentQueue = queueRef.current;
      if (currentQueue.length === 0) return;

      const [nextTrack, ...rest] = currentQueue;
      setQueue(rest);
      loadTrackToDeck(standbyDeck, nextTrack, {
        autoPlay: false,
        preBuffer: settingsRef.current.preBufferEnabled,
      });
    },
    [loadTrackToDeck]
  );

  // Background-safe crossfade using interval timer (never freezes when tab/app is minimized!)
  const triggerCrossfade = useCallback(
    (targetDeck: DeckId, customDurationSec?: number) => {
      if (crossfadeTimerRef.current) {
        window.clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }

      const sourceDeck: DeckId = targetDeck === "A" ? "B" : "A";

      if (!decksRef.current[targetDeck].track) {
        if (queueRef.current.length > 0) {
          const [nextTrack, ...rest] = queueRef.current;
          setQueue(rest);
          loadTrackToDeck(targetDeck, nextTrack, { autoPlay: true });
        } else {
          showNotice(`Deck ${targetDeck} empty hai — pehle song load karein.`);
          return;
        }
      }

      ensureBackgroundKeepAlive();

      const targetTrack = decksRef.current[targetDeck].track;
      intendedPlayingRef.current[targetDeck] = true;
      if (targetTrack?.source === "local") {
        const audio = audioRefs.current[targetDeck];
        if (audio) audio.play().catch(() => {});
      } else {
        const targetPlayer = playersRef.current[targetDeck];
        if (targetPlayer) {
          cancelWarming(targetDeck);
          try {
            targetPlayer.unMute();
            targetPlayer.playVideo();
          } catch {
            // Ignore
          }
        }
      }

      setAudioUnlocked(true);
      const startXfade = crossfaderRef.current;
      const endXfade = targetDeck === "B" ? 100 : 0;
      const durationMs = Math.max(
        300,
        (customDurationSec ?? settingsRef.current.crossfadeDurationSec) * 1000
      );

      if (Math.abs(endXfade - startXfade) < 1) {
        setCrossfader(endXfade);
        setActiveDeck(targetDeck);
        return;
      }

      setIsCrossfading(true);
      isCrossfadingRef.current = true;
      setCrossfadeProgress(0);
      const startTime = performance.now();
      let lastUiSync = 0;

      const step = () => {
        const now = performance.now();
        const elapsed = now - startTime;
        const rawProgress = Math.min(1, elapsed / durationMs);
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * rawProgress);
        const currentXfade = startXfade + (endXfade - startXfade) * eased;

        crossfaderRef.current = currentXfade;
        const shouldSyncUi = rawProgress >= 1 || now - lastUiSync >= 50;
        applyVolumes(currentXfade, masterVolumeRef.current, shouldSyncUi);

        if (shouldSyncUi) {
          lastUiSync = now;
          setCrossfaderState(currentXfade);
          setCrossfadeProgress(Math.round(rawProgress * 100));
        }

        if (rawProgress >= 1) {
          if (crossfadeTimerRef.current) {
            window.clearInterval(crossfadeTimerRef.current);
            crossfadeTimerRef.current = null;
          }
          setIsCrossfading(false);
          isCrossfadingRef.current = false;
          setCrossfadeProgress(100);
          setActiveDeck(targetDeck);

          const outgoingTrack = decksRef.current[sourceDeck].track;
          intendedPlayingRef.current[sourceDeck] = false;
          if (outgoingTrack) {
            if (outgoingTrack.source === "local") {
              audioRefs.current[sourceDeck]?.pause();
            } else {
              try {
                playersRef.current[sourceDeck]?.pauseVideo();
              } catch {
                // Ignore
              }
            }
            if (queueRef.current.length > 0) {
              const [nextTrack, ...rest] = queueRef.current;
              setQueue(rest);
              loadTrackToDeck(sourceDeck, nextTrack, {
                autoPlay: false,
                preBuffer: settingsRef.current.preBufferEnabled,
              });
            }
          }
        }
      };

      crossfadeTimerRef.current = window.setInterval(step, 33);
    },
    [
      applyVolumes,
      cancelWarming,
      ensureBackgroundKeepAlive,
      ensureDeckEqChain,
      loadTrackToDeck,
      setCrossfader,
      showNotice,
    ]
  );

  // Initialize persistent <audio> elements for 0ms offline desktop playback
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    (["A", "B"] as DeckId[]).forEach((deckId) => {
      const audio = new Audio();
      audio.preload = "auto";
      audio.setAttribute("playsinline", "true");
      audio.style.display = "none";
      if (typeof document !== "undefined" && document.body) {
        document.body.appendChild(audio);
      }
      audioRefs.current[deckId] = audio;

      const isActiveLocal = () =>
        decksRef.current[deckId].track?.source === "local";

      const onLoadedMetadata = () => {
        if (!isActiveLocal()) return;
        const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
        setDecks((prev) => ({
          ...prev,
          [deckId]: {
            ...prev[deckId],
            duration: duration || prev[deckId].duration,
            loadedFraction: 1,
            status: audio.paused ? "ready" : "playing",
          },
        }));
      };

      const onPlaying = () => {
        if (!isActiveLocal()) return;
        setDecks((prev) => ({
          ...prev,
          [deckId]: {
            ...prev[deckId],
            status: "playing",
            duration:
              Number.isFinite(audio.duration) && audio.duration > 0
                ? audio.duration
                : prev[deckId].duration,
          },
        }));
      };

      const onPause = () => {
        if (!isActiveLocal()) return;
        // Mobile Chrome / Safari sometimes sends a transient pause on screen lock or app switch;
        // auto-resume once if the user did NOT intentionally pause.
        if (
          typeof document !== "undefined" &&
          document.hidden &&
          intendedPlayingRef.current[deckId] &&
          !audio.ended &&
          powerStateRef.current === "on"
        ) {
          audio.play().catch(() => {});
          return;
        }
        setDecks((prev) => ({
          ...prev,
          [deckId]: {
            ...prev[deckId],
            status:
              prev[deckId].status === "ready" && audio.currentTime === 0
                ? "ready"
                : audio.ended
                  ? "ended"
                  : "paused",
          },
        }));
      };

      const onEnded = () => {
        if (!isActiveLocal()) return;
        setDecks((prev) => ({
          ...prev,
          [deckId]: { ...prev[deckId], status: "ended" },
        }));

        if (activeDeckRef.current === deckId && !isCrossfadingRef.current) {
          const otherDeck: DeckId = deckId === "A" ? "B" : "A";
          if (
            decksRef.current[otherDeck].track ||
            queueRef.current.length > 0
          ) {
            triggerCrossfade(otherDeck, 2);
          }
        }
      };

      const onError = () => {
        if (!isActiveLocal()) return;
        setDecks((prev) => ({
          ...prev,
          [deckId]: {
            ...prev[deckId],
            status: "error",
            errorMessage: "Offline audio file playback error",
          },
        }));
      };

      audio.addEventListener("loadedmetadata", onLoadedMetadata);
      audio.addEventListener("canplay", onLoadedMetadata);
      audio.addEventListener("playing", onPlaying);
      audio.addEventListener("pause", onPause);
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("error", onError);

      cleanups.push(() => {
        audio.pause();
        audio.removeEventListener("loadedmetadata", onLoadedMetadata);
        audio.removeEventListener("canplay", onLoadedMetadata);
        audio.removeEventListener("playing", onPlaying);
        audio.removeEventListener("pause", onPause);
        audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("error", onError);
        if (audio.parentNode) {
          audio.parentNode.removeChild(audio);
        }
      });
    });

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [triggerCrossfade]);

  const registerPlayerContainer = useCallback(
    (deckId: DeckId, el: HTMLElement | null) => {
      playerContainersRef.current[deckId] = el;
    },
    []
  );

  // Initialize YouTube IFrame API players when online
  useEffect(() => {
    let cancelled = false;

    ensureYouTubeIframeApi()
      .then((YT) => {
        if (cancelled) return;
        setYtApiReady(true);

        (["A", "B"] as DeckId[]).forEach((deckId) => {
          const container = playerContainersRef.current[deckId];
          if (!container || playersRef.current[deckId]) return;

          const player = new YT.Player(container, {
            width: "100%",
            height: "100%",
            playerVars: {
              autoplay: 0,
              controls: 0,
              disablekb: 1,
              enablejsapi: 1,
              fs: 0,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              origin: window.location.origin,
            },
            events: {
              onReady: () => {
                if (cancelled) return;
                applyVolumes(crossfaderRef.current, masterVolumeRef.current);
                const pendingTrack = decksRef.current[deckId].track;
                if (pendingTrack && pendingTrack.source !== "local") {
                  loadTrackToDeck(deckId, pendingTrack, {
                    autoPlay: false,
                    preBuffer: settingsRef.current.preBufferEnabled,
                  });
                } else if (
                  deckId === "A" &&
                  !hasAutoLoadedDefaultRef.current &&
                  !pendingTrack &&
                  !decksRef.current.B.track
                ) {
                  hasAutoLoadedDefaultRef.current = true;
                  const topSource =
                    favoritesRef.current[0] ||
                    localTracksRef.current[0] ||
                    STARTER_CRATE[0];
                  if (topSource) {
                    const defaultTrack = createTrackInstance({
                      source: topSource.source || "youtube",
                      videoId: topSource.videoId,
                      localKey: topSource.localKey,
                      localUrl: topSource.localUrl,
                      title: topSource.title,
                      channel: topSource.channel,
                      thumbnail: topSource.thumbnail,
                      durationSec: topSource.durationSec,
                    });
                    loadTrackToDeck("A", defaultTrack, {
                      autoPlay: false,
                      preBuffer: true,
                    });
                  }
                }
              },
              onStateChange: (event) => {
                if (cancelled) return;
                if (decksRef.current[deckId].track?.source === "local") return;
                const state = event.data;

                if (
                  warmingRef.current[deckId] &&
                  state === YT.PlayerState.PLAYING
                ) {
                  window.setTimeout(() => {
                    if (!warmingRef.current[deckId]) return;
                    warmingRef.current[deckId] = false;
                    if (warmTimeoutRef.current[deckId]) {
                      window.clearTimeout(warmTimeoutRef.current[deckId]!);
                      warmTimeoutRef.current[deckId] = null;
                    }
                    try {
                      const trackOffset =
                        decksRef.current[deckId].track?.startOffsetSec || 0;
                      event.target.pauseVideo();
                      event.target.seekTo(trackOffset, true);
                      event.target.unMute();
                      applyVolumes(
                        crossfaderRef.current,
                        masterVolumeRef.current
                      );
                    } catch {
                      // Ignore
                    }
                    setDecks((prev) => ({
                      ...prev,
                      [deckId]: {
                        ...prev[deckId],
                        status: "ready",
                        duration:
                          event.target.getDuration() || prev[deckId].duration,
                        loadedFraction:
                          event.target.getVideoLoadedFraction() || 0.05,
                      },
                    }));
                  }, 150);
                  return;
                }

                setDecks((prev) => {
                  const current = prev[deckId];
                  let nextStatus = current.status;
                  if (state === YT.PlayerState.PLAYING) nextStatus = "playing";
                  else if (state === YT.PlayerState.PAUSED)
                    nextStatus = current.status === "ready" ? "ready" : "paused";
                  else if (state === YT.PlayerState.BUFFERING)
                    nextStatus = "loading";
                  else if (state === YT.PlayerState.CUED) nextStatus = "ready";
                  else if (state === YT.PlayerState.ENDED) nextStatus = "ended";

                  return {
                    ...prev,
                    [deckId]: {
                      ...current,
                      status: nextStatus,
                      duration: event.target.getDuration() || current.duration,
                    },
                  };
                });

                if (
                  state === YT.PlayerState.ENDED &&
                  activeDeckRef.current === deckId &&
                  !isCrossfadingRef.current
                ) {
                  const otherDeck: DeckId = deckId === "A" ? "B" : "A";
                  if (
                    decksRef.current[otherDeck].track ||
                    queueRef.current.length > 0
                  ) {
                    triggerCrossfade(otherDeck, 2);
                  }
                }
              },
              onError: (event) => {
                if (cancelled) return;
                if (decksRef.current[deckId].track?.source === "local") return;
                cancelWarming(deckId);
                const msg = describeYouTubeError(event.data);
                setDecks((prev) => ({
                  ...prev,
                  [deckId]: {
                    ...prev[deckId],
                    status: "error",
                    errorCode: event.data,
                    errorMessage: msg,
                  },
                }));
                showNotice(`Deck ${deckId}: ${msg}`);

                if (queueRef.current.length > 0) {
                  const [nextTrack, ...rest] = queueRef.current;
                  setQueue(rest);
                  const wasPlayingActive = activeDeckRef.current === deckId;
                  window.setTimeout(() => {
                    loadTrackToDeck(deckId, nextTrack, {
                      autoPlay: wasPlayingActive,
                      preBuffer: !wasPlayingActive,
                    });
                  }, 600);
                }
              },
            },
          });

          playersRef.current[deckId] = player;
        });
      })
      .catch(() => {
        // Offline mode: local desktop tracks still work seamlessly
      });

    return () => {
      cancelled = true;
      if (crossfadeTimerRef.current) {
        window.clearInterval(crossfadeTimerRef.current);
      }
    };
  }, [
    applyVolumes,
    cancelWarming,
    loadTrackToDeck,
    showNotice,
    triggerCrossfade,
  ]);

  const seekDeck = useCallback((deckId: DeckId, seconds: number) => {
    const d = decksRef.current[deckId];
    if (!d.track) return;

    if (d.track.source === "local") {
      const audio = audioRefs.current[deckId];
      if (!audio) return;
      const dur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : d.duration || 0;
      const clamped =
        dur > 0
          ? Math.max(0, Math.min(dur, seconds))
          : Math.max(0, seconds);
      lastSeekAtRef.current[deckId] = Date.now();
      decksRef.current = {
        ...decksRef.current,
        [deckId]: { ...decksRef.current[deckId], currentTime: clamped },
      };
      audio.currentTime = clamped;
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], currentTime: clamped },
      }));
      return;
    }

    const player = playersRef.current[deckId];
    if (!player) return;
    let duration = d.duration || 0;
    try {
      duration = player.getDuration() || duration;
    } catch {
      // Ignore
    }
    const clamped =
      duration > 0
        ? Math.max(0, Math.min(duration, seconds))
        : Math.max(0, seconds);

    lastSeekAtRef.current[deckId] = Date.now();
    decksRef.current = {
      ...decksRef.current,
      [deckId]: { ...decksRef.current[deckId], currentTime: clamped },
    };

    try {
      player.seekTo(clamped, true);
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], currentTime: clamped },
      }));
    } catch {
      // Ignore
    }
  }, []);

  // Telemetry, Auto-Loop & Auto-Mix monitor
  useEffect(() => {
    const interval = window.setInterval(() => {
      const a = decksRef.current.A;
      const b = decksRef.current.B;
      const needPollA =
        Boolean(a.track) && (a.status === "playing" || a.duration === 0);
      const needPollB =
        Boolean(b.track) && (b.status === "playing" || b.duration === 0);

      if (needPollA || needPollB) {
        setDecks((prev) => {
          let changed = false;
          const next = { ...prev };

          (["A", "B"] as DeckId[]).forEach((deckId) => {
            const d = prev[deckId];
            if (!d.track) return;
            if (d.status !== "playing" && d.duration > 0) return;

            const justSeeked = Date.now() - lastSeekAtRef.current[deckId] < 700;

            if (d.track.source === "local") {
              const audio = audioRefs.current[deckId];
              if (!audio) return;
              const rawTime = audio.currentTime || 0;
              const currentTime = justSeeked ? d.currentTime : rawTime;
              const duration =
                Number.isFinite(audio.duration) && audio.duration > 0
                  ? audio.duration
                  : d.duration || 0;

              if (
                d.loop.enabled &&
                d.loop.endSec > d.loop.startSec &&
                currentTime >= d.loop.endSec - 0.12
              ) {
                audio.currentTime = d.loop.startSec;
                changed = true;
                next[deckId] = {
                  ...d,
                  currentTime: d.loop.startSec,
                  duration,
                  loadedFraction: 1,
                };
                return;
              }

              if (
                Math.abs(currentTime - d.currentTime) > 0.2 ||
                Math.abs(duration - d.duration) > 0.5 ||
                d.loadedFraction !== 1
              ) {
                changed = true;
                next[deckId] = {
                  ...d,
                  currentTime,
                  duration,
                  loadedFraction: 1,
                };
              }
              return;
            }

            const player = playersRef.current[deckId];
            if (!player) return;

            try {
              const rawTime = player.getCurrentTime() || 0;
              const currentTime = justSeeked ? d.currentTime : rawTime;
              const duration = player.getDuration() || d.duration || 0;
              const loadedFraction = player.getVideoLoadedFraction() || 0;

              if (
                d.loop.enabled &&
                d.loop.endSec > d.loop.startSec &&
                currentTime >= d.loop.endSec - 0.15
              ) {
                player.seekTo(d.loop.startSec, true);
                lastSeekAtRef.current[deckId] = Date.now();
                changed = true;
                next[deckId] = {
                  ...d,
                  currentTime: d.loop.startSec,
                  duration,
                  loadedFraction,
                };
                return;
              }

              if (
                Math.abs(currentTime - d.currentTime) > 0.25 ||
                Math.abs(duration - d.duration) > 0.5 ||
                Math.abs(loadedFraction - d.loadedFraction) > 0.02
              ) {
                changed = true;
                next[deckId] = {
                  ...d,
                  currentTime,
                  duration,
                  loadedFraction,
                };
              }
            } catch {
              // Player initializing
            }
          });

          return changed ? next : prev;
        });
      }

      if (settingsRef.current.autoMixEnabled && !isCrossfadingRef.current) {
        const curId = activeDeckRef.current;
        const curDeck = decksRef.current[curId];
        const otherId: DeckId = curId === "A" ? "B" : "A";
        const hasNext =
          Boolean(decksRef.current[otherId].track) ||
          queueRef.current.length > 0;

        if (
          hasNext &&
          curDeck.track &&
          curDeck.status === "playing" &&
          !curDeck.loop.enabled &&
          curDeck.duration > 20
        ) {
          const remaining = curDeck.duration - curDeck.currentTime;
          const lead = Math.max(
            settingsRef.current.crossfadeDurationSec + 1.5,
            settingsRef.current.autoMixLeadSec
          );
          if (
            remaining > 0.8 &&
            remaining <= lead &&
            autoMixTriggeredForTrackRef.current !== curDeck.track.id
          ) {
            autoMixTriggeredForTrackRef.current = curDeck.track.id;
            triggerCrossfade(otherId);
          }
        }
      }
    }, 250);

    return () => window.clearInterval(interval);
  }, [triggerCrossfade]);

  // Auto-cue standby deck when queue gets populated & standby is empty
  const isDeckAEmpty = decks.A.track === null;
  const isDeckBEmpty = decks.B.track === null;
  useEffect(() => {
    const standby: DeckId = activeDeck === "A" ? "B" : "A";
    const isStandbyEmpty = standby === "A" ? isDeckAEmpty : isDeckBEmpty;
    if (isStandbyEmpty && queue.length > 0) {
      const nextTrack = queue[0];
      if (nextTrack?.source === "local" || ytApiReady) {
        preCueStandbyFromQueue(standby);
      }
    }
  }, [
    activeDeck,
    isDeckAEmpty,
    isDeckBEmpty,
    preCueStandbyFromQueue,
    queue,
    ytApiReady,
  ]);

  const togglePlayPause = useCallback(
    (deckId: DeckId) => {
      const deck = decksRef.current[deckId];
      if (!deck.track) return;

      if (powerStateRef.current === "off" || powerStateRef.current === "fadingOut") {
        if (powerRampTimerRef.current) {
          window.clearInterval(powerRampTimerRef.current);
          powerRampTimerRef.current = null;
        }
        powerGainRef.current = 1;
        powerStateRef.current = "on";
        setPowerState("on");
      }

      setAudioUnlocked(true);
      cancelWarming(deckId);
      ensureBackgroundKeepAlive();

      if (deck.track.source === "local") {
        const audio = audioRefs.current[deckId];
        if (!audio) return;
        applyVolumes(crossfaderRef.current, masterVolumeRef.current);
        if (deck.status === "playing" && !audio.paused) {
          intendedPlayingRef.current[deckId] = false;
          audio.pause();
        } else {
          intendedPlayingRef.current[deckId] = true;
          audio.play().catch(() => {
            showNotice("Audio play karne ke liye page par click karein.");
          });
        }
        return;
      }

      const player = playersRef.current[deckId];
      if (!player) return;
      try {
        if (deck.status === "playing") {
          intendedPlayingRef.current[deckId] = false;
          player.pauseVideo();
        } else {
          intendedPlayingRef.current[deckId] = true;
          player.unMute();
          applyVolumes(crossfaderRef.current, masterVolumeRef.current);
          player.playVideo();
        }
      } catch {
        // Ignore
      }
    },
    [
      applyVolumes,
      cancelWarming,
      ensureBackgroundKeepAlive,
      showNotice,
    ]
  );

  const cueToStart = useCallback((deckId: DeckId) => {
    intendedPlayingRef.current[deckId] = false;
    const deck = decksRef.current[deckId];
    if (!deck.track) return;
    const startSec = deck.track.startOffsetSec || 0;

    if (deck.track.source === "local") {
      const audio = audioRefs.current[deckId];
      if (!audio) return;
      audio.pause();
      audio.currentTime = startSec;
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], currentTime: startSec, status: "ready" },
      }));
      return;
    }

    const player = playersRef.current[deckId];
    if (!player) return;
    try {
      player.seekTo(startSec, true);
      player.pauseVideo();
      setDecks((prev) => ({
        ...prev,
        [deckId]: {
          ...prev[deckId],
          currentTime: startSec,
          status: "ready",
        },
      }));
    } catch {
      // Ignore
    }
  }, []);

  const seekRelative = useCallback(
    (deckId: DeckId, deltaSeconds: number) => {
      const deck = decksRef.current[deckId];
      if (!deck.track) return;

      const justSeeked = Date.now() - lastSeekAtRef.current[deckId] < 700;
      let baseTime = deck.currentTime || 0;

      if (!justSeeked) {
        if (deck.track.source === "local") {
          baseTime = audioRefs.current[deckId]?.currentTime ?? baseTime;
        } else {
          try {
            baseTime =
              playersRef.current[deckId]?.getCurrentTime() ?? baseTime;
          } catch {
            // Fallback
          }
        }
      }
      seekDeck(deckId, baseTime + deltaSeconds);
    },
    [seekDeck]
  );

  // Media Session API integration for background / lock-screen / OS media key playback
  const activeTrack = decks[activeDeck].track;
  const activeStatus = decks[activeDeck].status;
  const activeCurrentTime = decks[activeDeck].currentTime;
  const activeDuration = decks[activeDeck].duration;
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      if (activeTrack) {
        ms.metadata = new MediaMetadata({
          title: activeTrack.title,
          artist: activeTrack.channel,
          album: settings.consoleTitle || "BeatBridge DJ",
          artwork: activeTrack.thumbnail
            ? [{ src: activeTrack.thumbnail, sizes: "480x360" }]
            : [],
        });
      }
      ms.playbackState =
        activeStatus === "playing"
          ? "playing"
          : activeStatus === "paused"
            ? "paused"
            : "none";

      if (
        typeof ms.setPositionState === "function" &&
        Number.isFinite(activeDuration) &&
        activeDuration > 0
      ) {
        const safePos = Math.max(0, Math.min(activeDuration, activeCurrentTime || 0));
        ms.setPositionState({
          duration: activeDuration,
          playbackRate: 1,
          position: safePos,
        });
      }

      ms.setActionHandler("play", () => togglePlayPause(activeDeckRef.current));
      ms.setActionHandler("pause", () =>
        togglePlayPause(activeDeckRef.current)
      );
      ms.setActionHandler("seekbackward", () =>
        seekRelative(activeDeckRef.current, -10)
      );
      ms.setActionHandler("seekforward", () =>
        seekRelative(activeDeckRef.current, 10)
      );
      ms.setActionHandler("nexttrack", () => {
        const target: DeckId = activeDeckRef.current === "A" ? "B" : "A";
        triggerCrossfade(target);
      });
    } catch {
      // Ignore MediaSession unsupported action errors
    }
  }, [
    activeTrack,
    activeStatus,
    activeCurrentTime,
    activeDuration,
    settings.consoleTitle,
    seekRelative,
    togglePlayPause,
    triggerCrossfade,
  ]);

  const toggleDeckLoop = useCallback((deckId: DeckId, lengthSec?: number) => {
    const d = decksRef.current[deckId];
    if (!d.track) return;

    const targetLen = lengthSec ?? d.loop.lengthSec;
    if (d.loop.enabled && (!lengthSec || lengthSec === d.loop.lengthSec)) {
      const nextLoop = { ...d.loop, enabled: false };
      decksRef.current = {
        ...decksRef.current,
        [deckId]: { ...d, loop: nextLoop },
      };
      setDecks((prev) => ({
        ...prev,
        [deckId]: { ...prev[deckId], loop: nextLoop },
      }));
      return;
    }

    let startSec = d.currentTime;
    if (d.track.source === "local") {
      startSec = audioRefs.current[deckId]?.currentTime ?? startSec;
    } else {
      try {
        startSec = playersRef.current[deckId]?.getCurrentTime() ?? startSec;
      } catch {
        // Fallback
      }
    }
    const endSec =
      d.duration > 0
        ? Math.min(d.duration, startSec + targetLen)
        : startSec + targetLen;
    const nextLoop = {
      enabled: true,
      startSec,
      endSec,
      lengthSec: targetLen,
    };
    decksRef.current = {
      ...decksRef.current,
      [deckId]: { ...d, loop: nextLoop },
    };
    setDecks((prev) => ({
      ...prev,
      [deckId]: { ...prev[deckId], loop: nextLoop },
    }));
  }, []);

  const ejectDeck = useCallback(
    (deckId: DeckId) => {
      intendedPlayingRef.current[deckId] = false;
      cancelWarming(deckId);
      const audio = audioRefs.current[deckId];
      if (audio) {
        try {
          audio.pause();
          audio.removeAttribute("src");
          audio.load();
        } catch {
          // Ignore
        }
      }
      const player = playersRef.current[deckId];
      if (player) {
        try {
          player.stopVideo();
        } catch {
          // Ignore
        }
      }
      setDecks((prev) => ({
        ...prev,
        [deckId]: {
          ...INITIAL_DECK(deckId),
          deckVolume: prev[deckId].deckVolume,
          eq: prev[deckId].eq,
        },
      }));
    },
    [cancelWarming]
  );

  const enqueueTrack = useCallback(
    (track: Track, position: "end" | "next" = "end") => {
      const active = activeDeckRef.current;
      const standby: DeckId = active === "A" ? "B" : "A";

      if (!decksRef.current[active].track) {
        loadTrackToDeck(active, track, { autoPlay: false, preBuffer: true });
        showNotice(`Deck ${active} me load ho gaya: ${track.title}`);
        return;
      }

      if (!decksRef.current[standby].track) {
        loadTrackToDeck(standby, track, {
          autoPlay: false,
          preBuffer: settingsRef.current.preBufferEnabled,
        });
        showNotice(`Deck ${standby} me ready ho raha hai: ${track.title}`);
        return;
      }

      setQueue((prev) =>
        position === "next" ? [track, ...prev] : [...prev, track]
      );
      showNotice(`Queue me add hua: ${track.title}`);
    },
    [loadTrackToDeck, showNotice]
  );

  const enqueueBatch = useCallback(
    (tracks: Track[], mode: "append" | "replace" = "append") => {
      if (tracks.length === 0) return;

      if (mode === "replace") {
        setQueue(tracks);
        showNotice(`Queue replaced with ${tracks.length} songs`);
        return;
      }

      const active = activeDeckRef.current;
      const standby: DeckId = active === "A" ? "B" : "A";
      const remaining: Track[] = [];
      let activeLoaded = Boolean(decksRef.current[active].track);
      let standbyLoaded = Boolean(decksRef.current[standby].track);

      for (const track of tracks) {
        if (!activeLoaded) {
          activeLoaded = true;
          loadTrackToDeck(active, track, { autoPlay: false, preBuffer: true });
        } else if (!standbyLoaded) {
          standbyLoaded = true;
          loadTrackToDeck(standby, track, {
            autoPlay: false,
            preBuffer: settingsRef.current.preBufferEnabled,
          });
        } else {
          remaining.push(track);
        }
      }

      if (remaining.length > 0) {
        setQueue((prev) => [...prev, ...remaining]);
      }

      showNotice(`${tracks.length} songs loaded/queued!`);
    },
    [loadTrackToDeck, showNotice]
  );

  const importLocalFiles = useCallback(
    async (files: FileList | File[]) => {
      const arr = Array.from(files);
      if (arr.length === 0) return;

      setLocalImportProgress(`Scanning 0/${arr.length}...`);
      try {
        const { tracks, records } = await processLocalAudioFiles(
          arr,
          (done, total) => {
            setLocalImportProgress(`Loading ${done}/${total}...`);
          }
        );

        if (tracks.length === 0) {
          showNotice(
            "Koi supported audio file (.mp3, .wav, .m4a, .ogg, .flac) nahi mili."
          );
          return;
        }

        await saveLocalTracksToDb(records);

        setLocalTracks((prev) => {
          const map = new Map<string, Track>();
          for (const t of tracks) {
            if (t.localKey) map.set(t.localKey, t);
          }
          for (const p of prev) {
            if (p.localKey && !map.has(p.localKey)) {
              map.set(p.localKey, p);
            }
          }
          return Array.from(map.values());
        });

        showNotice(
          `${tracks.length} offline song(s) thumbnail ke saath add ho gaye!`
        );
      } finally {
        setLocalImportProgress(null);
      }
    },
    [showNotice]
  );

  const removeLocalTrack = useCallback(async (localKey: string) => {
    await deleteLocalTrackFromDb(localKey);
    setLocalTracks((prev) => {
      const target = prev.find((t) => t.localKey === localKey);
      if (target?.localUrl) {
        try {
          URL.revokeObjectURL(target.localUrl);
        } catch {
          // Ignore
        }
      }
      return prev.filter((t) => t.localKey !== localKey);
    });
  }, []);

  const clearAllLocalTracks = useCallback(async () => {
    await clearLocalTracksFromDb();
    setLocalTracks((prev) => {
      for (const t of prev) {
        if (t.localUrl) {
          try {
            URL.revokeObjectURL(t.localUrl);
          } catch {
            // Ignore
          }
        }
      }
      return [];
    });
    showNotice("Offline desktop library clear ho gayi.");
  }, [showNotice]);

  const removeFromQueue = useCallback((trackId: string) => {
    setQueue((prev) => prev.filter((t) => t.id !== trackId));
  }, []);

  const moveQueueItem = useCallback((index: number, direction: -1 | 1) => {
    setQueue((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  }, []);

  const moveQueueToTop = useCallback(
    (index: number) => {
      setQueue((prev) => {
        if (index <= 0 || index >= prev.length) return prev;
        const copy = [...prev];
        const [item] = copy.splice(index, 1);
        return [item, ...copy];
      });
      showNotice("Moved to Play Next (#1)");
    },
    [showNotice]
  );

  const shuffleQueue = useCallback(() => {
    setQueue((prev) => {
      if (prev.length < 2) return prev;
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    showNotice("Queue shuffled!");
  }, [showNotice]);

  const clearQueue = useCallback(() => {
    setQueue([]);
  }, []);

  const unlockAudioSession = useCallback(() => {
    setAudioUnlocked(true);
    ensureBackgroundKeepAlive();
    (["A", "B"] as DeckId[]).forEach((id) => {
      const p = playersRef.current[id];
      if (p && !warmingRef.current[id]) {
        try {
          p.unMute();
        } catch {
          // Ignore
        }
      }
      if (eqChainsRef.current[id]?.ctx.state === "suspended") {
        eqChainsRef.current[id]!.ctx.resume().catch(() => {});
      }
    });
    applyVolumes(crossfaderRef.current, masterVolumeRef.current);
    showNotice("Audio unlocked — background playback & crossfade ready!");
  }, [applyVolumes, ensureBackgroundKeepAlive, showNotice]);

  const toggleMasterPower = useCallback(() => {
    if (powerRampTimerRef.current) {
      window.clearInterval(powerRampTimerRef.current);
      powerRampTimerRef.current = null;
    }

    const currentlyActive =
      powerStateRef.current === "on" || powerStateRef.current === "fadingIn";

    const pauseDeckPlayback = (id: DeckId) => {
      intendedPlayingRef.current[id] = false;
      const d = decksRef.current[id];
      if (!d.track) return;
      if (d.track.source === "local") {
        audioRefs.current[id]?.pause();
      } else {
        try {
          playersRef.current[id]?.pauseVideo();
        } catch {
          // Ignore
        }
      }
    };

    const resumeDeckPlayback = (id: DeckId) => {
      intendedPlayingRef.current[id] = true;
      const d = decksRef.current[id];
      if (!d.track) return;
      if (d.track.source === "local") {
        audioRefs.current[id]?.play().catch(() => {});
      } else {
        try {
          playersRef.current[id]?.unMute();
          playersRef.current[id]?.playVideo();
        } catch {
          // Ignore
        }
      }
    };

    const durationMs = 1200;

    if (currentlyActive) {
      if (powerStateRef.current === "on") {
        wasPlayingBeforePowerOffRef.current = {
          A: decksRef.current.A.status === "playing",
          B: decksRef.current.B.status === "playing",
        };
      }
      powerStateRef.current = "fadingOut";
      setPowerState("fadingOut");
      showNotice("Fading Out -> Band ho raha hai...");

      const startGain = powerGainRef.current;
      const startTime = performance.now();

      powerRampTimerRef.current = window.setInterval(() => {
        const progress = Math.min(1, (performance.now() - startTime) / durationMs);
        const eased = 0.5 + 0.5 * Math.cos(Math.PI * progress); // 1 -> 0
        powerGainRef.current = Math.max(0, startGain * eased);
        applyVolumes(crossfaderRef.current, masterVolumeRef.current, progress >= 1);

        if (progress >= 1) {
          if (powerRampTimerRef.current) {
            window.clearInterval(powerRampTimerRef.current);
            powerRampTimerRef.current = null;
          }
          powerGainRef.current = 0;
          pauseDeckPlayback("A");
          pauseDeckPlayback("B");
          applyVolumes(crossfaderRef.current, masterVolumeRef.current, true);
          powerStateRef.current = "off";
          setPowerState("off");
          showNotice("Master Power OFF (Faded Out)");
        }
      }, 30);
      return;
    }

    // Turning ON with smooth fade-in
    setAudioUnlocked(true);
    ensureBackgroundKeepAlive();
    powerStateRef.current = "fadingIn";
    setPowerState("fadingIn");
    const startGain = powerGainRef.current;
    applyVolumes(crossfaderRef.current, masterVolumeRef.current, true);

    const prevPlaying = wasPlayingBeforePowerOffRef.current;
    if (prevPlaying.A) resumeDeckPlayback("A");
    if (prevPlaying.B) resumeDeckPlayback("B");
    if (!prevPlaying.A && !prevPlaying.B) {
      const target = decksRef.current[activeDeckRef.current].track
        ? activeDeckRef.current
        : decksRef.current.A.track
          ? "A"
          : decksRef.current.B.track
            ? "B"
            : null;
      if (target) resumeDeckPlayback(target);
    }

    showNotice("Fading In -> Chalu ho raha hai...");
    const startTime = performance.now();

    powerRampTimerRef.current = window.setInterval(() => {
      const progress = Math.min(1, (performance.now() - startTime) / durationMs);
      const eased = 0.5 - 0.5 * Math.cos(Math.PI * progress); // 0 -> 1
      powerGainRef.current = Math.min(1, startGain + (1 - startGain) * eased);
      applyVolumes(crossfaderRef.current, masterVolumeRef.current, progress >= 1);

      if (progress >= 1) {
        if (powerRampTimerRef.current) {
          window.clearInterval(powerRampTimerRef.current);
          powerRampTimerRef.current = null;
        }
        powerGainRef.current = 1;
        applyVolumes(crossfaderRef.current, masterVolumeRef.current, true);
        powerStateRef.current = "on";
        setPowerState("on");
        showNotice("Master Power ON (Faded In)");
      }
    }, 30);
  }, [applyVolumes, ensureBackgroundKeepAlive, showNotice]);

  useEffect(() => {
    return () => {
      if (powerRampTimerRef.current) {
        window.clearInterval(powerRampTimerRef.current);
        powerRampTimerRef.current = null;
      }
    };
  }, []);

  // Global Pro DJ keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key.toLowerCase();

      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause(activeDeckRef.current);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        const active = activeDeckRef.current;
        const other: DeckId = active === "A" ? "B" : "A";
        const targetDeck =
          decksRef.current[active].status === "playing"
            ? active
            : decksRef.current[other].status === "playing"
              ? other
              : decksRef.current[active].track
                ? active
                : decksRef.current[other].track
                  ? other
                  : null;
        if (targetDeck) {
          seekRelative(targetDeck, e.key === "ArrowRight" ? 10 : -10);
        }
      } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const delta = e.key === "ArrowUp" ? 5 : -5;
        setMasterVolume(masterVolumeRef.current + delta);
      } else if (key === "f") {
        e.preventDefault();
        const target: DeckId = activeDeckRef.current === "A" ? "B" : "A";
        triggerCrossfade(target);
      } else if (key === "q") {
        e.preventDefault();
        togglePlayPause("A");
      } else if (key === "w") {
        e.preventDefault();
        togglePlayPause("B");
      } else if (key === "a") {
        e.preventDefault();
        setCrossfader(0);
      } else if (key === "s") {
        e.preventDefault();
        setCrossfader(50);
      } else if (key === "b") {
        e.preventDefault();
        setCrossfader(100);
      } else if (key === "c") {
        e.preventDefault();
        cueToStart(activeDeckRef.current);
      } else if (key === "m") {
        e.preventDefault();
        toggleDeckMute(activeDeckRef.current);
      } else if (key === "l") {
        e.preventDefault();
        toggleDeckLoop(activeDeckRef.current, 8);
      } else if (key === "v") {
        e.preventDefault();
        const track = decksRef.current[activeDeckRef.current].track;
        if (track) toggleFavorite(track);
      } else if (key === "p") {
        e.preventDefault();
        toggleMasterPower();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    cueToStart,
    seekRelative,
    setCrossfader,
    setMasterVolume,
    toggleDeckLoop,
    toggleDeckMute,
    toggleFavorite,
    toggleMasterPower,
    togglePlayPause,
    triggerCrossfade,
  ]);

  return {
    decks,
    activeDeck,
    crossfader,
    masterVolume,
    powerState,
    isCrossfading,
    crossfadeProgress,
    queue,
    favorites,
    localTracks,
    localImportProgress,
    settings,
    ytApiReady,
    statusNotice,
    audioUnlocked,
    setSettings,
    setCrossfader,
    setMasterVolume,
    toggleMasterPower,
    setDeckVolume,
    toggleDeckMute,
    setDeckEq,
    applyEqPreset,
    resetDeckEq,
    toggleDeckLoop,
    registerPlayerContainer,
    loadTrackToDeck,
    triggerCrossfade,
    togglePlayPause,
    cueToStart,
    seekDeck,
    seekRelative,
    ejectDeck,
    enqueueTrack,
    enqueueBatch,
    importLocalFiles,
    removeLocalTrack,
    clearAllLocalTracks,
    removeFromQueue,
    moveQueueItem,
    moveQueueToTop,
    shuffleQueue,
    clearQueue,
    setQueue,
    toggleFavorite,
    clearFavorites,
    unlockAudioSession,
    showNotice,
  };
}
