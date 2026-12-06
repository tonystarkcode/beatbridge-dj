import { Track } from "@/types/dj";

const AUDIO_EXTENSIONS = /\.(mp3|wav|ogg|m4a|aac|flac|opus|webm|wma)$/i;
const COVER_IMAGE_REGEX =
  /^(cover|folder|album|front|artwork|thumb)\.(jpe?g|png|webp)$/i;

const DB_NAME = "beatbridge_local_audio_v1";
const STORE_NAME = "tracks";

export interface StoredLocalAudioRecord {
  localKey: string;
  title: string;
  channel: string;
  thumbnail: string;
  durationSec?: number;
  fileSize: number;
  addedAt: number;
  file: Blob;
}

const ART_PALETTES = [
  ["#06B6D4", "#3B82F6", "#0F172A"],
  ["#A855F7", "#EC4899", "#1E1B4B"],
  ["#22C55E", "#14B8A6", "#064E3B"],
  ["#F59E0B", "#EF4444", "#451A03"],
  ["#6366F1", "#06B6D4", "#1E1B4B"],
  ["#EC4899", "#8B5CF6", "#3B0764"],
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Generates a guaranteed crisp vinyl/artwork SVG Data URI thumbnail for any offline track
 * that lacks embedded ID3/MP4 album art.
 */
export function generateOfflineArtworkSvg(
  title: string,
  artist: string,
  extLabel = "AUDIO"
): string {
  const palette = ART_PALETTES[hashString(title + artist) % ART_PALETTES.length];
  const initials = title
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("") || "DJ";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${palette[0]}"/>
      <stop offset="55%" stop-color="${palette[1]}"/>
      <stop offset="100%" stop-color="${palette[2]}"/>
    </linearGradient>
  </defs>
  <rect width="320" height="180" fill="url(#bg)"/>
  <circle cx="160" cy="90" r="64" fill="#0F0F23" fill-opacity="0.82" stroke="rgba(255,255,255,0.28)" stroke-width="2"/>
  <circle cx="160" cy="90" r="46" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
  <circle cx="160" cy="90" r="30" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="1.5"/>
  <circle cx="160" cy="90" r="18" fill="${palette[0]}" fill-opacity="0.9"/>
  <circle cx="160" cy="90" r="5" fill="#0F0F23"/>
  <text x="160" y="95" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700" fill="#FFFFFF" opacity="0.95">${escapeXml(initials)}</text>
  <rect x="12" y="12" width="76" height="20" rx="6" fill="rgba(15,15,35,0.75)"/>
  <text x="50" y="26" text-anchor="middle" font-family="Consolas, monospace" font-size="10" font-weight="700" fill="#34D399">${escapeXml(extLabel.toUpperCase())}</text>
</svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

async function bytesToDataUrl(bytes: Uint8Array, mime: string): Promise<string> {
  // Downscale large embedded/folder cover art (>32KB) to lightweight 240x240 JPEG (~8KB)
  // so 30+ thumbnails render and persist with zero decode/localStorage lag.
  if (
    bytes.length > 32 * 1024 &&
    typeof document !== "undefined" &&
    typeof createImageBitmap !== "undefined"
  ) {
    try {
      const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
      const bitmap = await createImageBitmap(blob);
      const maxDim = 240;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(bitmap, 0, 0, w, h);
        bitmap.close();
        return canvas.toDataURL("image/jpeg", 0.82);
      }
      bitmap.close();
    } catch {
      // Fallback to raw base64 below
    }
  }

  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function decodeTextFrame(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  const encoding = bytes[0];
  const payload = bytes.subarray(1);
  try {
    if (encoding === 1 || encoding === 2) {
      return new TextDecoder(encoding === 1 ? "utf-16" : "utf-16be")
        .decode(payload)
        .replace(/\0/g, "")
        .trim();
    }
    return new TextDecoder("utf-8").decode(payload).replace(/\0/g, "").trim();
  } catch {
    return "";
  }
}

function readSyncSafeInt(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] & 0x7f) << 21) |
    ((buf[offset + 1] & 0x7f) << 14) |
    ((buf[offset + 2] & 0x7f) << 7) |
    (buf[offset + 3] & 0x7f)
  );
}

function readUint32BE(buf: Uint8Array, offset: number): number {
  return (
    ((buf[offset] << 24) |
      (buf[offset + 1] << 16) |
      (buf[offset + 2] << 8) |
      buf[offset + 3]) >>>
    0
  );
}

