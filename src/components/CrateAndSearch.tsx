"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  BadgeCheck,
  BookmarkPlus,
  ClipboardPaste,
  Clock,
  Eye,
  FileAudio,
  FolderHeart,
  FolderOpen,
  HardDrive,
  Heart,
  Link2,
  ListMusic,
  ListPlus,
  Loader2,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DeckId,
  FavoriteTrack,
  SavedSet,
  Track,
} from "@/types/dj";
import {
  createTrackInstance,
  extractMultipleVideoIds,
  extractYouTubePlaylistId,
  extractYouTubeVideoId,
  formatTime,
} from "@/lib/youtube";
import {
  fetchOembedClient,
  fetchYouTubePlaylistClient,
  fetchYouTubeSuggestionsClient,
  SearchPageCursor,
  searchYouTubePageClient,
} from "@/lib/youtubeClient";

interface CrateAndSearchProps {
  youtubeApiKey: string;
  queue: Track[];
  favorites: FavoriteTrack[];
  localTracks: Track[];
  localImportProgress: string | null;
  onLoadDeck: (deckId: DeckId, track: Track) => void;
  onEnqueue: (track: Track) => void;
  onEnqueueBatch: (tracks: Track[], mode?: "append" | "replace") => void;
  onImportLocalFiles: (files: FileList | File[]) => Promise<void>;
  onRemoveLocalTrack: (localKey: string) => void;
  onClearLocalTracks: () => void;
  onRemoveQueue: (trackId: string) => void;
  onMoveQueue: (index: number, direction: -1 | 1) => void;
  onMoveQueueToTop: (index: number) => void;
  onShuffleQueue: () => void;
  onClearQueue: () => void;
  onReplaceQueue: (tracks: Track[]) => void;
  onToggleFavorite: (track: Track) => void;
  onClearFavorites: () => void;
  onOpenSettings: () => void;
  onNotice: (msg: string) => void;
}

type CrateTab =
  | "favorites"
  | "offline"
  | "search"
  | "import"
  | "recent"
  | "sets";

async function resolveVideoIdsClient(videoIds: string[]): Promise<Track[]> {
  const results: Track[] = new Array(videoIds.length);
  const CONCURRENCY = 5;
  let cursor = 0;

  async function worker() {
    while (cursor < videoIds.length) {
      const idx = cursor++;
      const videoId = videoIds[idx];
      const meta = await fetchOembedClient(videoId);
      results[idx] = createTrackInstance(meta);
    }
  }

  const workers = Array.from(
    { length: Math.min(CONCURRENCY, videoIds.length) },
    () => worker()
  );
  await Promise.all(workers);
  return results;
}

