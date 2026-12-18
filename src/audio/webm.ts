import fs from "node:fs";
import path from "node:path";
import type { Element as HastElement, Root as HastRoot } from "hast";
import { visit } from "unist-util-visit";

/**
 * Minimal EBML/Matroska/WebM container inspector.
 *
 * Langscape's built-in Quick Audio Recorder saves audio recordings as `.webm`
 * (`audio/webm;codecs=opus`). Quartz's ObsidianFlavoredMarkdown maps all `.webm`
 * embeds to `<video controls>`, which renders a large black video frame for
 * audio-only clips.
 *
 * This scanner parses the EBML `Tracks` (0x1654AE6B) -> `TrackEntry` (0xAE) ->
 * `TrackType` (0x83) elements (`1` = video, `2` = audio) and returns `true` only
 * when the file contains at least one audio track and zero video tracks.
 */

const EBML_MAGIC = [0x1a, 0x45, 0xdf, 0xa3] as const;
const ID_SEGMENT = 0x18538067;
const ID_TRACKS = 0x1654ae6b;
const ID_TRACK_ENTRY = 0xae;
const ID_TRACK_TYPE = 0x83;
const TRACK_TYPE_VIDEO = 1;
const TRACK_TYPE_AUDIO = 2;

const MAX_SCAN_BYTES = 256 * 1024;

interface VintResult {
  value: number;
  length: number;
  unknown?: boolean;
}

function readElementId(buf: Uint8Array, offset: number): VintResult | null {
  if (offset >= buf.length) return null;
  const first = buf[offset]!;
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 4 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 4 || offset + length > buf.length) return null;
  let value = 0;
  for (let i = 0; i < length; i++) {
    value = value * 256 + buf[offset + i]!;
  }
  return { value, length };
}

function readDataSize(buf: Uint8Array, offset: number): VintResult | null {
  if (offset >= buf.length) return null;
  const first = buf[offset]!;
  if (first === 0) return null;
  let mask = 0x80;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > buf.length) return null;

  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i++) {
    const byte = buf[offset + i]!;
    if (byte !== 0xff) allOnes = false;
    value = value * 256 + byte;
  }
  return { value, length, unknown: allOnes };
}

function readUnsignedInt(buf: Uint8Array, offset: number, size: number): number {
  let value = 0;
  for (let i = 0; i < size && offset + i < buf.length; i++) {
    value = value * 256 + buf[offset + i]!;
  }
  return value;
}

export function isAudioOnlyWebmBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 4) return false;
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== EBML_MAGIC[i]) return false;
  }

  let hasAudio = false;
  let hasVideo = false;
  let foundTracks = false;

  const scanTrackEntry = (start: number, end: number): void => {
    let pos = start;
    while (pos < end) {
      const id = readElementId(bytes, pos);
      if (!id) break;
      pos += id.length;
      const size = readDataSize(bytes, pos);
      if (!size) break;
      pos += size.length;
      const dataEnd = size.unknown ? end : Math.min(end, pos + size.value);

      if (id.value === ID_TRACK_TYPE && size.value >= 1 && size.value <= 4) {
        const trackType = readUnsignedInt(bytes, pos, size.value);
        if (trackType === TRACK_TYPE_AUDIO) hasAudio = true;
        if (trackType === TRACK_TYPE_VIDEO) hasVideo = true;
      }
      if (size.unknown) break;
      pos = dataEnd;
    }
  };

  const scanTracks = (start: number, end: number): void => {
    foundTracks = true;
    let pos = start;
    while (pos < end) {
      const id = readElementId(bytes, pos);
      if (!id) break;
      pos += id.length;
      const size = readDataSize(bytes, pos);
      if (!size) break;
      pos += size.length;
      const dataEnd = size.unknown ? end : Math.min(end, pos + size.value);

      if (id.value === ID_TRACK_ENTRY) {
        scanTrackEntry(pos, dataEnd);
      }
      if (size.unknown) break;
      pos = dataEnd;
    }
  };

  const scanContainer = (start: number, end: number, depth: number): void => {
    if (depth > 3) return;
    let pos = start;
    while (pos < end && !foundTracks) {
      const id = readElementId(bytes, pos);
      if (!id) break;
      pos += id.length;
      const size = readDataSize(bytes, pos);
      if (!size) break;
      pos += size.length;
      const dataEnd = size.unknown ? end : Math.min(end, pos + size.value);

      if (id.value === ID_SEGMENT) {
        scanContainer(pos, dataEnd, depth + 1);
        if (size.unknown) break;
      } else if (id.value === ID_TRACKS) {
        scanTracks(pos, dataEnd);
        break;
      }

      if (size.unknown) break;
      pos = dataEnd;
    }
  };

  scanContainer(0, bytes.length, 0);
  return foundTracks && hasAudio && !hasVideo;
}

