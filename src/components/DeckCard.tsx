"use client";

import React, { memo, useCallback } from "react";
import {
  AlertTriangle,
  Disc3,
  FastForward,
  HardDrive,
  Pause,
  Play,
  Rewind,
  RotateCcw,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  Zap,
} from "lucide-react";
import { BufferHealth, DeckId, DeckState } from "@/types/dj";
import { formatTime } from "@/lib/youtube";

interface DeckCardProps {
  deck: DeckState;
  isActive: boolean;
  showVideoPreview: boolean;
  registerContainer: (deckId: DeckId, el: HTMLElement | null) => void;
  onTogglePlay: (deckId: DeckId) => void;
  onCueStart: (deckId: DeckId) => void;
  onSeek: (deckId: DeckId, seconds: number) => void;
  onSeekRelative: (deckId: DeckId, deltaSeconds: number) => void;
  onDeckVolumeChange: (deckId: DeckId, value: number) => void;
  onEject: (deckId: DeckId) => void;
}

function getStatusBadge(status: BufferHealth) {
  switch (status) {
    case "playing":
      return {
        label: "LIVE • PLAYING",
        classes: "bg-emerald-500/20 text-emerald-300 border-emerald-500/40",
      };
    case "ready":
      return {
        label: "PRE-BUFFERED • READY",
        classes: "bg-green-500/20 text-green-300 border-green-500/40",
      };
    case "warming":
      return {
        label: "WARMING BUFFER...",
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
        label: "EMBED BLOCKED / ERROR",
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
  showVideoPreview,
  registerContainer,
  onTogglePlay,
  onCueStart,
  onSeek,
  onSeekRelative,
  onDeckVolumeChange,
  onEject,
}: DeckCardProps) {
  const isA = deck.deckId === "A";
  const isLocal = deck.track?.source === "local";
  const showYtVideo =
    Boolean(deck.track) && !isLocal && showVideoPreview && deck.status !== "warming";

  const accentRing = isA
    ? isActive
      ? "border-cyan-400/70 shadow-[0_0_28px_-6px_rgba(6,182,212,0.45)]"
      : "border-[#312E81]"
    : isActive
      ? "border-purple-400/70 shadow-[0_0_28px_-6px_rgba(168,85,247,0.45)]"
      : "border-[#312E81]";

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
      className={`relative flex flex-col rounded-2xl border bg-[#1B1B30]/95 p-4 transition-colors duration-150 ${accentRing}`}
    >
      {/* Top Header Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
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
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 animate-ping rounded-full bg-emerald-400" />
              ON AIR
            </span>
          ) : (
            <span className="rounded-full border border-slate-700/60 bg-[#27273B] px-2.5 py-0.5 text-[11px] font-medium text-slate-400">
              STANDBY
            </span>
          )}
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${statusBadge.classes}`}
        >
          {deck.status === "ready" && <Zap className="h-3 w-3" />}
          {deck.status === "error" && <AlertTriangle className="h-3 w-3" />}
          {statusBadge.label}
        </span>
      </div>

      {/* Persistent YouTube Player Stage + Cover Art */}
      <div className="relative mb-3 aspect-video w-full overflow-hidden rounded-xl border border-[#312E81]/80 bg-[#0F0F23]">
        <div
          className={`h-full w-full transition-opacity duration-200 ${
            showYtVideo ? "opacity-100" : "pointer-events-none opacity-[0.01]"
          }`}
        >
          <div ref={handleContainerRef} className="h-full w-full" />
        </div>

        {!showYtVideo && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#0F0F23]/90">
            {deck.track ? (
              <>
                <img
                  src={deck.track.thumbnail}
                  alt={deck.track.title}
                  decoding="async"
                  className="h-full w-full object-cover opacity-60"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0F0F23] via-[#0F0F23]/30 to-transparent" />
                <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center">
                  <div
                    className={`flex h-16 w-16 items-center justify-center rounded-full border-2 bg-[#0F0F23]/90 ${
                      isA ? "border-cyan-400/70" : "border-purple-400/70"
                    }`}
                  >
                    <Disc3
                      className={`h-8 w-8 ${
                        isA ? "text-cyan-300" : "text-purple-300"
                      } ${deck.status === "playing" ? "animate-spin" : ""}`}
                      style={{ animationDuration: "3.2s" }}
                    />
                  </div>
                  {deck.status === "warming" && (
                    <span className="mt-2 rounded-full border border-amber-500/40 bg-amber-500/20 px-3 py-1 text-xs font-medium text-amber-200">
                      Pre-buffering opening audio...
                    </span>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 px-4 text-center text-slate-400">
                <Disc3 className="h-10 w-10 text-slate-600" />
                <p className="text-xs font-medium text-slate-300">
                  Deck {deck.deckId} khali hai
                </p>
                <p className="text-[11px] text-slate-500">
                  Neeche se YouTube gaana ya Offline Desktop song load karein
                </p>
              </div>
            )}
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
            {deck.effectiveVolume === 0 ? (
              <VolumeX className="h-3.5 w-3.5 text-slate-400" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            )}
            <span>{deck.effectiveVolume}%</span>
          </div>
        )}
      </div>

      {/* Track Metadata */}
      <div className="mb-3 min-h-[44px]">
        {deck.track ? (
          <>
            <h3
              className="line-clamp-1 text-sm font-semibold text-slate-100"
              title={deck.track.title}
            >
              {deck.track.title}
            </h3>
            <div className="mt-0.5 flex items-center justify-between gap-2 text-xs text-slate-400">
              <span className="truncate">{deck.track.channel}</span>
              <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                {isLocal ? (
                  <HardDrive className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Wifi className="h-3 w-3 text-emerald-400" />
                )}
                Buf {Math.round(bufferPct)}%
              </span>
            </div>
            {deck.status === "error" && deck.errorMessage && (
              <p className="mt-1 text-[11px] text-red-400">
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

      {/* Dual-Layer Seek + Network Buffer Progress Bar */}
      <div className="mb-3">
        <div
          role="slider"
          tabIndex={0}
          aria-label={`Seek Deck ${deck.deckId}`}
          aria-valuemin={0}
          aria-valuemax={Math.round(deck.duration || 0)}
          aria-valuenow={Math.round(deck.currentTime)}
          onClick={handleSeekClick}
          className="group relative h-3 w-full cursor-pointer overflow-hidden rounded-full bg-[#27273B] focus:outline-none focus:ring-2 focus:ring-cyan-400"
        >
          <div
            className="absolute inset-0 origin-left bg-emerald-500/30 will-change-transform"
            style={{ transform: `scaleX(${bufferPct / 100})` }}
          />
          <div
            className={`absolute inset-0 origin-left will-change-transform ${progressColor}`}
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[11px] text-slate-400">
          <span>{formatTime(deck.currentTime)}</span>
          <span>-{formatTime(remaining)}</span>
        </div>
      </div>

      {/* Transport & Deck Volume Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onTogglePlay(deck.deckId)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-40 ${
              deck.status === "playing"
                ? "bg-amber-500 text-slate-950 hover:bg-amber-400"
                : "bg-[#22C55E] text-slate-950 hover:bg-emerald-400"
            }`}
          >
            {deck.status === "playing" ? (
              <>
                <Pause className="h-4 w-4 fill-current" />
                Pause
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" />
                Play
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onSeekRelative(deck.deckId, -10)}
            title="10 second pichhe karein"
            aria-label={`Seek Deck ${deck.deckId} backward 10 seconds`}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#312E81] bg-[#27273B] px-2.5 py-2 font-mono text-[11px] font-semibold text-slate-200 transition hover:bg-[#312E81]/70 focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Rewind className="h-3.5 w-3.5" />
            -10s
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onSeekRelative(deck.deckId, 10)}
            title="10 second aage karein"
            aria-label={`Seek Deck ${deck.deckId} forward 10 seconds`}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#312E81] bg-[#27273B] px-2.5 py-2 font-mono text-[11px] font-semibold text-slate-200 transition hover:bg-[#312E81]/70 focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            +10s
            <FastForward className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onCueStart(deck.deckId)}
            title="Cue back to start"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#312E81] bg-[#27273B] px-2.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-[#312E81]/70 focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Cue
          </button>

          <button
            type="button"
            disabled={!deck.track}
            onClick={() => onEject(deck.deckId)}
            title={`Clear Deck ${deck.deckId}`}
            className="inline-flex cursor-pointer items-center rounded-xl border border-slate-700/60 bg-[#27273B]/70 p-2 text-slate-400 transition hover:border-red-500/40 hover:text-red-400 focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <Volume2 className="h-3.5 w-3.5 text-slate-400" />
          <input
            type="range"
            min={0}
            max={100}
            value={deck.deckVolume}
            aria-label={`Deck ${deck.deckId} volume trim`}
            onChange={(e) =>
              onDeckVolumeChange(deck.deckId, Number(e.target.value))
            }
            className="h-1.5 w-20 cursor-pointer accent-emerald-400"
          />
          <span className="w-8 text-right font-mono text-[11px] text-slate-300">
            {deck.deckVolume}%
          </span>
        </div>
      </div>
    </section>
  );
});
