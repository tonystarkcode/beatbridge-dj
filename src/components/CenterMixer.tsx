"use client";

import React, { memo } from "react";
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Sliders,
  Sparkles,
  Volume2,
} from "lucide-react";
import { DeckId, DjSettings } from "@/types/dj";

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
  settings: DjSettings;
  onCrossfaderChange: (val: number) => void;
  onMasterVolumeChange: (val: number) => void;
  onTriggerCrossfade: (target: DeckId, durationSec?: number) => void;
  onUpdateSettings: (patch: Partial<DjSettings>) => void;
}

const FADE_PRESETS = [2, 4, 6, 8, 12];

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
  settings,
  onCrossfaderChange,
  onMasterVolumeChange,
  onTriggerCrossfade,
  onUpdateSettings,
}: CenterMixerProps) {
  const nextDeck: DeckId = activeDeck === "A" ? "B" : "A";
  const canFadeNext = nextDeck === "B" ? canFadeToB : canFadeToA;

  return (
    <section
      aria-label="Center DJ Crossfade Mixer"
      className="flex flex-col justify-between rounded-2xl border border-[#312E81] bg-[#1B1B30]/95 p-4 shadow-lg"
    >
      <div>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-xs uppercase tracking-wider text-slate-200">
              Mixer & Crossfader
            </h2>
          </div>

          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ autoMixEnabled: !settings.autoMixEnabled })
            }
            className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition focus:outline-none focus:ring-2 focus:ring-white ${
              settings.autoMixEnabled
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                : "border-slate-700 bg-[#27273B] text-slate-400"
            }`}
          >
            <Sparkles className="h-3 w-3" />
            Auto-Mix {settings.autoMixEnabled ? "ON" : "OFF"}
          </button>
        </div>

        <button
          type="button"
          onClick={() => onTriggerCrossfade(nextDeck)}
          disabled={!canFadeNext && !isCrossfading}
          className={`relative mb-4 flex w-full cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl px-4 py-3.5 font-display text-sm tracking-wide transition focus:outline-none focus:ring-2 focus:ring-white disabled:cursor-not-allowed disabled:opacity-45 ${
            isCrossfading
              ? "bg-indigo-600 text-white"
              : nextDeck === "B"
                ? "bg-gradient-to-r from-cyan-500 to-purple-500 text-slate-950 hover:brightness-110"
                : "bg-gradient-to-r from-purple-500 to-cyan-500 text-slate-950 hover:brightness-110"
          }`}
        >
          {isCrossfading && (
            <span
              className="absolute inset-y-0 left-0 bg-emerald-400/35 transition-all duration-75"
              style={{ width: `${crossfadeProgress}%` }}
            />
          )}
          <span className="relative flex items-center gap-2">
            {nextDeck === "A" && <ChevronLeft className="h-5 w-5" />}
            {isCrossfading
              ? `CROSSFADING... ${crossfadeProgress}%`
              : `AUTO FADE TO DECK ${nextDeck}`}
            {nextDeck === "B" && <ChevronRight className="h-5 w-5" />}
          </span>
        </button>

        <div className="mb-4">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
            <span>Fade Time</span>
            <span className="font-mono text-slate-200">
              {settings.crossfadeDurationSec}s Smooth Curve
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {FADE_PRESETS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ crossfadeDurationSec: sec })}
                className={`cursor-pointer rounded-lg border py-1.5 font-mono text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-white ${
                  settings.crossfadeDurationSec === sec
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-[#312E81] bg-[#27273B] text-slate-300 hover:bg-[#312E81]/60"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="mb-4 rounded-xl border border-[#312E81]/80 bg-[#0F0F23]/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold">
            <span className="text-cyan-300">A: {deckAEffVol}%</span>
            <button
              type="button"
              onClick={() => onCrossfaderChange(50)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-[#27273B] px-2 py-0.5 text-[10px] font-medium text-slate-300 hover:text-white focus:outline-none focus:ring-2 focus:ring-white"
            >
              <ArrowLeftRight className="h-3 w-3" />
              50 / 50
            </button>
            <span className="text-purple-300">B: {deckBEffVol}%</span>
          </div>

          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(crossfader)}
            aria-label="Manual crossfader between Deck A and Deck B"
            onChange={(e) => onCrossfaderChange(Number(e.target.value))}
            className="h-3 w-full cursor-pointer appearance-none rounded-lg bg-gradient-to-r from-cyan-500/40 via-[#27273B] to-purple-500/40 accent-white focus:outline-none focus:ring-2 focus:ring-white"
          />

          <div className="mt-2 flex justify-between gap-2">
            <button
              type="button"
              onClick={() => onTriggerCrossfade("A", 1.5)}
              disabled={!canFadeToA}
              className="flex-1 cursor-pointer rounded-lg border border-cyan-500/30 bg-cyan-500/10 py-1 text-[11px] font-medium text-cyan-300 hover:bg-cyan-500/20 disabled:opacity-40"
            >
              ← Deck A
            </button>
            <button
              type="button"
              onClick={() => onTriggerCrossfade("B", 1.5)}
              disabled={!canFadeToB}
              className="flex-1 cursor-pointer rounded-lg border border-purple-500/30 bg-purple-500/10 py-1 text-[11px] font-medium text-purple-300 hover:bg-purple-500/20 disabled:opacity-40"
            >
              Deck B →
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-3 border-t border-[#312E81]/60 pt-3">
        <div className="flex items-center gap-2.5">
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
          <span className="w-9 text-right font-mono text-xs text-slate-200">
            {masterVolume}%
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
          <span>
            <kbd className="rounded bg-[#27273B] px-1.5 py-0.5 font-mono text-slate-200">
              Space
            </kbd>{" "}
            Play/Pause
          </span>
          <span>
            <kbd className="rounded bg-[#27273B] px-1.5 py-0.5 font-mono text-slate-200">
              F
            </kbd>{" "}
            Auto Fade
          </span>
          <span>
            <kbd className="rounded bg-[#27273B] px-1.5 py-0.5 font-mono text-slate-200">
              ← / →
            </kbd>{" "}
            Seek ±10s
          </span>
        </div>
      </div>
    </section>
  );
});