const webmCache = new Map<string, { mtimeMs: number; size: number; audioOnly: boolean }>();

export function isAudioOnlyWebmFile(absPath: string): boolean {
  try {
    const stat = fs.statSync(absPath);
    if (!stat.isFile()) return false;
    const cached = webmCache.get(absPath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.audioOnly;
    }

    const bytesToRead = Math.min(stat.size, MAX_SCAN_BYTES);
    const buf = Buffer.alloc(bytesToRead);
    const fd = fs.openSync(absPath, "r");
    try {
      fs.readSync(fd, buf, 0, bytesToRead, 0);
    } finally {
      fs.closeSync(fd);
    }

    const audioOnly = isAudioOnlyWebmBytes(
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength),
    );
    webmCache.set(absPath, { mtimeMs: stat.mtimeMs, size: stat.size, audioOnly });
    return audioOnly;
  } catch {
    return false;
  }
}

function decodeUrlPath(raw: string): string {
  const clean = raw.split(/[?#]/, 1)[0] ?? raw;
  try {
    return decodeURIComponent(clean);
  } catch {
    return clean;
  }
}

function resolveWebmContentFile(
  src: string,
  contentDir: string,
  allFiles: readonly string[],
  pageRelativeDir: string,
): string | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//")) return null;
  const decoded = decodeUrlPath(src).replace(/\\/g, "/");
  if (!decoded.toLowerCase().endsWith(".webm")) return null;

  const direct = decoded.startsWith("/")
    ? decoded.slice(1)
    : path.posix.normalize(path.posix.join(pageRelativeDir, decoded)).replace(/^\.\//, "");

  const tryCandidate = (rel: string): string | null => {
    const abs = path.resolve(contentDir, rel);
    if (!abs.startsWith(path.resolve(contentDir))) return null;
    try {
      return fs.existsSync(abs) && fs.statSync(abs).isFile() ? abs : null;
    } catch {
      return null;
    }
  };

  const directHit = tryCandidate(direct);
  if (directHit) return directHit;

  // Quartz slugifies asset filenames (e.g. spaces -> hyphens), so match against `ctx.allFiles`.
  const targetSlug = direct.toLowerCase();
  const targetBase = path.posix.basename(targetSlug);
  const slugifySimple = (s: string) => s.replace(/\s+/g, "-").toLowerCase();

  for (const fp of allFiles) {
    const posix = fp.replace(/\\/g, "/");
    if (!posix.toLowerCase().endsWith(".webm")) continue;
    const slugged = slugifySimple(posix);
    if (
      posix.toLowerCase() === targetSlug ||
      slugged === targetSlug ||
      path.posix.basename(slugged) === targetBase ||
      path.posix.basename(posix).toLowerCase() === targetBase
    ) {
      const hit = tryCandidate(posix);
      if (hit) return hit;
    }
  }

  return null;
}

/**
 * Upgrade `<video src="...webm">` elements pointing to audio-only WebM recordings into
 * `<audio src="...webm" controls>` so Langscape audio recordings render as compact audio players.
 */
export function upgradeAudioOnlyWebmVideos(
  root: HastRoot,
  contentDir: string | undefined,
  allFiles: readonly string[],
  pageSlug?: string,
): void {
  if (!contentDir) return;
  const slug = (pageSlug ?? "").replace(/^\/+/, "");
  const pageDir = path.posix.dirname(slug) === "." ? "" : path.posix.dirname(slug);

  visit(root, "element", (node: HastElement) => {
    if (node.tagName !== "video") return;
    const src = node.properties?.src;
    if (typeof src !== "string" || !src.toLowerCase().includes(".webm")) return;

    const abs = resolveWebmContentFile(src, contentDir, allFiles, pageDir);
    if (!abs || !isAudioOnlyWebmFile(abs)) return;

    node.tagName = "audio";
    const existing: unknown = node.properties?.className;
    const classes = Array.isArray(existing)
      ? existing.filter((v): v is string => typeof v === "string")
      : typeof existing === "string"
        ? existing.split(/\s+/).filter(Boolean)
        : [];
    if (!classes.includes("langscape-audio")) classes.push("langscape-audio");
    node.properties = {
      ...node.properties,
      controls: true,
      className: classes,
    };
  });
}