export const CrateAndSearch = memo(function CrateAndSearch({
  youtubeApiKey,
  queue,
  favorites,
  localTracks,
  localImportProgress,
  onLoadDeck,
  onEnqueue,
  onEnqueueBatch,
  onImportLocalFiles,
  onRemoveLocalTrack,
  onClearLocalTracks,
  onRemoveQueue,
  onMoveQueue,
  onMoveQueueToTop,
  onShuffleQueue,
  onClearQueue,
  onReplaceQueue,
  onToggleFavorite,
  onClearFavorites,
  onOpenSettings,
  onNotice,
}: CrateAndSearchProps) {
  const [query, setQuery] = useState("");
  const [offlineFilter, setOfflineFilter] = useState("");
  const [tab, setTab] = useState<CrateTab>("favorites");
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searchCursor, setSearchCursor] = useState<SearchPageCursor | null>(null);
  const [activeSearchTerm, setActiveSearchTerm] = useState<string>("");
  const [resultsTitle, setResultsTitle] = useState<string | null>(null);
  const [detectedPlaylistUrl, setDetectedPlaylistUrl] = useState<string | null>(
    null
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [recentTracks, setRecentTracks] = useState<Track[]>([]);
  const [savedSets, setSavedSets] = useState<SavedSet[]>([]);
  const [newSetName, setNewSetName] = useState("");
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);

  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const skipNextSuggestRef = useRef(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const [playlistInput, setPlaylistInput] = useState("");
  const [bulkLinksInput, setBulkLinksInput] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setTimeout(() => {
      try {
        const r = localStorage.getItem("beatbridge_recent_v1");
        if (r) setRecentTracks(JSON.parse(r));
        const s = localStorage.getItem("beatbridge_sets_v1");
        if (s) setSavedSets(JSON.parse(s));
      } catch {
        // Ignore
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    if (skipNextSuggestRef.current) {
      skipNextSuggestRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (
      trimmed.length < 2 ||
      extractYouTubeVideoId(trimmed) ||
      extractYouTubePlaylistId(trimmed) ||
      /^https?:\/\//i.test(trimmed)
    ) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const list = await fetchYouTubeSuggestionsClient(trimmed);
      if (cancelled) return;
      setSuggestions(list);
      setSuggestionsOpen(list.length > 0);
      setHighlightedIdx(-1);
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  const rememberTracks = (tracks: Track[]) => {
    if (tracks.length === 0) return;
    setRecentTracks((prev) => {
      const incomingIds = new Set(tracks.map((t) => t.videoId));
      const filtered = prev.filter((t) => !incomingIds.has(t.videoId));
      const updated = [...tracks, ...filtered].slice(0, 40);
      try {
        localStorage.setItem("beatbridge_recent_v1", JSON.stringify(updated));
      } catch {
        // Ignore
      }
      return updated;
    });
  };

  const handleLoadDeck = (deckId: DeckId, track: Track) => {
    const fresh = createTrackInstance({
      source: track.source || "youtube",
      videoId: track.videoId,
      localKey: track.localKey,
      localUrl: track.localUrl,
      fileSize: track.fileSize,
      title: track.title,
      channel: track.channel,
      thumbnail: track.thumbnail,
      durationSec: track.durationSec,
      viewCountText: track.viewCountText,
      publishedTimeText: track.publishedTimeText,
      isVerified: track.isVerified,
      startOffsetSec: track.startOffsetSec,
    });
    rememberTracks([fresh]);
    onLoadDeck(deckId, fresh);
  };

  const handleEnqueue = (track: Track) => {
    const fresh = createTrackInstance({
      source: track.source || "youtube",
      videoId: track.videoId,
      localKey: track.localKey,
      localUrl: track.localUrl,
      fileSize: track.fileSize,
      title: track.title,
      channel: track.channel,
      thumbnail: track.thumbnail,
      durationSec: track.durationSec,
      viewCountText: track.viewCountText,
      publishedTimeText: track.publishedTimeText,
      isVerified: track.isVerified,
      startOffsetSec: track.startOffsetSec,
    });
    rememberTracks([fresh]);
    onEnqueue(fresh);
  };

  const loadPlaylistByUrl = useCallback(
    async (rawUrl: string) => {
      const listId = extractYouTubePlaylistId(rawUrl);
      if (!listId) {
        const msg = "Valid YouTube Playlist URL ya Playlist ID daalein.";
        setSearchError(msg);
        setImportError(msg);
        return null;
      }

      setIsLoading(true);
      setIsImporting(true);
      setSearchError(null);
      setImportError(null);
      setDetectedPlaylistUrl(null);

      try {
        const res = await fetchYouTubePlaylistClient(listId, youtubeApiKey);
        const tracks: Track[] = res.items.map((item) =>
          createTrackInstance(item)
        );
        setSearchResults(tracks);
        setResultsTitle(`Playlist: ${res.title} (${tracks.length} songs)`);
        setTab("search");
        onNotice(`Loaded playlist "${res.title}" (${tracks.length} songs)`);
        return tracks;
      } catch (err) {
        const msg =
          err instanceof Error && err.message === "NEEDS_API_KEY"
            ? "NEEDS_API_KEY"
            : err instanceof Error
              ? err.message
              : "Playlist load nahi ho payi";
        setSearchError(msg);
        setImportError(
          msg === "NEEDS_API_KEY"
            ? "Playlist fetch karne ke liye Settings me free YouTube API v3 key add karein."
            : msg
        );
        return null;
      } finally {
        setIsLoading(false);
        setIsImporting(false);
      }
    },
    [onNotice, youtubeApiKey]
  );

  const executeSearchOrPaste = useCallback(
    async (rawInput: string) => {
      const trimmed = rawInput.trim();
      if (!trimmed) return;

      setSuggestionsOpen(false);
      setHighlightedIdx(-1);
      setSearchError(null);
      setResultsTitle(null);
      setDetectedPlaylistUrl(null);
      setSearchCursor(null);
      setActiveSearchTerm("");
      setTab("search");

      const directVideoId = extractYouTubeVideoId(trimmed);
      const directPlaylistId = extractYouTubePlaylistId(trimmed);

      if (directPlaylistId && !directVideoId) {
        await loadPlaylistByUrl(trimmed);
        return;
      }

      if (directVideoId) {
        setIsLoading(true);
        try {
          const meta = await fetchOembedClient(directVideoId);
          const resolved = createTrackInstance(meta);
          setSearchResults((prev) => [
            resolved,
            ...prev.filter((t) => t.videoId !== resolved.videoId),
          ]);
          rememberTracks([resolved]);
          if (directPlaylistId) {
            setDetectedPlaylistUrl(trimmed);
          }
          onNotice(`Loaded link: ${resolved.title}`);
        } finally {
          setIsLoading(false);
        }
        return;
      }

      const multiIds = extractMultipleVideoIds(trimmed);
      if (multiIds.length > 1) {
        setIsLoading(true);
        try {
          const tracks = await resolveVideoIdsClient(multiIds);
          setSearchResults(tracks);
          setResultsTitle(`Pasted Links (${tracks.length} songs)`);
          rememberTracks(tracks);
          onNotice(`${tracks.length} pasted links loaded!`);
        } finally {
          setIsLoading(false);
        }
        return;
      }

      const cacheKey = `beatbridge_scache_desk_v2_${trimmed.toLowerCase()}`;
      try {
        const cachedRaw = localStorage.getItem(cacheKey);
        if (cachedRaw) {
          const parsed = JSON.parse(cachedRaw) as {
            items: Track[];
            cursor?: SearchPageCursor | null;
            cachedAt: number;
          };
          if (
            Array.isArray(parsed.items) &&
            parsed.items.length > 0 &&
            Date.now() - parsed.cachedAt < 1000 * 60 * 60 * 6
          ) {
            setSearchResults(parsed.items);
            setActiveSearchTerm(trimmed);
            setSearchCursor(parsed.cursor || null);
            setResultsTitle(`Search: "${trimmed}" (${parsed.items.length})`);
            return;
          }
        }
      } catch {
        // Ignore cache miss
      }

      setIsLoading(true);
      try {
        const page = await searchYouTubePageClient(trimmed, youtubeApiKey);
        const tracks = page.items.map((item) => createTrackInstance(item));
        const nextCursor: SearchPageCursor | null = page.nextToken
          ? {
              token: page.nextToken,
              apiKey: page.apiKey,
              clientVersion: page.clientVersion,
              mode: page.mode,
            }
          : null;

        setSearchResults(tracks);
        setActiveSearchTerm(trimmed);
        setSearchCursor(nextCursor);
        setResultsTitle(`Search: "${trimmed}" (${tracks.length})`);

        if (tracks.length === 0) {
          setSearchError(
            `Koi result nahi mila "${trimmed}" ke liye. Koi dusra keyword ya seedha YouTube URL try karein.`
          );
        } else {
          try {
            localStorage.setItem(
              cacheKey,
              JSON.stringify({
                items: tracks,
                cursor: nextCursor,
                cachedAt: Date.now(),
              })
            );
          } catch {
            // Ignore quota errors
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message === "NEEDS_API_KEY") {
          setSearchError("NEEDS_API_KEY");
        } else {
          setSearchError(
            err instanceof Error ? err.message : "YouTube search failed"
          );
        }
      } finally {
        setIsLoading(false);
      }
    },
    [loadPlaylistByUrl, onNotice, youtubeApiKey]
  );

  const loadMoreSearchResults = useCallback(async () => {
    if (!searchCursor?.token || !activeSearchTerm || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await searchYouTubePageClient(
        activeSearchTerm,
        youtubeApiKey,
        searchCursor
      );
      const nextCursor: SearchPageCursor | null = page.nextToken
        ? {
            token: page.nextToken,
            apiKey: page.apiKey ?? searchCursor.apiKey,
            clientVersion: page.clientVersion ?? searchCursor.clientVersion,
            mode: page.mode,
          }
        : null;
      setSearchCursor(nextCursor);

      if (page.items.length > 0) {
        const existingIds = new Set(searchResults.map((t) => t.videoId));
        const fresh = page.items
          .filter((item) => !existingIds.has(item.videoId))
          .map((item) => createTrackInstance(item));
        const merged = [...searchResults, ...fresh];
        setSearchResults(merged);
        setResultsTitle(`Search: "${activeSearchTerm}" (${merged.length})`);
      }
    } catch {
      onNotice("Aur results load karne me network issue aaya.");
    } finally {
      setIsLoadingMore(false);
    }
  }, [activeSearchTerm, isLoadingMore, onNotice, searchCursor, searchResults, youtubeApiKey]);

  const handleSearchOrPaste = async (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestionsOpen && highlightedIdx >= 0 && suggestions[highlightedIdx]) {
      const picked = suggestions[highlightedIdx];
      skipNextSuggestRef.current = true;
      setQuery(picked);
      await executeSearchOrPaste(picked);
      return;
    }
    await executeSearchOrPaste(query);
  };

  const handleSelectSuggestion = async (suggestion: string) => {
    skipNextSuggestRef.current = true;
    setQuery(suggestion);
    await executeSearchOrPaste(suggestion);
  };

  const handleSearchInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (!suggestionsOpen || suggestions.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        prev < suggestions.length - 1 ? prev + 1 : 0
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightedIdx((prev) =>
        prev > 0 ? prev - 1 : suggestions.length - 1
      );
    } else if (e.key === "Escape") {
      setSuggestionsOpen(false);
      setHighlightedIdx(-1);
    }
  };

  const handleImportPlaylist = async (
    e: React.FormEvent,
    autoQueueMode?: "append" | "replace"
  ) => {
    e.preventDefault();
    const trimmed = playlistInput.trim();
    if (!trimmed) {
      setImportError("Pehle YouTube Playlist URL ya Playlist ID paste karein.");
      return;
    }
    const tracks = await loadPlaylistByUrl(trimmed);
    if (tracks && tracks.length > 0 && autoQueueMode) {
      const fresh = tracks.map((t) =>
        createTrackInstance({
          source: "youtube",
          videoId: t.videoId,
          title: t.title,
          channel: t.channel,
          thumbnail: t.thumbnail,
          durationSec: t.durationSec,
        })
      );
      rememberTracks(fresh.slice(0, 15));
      onEnqueueBatch(fresh, autoQueueMode);
    }
  };

  const handleImportBulkLinks = async (mode: "queue" | "results") => {
    setImportError(null);
    const trimmed = bulkLinksInput.trim();
    if (!trimmed) {
      setImportError(
        "Neeche kam se kam ek YouTube link ya Video ID paste karein."
      );
      return;
    }

    const maybePlaylist = extractYouTubePlaylistId(trimmed);
    if (maybePlaylist && !extractYouTubeVideoId(trimmed)) {
      const tracks = await loadPlaylistByUrl(trimmed);
      if (tracks && tracks.length > 0 && mode === "queue") {
        onEnqueueBatch(tracks, "append");
      }
      return;
    }

    const ids = extractMultipleVideoIds(trimmed);
    if (ids.length === 0) {
      setImportError(
        "Koi valid YouTube URL ya 11-character Video ID nahi mila."
      );
      return;
    }

    setIsImporting(true);
    try {
      const tracks = await resolveVideoIdsClient(ids);
      rememberTracks(tracks);
      if (mode === "queue") {
        onEnqueueBatch(tracks, "append");
        setBulkLinksInput("");
      } else {
        setSearchResults(tracks);
        setResultsTitle(`Pasted Links (${tracks.length} songs)`);
        setTab("search");
        onNotice(`${tracks.length} songs Results me load ho gaye!`);
      }
    } finally {
      setIsImporting(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setBulkLinksInput((prev) => (prev ? `${prev}\n${text}` : text));
        onNotice("Clipboard se links paste ho gaye!");
      }
    } catch {
      onNotice(
        "Browser ne clipboard permission nahi di — Ctrl+V se paste karein."
      );
    }
  };

  const handleAddAllToQueue = (list: Track[]) => {
    if (list.length === 0) return;
    const fresh = list.map((t) =>
      createTrackInstance({
        source: t.source || "youtube",
        videoId: t.videoId,
        localKey: t.localKey,
        localUrl: t.localUrl,
        fileSize: t.fileSize,
        title: t.title,
        channel: t.channel,
        thumbnail: t.thumbnail,
        durationSec: t.durationSec,
        startOffsetSec: t.startOffsetSec,
      })
    );
    rememberTracks(fresh.slice(0, 15));
    onEnqueueBatch(fresh, "append");
  };

  const handleLocalDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFiles(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setTab("offline");
      await onImportLocalFiles(e.dataTransfer.files);
    }
  };

  const handleSaveCurrentSet = (e: React.FormEvent) => {
    e.preventDefault();
    if (queue.length === 0) {
      onNotice("Queue khali hai — save karne ke liye pehle songs add karein.");
      return;
    }
    const name = newSetName.trim() || `DJ Set ${savedSets.length + 1}`;
    const newSet: SavedSet = {
      id: `set-${Date.now()}`,
      name,
      tracks: queue,
      createdAt: Date.now(),
    };
    const updated = [newSet, ...savedSets];
    setSavedSets(updated);
    setNewSetName("");
    try {
      localStorage.setItem("beatbridge_sets_v1", JSON.stringify(updated));
    } catch {
      // Ignore
    }
    onNotice(`Saved set "${name}" (${queue.length} songs)`);
  };

  const handleDeleteSet = (id: string) => {
    const updated = savedSets.filter((s) => s.id !== id);
    setSavedSets(updated);
    try {
      localStorage.setItem("beatbridge_sets_v1", JSON.stringify(updated));
    } catch {
      // Ignore
    }
  };

  const filteredOffline = useMemo(() => {
    const q = offlineFilter.trim().toLowerCase();
    if (!q) return localTracks;
    return localTracks.filter(
      (t) =>
        t.title.toLowerCase().includes(q) || t.channel.toLowerCase().includes(q)
    );
  }, [localTracks, offlineFilter]);

  const favoriteKeys = useMemo(() => {
    return new Set(
      favorites.map((f) =>
        f.source === "local" && f.localKey ? f.localKey : f.videoId
      )
    );
  }, [favorites]);

  const isTrackFav = useCallback(
    (track: Track) =>
      favoriteKeys.has(
        track.source === "local" && track.localKey ? track.localKey : track.videoId
      ),
    [favoriteKeys]
  );

  const activeList: Track[] =
    tab === "search"
      ? searchResults
      : tab === "offline"
        ? filteredOffline
        : tab === "recent"
          ? recentTracks
          : favorites;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Left: Up Next Queue */}
      <section
        aria-label="Up Next DJ Queue"
        className="flex flex-col rounded-2xl border border-[#2E2B6B] bg-[#141428] p-4 lg:col-span-5"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ListMusic className="h-4 w-4 text-emerald-400" />
            <h2 className="font-display text-sm tracking-wide text-slate-100">
              UP NEXT QUEUE ({queue.length})
            </h2>
          </div>

          {queue.length > 0 && (
            <div className="flex items-center gap-1.5">
              {queue.length > 1 && (
                <button
                  type="button"
                  onClick={onShuffleQueue}
                  title="Shuffle queue order"
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2 py-1 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/30"
                >
                  <Shuffle className="h-3 w-3" />
                  Shuffle
                </button>
              )}
              <button
                type="button"
                onClick={onClearQueue}
                className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-medium text-red-300 hover:bg-red-500/20"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleSaveCurrentSet} className="mb-3 flex gap-2">
          <input
            type="text"
            value={newSetName}
            onChange={(e) => setNewSetName(e.target.value)}
            placeholder="Set name (e.g. Wedding Sangeet)"
            className="flex-1 rounded-xl border border-[#2E2B6B] bg-[#0B0B1A] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
          />
          <button
            type="submit"
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#2E2B6B] bg-[#212138] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2E2B6B]/70"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-emerald-400" />
            Save Set
          </button>
        </form>

        <div className="max-h-[420px] flex-1 space-y-2 overflow-y-auto pr-1">
          {queue.length === 0 ? (
            <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#2E2B6B] bg-[#0B0B1A]/60 p-4 text-center">
              <Sparkles className="mb-2 h-6 w-6 text-slate-500" />
              <p className="text-xs font-medium text-slate-300">
                Queue abhi khali hai
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Right side se YouTube ya Offline Desktop song par &quot;+ Queue&quot;
                dabayein!
              </p>
            </div>
          ) : (
            queue.map((track, idx) => (
              <div
                key={track.id}
                className="flex items-center gap-2 rounded-xl border border-[#2E2B6B]/70 bg-[#0B0B1A]/90 p-2 transition hover:border-indigo-400/60"
              >
                <span className="w-4 text-center font-mono text-[11px] text-slate-500">
                  {idx + 1}
                </span>
                <img
                  src={track.thumbnail}
                  alt={track.title}
                  decoding="async"
                  className="h-11 w-16 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-100">
                    {track.title}
                  </p>
                  <p className="truncate text-[11px] text-slate-400">
                    {track.source === "local" ? "Offline • " : ""}
                    {track.channel}
                    {track.durationSec != null && track.durationSec > 0
                      ? ` • ${formatTime(track.durationSec)}`
                      : ""}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleLoadDeck("A", track)}
                    title="Load to Deck A"
                    className="cursor-pointer rounded-md border border-cyan-500/40 bg-cyan-500/15 px-1.5 py-1 text-[10px] font-bold text-cyan-300 hover:bg-cyan-500/30"
                  >
                    A
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLoadDeck("B", track)}
                    title="Load to Deck B"
                    className="cursor-pointer rounded-md border border-purple-500/40 bg-purple-500/15 px-1.5 py-1 text-[10px] font-bold text-purple-300 hover:bg-purple-500/30"
                  >
                    B
                  </button>
                  {idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onMoveQueueToTop(idx)}
                      title="Play Next (#1)"
                      aria-label="Move to top"
                      className="cursor-pointer rounded-md p-1 text-emerald-400 hover:bg-[#212138]"
                    >
                      <ArrowUpToLine className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => onMoveQueue(idx, -1)}
                    aria-label="Move up"
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-[#212138] hover:text-white disabled:opacity-30"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === queue.length - 1}
                    onClick={() => onMoveQueue(idx, 1)}
                    aria-label="Move down"
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-[#212138] hover:text-white disabled:opacity-30"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleFavorite(track)}
                    title={isTrackFav(track) ? "Remove Favorite" : "Save to Favorites"}
                    aria-label={`Favorite ${track.title}`}
                    className={`cursor-pointer rounded-md p-1 transition ${
                      isTrackFav(track)
                        ? "text-rose-400"
                        : "text-slate-500 hover:text-rose-300"
                    }`}
                  >
                    <Heart
                      className={`h-3.5 w-3.5 ${isTrackFav(track) ? "fill-current" : ""}`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveQueue(track.id)}
                    aria-label="Remove from queue"
                    className="cursor-pointer rounded-md p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Right: Search, Offline Desktop Loader, Playlist/Paste, Most Played */}
      <section
        aria-label="YouTube Search and Music Crate"
        className="flex flex-col rounded-2xl border border-[#2E2B6B] bg-[#141428] p-4 lg:col-span-7"
      >
        <div ref={searchBoxRef} className="relative mb-3">
          <form onSubmit={handleSearchOrPaste} className="flex flex-wrap gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                role="combobox"
                aria-autocomplete="list"
                aria-controls="yt-search-suggestions"
                value={query}
                onChange={(e) => {
                  const val = e.target.value;
                  setQuery(val);
                  const t = val.trim();
                  if (
                    t.length < 2 ||
                    extractYouTubeVideoId(t) ||
                    extractYouTubePlaylistId(t) ||
                    /^https?:\/\//i.test(t)
                  ) {
                    setSuggestions([]);
                    setSuggestionsOpen(false);
                    setHighlightedIdx(-1);
                  }
                }}
                onFocus={() => {
                  if (suggestions.length > 0) setSuggestionsOpen(true);
                }}
                onKeyDown={handleSearchInputKeyDown}
                autoComplete="off"
                aria-label="YouTube song search or URL input"
                aria-expanded={suggestionsOpen}
                placeholder="YouTube song search karein (live suggestions) ya YouTube URL / Playlist paste karein..."
                className="w-full rounded-xl border border-[#2E2B6B] bg-[#0B0B1A] py-2.5 pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/30"
              />
            </div>
            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {isLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Link2 className="h-4 w-4" />
              )}
              Search / Load
            </button>
          </form>

          {suggestionsOpen && suggestions.length > 0 && (
            <ul
              id="yt-search-suggestions"
              role="listbox"
              aria-label="YouTube search suggestions"
              className="absolute left-0 right-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-[#2E2B6B] bg-[#0B0B1A] py-1.5 shadow-2xl shadow-black/70"
            >
              {suggestions.map((item, idx) => (
                <li
                  key={item}
                  role="option"
                  aria-selected={highlightedIdx === idx}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectSuggestion(item);
                    }}
                    className={`flex w-full cursor-pointer items-center gap-2.5 px-3.5 py-2 text-left text-xs transition ${
                      highlightedIdx === idx
                        ? "bg-[#2E2B6B] text-white"
                        : "text-slate-200 hover:bg-[#1C1C34]"
                    }`}
                  >
                    <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    <span className="truncate">{item}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Crate Tabs */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5 border-b border-[#2E2B6B]/60 pb-2.5">
          {(
            [
              {
                id: "favorites",
                label: `Favorites (${favorites.length})`,
                icon: Heart,
              },
              {
                id: "offline",
                label: `Offline / Folder (${localTracks.length})`,
                icon: HardDrive,
              },
              {
                id: "search",
                label: `Results (${searchResults.length})`,
                icon: Search,
              },
              {
                id: "import",
                label: "Playlist / Paste",
                icon: ListPlus,
              },
              {
                id: "recent",
                label: `Recent (${recentTracks.length})`,
                icon: Clock,
              },
              {
                id: "sets",
                label: `Saved Sets (${savedSets.length})`,
                icon: FolderHeart,
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-[#4338CA] text-white"
                    : "bg-[#212138]/80 text-slate-300 hover:bg-[#212138]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}

          {tab === "favorites" && favorites.length > 0 && (
            <div className="ml-auto flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleAddAllToQueue(favorites)}
                className="cursor-pointer rounded-lg bg-[#22C55E] px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
              >
                + Queue All
              </button>
              <button
                type="button"
                onClick={onClearFavorites}
                className="cursor-pointer rounded-lg border border-slate-700 px-2.5 py-1 text-[11px] text-slate-400 hover:border-red-500/40 hover:text-red-300"
              >
                Clear
              </button>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.opus,.webm"
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await onImportLocalFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          webkitdirectory=""
          className="hidden"
          onChange={async (e) => {
            if (e.target.files && e.target.files.length > 0) {
              await onImportLocalFiles(e.target.files);
              e.target.value = "";
            }
          }}
        />

        {/* Offline / Folder Controls + Instant Filter */}
        {tab === "offline" && (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFiles(true);
            }}
            onDragLeave={() => setIsDraggingFiles(false)}
            onDrop={handleLocalDrop}
            className={`mb-3 space-y-2.5 rounded-xl border p-3 transition ${
              isDraggingFiles
                ? "border-emerald-400 bg-emerald-500/15"
                : "border-[#2E2B6B] bg-[#0B0B1A]/80"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-100">
                  Desktop Offline Songs &amp; Folders (ID3 Art + EQ Enabled)
                </p>
                <p className="text-[11px] text-slate-400">
                  {localImportProgress ||
                    "MP3, WAV, M4A, FLAC, OGG files ya poora Folder add karein (ya yahan drag-drop karein)."}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                >
                  <FileAudio className="h-3.5 w-3.5" />
                  Add Songs
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Add Folder
                </button>
                {localTracks.length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAddAllToQueue(filteredOffline)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/30"
                    >
                      <Plus className="h-3 w-3" />
                      Queue All
                    </button>
                    <button
                      type="button"
                      onClick={onClearLocalTracks}
                      className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300 hover:bg-red-500/20"
                    >
                      Clear
                    </button>
                  </>
                )}
              </div>
            </div>

            {localTracks.length > 0 && (
              <input
                type="text"
                value={offlineFilter}
                onChange={(e) => setOfflineFilter(e.target.value)}
                placeholder="Offline songs me filter karein (song name / artist)..."
                className="w-full rounded-lg border border-[#2E2B6B] bg-[#141428] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
            )}
          </div>
        )}

        {tab === "search" &&
          (resultsTitle || detectedPlaylistUrl || searchResults.length > 1) && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#2E2B6B] bg-[#0B0B1A]/80 px-3 py-2 text-xs">
              <span className="font-medium text-slate-200">
                {resultsTitle || `${searchResults.length} tracks ready`}
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {detectedPlaylistUrl && (
                  <button
                    type="button"
                    onClick={() => loadPlaylistByUrl(detectedPlaylistUrl)}
                    disabled={isLoading}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-400/50 bg-indigo-500/20 px-2.5 py-1 text-[11px] font-semibold text-indigo-200 hover:bg-indigo-500/35"
                  >
                    <ListPlus className="h-3.5 w-3.5" />
                    Load Full Playlist
                  </button>
                )}
                {searchResults.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleAddAllToQueue(searchResults)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-[#22C55E] px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add All to Queue
                  </button>
                )}
              </div>
            </div>
          )}

        {tab === "search" && searchError === "NEEDS_API_KEY" && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <span>
              Backup search ke liye <strong>Settings</strong> me free{" "}
              <strong>YouTube Data API v3 Key</strong> paste karein — ya seedha
              YouTube URL paste karein!
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="cursor-pointer rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-300"
            >
              Add Free API Key
            </button>
          </div>
        )}

        {tab === "search" &&
          searchError &&
          searchError !== "NEEDS_API_KEY" && (
            <div className="mb-3 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {searchError}
            </div>
          )}

        {tab === "import" ? (
          <div className="max-h-[420px] space-y-4 overflow-y-auto pr-1">
            {importError && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {importError}
              </div>
            )}

            <form
              onSubmit={(e) => handleImportPlaylist(e)}
              className="space-y-2.5 rounded-xl border border-[#2E2B6B] bg-[#0B0B1A]/80 p-3.5"
            >
              <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                <ListPlus className="h-4 w-4 text-cyan-400" />
                YouTube Playlist Import
              </h3>
              <p className="text-[11px] text-slate-400">
                Public YouTube / YouTube Music playlist URL (ya{" "}
                <code className="text-slate-300">PL...</code> ID) paste karein.
              </p>
              <input
                type="text"
                value={playlistInput}
                onChange={(e) => setPlaylistInput(e.target.value)}
                placeholder="https://www.youtube.com/playlist?list=PL..."
                className="w-full rounded-xl border border-[#2E2B6B] bg-[#141428] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={isImporting}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50"
                >
                  {isImporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Preview Songs
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={(e) => handleImportPlaylist(e, "append")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Import &amp; Add to Queue
                </button>
              </div>
            </form>

            <div className="space-y-2.5 rounded-xl border border-[#2E2B6B] bg-[#0B0B1A]/80 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                  <ClipboardPaste className="h-4 w-4 text-emerald-400" />
                  YouTube se Multiple Links Copy-Paste Karein
                </h3>
                <button
                  type="button"
                  onClick={handlePasteFromClipboard}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#2E2B6B] bg-[#212138] px-2.5 py-1 text-[11px] font-medium text-slate-200 hover:bg-[#2E2B6B]/70"
                >
                  <ClipboardPaste className="h-3 w-3 text-emerald-400" />
                  Paste Clipboard
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Ek line me ek (ya space/comma se alag) jitne chahe YouTube URLs
                ya Video IDs paste karein.
              </p>
              <textarea
                rows={4}
                value={bulkLinksInput}
                onChange={(e) => setBulkLinksInput(e.target.value)}
                placeholder={
                  "https://www.youtube.com/watch?v=K4DyBUG242c\nhttps://youtu.be/yJg-Y5byMMw\nbM7SZ5SBzyY"
                }
                className="w-full rounded-xl border border-[#2E2B6B] bg-[#141428] px-3 py-2 font-mono text-[11px] text-slate-100 placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => handleImportBulkLinks("queue")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#22C55E] px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {isImporting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  Resolve &amp; Add All to Queue
                </button>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => handleImportBulkLinks("results")}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#2E2B6B] bg-[#212138] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-[#2E2B6B]/70 disabled:opacity-50"
                >
                  Preview in Results
                </button>
              </div>
            </div>
          </div>
        ) : tab === "sets" ? (
          <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
            {savedSets.length === 0 ? (
              <div className="flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#2E2B6B] bg-[#0B0B1A]/60 p-4 text-center text-xs text-slate-400">
                Koi saved DJ set nahi hai. Left side me Queue bana kar &quot;Save
                Set&quot; dabayein!
              </div>
            ) : (
              savedSets.map((set) => (
                <div
                  key={set.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#2E2B6B]/70 bg-[#0B0B1A]/90 p-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-100">
                      {set.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {set.tracks.length} songs
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const freshTracks = set.tracks.map((t) =>
                          createTrackInstance({
                            source: t.source || "youtube",
                            videoId: t.videoId,
                            localKey: t.localKey,
                            localUrl: t.localUrl,
                            fileSize: t.fileSize,
                            title: t.title,
                            channel: t.channel,
                            thumbnail: t.thumbnail,
                            durationSec: t.durationSec,
                            startOffsetSec: t.startOffsetSec,
                          })
                        );
                        onReplaceQueue(freshTracks);
                        onNotice(`Loaded set "${set.name}" into Queue`);
                      }}
                      className="cursor-pointer rounded-lg bg-[#22C55E] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                    >
                      Load Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSet(set.id)}
                      aria-label={`Delete set ${set.name}`}
                      className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div
            onScroll={(e) => {
              if (tab !== "search" || !searchCursor?.token || isLoadingMore) return;
              const el = e.currentTarget;
              if (el.scrollHeight - el.scrollTop - el.clientHeight < 140) {
                loadMoreSearchResults();
              }
            }}
            className="grid max-h-[420px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2"
          >
            {activeList.length === 0 ? (
              <div className="col-span-full flex h-44 flex-col items-center justify-center rounded-xl border border-dashed border-[#2E2B6B] bg-[#0B0B1A]/60 p-4 text-center text-xs text-slate-400">
                {tab === "favorites" ? (
                  <>
                    <Heart className="mb-2 h-6 w-6 text-rose-400" />
                    <p className="font-medium text-slate-200">
                      Apne pasandida gaano par ♥ dabakar yahan Favorite save karein!
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Deck par (Key: V) ya kisi bhi Search/Offline song ke ♥ button par click karein.
                    </p>
                  </>
                ) : tab === "offline" ? (
                  <>
                    <FolderOpen className="mb-2 h-6 w-6 text-emerald-400" />
                    <p className="font-medium text-slate-200">
                      {offlineFilter
                        ? "Filter me koi match nahi mila"
                        : "Abhi koi offline desktop gaana add nahi hai"}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">
                      Upar &quot;Add Songs&quot; ya &quot;Add Folder&quot; click karein —
                      sabka thumbnail + 5-Band EQ milega!
                    </p>
                  </>
                ) : tab === "search" ? (
                  "Search query likhein ya YouTube link / playlist paste karein."
                ) : (
                  "Abhi koi recent track nahi hai."
                )}
              </div>
            ) : (
              activeList.map((track) => (
                <div
                  key={track.id}
                  className="group flex flex-col justify-between gap-2.5 rounded-xl border border-[#2E2B6B]/70 bg-[#0B0B1A]/90 p-2.5 transition hover:border-indigo-400/70"
                >
                  <div className="flex gap-2.5">
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-[#212138]">
                      <img
                        src={track.thumbnail}
                        alt={track.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                      {track.durationSec != null && track.durationSec > 0 && (
                        <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 py-0.5 font-mono text-[10px] text-white">
                          {formatTime(track.durationSec)}
                        </span>
                      )}
                      {tab === "favorites" && (
                        <span className="absolute left-1 top-1 inline-flex items-center gap-0.5 rounded bg-rose-500/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-white">
                          <Heart className="h-2.5 w-2.5 fill-current" />
                          FAV
                        </span>
                      )}
                      {track.source === "local" && tab !== "favorites" && (
                        <span className="absolute left-1 top-1 rounded bg-emerald-500/90 px-1 py-0.5 font-mono text-[9px] font-bold text-slate-950">
                          LOCAL
                        </span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h3
                        className="line-clamp-2 text-xs font-semibold leading-snug text-slate-100"
                        title={track.title}
                      >
                        {track.title}
                      </h3>
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-400">
                        <span className="truncate">{track.channel}</span>
                        {track.isVerified && (
                          <BadgeCheck
                            className="h-3 w-3 shrink-0 text-cyan-400"
                            aria-label="Verified channel"
                          />
                        )}
                      </p>
                      {(track.viewCountText ||
                        track.publishedTimeText ||
                        (track.source === "local" && track.fileSize)) && (
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-slate-500">
                          {track.viewCountText && (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <Eye className="h-2.5 w-2.5 text-cyan-400/80" />
                              {track.viewCountText}
                            </span>
                          )}
                          {track.publishedTimeText && (
                            <span className="inline-flex items-center gap-1 text-slate-400">
                              <Clock className="h-2.5 w-2.5 text-indigo-400/80" />
                              {track.publishedTimeText}
                            </span>
                          )}
                          {track.source === "local" &&
                            track.fileSize != null &&
                            track.fileSize > 0 && (
                              <span className="font-mono text-emerald-400/80">
                                {(track.fileSize / (1024 * 1024)).toFixed(1)} MB
                              </span>
                            )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleEnqueue(track)}
                      className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg border border-emerald-500/30 bg-[#22C55E]/15 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-[#22C55E] hover:text-slate-950"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Queue
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadDeck("A", track)}
                      className="cursor-pointer rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-300 transition hover:bg-cyan-500/30"
                    >
                      Deck A
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLoadDeck("B", track)}
                      className="cursor-pointer rounded-lg border border-purple-500/40 bg-purple-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-purple-300 transition hover:bg-purple-500/30"
                    >
                      Deck B
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(track)}
                      title={
                        isTrackFav(track)
                          ? "Remove from Favorites"
                          : "Save to Favorites"
                      }
                      aria-label={`Favorite ${track.title}`}
                      className={`cursor-pointer rounded-lg border p-1.5 transition ${
                        isTrackFav(track)
                          ? "border-rose-500/60 bg-rose-500/20 text-rose-300"
                          : "border-slate-700 text-slate-400 hover:border-rose-500/40 hover:text-rose-300"
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${isTrackFav(track) ? "fill-current" : ""}`}
                      />
                    </button>
                    {tab === "offline" && track.localKey && (
                      <button
                        type="button"
                        onClick={() => onRemoveLocalTrack(track.localKey!)}
                        aria-label={`Remove ${track.title}`}
                        className="cursor-pointer rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:border-red-500/40 hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
            {tab === "search" && searchCursor?.token && (
              <div className="col-span-full flex justify-center pt-1">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={loadMoreSearchResults}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-400/50 bg-indigo-500/15 px-4 py-2 text-xs font-semibold text-indigo-200 transition hover:bg-indigo-500/30 disabled:opacity-50"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Aur gaane load ho rahe hain...
                    </>
                  ) : (
                    <>
                      <Plus className="h-3.5 w-3.5" />
                      Load More Results (Unlimited)
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
});