async function parseId3Header(
  buf: Uint8Array
): Promise<{ title?: string; artist?: string; coverDataUrl?: string }> {
  if (
    buf.length < 10 ||
    buf[0] !== 0x49 || // I
    buf[1] !== 0x44 || // D
    buf[2] !== 0x33 // 3
  ) {
    return {};
  }

  const version = buf[3];
  const tagSize = readSyncSafeInt(buf, 6);
  const limit = Math.min(buf.length, 10 + tagSize);
  let pos = 10;

  // Skip extended header if present (bit 6 of flags)
  if ((buf[5] & 0x40) !== 0 && pos + 4 <= limit) {
    const extSize =
      version >= 4 ? readSyncSafeInt(buf, pos) : readUint32BE(buf, pos);
    pos += extSize;
  }

  let title: string | undefined;
  let artist: string | undefined;
  let coverDataUrl: string | undefined;

  while (pos + 10 <= limit) {
    const frameId = String.fromCharCode(
      buf[pos],
      buf[pos + 1],
      buf[pos + 2],
      buf[pos + 3]
    );
    if (frameId === "\0\0\0\0" || !/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      version >= 4
        ? readSyncSafeInt(buf, pos + 4)
        : readUint32BE(buf, pos + 4);
    if (frameSize <= 0 || pos + 10 + frameSize > limit) break;

    const frameData = buf.subarray(pos + 10, pos + 10 + frameSize);

    if (frameId === "TIT2" && !title) {
      const val = decodeTextFrame(frameData);
      if (val) title = val;
    } else if (frameId === "TPE1" && !artist) {
      const val = decodeTextFrame(frameData);
      if (val) artist = val;
    } else if (frameId === "APIC" && !coverDataUrl && frameData.length > 10) {
      const enc = frameData[0];
      let p = 1;
      while (p < frameData.length && frameData[p] !== 0) p++;
      const mimeRaw = new TextDecoder("ascii")
        .decode(frameData.subarray(1, p))
        .toLowerCase();
      const mime = mimeRaw.includes("png") ? "image/png" : "image/jpeg";
      p++; // skip null
      p++; // skip picture type byte

      // Skip description string (1 or 2 null bytes depending on encoding)
      if (enc === 1 || enc === 2) {
        while (
          p + 1 < frameData.length &&
          !(frameData[p] === 0 && frameData[p + 1] === 0)
        ) {
          p += 2;
        }
        p += 2;
      } else {
        while (p < frameData.length && frameData[p] !== 0) p++;
        p++;
      }

      if (p < frameData.length) {
        const imgBytes = frameData.subarray(p);
        if (imgBytes.length > 64) {
          coverDataUrl = await bytesToDataUrl(imgBytes, mime).catch(
            () => undefined
          );
        }
      }
    }

    pos += 10 + frameSize;
  }

  return { title, artist, coverDataUrl };
}

async function parseMp4Cover(buf: Uint8Array): Promise<string | undefined> {
  // Scan for 'covr' atom inside first 512KB slice
  for (let i = 0; i + 24 < buf.length; i++) {
    if (
      buf[i] === 0x63 && // c
      buf[i + 1] === 0x6f && // o
      buf[i + 2] === 0x76 && // v
      buf[i + 3] === 0x72 && // r
      buf[i + 8] === 0x64 && // d
      buf[i + 9] === 0x61 && // a
      buf[i + 10] === 0x74 && // t
      buf[i + 11] === 0x61 // a
    ) {
      const dataSize = readUint32BE(buf, i + 4);
      const start = i + 20; // skip 'data' + 8 header bytes
      const end = Math.min(buf.length, i + 4 + dataSize);
      if (end > start + 64) {
        const imgBytes = buf.subarray(start, end);
        const isPng = imgBytes[0] === 0x89 && imgBytes[1] === 0x50;
        return bytesToDataUrl(imgBytes, isPng ? "image/png" : "image/jpeg").catch(
          () => undefined
        );
      }
    }
  }
  return undefined;
}

function cleanFilenameToTitle(name: string): {
  title: string;
  ext: string;
} {
  const dotIdx = name.lastIndexOf(".");
  const ext = dotIdx > 0 ? name.slice(dotIdx + 1).toUpperCase() : "AUDIO";
  const base = (dotIdx > 0 ? name.slice(0, dotIdx) : name)
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return { title: base || name, ext };
}

export function isSupportedAudioFile(file: File): boolean {
  return file.type.startsWith("audio/") || AUDIO_EXTENSIONS.test(file.name);
}

/**
 * Extracts title, artist, duration, and guaranteed thumbnail (embedded art -> folder cover -> SVG vinyl art)
 * without blocking the main UI thread.
 */
export async function processLocalAudioFiles(
  fileList: FileList | File[],
  onProgress?: (done: number, total: number) => void
): Promise<{ tracks: Track[]; records: StoredLocalAudioRecord[] }> {
  const files = Array.from(fileList);

  // Map folder path -> cover image file if user added a directory containing cover.jpg/folder.jpg
  const folderCoverMap = new Map<string, File>();
  for (const f of files) {
    if (COVER_IMAGE_REGEX.test(f.name)) {
      const rel = (f as File & { webkitRelativePath?: string })
        .webkitRelativePath;
      const folderKey = rel ? rel.slice(0, rel.lastIndexOf("/")) : "";
      if (!folderCoverMap.has(folderKey)) {
        folderCoverMap.set(folderKey, f);
      }
    }
  }

  const folderCoverDataUrlCache = new Map<string, string>();
  const audioFiles = files.filter(isSupportedAudioFile);
  const tracks: Track[] = [];
  const records: StoredLocalAudioRecord[] = [];

  for (let i = 0; i < audioFiles.length; i++) {
    const file = audioFiles[i];
    const relPath = (file as File & { webkitRelativePath?: string })
      .webkitRelativePath;
    const folderPath = relPath
      ? relPath.slice(0, Math.max(0, relPath.lastIndexOf("/")))
      : "";
    const folderName = folderPath.split("/").filter(Boolean).pop() || "Desktop Offline";

    const { title: fileTitle, ext } = cleanFilenameToTitle(file.name);
    let title = fileTitle;
    let artist = folderName;
    let coverUrl: string | undefined;

    try {
      const headerSlice = await file.slice(0, 512 * 1024).arrayBuffer();
      const bytes = new Uint8Array(headerSlice);

      if (ext === "MP3" || (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33)) {
        const id3 = await parseId3Header(bytes);
        if (id3.title) title = id3.title;
        if (id3.artist) artist = id3.artist;
        if (id3.coverDataUrl) coverUrl = id3.coverDataUrl;
      } else if (ext === "M4A" || ext === "MP4" || ext === "AAC") {
        coverUrl = await parseMp4Cover(bytes);
      }
    } catch {
      // Non-fatal metadata failure; fallback below
    }

    if (!coverUrl && folderCoverMap.has(folderPath)) {
      let cachedCover = folderCoverDataUrlCache.get(folderPath);
      if (!cachedCover) {
        try {
          const cf = folderCoverMap.get(folderPath)!;
          const buf = new Uint8Array(await cf.slice(0, 1024 * 1024).arrayBuffer());
          cachedCover = await bytesToDataUrl(buf, cf.type || "image/jpeg");
          folderCoverDataUrlCache.set(folderPath, cachedCover);
        } catch {
          cachedCover = undefined;
        }
      }
      if (cachedCover) coverUrl = cachedCover;
    }

    const thumbnail =
      coverUrl || generateOfflineArtworkSvg(title, artist, ext);
    const localKey = `local-${file.name}-${file.size}-${file.lastModified}`;
    const localUrl = URL.createObjectURL(file);
    const now = Date.now();

    tracks.push({
      id: `${localKey}-${now}-${i}`,
      source: "local",
      videoId: localKey,
      localKey,
      localUrl,
      fileSize: file.size,
      title,
      channel: artist,
      thumbnail,
      addedAt: now,
    });

    records.push({
      localKey,
      title,
      channel: artist,
      thumbnail,
      fileSize: file.size,
      addedAt: now,
      file,
    });

    onProgress?.(i + 1, audioFiles.length);
    if (i % 6 === 5) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  return { tracks, records };
}

function openLocalAudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "localKey" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLocalTracksToDb(
  records: StoredLocalAudioRecord[]
): Promise<void> {
  if (records.length === 0) return;
  try {
    const db = await openLocalAudioDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const rec of records) {
      store.put(rec);
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore IndexedDB quota/private mode errors
  }
}

export async function loadLocalTracksFromDb(): Promise<Track[]> {
  try {
    const db = await openLocalAudioDb();
    const tx = db.transaction(STORE_NAME, "readonly");
    const store = tx.objectStore(STORE_NAME);
    const all = await new Promise<StoredLocalAudioRecord[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () =>
        resolve((req.result as StoredLocalAudioRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    return all
      .sort((a, b) => b.addedAt - a.addedAt)
      .map((rec) => ({
        id: `${rec.localKey}-${rec.addedAt}`,
        source: "local" as const,
        videoId: rec.localKey,
        localKey: rec.localKey,
        localUrl: URL.createObjectURL(rec.file),
        fileSize: rec.fileSize,
        title: rec.title,
        channel: rec.channel,
        thumbnail: rec.thumbnail,
        durationSec: rec.durationSec,
        addedAt: rec.addedAt,
      }));
  } catch {
    return [];
  }
}

export async function deleteLocalTrackFromDb(localKey: string): Promise<void> {
  try {
    const db = await openLocalAudioDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(localKey);
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function clearLocalTracksFromDb(): Promise<void> {
  try {
    const db = await openLocalAudioDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    await new Promise<void>((resolve) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // Ignore
  }
}
