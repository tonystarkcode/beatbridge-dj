"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Disc3,
  Headphones,
  Keyboard,
  Monitor,
  Pencil,
  Power,
  Radio,
  Settings,
  Sliders,
  Video,
  Volume2,
  Wifi,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { useDjEngine } from "@/hooks/useDjEngine";
import { DeckCard } from "@/components/DeckCard";
import { CenterMixer } from "@/components/CenterMixer";
import { CrateAndSearch } from "@/components/CrateAndSearch";
import { SettingsModal } from "@/components/SettingsModal";
import { EqualizerModal } from "@/components/EqualizerModal";
import { PwaInstallButton } from "@/components/PwaManager";

interface NetworkConnectionInfo {
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

export function DjWorkspace() {
  const {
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
  } = useDjEngine();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [editingField, setEditingField] = useState<"title" | "subtitle" | null>(
    null
  );
  const [draftText, setDraftText] = useState("");
  const [isOnline, setIsOnline] = useState(true);
  const [netLabel, setNetLabel] = useState("LIVE");

  const handleUpdateSettings = useCallback(
    (patch: Partial<typeof settings>) => {
      setSettings((prev) => ({ ...prev, ...patch }));
    },
    [setSettings]
  );

  const handleLoadDeckFromCrate = useCallback(
    (deckId: "A" | "B", track: Parameters<typeof loadTrackToDeck>[1]) => {
      loadTrackToDeck(deckId, track, {
        autoPlay: deckId === activeDeck,
        preBuffer: deckId !== activeDeck && settings.preBufferEnabled,
      });
    },
    [activeDeck, loadTrackToDeck, settings.preBufferEnabled]
  );

  const handleOpenSettings = useCallback(() => setSettingsOpen(true), []);
  const handleOpenShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const handleOpenEq = useCallback(() => setEqOpen(true), []);

  useEffect(() => {
    const onQuestionKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.key === "?" || (e.shiftKey && e.key === "/")) {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      } else if (e.key.toLowerCase() === "e") {
        e.preventDefault();
        setEqOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setShortcutsOpen(false);
        setEqOpen(false);
      }
    };
    window.addEventListener("keydown", onQuestionKey);
    return () => window.removeEventListener("keydown", onQuestionKey);
  }, []);

  const isTrackFavorited = useCallback(
    (track: Parameters<typeof loadTrackToDeck>[1] | null) => {
      if (!track) return false;
      const key =
        track.source === "local" && track.localKey
          ? track.localKey
          : track.videoId;
      return favorites.some(
        (f) =>
          (f.source === "local" && f.localKey ? f.localKey : f.videoId) === key
      );
    },
    [favorites]
  );

  useEffect(() => {
    if (settings.consoleTitle) {
      document.title = `${settings.consoleTitle} — ${settings.consoleSubtitle || "Desktop Pro"}`;
    }
  }, [settings.consoleTitle, settings.consoleSubtitle]);

  const startEditing = (field: "title" | "subtitle") => {
    setDraftText(
      field === "title" ? settings.consoleTitle : settings.consoleSubtitle
    );
    setEditingField(field);
  };

  const commitEditing = () => {
    if (!editingField) return;
    const trimmed = draftText.trim();
    if (editingField === "title") {
      setSettings((prev) => ({
        ...prev,
        consoleTitle: trimmed || "BEATBRIDGE DJ PRO",
      }));
    } else {
      setSettings((prev) => ({
        ...prev,
        consoleSubtitle:
          trimmed || "Desktop Pro Edition • Dual-Deck YouTube & Offline Mixer",
      }));
    }
    setEditingField(null);
  };

  useEffect(() => {
    const updateNet = () => {
      setIsOnline(navigator.onLine);
      const nav = navigator as Navigator & {
        connection?: NetworkConnectionInfo;
      };
      if (!navigator.onLine) {
        setNetLabel("OFFLINE READY");
      } else if (nav.connection?.effectiveType) {
        const eff = nav.connection.effectiveType.toUpperCase();
        const rtt = nav.connection.rtt ? `${nav.connection.rtt}ms` : "";
        setNetLabel(rtt ? `${eff} • ${rtt}` : eff);
      } else {
        setNetLabel("ONLINE • READY");
      }
    };

    updateNet();
    window.addEventListener("online", updateNet);
    window.addEventListener("offline", updateNet);
    const nav = navigator as Navigator & {
      connection?: NetworkConnectionInfo;
    };
    nav.connection?.addEventListener?.("change", updateNet);

    return () => {
      window.removeEventListener("online", updateNet);
      window.removeEventListener("offline", updateNet);
      nav.connection?.removeEventListener?.("change", updateNet);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#090915] text-[#F8FAFC]">
      {/* Top DJ Booth Header */}
      <header className="sticky top-0 z-30 border-b border-[#2E2B6B]/80 bg-[#090915]/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 via-indigo-600 to-purple-600 shadow-lg shadow-indigo-900/40">
              <Disc3 className="h-6 w-6 text-white" />
            </div>
            <div className="min-w-0">
              {editingField === "title" ? (
                <input
                  type="text"
                  autoFocus
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={commitEditing}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitEditing();
                    } else if (e.key === "Escape") {
                      setEditingField(null);
                    }
                  }}
                  aria-label="Edit DJ console title"
                  className="w-64 max-w-full rounded-lg border border-cyan-400 bg-[#141428] px-2 py-0.5 font-display text-lg tracking-wide text-white focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startEditing("title")}
                  title="Click karke DJ Console name change karein"
                  className="group -mx-1 flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-left transition hover:bg-[#141428]"
                >
                  <h1 className="font-display text-lg leading-none tracking-wide text-white">
                    {(() => {
                      const parts = settings.consoleTitle.trim().split(/\s+/);
                      if (parts.length > 1) {
                        const last = parts.pop();
                        return (
                          <>
                            {parts.join(" ")}{" "}
                            <span className="text-emerald-400">{last}</span>
                          </>
                        );
                      }
                      return settings.consoleTitle;
                    })()}
                  </h1>
                  <Pencil className="h-3 w-3 text-slate-500 opacity-0 transition group-hover:opacity-100" />
                </button>
              )}

              {editingField === "subtitle" ? (
                <input
                  type="text"
                  autoFocus
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onFocus={(e) => e.currentTarget.select()}
                  onBlur={commitEditing}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      commitEditing();
                    } else if (e.key === "Escape") {
                      setEditingField(null);
                    }
                  }}
                  aria-label="Edit DJ console subtitle"
                  className="mt-0.5 w-80 max-w-full rounded-md border border-cyan-400 bg-[#141428] px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startEditing("subtitle")}
                  title="Click karke subtitle change karein"
                  className="group -mx-1 mt-0.5 flex cursor-pointer items-center gap-1.5 rounded-md px-1 text-left transition hover:bg-[#141428]"
                >
                  <p className="text-[11px] text-slate-400 group-hover:text-slate-200">
                    {settings.consoleSubtitle}
                  </p>
                  <Pencil className="h-2.5 w-2.5 text-slate-500 opacity-0 transition group-hover:opacity-100" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden items-center gap-1 rounded-xl border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 lg:inline-flex">
              <Monitor className="h-3.5 w-3.5 text-indigo-300" />
              PRO DJ
            </span>

            <div
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium ${
                isOnline
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-amber-500/40 bg-amber-500/15 text-amber-300"
              }`}
            >
              {isOnline ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              <span>{netLabel}</span>
            </div>

            <button
              type="button"
              onClick={() =>
                setSettings((prev) => ({
                  ...prev,
                  showVideoPreview: !prev.showVideoPreview,
                }))
              }
              title="Audio Mode fast stream ke liye best hai; Video Preview chahiye to toggle karein"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[11px] font-medium transition ${
                settings.showVideoPreview
                  ? "border-purple-500/40 bg-purple-500/15 text-purple-200 hover:bg-purple-500/25"
                  : "border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
              }`}
            >
              {settings.showVideoPreview ? (
                <>
                  <Video className="h-3.5 w-3.5 text-purple-300" />
                  Video ON
                </>
              ) : (
                <>
                  <Headphones className="h-3.5 w-3.5 text-cyan-300" />
                  Audio Mode
                </>
              )}
            </button>

            <div className="hidden items-center gap-1 rounded-xl border border-[#2E2B6B] bg-[#141428] px-2.5 py-1.5 text-[11px] text-slate-300 xl:inline-flex">
              <Zap
                className={`h-3.5 w-3.5 ${
                  settings.preBufferEnabled
                    ? "text-emerald-400"
                    : "text-slate-500"
                }`}
              />
              Pre-Buffer {settings.preBufferEnabled ? "ON" : "OFF"}
            </div>

            <div className="hidden items-center gap-1.5 rounded-xl border border-[#2E2B6B] bg-[#141428] px-2.5 py-1.5 text-[11px] text-slate-300 sm:inline-flex">
              <Radio
                className={`h-3.5 w-3.5 ${
                  ytApiReady ? "text-cyan-400" : "text-amber-400 animate-pulse"
                }`}
              />
              {ytApiReady
                ? "Engine Ready"
                : isOnline
                  ? "Loading YT..."
                  : "Offline Audio Ready"}
            </div>

            {!audioUnlocked && (
              <button
                type="button"
                onClick={unlockAudioSession}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-amber-300"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Unlock Audio
              </button>
            )}

            <PwaInstallButton />

            <button
              type="button"
              onClick={toggleMasterPower}
              aria-label="Master Power Fade On or Off"
              title="Red Master Power: Click karke Fade Out (OFF) ya Fade In (ON) karein (Key: P)"
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold shadow-lg transition ${
                powerState === "off"
                  ? "border-red-400/70 bg-red-950/90 text-red-200 hover:bg-red-800/80"
                  : powerState === "fadingOut" || powerState === "fadingIn"
                    ? "animate-pulse border-red-300 bg-red-600 text-white shadow-red-900/50"
                    : "border-red-400 bg-red-600 text-white shadow-red-900/40 hover:bg-red-500"
              }`}
            >
              <Power className="h-3.5 w-3.5" />
              <span>
                {powerState === "fadingOut"
                  ? "FADING OUT..."
                  : powerState === "fadingIn"
                    ? "FADING IN..."
                    : powerState === "off"
                      ? "POWER OFF"
                      : "POWER ON"}
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  powerState === "on"
                    ? "bg-emerald-300 shadow-[0_0_8px_#6ee7b7]"
                    : powerState === "off"
                      ? "bg-red-400/50"
                      : "bg-amber-300"
                }`}
              />
              <kbd className="rounded bg-black/25 px-1 font-mono text-[9px]">
                P
              </kbd>
            </button>

            <div className="inline-flex items-center overflow-hidden rounded-xl border border-purple-500/50 bg-purple-500/20">
              <button
                type="button"
                onClick={handleOpenEq}
                aria-label="Open 5-Band Equalizer"
                title="5-Band Equalizer kholein (Key: E)"
                className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-purple-200 transition hover:bg-purple-500/35"
              >
                <Sliders className="h-3.5 w-3.5 text-purple-300" />
                Equalizer
                <kbd className="rounded bg-black/25 px-1 font-mono text-[9px] text-purple-200">
                  E
                </kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !(decks.A.eq.enabled || decks.B.eq.enabled);
                  setDeckEq("A", { enabled: next });
                  setDeckEq("B", { enabled: next });
                  showNotice(next ? "Equalizer ON" : "Equalizer OFF (Bypass)");
                }}
                aria-label="Toggle Equalizer On or Off"
                title="Equalizer ON / OFF switch"
                className={`cursor-pointer border-l border-purple-500/40 px-2 py-1.5 font-mono text-[10px] font-bold transition ${
                  decks.A.eq.enabled || decks.B.eq.enabled
                    ? "bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35"
                    : "bg-red-500/25 text-red-200 hover:bg-red-500/35"
                }`}
              >
                {decks.A.eq.enabled || decks.B.eq.enabled ? "ON" : "OFF"}
              </button>
            </div>

            <button
              type="button"
              onClick={handleOpenShortcuts}
              aria-label="Open keyboard shortcuts"
              title="Keyboard Shortcuts Guide (Key: ?)"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#2E2B6B] bg-[#141428] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-[#212138]"
            >
              <Keyboard className="h-3.5 w-3.5 text-cyan-300" />
              Keys (?)
            </button>

            <button
              type="button"
              onClick={handleOpenSettings}
              aria-label="Open DJ settings"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#2E2B6B] bg-[#141428] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-[#212138]"
            >
              <Settings className="h-3.5 w-3.5 text-slate-300" />
              Settings
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-4 px-4 py-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <DeckCard
              deck={decks.A}
              isActive={activeDeck === "A"}
              isFavorited={isTrackFavorited(decks.A.track)}
              showVideoPreview={settings.showVideoPreview}
              registerContainer={registerPlayerContainer}
              onTogglePlay={togglePlayPause}
              onCueStart={cueToStart}
              onSeek={seekDeck}
              onSeekRelative={seekRelative}
              onDeckVolumeChange={setDeckVolume}
              onToggleMute={toggleDeckMute}
              onToggleLoop={toggleDeckLoop}
              onToggleFavorite={toggleFavorite}
              onEject={ejectDeck}
            />
          </div>

          <div className="lg:col-span-4">
            <CenterMixer
              activeDeck={activeDeck}
              crossfader={crossfader}
              masterVolume={masterVolume}
              isCrossfading={isCrossfading}
              crossfadeProgress={crossfadeProgress}
              deckAEffVol={decks.A.effectiveVolume}
              deckBEffVol={decks.B.effectiveVolume}
              canFadeToA={Boolean(decks.A.track) || queue.length > 0}
              canFadeToB={Boolean(decks.B.track) || queue.length > 0}
              nextQueuedTrack={queue[0] || null}
              settings={settings}
              onCrossfaderChange={setCrossfader}
              onMasterVolumeChange={setMasterVolume}
              onTriggerCrossfade={triggerCrossfade}
              onUpdateSettings={handleUpdateSettings}
              onOpenShortcuts={handleOpenShortcuts}
            />
          </div>

          <div className="lg:col-span-4">
            <DeckCard
              deck={decks.B}
              isActive={activeDeck === "B"}
              isFavorited={isTrackFavorited(decks.B.track)}
              showVideoPreview={settings.showVideoPreview}
              registerContainer={registerPlayerContainer}
              onTogglePlay={togglePlayPause}
              onCueStart={cueToStart}
              onSeek={seekDeck}
              onSeekRelative={seekRelative}
              onDeckVolumeChange={setDeckVolume}
              onToggleMute={toggleDeckMute}
              onToggleLoop={toggleDeckLoop}
              onToggleFavorite={toggleFavorite}
              onEject={ejectDeck}
            />
          </div>
        </div>

        <CrateAndSearch
          youtubeApiKey={settings.youtubeApiKey}
          queue={queue}
          favorites={favorites}
          localTracks={localTracks}
          localImportProgress={localImportProgress}
          onLoadDeck={handleLoadDeckFromCrate}
          onEnqueue={enqueueTrack}
          onEnqueueBatch={enqueueBatch}
          onImportLocalFiles={importLocalFiles}
          onRemoveLocalTrack={removeLocalTrack}
          onClearLocalTracks={clearAllLocalTracks}
          onRemoveQueue={removeFromQueue}
          onMoveQueue={moveQueueItem}
          onMoveQueueToTop={moveQueueToTop}
          onShuffleQueue={shuffleQueue}
          onClearQueue={clearQueue}
          onReplaceQueue={setQueue}
          onToggleFavorite={toggleFavorite}
          onClearFavorites={clearFavorites}
          onOpenSettings={handleOpenSettings}
          onNotice={showNotice}
        />
      </main>

      {statusNotice && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-cyan-400/50 bg-[#141428] px-4 py-2.5 text-xs font-medium text-cyan-100 shadow-xl shadow-black/60"
        >
          {statusNotice}
        </div>
      )}

      <EqualizerModal
        open={eqOpen}
        decks={decks}
        onClose={() => setEqOpen(false)}
        onEqChange={setDeckEq}
        onEqPreset={applyEqPreset}
        onEqReset={resetDeckEq}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(patch) => {
          setSettings((prev) => ({ ...prev, ...patch }));
          showNotice("DJ Settings saved!");
        }}
      />

      {shortcutsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onClick={() => setShortcutsOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard Shortcuts Guide"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[#2E2B6B] bg-[#141428] p-5 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[#2E2B6B]/70 pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-5 w-5 text-cyan-400" />
                <h2 className="font-display text-sm tracking-wide text-white">
                  DJ KEYBOARD SHORTCUTS
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShortcutsOpen(false)}
                aria-label="Close shortcuts guide"
                className="cursor-pointer rounded-lg p-1 text-slate-400 hover:bg-[#212138] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {[
                { key: "Space", desc: "Play / Pause Active Deck" },
                { key: "Q", desc: "Play / Pause Deck A" },
                { key: "W", desc: "Play / Pause Deck B" },
                { key: "← / →", desc: "Seek -10s / +10s" },
                { key: "F", desc: "Auto Fade to Other Deck" },
                { key: "A", desc: "CUT A (Full Deck A)" },
                { key: "S", desc: "50 / 50 Center Mix" },
                { key: "B", desc: "CUT B (Full Deck B)" },
                { key: "C", desc: "Cue Back to Start" },
                { key: "M", desc: "Mute / Unmute Active Deck" },
                { key: "L", desc: "8s Loop On / Off" },
                { key: "V", desc: "Save / Remove Favorite ♥" },
                { key: "E", desc: "Open / Close Equalizer" },
                { key: "P", desc: "Red Power Fade ON / OFF" },
                { key: "↑ / ↓", desc: "Master Volume +5% / -5%" },
                { key: "?", desc: "Open / Close Shortcuts" },
              ].map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-xl border border-[#2E2B6B]/70 bg-[#0B0B1A] px-3 py-2 text-xs"
                >
                  <span className="text-slate-300">{item.desc}</span>
                  <kbd className="rounded-md border border-[#2E2B6B] bg-[#212138] px-2 py-0.5 font-mono text-[11px] font-bold text-cyan-300">
                    {item.key}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
