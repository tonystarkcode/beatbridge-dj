"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Disc3,
  Headphones,
  Pencil,
  Radio,
  Settings,
  Video,
  Volume2,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useDjEngine } from "@/hooks/useDjEngine";
import { DeckCard } from "@/components/DeckCard";
import { CenterMixer } from "@/components/CenterMixer";
import { CrateAndSearch } from "@/components/CrateAndSearch";
import { SettingsModal } from "@/components/SettingsModal";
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
  } = useDjEngine();

  const [settingsOpen, setSettingsOpen] = useState(false);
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

  useEffect(() => {
    if (settings.consoleTitle) {
      document.title = `${settings.consoleTitle} — ${settings.consoleSubtitle || "Dual-Deck Console"}`;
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
        consoleTitle: trimmed || "BEATBRIDGE DJ",
      }));
    } else {
      setSettings((prev) => ({
        ...prev,
        consoleSubtitle:
          trimmed ||
          "Dual-Deck YouTube & Offline Console • Zero-Gap Pre-Buffer",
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
    <div className="min-h-screen bg-[#0F0F23] text-[#F8FAFC]">
      {/* Top DJ Booth Header */}
      <header className="sticky top-0 z-30 border-b border-[#312E81]/80 bg-[#0F0F23]/95">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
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
                  className="w-60 max-w-full rounded-lg border border-cyan-400 bg-[#1B1B30] px-2 py-0.5 font-display text-lg tracking-wide text-white focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startEditing("title")}
                  title="Click karke DJ Console name change karein"
                  className="group -mx-1 flex cursor-pointer items-center gap-1.5 rounded-md px-1 py-0.5 text-left transition hover:bg-[#1B1B30]"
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
                  className="mt-0.5 w-80 max-w-full rounded-md border border-cyan-400 bg-[#1B1B30] px-2 py-0.5 text-[11px] text-slate-200 focus:outline-none"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => startEditing("subtitle")}
                  title="Click karke subtitle change karein"
                  className="group -mx-1 mt-0.5 flex cursor-pointer items-center gap-1.5 rounded-md px-1 text-left transition hover:bg-[#1B1B30]"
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

            <div className="hidden items-center gap-1 rounded-xl border border-[#312E81] bg-[#1B1B30] px-2.5 py-1.5 text-[11px] text-slate-300 md:inline-flex">
              <Zap
                className={`h-3.5 w-3.5 ${
                  settings.preBufferEnabled
                    ? "text-emerald-400"
                    : "text-slate-500"
                }`}
              />
              Pre-Buffer {settings.preBufferEnabled ? "ON" : "OFF"}
            </div>

            <div className="hidden items-center gap-1.5 rounded-xl border border-[#312E81] bg-[#1B1B30] px-2.5 py-1.5 text-[11px] text-slate-300 sm:inline-flex">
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
              onClick={() => setSettingsOpen(true)}
              aria-label="Open DJ settings"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#312E81] bg-[#1B1B30] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-[#27273B] focus:outline-none focus:ring-2 focus:ring-white"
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
              showVideoPreview={settings.showVideoPreview}
              registerContainer={registerPlayerContainer}
              onTogglePlay={togglePlayPause}
              onCueStart={cueToStart}
              onSeek={seekDeck}
              onSeekRelative={seekRelative}
              onDeckVolumeChange={setDeckVolume}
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
              settings={settings}
              onCrossfaderChange={setCrossfader}
              onMasterVolumeChange={setMasterVolume}
              onTriggerCrossfade={triggerCrossfade}
              onUpdateSettings={handleUpdateSettings}
            />
          </div>

          <div className="lg:col-span-4">
            <DeckCard
              deck={decks.B}
              isActive={activeDeck === "B"}
              showVideoPreview={settings.showVideoPreview}
              registerContainer={registerPlayerContainer}
              onTogglePlay={togglePlayPause}
              onCueStart={cueToStart}
              onSeek={seekDeck}
              onSeekRelative={seekRelative}
              onDeckVolumeChange={setDeckVolume}
              onEject={ejectDeck}
            />
          </div>
        </div>

        <CrateAndSearch
          youtubeApiKey={settings.youtubeApiKey}
          queue={queue}
          mostPlayed={mostPlayed}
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
          onClearQueue={clearQueue}
          onReplaceQueue={setQueue}
          onClearMostPlayed={clearMostPlayed}
          onOpenSettings={handleOpenSettings}
          onNotice={showNotice}
        />
      </main>

      {statusNotice && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-cyan-400/50 bg-[#1B1B30] px-4 py-2.5 text-xs font-medium text-cyan-100 shadow-xl shadow-black/50"
        >
          {statusNotice}
        </div>
      )}

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={(patch) => {
          setSettings((prev) => ({ ...prev, ...patch }));
          showNotice("DJ Settings saved!");
        }}
      />
    </div>
  );
}
