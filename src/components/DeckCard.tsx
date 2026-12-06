"use client";

import React, { memo, useCallback } from "react";
import {
  AlertTriangle,
  Disc3,
  FastForward,
  HardDrive,
  Heart,
  Pause,
  Play,
  Repeat,
  Rewind,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from "lucide-react";
import {
  BufferHealth,
  DeckId,
  DeckState,
  Track,
} from "@/types/dj";
import { formatTime } from "@/lib/youtube";

interface DeckCardProps {
  deck: DeckState;
  isActive: boolean;
  isFavorited: boolean;
  showVideoPreview: boolean;
  registerContainer: (deckId: DeckId, el: HTMLElement | null) => void;
  onTogglePlay: (deckId: DeckId) => void;
  onCueStart: (deckId: DeckId) => void;
  onSeek: (deckId: DeckId, seconds: number) => void;
  onSeekRelative: (deckId: DeckId, deltaSeconds: number) => void;
  onDeckVolumeChange: (deckId: DeckId, value: number) => void;
  onToggleMute: (deckId: DeckId) => void;
  onToggleLoop: (deckId: DeckId, lengthSec?: number) => void;
  onToggleFavorite: (track: Track) => void;
  onEject: (deckId: DeckId) => void;
}

const LOOP_LENGTHS = [4, 8, 16];

function getStatusBadge(status: BufferHealth) {
  switch (status) {
    case "playing":
      return {
        label: "LIVE • PLAYING",
        classes: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
      };
    case "ready":
      return {
        label: "PRE-BUFFERED",
        classes: "bg-green-500/20 text-green-300 border-green-500/40",
      };
    case "warming":
      return {
        label: "WARMING...",
        classes:
          "bg-amber-500/20 text-amber-300 border-amber-500/40 animate-pulse",
      };
    case "loading":
      return {
        label: "BUFFERING...",
        classes: "bg-sky-500/20 text-sky-300 border-sky-500/40 animate-pulse",
      };
    case "paused":
      return {
        label: "PAUSED",
        classes: "bg-slate-500/20 text-slate-300 border-slate-500/40",
      };
    case "ended":
      return {
        label: "ENDED",
        classes: "bg-indigo-500/20 text-indigo-300 border-indigo-500/40",
      };
    case "error":
      return {
        label: "EMBED ERROR",
        classes: "bg-red-500/20 text-red-300 border-red-500/40",
      };
    default:
      return {
        label: "EMPTY DECK",
        classes: "bg-slate-800/70 text-slate-400 border-slate-700/60",
      };
  }
}

export const DeckCard = memo(function DeckCard({
  deck,
  isActive,
  isFavorited,
  showVideoPreview,
  registerContainer,
  onTogglePlay,
  onCueStart,
  onSeek,
  onSeekRelative,
  onDeckVolumeChange,
  onToggleMute,
  onToggleLoop,
  onToggleFavorite,
  onEject,
}: DeckCardProps) {
  const isA = deck.deckId === "A";
  const isLocal = deck.track?.source === "local";
  const showYtVideo =
    Boolean(deck.track) &&
    !isLocal &&
    showVideoPreview &&
    deck.status !== "warming";

  const accentRing = isA
    ? isActive
      ? "border-cyan-400/80 shadow-[0_0_24px_-6px_rgba(6,182,212,0.5)]"
      : "border-[#2E2B6B]"
    : isActive
      ? "border-purple-400/80 shadow-[0_0_24px_-6px_rgba(168,85,247,0.5)]"
      : "border-[#2E2B6B]";

  const badgeColor = isA
    ? "bg-cyan-500/15 text-cyan-300 border-cyan-500/40"
    : "bg-purple-500/15 text-purple-300 border-purple-500/40";

  const progressColor = isA ? "bg-cyan-400" : "bg-purple-400";
  const statusBadge = getStatusBadge(deck.status);

  const progressPct =
    deck.duration > 0
      ? Math.min(100, Math.max(0, (deck.currentTime / deck.duration) * 100))
      : 0;
  const bufferPct = Math.min(100, Math.max(0, deck.loadedFraction * 100));
  const remaining = Math.max(0, deck.duration - deck.currentTime);
  const endingSoon =
    deck.status === "playing" && deck.duration > 20 && remaining <= 15;

  const handleContainerRef = useCallback(
    (el: HTMLDivElement | null) => {
      registerContainer(deck.deckId, el);
    },
    [deck.deckId, registerContainer]
  );

  const handleSeekClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!deck.track || deck.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(deck.deckId, ratio * deck.duration);
  };

  return (
    <section
      aria-label={`Deck ${deck.deckId}`}
      className={`relative flex flex-col rounded-2xl border bg-[#141428] p-3.5 transition-colors duration-150 ${accentRing}`}
    >
      {/* Top Header Row */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-display text-xs tracking-wider ${badgeColor}`}
          >
            <Disc3
              className={`h-3.5 w-3.5 ${
                deck.status === "playing" ? "animate-spin" : ""
              }`}
              style={{ animationDuration: "3s" }}
            />
            DECK {deck.deckId}
          </span>
          {isActive ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              ON AIR
            </span>
          ) : (
            <span className="rounded-full border border-slate-700/60 bg-[#212138] px-2.5 py-0.5 text-[10px] font-medium text-slate-400">
              STANDBY
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${statusBadge.classes}`}
        >
          {deck.status === "ready" && <Zap className="h-3 w-3" />}
          {deck.status === "error" && <AlertTriangle className="h-3 w-3" />}
          {statusBadge.label}
        </span>
      </div>

      {/* Stage: Video or Album Art + Vinyl (uses opacity-[0.01] when hidden so Chrome never pauses background YT) */}
      <div className="relative mb-2.5 aspect-video w-full overflow-hidden rounded-xl border border-[#2E2B6B] bg-[#0B0B1A]">
        <div
          className={`h-full w-full transition-opacity duration-200 ${
            showYtVideo ? "opacity-100" : "pointer-events-none opacity-[0.01]"
          }`}
        >
          <div ref={handleContainerRef} className="h-full w-full" />
        </div>

        {!showYtVideo && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0B0B1A]">
            {deck.track ? (
              <>
                <img
                  src={deck.track.thumbnail}
                  alt={deck.track.title}
                  decoding="async"
                  className="h-full w-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0B0B1A] via-[#0B0B1A]/35 to-transparent" />
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                  <div
                    className={`flex h-16 w-16 items-center justify-center rounded-full border-2 bg-[#0B0B1A]/90 ${
                      isA ? "border-cyan-400/80" : "border-purple-400/80"
                    }`}
                  >
                    <Disc3
                      className={`h-8 w-8 ${
                        isA ? "text-cyan-300" : "text-purple-300"
                      } ${deck.status === "playing" ? "animate-spin" : ""}`}
                      style={{ animationDuration: "3s" }}
                    />
                  </div>
                  {deck.status === "warming" && (
                    <span className="mt-2 rounded-full border border-amber-500/40 bg-amber-500/20 px-3 py-1 text-[11px] font-medium text-amber-200">
                      Pre-buffering opening audio...
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-1.5 px-4 text-center text-slate-400">
                <Disc3 className="h-9 w-9 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">
                  Deck {deck.deckId} khali hai
                </p>
                <p className="text-[11px] text-slate-500">
                  Neeche se YouTube ya Offline Desktop song load karein
                </p>
              </div>
            )}
          </div>
        )}

        {endingSoon && (
          <div className="pointer-events-none absolute left-2 top-2 rounded-md border border-amber-400/70 bg-amber-500/90 px-2 py-0.5 font-mono text-[10px] font-bold text-slate-950 animate-pulse">
            ENDING IN {Math.ceil(remaining)}s
          </div>
        )}

        {deck.track && deck.loop.enabled && (
          <div className="pointer-events-none absolute right-2 top-2 rounded-md bg-emerald-500/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-950">
            LOOP {deck.loop.lengthSec}s
          </div>
        )}

        {deck.track && (isLocal || !showVideoPreview) && (
          <div className="pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-md border border-cyan-500/30 bg-black/80 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-cyan-300">
            {isLocal ? (
              <>
                <HardDrive className="h-3 w-3 text-emerald-400" />
                OFFLINE • LOCAL
              </>
            ) : (
              "AUDIO MODE • FAST"
            )}
          </div>
        )}

        {deck.track && (
          <div className="pointer-events-none absolute bottom-2 right-2 flex items-center gap-1.5 rounded-md bg-black/80 px-2 py-1 text-[11px] font-semibold text-white">
            {deck.isMuted || deck.effectiveVolume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-red-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>{deck.isMuted ? "MUTED" : `${deck.effectiveVolume}%`}</span>
          </div>
        )}
      </div>

      {/* Track Metadata */}
      <div className="mb-2 min-h-[40px]">
        {deck.track ? (
          <>
            <h3
              className="line-clamp-1 text-sm font-semibold text-slate-100"
              title={deck.track.title}
            >
              {deck.track.title}
            </h3>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">
                {deck.track.channel}
                {deck.track.viewCountText ? ` • ${deck.track.viewCountText}` : ""}
                {deck.track.publishedTimeText ? ` • ${deck.track.publishedTimeText}` : ""}
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                {isLocal ? (
                  <HardDrive className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Wifi className="h-3 w-3 text-emerald-400" />
                )}
                {Math.round(bufferPct)}%
              </span>
            </div>
            {deck.status === "error" && deck.errorMessage && (
              <p className="mt-0.5 text-[11px] text-red-400">
                {deck.errorMessage}
              </p>
            )}
          </>
        ) : (
          <div className="flex h-full items-center text-xs text-slate-500">
            Ready to load track...
          </div>
        )}
      </div>

      {/* GPU-Accelerated Progress & Buffer Scrubber */}
      <div className="mb-2.5">
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Seek Deck ${deck.deckId}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(deck.duration || 0)}
          aria-valuenow={Math.round(deck.currentTime)}
          onClick={handleSeekClick}
          className="relative h-3 w-full cursor-pointer overflow-hidden rounded-full bg-[#242442] focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <div
            className="absolute inset-0 origin-left bg-emerald-500/25 will-change-transform"
            style={{ transform: `scaleX(${bufferPct / 100})` }}
          />
          <div
            className={`absolute inset-0 origin-left will-change-transform ${progressColor}`}
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
          <span>{formatTime(deck.currentTime)}</span>
          <span className={endingSoon ? "font-bold text-amber-300" : ""}>
            -{formatTime(remaining)}
          </span>
        </div>
      </div>

      {/* Main Transport + Loop + Gain Trim */}
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onTogglePlay(deck.deckId)}
            title={`Play / Pause Deck ${deck.deckId} (Key: ${isA ? "Q" : "W"}${isActive ? " or Space" : ""})`}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              deck.status === "playing"
                ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                : "bg-[#22C55E] text-slate-950 hover:bg-emerald-400"
            }`}
          >
            {deck.status === "playing" ? (
              <>
                <Pause className="h-3.5 w-3.5 fill-current" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                Play
              </>
            )}
            <kbd className="rounded bg-black/20 px-1 py-0.2 font-mono text-[9px] font-bold">
              {isA ? "Q" : "W"}
            </kbd>
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onSeekRelative(deck.deckId, -10)}
            title="10 second pichhe (Key: ←)"
            aria-label={`Seek Deck ${deck.deckId} backward 10 seconds`}
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-xl border border-[#2E2B6B] bg-[#212138] px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-200 hover:bg-[#2E2B6B]/70 disabled:opacity-40"
          >
            <Rewind className="h-3 w-3" />
            -10s
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onSeekRelative(deck.deckId, 10)}
            title="10 second aage (Key: →)"
            aria-label={`Seek Deck ${deck.deckId} forward 10 seconds`}
            className="inline-flex cursor-pointer items-center gap-0.5 rounded-xl border border-[#2E2B6B] bg-[#212138] px-2 py-1.5 font-mono text-[11px] font-semibold text-slate-200 hover:bg-[#2E2B6B]/70 disabled:opacity-40"
          >
            +10s
            <FastForward className="h-3 w-3" />
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onCueStart(deck.deckId)}
            title="Cue back to start (Active Deck Key: C)"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#2E2B6B] bg-[#212138] px-2 py-1.5 text-[11px] font-medium text-slate-200 hover:bg-[#2E2B6B]/70 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Cue
            <kbd className="rounded bg-white/10 px-1 font-mono text-[9px] text-slate-400">
              C
            </kbd>
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onToggleMute(deck.deckId)}
            title="Mute / Unmute Deck (Active Deck Key: M)"
            aria-label={`Mute Deck ${deck.deckId}`}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2 py-1.5 transition disabled:opacity-40 ${
              deck.isMuted
                ? "border-red-500/60 bg-red-500/20 text-red-300"
                : "border-[#2E2B6B] bg-[#212138] text-slate-300 hover:text-white"
            }`}
          >
            {deck.isMuted ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
            <kbd className="rounded bg-white/10 px-1 font-mono text-[9px] text-slate-400">
              M
            </kbd>
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => deck.track && onToggleFavorite(deck.track)}
            title="Save / Remove Favorite (Active Deck Key: V)"
            aria-label={`Favorite track on Deck ${deck.deckId}`}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-2 py-1.5 transition disabled:opacity-40 ${
              isFavorited
                ? "border-rose-500/60 bg-rose-500/20 text-rose-300"
                : "border-[#2E2B6B] bg-[#212138] text-slate-300 hover:text-rose-300"
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${isFavorited ? "fill-current" : ""}`} />
            <kbd className="rounded bg-white/10 px-1 font-mono text-[9px] text-slate-400">
              V
            </kbd>
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onEject(deck.deckId)}
            title={`Clear Deck ${deck.deckId}`}
            aria-label={`Eject Deck ${deck.deckId}`}
            className="inline-flex cursor-pointer items-center rounded-xl border border-slate-700/70 bg-[#212138] p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-400 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <input
            type="range"
            min={0}
            max={100}
            value={deck.deckVolume}
            aria-label={`Deck ${deck.deckId} volume trim`}
            onChange={(e) =>
              onDeckVolumeChange(deck.deckId, Number(e.target.value))
            }
            className="h-1.5 w-16 cursor-pointer accent-emerald-400"
          />
          <span className="w-8 text-right font-mono text-[11px] text-slate-300">
            {deck.deckVolume}%
          </span>
        </div>
      </div>

      {/* Compact Beat Loop Bar (Equalizer is in top header button) */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[#2E2B6B]/80 bg-[#0D0D1F] px-2.5 py-2">
        <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-slate-400">
          <Repeat className="h-3 w-3 text-emerald-400" />
          BEAT LOOP
        </span>
        <div className="flex items-center gap-1.5">
          {LOOP_LENGTHS.map((len) => {
            const active = deck.loop.enabled && deck.loop.lengthSec === len;
            return (
              <button
                key={len}
                type="button"
                disabled={!deck.track}
                onClick={() => onToggleLoop(deck.deckId, len)}
                title={`${len}s Loop toggle`}
                className={`inline-flex cursor-pointer items-center gap-0.5 rounded-lg border px-2 py-1 font-mono text-[10px] font-semibold transition disabled:opacity-40 ${
                  active
                    ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                    : "border-[#2E2B6B] bg-[#1C1C34] text-slate-300 hover:bg-[#2E2B6B]/60"
                }`}
              >
                {len}s
                {len === 8 && (
                  <kbd className="ml-0.5 rounded bg-white/10 px-1 text-[8px] text-slate-400">
                    L
                  </kbd>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});
