"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  DeckId,
  DeckState,
  DEFAULT_DJ_SETTINGS,
  DjSettings,
  MostPlayedTrack,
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

const INITIAL_DECK = (deckId: DeckId): DeckState => ({
  deckId,
  track: null,
  status: "empty",
  currentTime: 0,
  duration: 0,
  loadedFraction: 0,
  deckVolume: 80,
  effectiveVolume: deckId === "A" ? 64 : 0,
  isMuted: false,
});

function computeEqualPowerGains(crossfader: number): { a: number; b: number } {
  const t = Math.max(0, Math.min(1, crossfader / 100));
  return {
    a: Math.cos((t * Math.PI) / 2),
    b: Math.sin((t * Math.PI) / 2),
  };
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
  const [mostPlayed, setMostPlayed] = useState<MostPlayedTrack[]>([]);
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [localImportProgress, setLocalImportProgress] = useState<string | null>(
    null
  );
  const [settings, setSettings] = useState<DjSettings>(DEFAULT_DJ_SETTINGS);
  const [ytApiReady, setYtApiReady] = useState<boolean>(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(false);

  const playersRef = useRef<{
    A: YTPlayerInstance | null;
    B: YTPlayerInstance | null;
  }>({ A: null, B: null });
  const audioRefs = useRef<{
    A: HTMLAudioElement | null;
    B: HTMLAudioElement | null;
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
  const bgAudioCtxRef = useRef<AudioContext | null>(null);
  const bgKeepAliveStartedRef = useRef<boolean>(false);
  const wakeLockRef = useRef<{ release?: () => Promise<void> } | null>(null);
  const autoMixTriggeredForTrackRef = useRef<string | null>(null);
  const hasHydratedStorageRef = useRef<boolean>(false);
  const hasAutoLoadedDefaultRef = useRef<boolean>(false);
  const lastSeekAtRef = useRef<{ A: number; B: number }>({ A: 0, B: 0 });
  const countedPlayIdsRef = useRef<Set<string>>(new Set());

  const decksRef = useRef(decks);
  const crossfaderRef = useRef(crossfader);
  const masterVolumeRef = useRef(masterVolume);
  const settingsRef = useRef(settings);
  const queueRef = useRef(queue);
  const mostPlayedRef = useRef(mostPlayed);
  const localTracksRef = useRef(localTracks);
  const activeDeckRef = useRef(activeDeck);
  const isCrossfadingRef = useRef(isCrossfading);

  useEffect(() => {
    decksRef.current = decks;
    crossfaderRef.current = crossfader;
    masterVolumeRef.current = masterVolume;
    settingsRef.current = settings;
    queueRef.current = queue;
    mostPlayedRef.current = mostPlayed;
    localTracksRef.current = localTracks;
    activeDeckRef.current = activeDeck;
    isCrossfadingRef.current = isCrossfading;
  }, [
    decks,
    crossfader,
    masterVolume,
    settings,
    queue,
    mostPlayed,
    localTracks,
    activeDeck,
    isCrossfading,
  ]);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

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
                .filter(
                  (t) => t.source !== "local" || Boolean(t.localUrl)
                )
            );
          }
        }

        const savedMostPlayed = localStorage.getItem(
          "beatbridge_most_played_v1"
        );
        if (savedMostPlayed) {
          const parsedMp = JSON.parse(savedMostPlayed);
          if (Array.isArray(parsedMp)) {
            const refreshedMp = parsedMp
              .map(refreshLocalUrl)
              .filter(
                (t) => t.source !== "local" || Boolean(t.localUrl)
              );
            mostPlayedRef.current = refreshedMp;
            setMostPlayed(refreshedMp);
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
        "beatbridge_most_played_v1",
        JSON.stringify(mostPlayed)
      );
    } catch {
      // Ignore
    }
  }, [mostPlayed]);

  const recordTrackPlay = useCallback((track: Track | null | undefined) => {
    if (!track || countedPlayIdsRef.current.has(track.id)) return;
    countedPlayIdsRef.current.add(track.id);

    setMostPlayed((prev) => {
      const existing = prev.find((item) => item.videoId === track.videoId);
      const now = Date.now();
      let updated: MostPlayedTrack[];
      if (existing) {
        updated = prev.map((item) =>
          item.videoId === track.videoId
            ? {
                ...item,
                title: track.title || item.title,
                channel: track.channel || item.channel,
                thumbnail: track.thumbnail || item.thumbnail,
                durationSec: track.durationSec || item.durationSec,
                localUrl: track.localUrl || item.localUrl,
                playCount: item.playCount + 1,
                lastPlayedAt: now,
              }
            : item
        );
      } else {
        updated = [
          ...prev,
          {
            ...track,
            playCount: 1,
            lastPlayedAt: now,
          },
        ];
      }

      return updated
        .sort(
          (a, b) => b.playCount - a.playCount || b.lastPlayedAt - a.lastPlayedAt
        )
        .slice(0, 40);
    });
  }, []);

  const clearMostPlayed = useCallback(() => {
    setMostPlayed([]);
    try {
      localStorage.removeItem("beatbridge_most_played_v1");
    } catch {
      // Ignore
    }
  }, []);

  const applyVolumes = useCallback(
    (xfade: number, master: number, syncUi = true) => {
      const gains = computeEqualPowerGains(xfade);
      const volA = Math.round(
        gains.a * (master / 100) * (decksRef.current.A.deckVolume / 100) * 100
      );
      const volB = Math.round(
        gains.b * (master / 100) * (decksRef.current.B.deckVolume / 100) * 100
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

  const cancelWarming = useCallback((deckId: DeckId) => {
    warmingRef.current[deckId] = false;
    if (warmTimeoutRef.current[deckId]) {
      window.clearTimeout(warmTimeoutRef.current[deckId]!);
      warmTimeoutRef.current[deckId] = null;
    }
  }, []);

  const ensureBackgroundKeepAlive = useCallback(() => {
    if (typeof window === "undefined") return;

    // 1) Keep an almost-silent Web Audio node active so Chrome/Android treats the page
    // as an active audio session and avoids throttling timers/playback in background tabs.
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        if (!bgAudioCtxRef.current) {
          bgAudioCtxRef.current = new AudioCtx();
        }
        const ctx = bgAudioCtxRef.current;
        if (ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
        if (!bgKeepAliveStartedRef.current) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.value = 30;
          gain.gain.value = 0.00001; // inaudible keep-alive pulse
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          bgKeepAliveStartedRef.current = true;
        }
      }
    } catch {
      // Ignore Web Audio restriction if not yet unlocked
    }

    // 2) Request WakeLock when supported so screen lock / background doesn't sleep playback
    try {
      const nav = navigator as unknown as {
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
    } catch {
      // Ignore unsupported WakeLock
    }
  }, []);

  const loadTrackToDeck = useCallback(
    (deckId: DeckId, track: Track, options: LoadTrackOptions = {}) => {
      const {
        autoPlay = false,
        preBuffer = settingsRef.current.preBufferEnabled,
      } = options;

      if (autoPlay) {
        ensureBackgroundKeepAlive();
      }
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

      // YouTube track path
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
    [applyVolumes, cancelWarming, ensureBackgroundKeepAlive]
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

  const triggerCrossfade = useCallback(
    (targetDeck: DeckId, customDurationSec?: number) => {
      ensureBackgroundKeepAlive();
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

      // Immediately wake target deck (either local HTMLAudioElement or YT.Player)
      const targetTrack = decksRef.current[targetDeck].track;
      if (targetTrack?.source === "local") {
        const audio = audioRefs.current[targetDeck];
        if (audio) {
          audio.play().catch(() => {});
        }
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
        500,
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

      // Use setInterval instead of requestAnimationFrame so crossfading and auto-mix
      // keep running even when the tab/browser is in the background or minimized.
      const step = () => {
        const now = performance.now();
        const elapsed = now - startTime;
        const rawProgress = Math.min(1, elapsed / durationMs);
        const eased = 0.5 - 0.5 * Math.cos(Math.PI * rawProgress);
        const currentXfade = startXfade + (endXfade - startXfade) * eased;

        crossfaderRef.current = currentXfade;
        const shouldSyncUi = rawProgress >= 1 || now - lastUiSync >= 45;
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

          // Pause outgoing deck cleanly and prepare next track from queue
          const outgoingTrack = decksRef.current[sourceDeck].track;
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

      step();
      crossfadeTimerRef.current = window.setInterval(step, 33);
    },
    [
      applyVolumes,
      cancelWarming,
      ensureBackgroundKeepAlive,
      loadTrackToDeck,
      setCrossfader,
      showNotice,
    ]
  );

  // Initialize persistent HTML5 <audio> elements for 0ms offline desktop playback
  useEffect(() => {
    const cleanups: Array<() => void> = [];

    (["A", "B"] as DeckId[]).forEach((deckId) => {
      const audio = new Audio();
      audio.preload = "auto";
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
        recordTrackPlay(decksRef.current[deckId].track);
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

        if (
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
      });
    });

    return () => {
      cleanups.forEach((fn) => fn());
    };
  }, [recordTrackPlay, triggerCrossfade]);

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
                    mostPlayedRef.current[0] ||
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

                if (state === YT.PlayerState.PLAYING) {
                  recordTrackPlay(decksRef.current[deckId].track);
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
        crossfadeTimerRef.current = null;
      }
    };
  }, [
    applyVolumes,
    cancelWarming,
    loadTrackToDeck,
    recordTrackPlay,
    showNotice,
    triggerCrossfade,
  ]);

  // 300ms lightweight telemetry & Auto-Mix monitor (skips idle decks to keep UI zero-lag)
  useEffect(() => {
    const interval = window.setInterval(() => {
      const a = decksRef.current.A;
      const b = decksRef.current.B;
      const needPollA = Boolean(a.track) && (a.status === "playing" || a.duration === 0);
      const needPollB = Boolean(b.track) && (b.status === "playing" || b.duration === 0);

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
              const loadedFraction = 1;

              if (
                Math.abs(currentTime - d.currentTime) > 0.25 ||
                Math.abs(duration - d.duration) > 0.5 ||
                d.loadedFraction !== loadedFraction
              ) {
                changed = true;
                next[deckId] = { ...d, currentTime, duration, loadedFraction };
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
    }, 300);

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
  }, [activeDeck, isDeckAEmpty, isDeckBEmpty, preCueStandbyFromQueue, queue, ytApiReady]);

  const togglePlayPause = useCallback(
    (deckId: DeckId) => {
      const deck = decksRef.current[deckId];
      if (!deck.track) return;

      setAudioUnlocked(true);
      ensureBackgroundKeepAlive();
      cancelWarming(deckId);

      if (deck.track.source === "local") {
        const audio = audioRefs.current[deckId];
        if (!audio) return;
        applyVolumes(crossfaderRef.current, masterVolumeRef.current);
        if (deck.status === "playing" && !audio.paused) {
          audio.pause();
        } else {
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
          player.pauseVideo();
        } else {
          player.unMute();
          applyVolumes(crossfaderRef.current, masterVolumeRef.current);
          player.playVideo();
        }
      } catch {
        // Ignore
      }
    },
    [applyVolumes, cancelWarming, ensureBackgroundKeepAlive, showNotice]
  );

  const cueToStart = useCallback((deckId: DeckId) => {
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

  const ejectDeck = useCallback(
    (deckId: DeckId) => {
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
    });
    applyVolumes(crossfaderRef.current, masterVolumeRef.current);
    showNotice("Audio unlocked — background playback & crossfade ready!");
  }, [applyVolumes, ensureBackgroundKeepAlive, showNotice]);

  // Keep Web Audio session resumed on visibility changes & clean up timers on unmount
  useEffect(() => {
    const onVisibilityChange = () => {
      if (
        document.visibilityState === "hidden" ||
        document.visibilityState === "visible"
      ) {
        const ctx = bgAudioCtxRef.current;
        if (ctx && ctx.state === "suspended") {
          ctx.resume().catch(() => {});
        }
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (crossfadeTimerRef.current) {
        window.clearInterval(crossfadeTimerRef.current);
        crossfadeTimerRef.current = null;
      }
      if (wakeLockRef.current?.release) {
        wakeLockRef.current.release().catch(() => {});
      }
    };
  }, []);

  // Sync MediaSession metadata + OS/phone lockscreen transport controls for background playback
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }

    const active = decks[activeDeck];
    const otherId: DeckId = activeDeck === "A" ? "B" : "A";
    const playingDeck =
      active.status === "playing"
        ? active
        : decks[otherId].status === "playing"
          ? decks[otherId]
          : active;

    if (playingDeck.track && typeof MediaMetadata !== "undefined") {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: playingDeck.track.title,
          artist: playingDeck.track.channel || "BeatBridge DJ",
          album: `BeatBridge DJ • Deck ${playingDeck.deckId}`,
          artwork: playingDeck.track.thumbnail
            ? [{ src: playingDeck.track.thumbnail, sizes: "512x512" }]
            : [],
        });
      } catch {
        // Ignore invalid metadata image URLs
      }
    }

    navigator.mediaSession.playbackState =
      playingDeck.status === "playing" ? "playing" : "paused";

    const tryHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null
    ) => {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported MediaSession action
      }
    };

    tryHandler("play", () => {
      const target = activeDeckRef.current;
      if (decksRef.current[target].status !== "playing") {
        togglePlayPause(target);
      }
    });
    tryHandler("pause", () => {
      const target = activeDeckRef.current;
      if (decksRef.current[target].status === "playing") {
        togglePlayPause(target);
      }
    });
    tryHandler("seekbackward", () => seekRelative(activeDeckRef.current, -10));
    tryHandler("seekforward", () => seekRelative(activeDeckRef.current, 10));
    tryHandler("nexttrack", () => {
      const nextDeck: DeckId = activeDeckRef.current === "A" ? "B" : "A";
      triggerCrossfade(nextDeck);
    });
  }, [
    activeDeck,
    decks,
    seekRelative,
    togglePlayPause,
    triggerCrossfade,
  ]);

  // Global DJ keyboard shortcuts: Space = Play/Pause, ← / → = ±10s Seek, F = Auto Fade
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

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
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        const target: DeckId = activeDeckRef.current === "A" ? "B" : "A";
        triggerCrossfade(target);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [seekRelative, togglePlayPause, triggerCrossfade]);

  return {
    decks,
    activeDeck,
    crossfader,
    masterVolume,
    isCrossfading,
    crossfadeProgress,
    queue,
    mostPlayed,
    localTracks,
    localImportProgress,
    settings,
    ytApiReady,
    statusNotice,
    audioUnlocked,
    setSettings,
    setCrossfader,
    setMasterVolume,
    setDeckVolume,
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
    clearQueue,
    setQueue,
    clearMostPlayed,
    unlockAudioSession,
    showNotice,
  };
}
