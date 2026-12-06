"use client";

import React, { memo } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Keyboard,
  Sliders,
  Sparkles,
  Volume2,
} from "lucide-react";
import { CrossfadeCurve, DeckId, DjSettings, Track } from "@/types/dj";

interface CenterMixerProps {
  activeDeck: DeckId;
  crossfader: number;
  masterVolume: number;
  isCrossfading: boolean;
  crossfadeProgress: number;
  deckAEffVol: number;
  deckBEffVol: number;
  canFadeToA: boolean;
  canFadeToB: boolean;
  nextQueuedTrack: Track | null;
  settings: DjSettings;
  onCrossfaderChange: (val: number) => void;
  onMasterVolumeChange: (val: number) => void;
  onTriggerCrossfade: (target: DeckId, durationSec?: number) => void;
  onUpdateSettings: (patch: Partial<DjSettings>) => void;
  onOpenShortcuts: () => void;
}

const FADE_PRESETS = [2, 4, 6, 8, 12];
const CURVE_OPTIONS: Array<{ id: CrossfadeCurve; label: string }> = [
  { id: "equalPower", label: "Smooth" },
  { id: "linear", label: "Linear" },
  { id: "fastCut", label: "Club Cut" },
];

export const CenterMixer = memo(function CenterMixer({
  activeDeck,
  crossfader,
  masterVolume,
  isCrossfading,
  crossfadeProgress,
  deckAEffVol,
  deckBEffVol,
  canFadeToA,
  canFadeToB,
  nextQueuedTrack,
  settings,
  onCrossfaderChange,
  onMasterVolumeChange,
  onTriggerCrossfade,
  onUpdateSettings,
  onOpenShortcuts,
}: CenterMixerProps) {
  const nextDeck: DeckId = activeDeck === "A" ? "B" : "A";
  const canFadeNext = nextDeck === "B" ? canFadeToB : canFadeToA;

  return (
    <section
      aria-label="Center DJ Crossfade Mixer"
      className="flex flex-col justify-between rounded-2xl border border-[#2E2B6B] bg-[#141428] p-3.5 shadow-lg"
    >
      <div>
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-xs uppercase tracking-wider text-slate-200">
              Pro Mixer
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ autoMixEnabled: !settings.autoMixEnabled })
            }
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
              settings.autoMixEnabled
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border-slate-700 bg-[#212138] text-slate-400"
            }`}
          >
            <Sparkles className="h-3 w-3" />
            Auto-Mix {settings.autoMixEnabled ? "ON" : "OFF"}
          </button>
        </div>

        {/* Big One-Click Auto Fade Button */}
        <button
          type="button"
          onClick={() => onTriggerCrossfade(nextDeck)}
          disabled={!canFadeNext && !isCrossfading}
          title="Auto Fade between decks (Key: F)"
          className={`relative mb-3 flex w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-3 font-display text-sm tracking-wide transition disabled:cursor-not-allowed disabled:opacity-45 ${
            isCrossfading
              ? "bg-indigo-600 text-white"
              : nextDeck === "B"
                ? "bg-gradient-to-r from-cyan-500 to-purple-500 text-slate-950 hover:brightness-110"
                : "bg-gradient-to-r from-purple-500 to-cyan-500 text-slate-950 hover:brightness-110"
          }`}
        >
          {isCrossfading && (
            <span
              className="absolute inset-y-0 left-0 bg-emerald-400/35"
              style={{ width: `${crossfadeProgress}%` }}
            />
          )}
          <span className="relative flex items-center gap-2">
            {nextDeck === "A" && <ChevronLeft className="h-5 w-5" />}
            {isCrossfading
              ? `CROSSFADING... ${crossfadeProgress}%`
              : `AUTO FADE TO DECK ${nextDeck}`}
            {!isCrossfading && (
              <kbd className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                F
              </kbd>
            )}
            {nextDeck === "B" && <ChevronRight className="h-5 w-5" />}
          </span>
        </button>

        {/* Fade Time Presets */}
        <div className="mb-3">
          <div className="mb-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Fade Time</span>
            <span className="font-mono text-slate-200">
              {settings.crossfadeDurationSec}s
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {FADE_PRESETS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ crossfadeDurationSec: sec })}
                className={`cursor-pointer rounded-lg border py-1 font-mono text-xs font-medium transition ${
                  settings.crossfadeDurationSec === sec
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-[#2E2B6B] bg-[#212138] text-slate-300 hover:bg-[#2E2B6B]/60"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        {/* Crossfade Curve Mode */}
        <div className="mb-3 grid grid-cols-3 gap-1.5">
          {CURVE_OPTIONS.map((curve) => (
            <button
              key={curve.id}
              type="button"
              onClick={() => onUpdateSettings({ crossfadeCurve: curve.id })}
              className={`cursor-pointer rounded-lg border py-1 text-[10px] font-semibold transition ${
                settings.crossfadeCurve === curve.id
                  ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                  : "border-[#2E2B6B] bg-[#1C1C34] text-slate-400 hover:text-slate-200"
              }`}
            >
              {curve.label}
            </button>
          ))}
        </div>

        {/* Crossfader + Instant Cut */}
        <div className="mb-3 rounded-xl border border-[#2E2B6B] bg-[#0B0B1A] p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span className="text-cyan-300">A: {deckAEffVol}%</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onCrossfaderChange(0)}
                title="Cut to Deck A (Key: A)"
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/35"
              >
                CUT A
                <kbd className="rounded bg-black/30 px-1 font-mono text-[9px]">A</kbd>
              </button>
              <button
                type="button"
                onClick={() => onCrossfaderChange(50)}
                title="Center 50/50 mix (Key: S)"
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-[#212138] px-2 py-0.5 text-[10px] font-medium text-slate-200 hover:bg-[#2E2B6B]"
              >
                <ArrowLeftRight className="h-3 w-3" />
                50/50
                <kbd className="rounded bg-white/10 px-1 font-mono text-[9px]">S</kbd>
              </button>
              <button
                type="button"
                onClick={() => onCrossfaderChange(100)}
                title="Cut to Deck B (Key: B)"
                className="inline-flex cursor-pointer items-center gap-1 rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300 hover:bg-purple-500/35"
              >
                CUT B
                <kbd className="rounded bg-black/30 px-1 font-mono text-[9px]">B</kbd>
              </button>
            </div>
            <span className="text-purple-300">B: {deckBEffVol}%</span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(crossfader)}
            aria-label="Manual crossfader between Deck A and Deck B"
            onChange={(e) => onCrossfaderChange(Number(e.target.value))}
            className="h-3 w-full cursor-pointer appearance-none rounded-lg bg-gradient-to-r from-cyan-500/40 via-[#212138] to-purple-500/40 accent-white"
          />

          <div className="mt-2 flex justify-between gap-2">
            <button
              type="button"
              onClick={() => onTriggerCrossfade("A", 1.5)}
              disabled={!canFadeToA}
              className="flex-1 cursor-pointer rounded-lg border border-cyan-500/30 bg-cyan-500/10 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40"
            >
              ← Quick Fade A
            </button>
            <button
              type="button"
              onClick={() => onTriggerCrossfade("B", 1.5)}
              disabled={!canFadeToB}
              className="flex-1 cursor-pointer rounded-lg border border-purple-500/30 bg-purple-500/10 py-1 text-[11px] font-medium text-purple-300 hover:bg-purple-500/20 disabled:opacity-40"
            >
              Quick Fade B →
            </button>
          </div>
        </div>

        {/* Next Up Preview */}
        {nextQueuedTrack && (
          <div className="mb-2 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px]">
            <span className="shrink-0 font-bold text-emerald-300">NEXT:</span>
            <span className="truncate text-slate-200">
              {nextQueuedTrack.title}
            </span>
          </div>
        )}
      </div>

      {/* Master Volume & Keyboard Shortcuts Legend */}
      <div className="space-y-2.5 border-t border-[#2E2B6B]/60 pt-2.5">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-medium text-slate-300">Master</span>
          <input
            type="range"
            min={0}
            max={100}
            value={masterVolume}
            aria-label="Master Volume"
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-[#22C55E]"
          />
          <span className="w-8 text-right font-mono text-xs text-slate-200">
            {masterVolume}%
          </span>
        </div>

        <div className="rounded-xl border border-[#2E2B6B]/80 bg-[#0B0B1A] p-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
              <Keyboard className="h-3 w-3" />
              Keyboard Shortcuts
            </span>
            <button
              type="button"
              onClick={onOpenShortcuts}
              className="cursor-pointer rounded bg-[#212138] px-1.5 py-0.5 font-mono text-[10px] text-slate-200 hover:bg-[#2E2B6B]"
            >
              All Keys (?)
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10px] text-slate-400">
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                Space
              </kbd>{" "}
              Play
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                Q/W
              </kbd>{" "}
              Deck A/B
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                ←/→
              </kbd>{" "}
              ±10s
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                F
              </kbd>{" "}
              Fade
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                A/S/B
              </kbd>{" "}
              Cut
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                M
              </kbd>{" "}
              Mute
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                L
              </kbd>{" "}
              Loop
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                V
              </kbd>{" "}
              Fav
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                E
              </kbd>{" "}
              EQ
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                P
              </kbd>{" "}
              Power
            </span>
            <span>
              <kbd className="rounded bg-[#212138] px-1 py-0.5 font-mono text-slate-200">
                ↑/↓
              </kbd>{" "}
              Vol
            </span>
          </div>
        </div>
      </div>
    </section>
  );
});
