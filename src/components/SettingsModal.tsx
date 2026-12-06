"use client";

import React, { useState } from "react";
import { KeyRound, ShieldCheck, SlidersHorizontal, X } from "lucide-react";
import { DjSettings } from "@/types/dj";

interface SettingsModalProps {
  open: boolean;
  settings: DjSettings;
  onClose: () => void;
  onSave: (patch: Partial<DjSettings>) => void;
}

export function SettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: SettingsModalProps) {
  if (!open) return null;

  return (
    <SettingsModalForm
      settings={settings}
      onClose={onClose}
      onSave={onSave}
    />
  );
}

function SettingsModalForm({
  settings,
  onClose,
  onSave,
}: Omit<SettingsModalProps, "open">) {
  const [apiKey, setApiKey] = useState(settings.youtubeApiKey);
  const [leadSec, setLeadSec] = useState(settings.autoMixLeadSec);
  const [preBuffer, setPreBuffer] = useState(settings.preBufferEnabled);
  const [showVideo, setShowVideo] = useState(settings.showVideoPreview);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      youtubeApiKey: apiKey.trim(),
      autoMixLeadSec: Math.max(4, Math.min(25, leadSec)),
      preBufferEnabled: preBuffer,
      showVideoPreview: showVideo,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="DJ Console Settings"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#312E81] bg-[#1B1B30] p-5 text-slate-100 shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-[#312E81]/60 pb-3">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-emerald-400" />
            <h2 className="font-display text-base tracking-wide">
              BeatBridge DJ Settings
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="cursor-pointer rounded-lg p-1.5 text-slate-400 hover:bg-[#27273B] hover:text-white focus:outline-none focus:ring-2 focus:ring-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="yt-api-key"
              className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-200"
            >
              <KeyRound className="h-3.5 w-3.5 text-cyan-400" />
              YouTube Data API v3 Key (GitHub Pages Search ke liye)
            </label>
            <input
              id="yt-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="AIzaSy... (sirf aapke browser me save hota hai)"
              className="w-full rounded-xl border border-[#312E81] bg-[#0F0F23] px-3 py-2.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/40"
            />
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-400">
              API key sirf aapke browser ke localStorage me save hoti hai (GitHub
              par expose nahi hoti). Direct links, suggestions aur Offline
              Desktop gaane bina key ke bhi chalte hain.
            </p>
            <details className="mt-2 rounded-xl border border-[#312E81]/70 bg-[#0F0F23]/60 px-3 py-2 text-[11px] text-slate-300">
              <summary className="cursor-pointer font-semibold text-cyan-300">
                Free YouTube API Key kaise banaye? (3 simple steps)
              </summary>
              <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-slate-400">
                <li>
                  <a
                    href="https://console.cloud.google.com/apis/library/youtube.googleapis.com"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-300 underline hover:text-cyan-200"
                  >
                    Google Cloud Console
                  </a>{" "}
                  kholein (Gmail se login) → New Project banayein →{" "}
                  <strong className="text-slate-200">Enable</strong> dabayein.
                </li>
                <li>
                  Left menu me{" "}
                  <strong className="text-slate-200">
                    Credentials → Create Credentials → API Key
                  </strong>{" "}
                  click karein.
                </li>
                <li>
                  Mili hui <code className="text-emerald-300">AIza...</code> key
                  copy karke upar paste karein aur{" "}
                  <strong className="text-slate-200">Save Settings</strong>{" "}
                  dabayein (10,000 searches/day bilkul free!).
                </li>
              </ol>
            </details>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#312E81]/70 bg-[#0F0F23]/70 p-3">
              <input
                type="checkbox"
                checked={preBuffer}
                onChange={(e) => setPreBuffer(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-500"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Pre-Buffer Standby Deck
                </span>
                <span className="text-[11px] text-slate-400">
                  Agla gaana silent pre-load rakhta hai taaki 0ms drop mile
                </span>
              </div>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#312E81]/70 bg-[#0F0F23]/70 p-3">
              <input
                type="checkbox"
                checked={showVideo}
                onChange={(e) => setShowVideo(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-cyan-500"
              />
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  Live Video Preview
                </span>
                <span className="text-[11px] text-slate-400">
                  Default OFF (Audio Mode) — low bandwidth par fast audio
                  playback ke liye
                </span>
              </div>
            </label>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-200">
                Auto-Mix Trigger Lead Time
              </span>
              <span className="font-mono text-emerald-300">
                {leadSec}s before song ends
              </span>
            </div>
            <input
              type="range"
              min={4}
              max={20}
              value={leadSec}
              onChange={(e) => setLeadSec(Number(e.target.value))}
              className="h-2 w-full cursor-pointer accent-emerald-500"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Pro Tip: Offline desktop songs aur folders bina internet ke bhi
              PWA me chalte hain!
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-xl border border-[#312E81] bg-[#27273B] px-4 py-2 text-xs font-medium text-slate-200 hover:bg-[#312E81]/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="cursor-pointer rounded-xl bg-[#22C55E] px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
