"use client";

import React, { useEffect } from "react";
import { AlertCircle, HardDrive, Power, Sliders, X } from "lucide-react";
import {
  DeckId,
  DeckState,
  DeckEq,
  EQ_PRESETS,
  EqPresetName,
} from "@/types/dj";

interface EqualizerModalProps {
  open: boolean;
  decks: { A: DeckState; B: DeckState };
  onClose: () => void;
  onEqChange: (deckId: DeckId, patch: Partial<DeckEq>) => void;
  onEqPreset: (deckId: DeckId, preset: Exclude<EqPresetName, "Custom">) => void;
  onEqReset: (deckId: DeckId) => void;
}

const PRESET_NAMES = Object.keys(EQ_PRESETS) as Array<
  Exclude<EqPresetName, "Custom">
>;
const EQ_BANDS = [
  { key: "sub60", label: "60Hz", group: "low" },
  { key: "bass250", label: "250Hz", group: "low" },
  { key: "mid1k", label: "1kHz", group: "mid" },
  { key: "high4k", label: "4kHz", group: "high" },
  { key: "air12k", label: "12kHz", group: "high" },
] as const;

export function EqualizerModal({
  open,
  decks,
  onClose,
  onEqChange,
  onEqPreset,
  onEqReset,
}: EqualizerModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const hasYoutubeLoaded =
    (decks.A.track && decks.A.track.source !== "local") ||
    (decks.B.track && decks.B.track.source !== "local");
  const anyEqOn = decks.A.eq.enabled || decks.B.eq.enabled;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Pro 5-Band Equalizer Console"
        onClick={(e) => e.stopPropagation()}
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#2E2B6B] bg-[#141428] p-5 shadow-2xl"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2B6B]/70 pb-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-purple-400" />
            <div>
              <h2 className="font-display text-sm tracking-wide text-white">
                PRO 5-BAND EQUALIZER
              </h2>
              <p className="text-[11px] text-slate-400">
                Deck A &amp; Deck B Frequency Filters, Presets &amp; Kill Switches (Shortcut: E)
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const target = !anyEqOn;
                onEqChange("A", { enabled: target });
                onEqChange("B", { enabled: target });
              }}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                anyEqOn
                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30"
                  : "border-red-400/60 bg-red-500/20 text-red-200 hover:bg-red-500/30"
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              {anyEqOn ? "EQ ON (All)" : "EQ OFF (Bypass)"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Equalizer"
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-[#212138] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {hasYoutubeLoaded && (
          <div className="mb-4 flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong>Note:</strong> Offline / Desktop audio files (MP3, WAV, M4A, FLAC, OGG) par 5-Band EQ real-time kaam karta hai. Chrome/Edge browser security YouTube iframe audio par Web Audio frequency filters lagane ki permission nahi deta.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {(["A", "B"] as DeckId[]).map((deckId) => {
            const deck = decks[deckId];
            const isA = deckId === "A";
            const isLocal = deck.track?.source === "local";

            return (
              <div
                key={deckId}
                className={`space-y-3 rounded-2xl border bg-[#0B0B1A] p-4 ${
                  isA ? "border-cyan-500/40" : "border-purple-500/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-display text-xs tracking-wider ${
                        isA
                          ? "bg-cyan-500/20 text-cyan-300"
                          : "bg-purple-500/20 text-purple-300"
                      }`}
                    >
                      DECK {deckId}
                    </span>
                    <p className="mt-1 truncate text-xs text-slate-300">
                      {deck.track ? deck.track.title : "Koi track load nahi hai"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onEqChange(deckId, { enabled: !deck.eq.enabled })
                      }
                      title={`Turn Deck ${deckId} Equalizer ${deck.eq.enabled ? "OFF (Bypass)" : "ON"}`}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                        deck.eq.enabled
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                          : "border-red-400/60 bg-red-500/20 text-red-200"
                      }`}
                    >
                      <Power className="h-2.5 w-2.5" />
                      {deck.eq.enabled ? "EQ ON" : "EQ OFF"}
                    </button>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                        isLocal
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-slate-700 bg-[#141428] text-slate-400"
                      }`}
                    >
                      <HardDrive className="h-3 w-3" />
                      {isLocal ? "DSP Active" : deck.track ? "YouTube Mode" : "Idle"}
                    </span>
                  </div>
                </div>

                {/* Presets */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {PRESET_NAMES.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      disabled={!isLocal || !deck.eq.enabled}
                      onClick={() => onEqPreset(deckId, preset)}
                      className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                        deck.eq.preset === preset
                          ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                          : "border-[#2E2B6B] bg-[#141428] text-slate-300 hover:bg-[#212138]"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!isLocal || !deck.eq.enabled}
                    onClick={() => onEqReset(deckId)}
                    className="ml-auto cursor-pointer rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-[#141428] hover:text-white disabled:opacity-35"
                  >
                    Reset
                  </button>
                </div>

                {/* 5-Band EQ Faders + Visual Meters */}
                <div className="grid grid-cols-5 gap-2">
                  {EQ_BANDS.map((band) => {
                    const val = deck.eq[band.key];
                    const eqActive = deck.eq.enabled;
                    const isKilled =
                      eqActive &&
                      ((band.group === "low" && deck.eq.killLow) ||
                        (band.group === "mid" && deck.eq.killMid) ||
                        (band.group === "high" && deck.eq.killHigh));
                    const effectiveDb = !eqActive ? 0 : isKilled ? -12 : val;
                    const barHeightPct = Math.round(((effectiveDb + 12) / 24) * 100);

                    return (
                      <div
                        key={band.key}
                        className="flex flex-col items-center rounded-xl border border-[#2E2B6B]/70 bg-[#141428] px-1.5 py-2"
                      >
                        <span className="font-mono text-[10px] font-semibold text-slate-200">
                          {isKilled ? "KILL" : val > 0 ? `+${val}` : val}
                        </span>

                        <div className="relative my-2 flex h-16 w-full items-center justify-center">
                          <div className="h-full w-2 overflow-hidden rounded-full bg-[#242442]">
                            <div
                              className={`w-full origin-bottom rounded-full transition-transform ${
                                isKilled
                                  ? "bg-red-500"
                                  : isA
                                    ? "bg-cyan-400"
                                    : "bg-purple-400"
                              }`}
                              style={{
                                height: "100%",
                                transform: `translateY(${100 - barHeightPct}%)`,
                              }}
                            />
                          </div>
                        </div>

                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          disabled={!isLocal || !deck.eq.enabled}
                          value={val}
                          aria-label={`Deck ${deckId} ${band.label} EQ`}
                          onChange={(e) =>
                            onEqChange(deckId, {
                              [band.key]: Number(e.target.value),
                            })
                          }
                          className="h-1.5 w-full cursor-pointer accent-purple-400 disabled:opacity-35"
                        />
                        <span className="mt-1.5 font-mono text-[10px] text-slate-400">
                          {band.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Kill Switches */}
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: "killLow", label: "KILL LOW" },
                      { key: "killMid", label: "KILL MID" },
                      { key: "killHigh", label: "KILL HIGH" },
                    ] as const
                  ).map((kill) => {
                    const active = deck.eq[kill.key];
                    return (
                      <button
                        key={kill.key}
                        type="button"
                        disabled={!isLocal || !deck.eq.enabled}
                        onClick={() =>
                          onEqChange(deckId, { [kill.key]: !active })
                        }
                        className={`cursor-pointer rounded-xl border py-1.5 font-mono text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-35 ${
                          active
                            ? "border-red-500 bg-red-500/25 text-red-200"
                            : "border-[#2E2B6B] bg-[#141428] text-slate-300 hover:text-white"
                        }`}
                      >
                        {kill.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
