import fs from "node:fs";
import path from "node:path";
import type { StaticAsset } from "@quartz-community/types";
import {
  FONT_DIRECTIONS,
  type FontDirection,
  type FontRecord,
  type LangscapeFontOption,
  type LangscapeOptions,
  type LangscapeSettingsFile,
  type TreeAlignment,
} from "../types";
import {
  buildFontFaceCss,
  classNameForId,
  fontExtensionFromPath,
  fontFormatFromPath,
  isFontFile,
  makeFontId,
  normalizeAssetPrefix,
  normalizeFontDirection,
} from "./css";
import { humanizeFontFilename, inspectFontData, sanitizeFamilyName } from "./font-name";

const SKIP_DIR_NAMES = new Set([".git", "node_modules", ".quartz", ".obsidian", ".trash"]);

export interface FontCatalog {
  records: FontRecord[];
  treeAlignment?: TreeAlignment;
  find(name: string): FontRecord | undefined;
  toCss(assetPrefix: string): string;
  toAssets(assetPrefix: string): StaticAsset[];
}

interface NormalizedSettings {
  fontNicknames: Record<string, string>;
  fontAliases: Record<string, string>;
  fontDirections: Record<string, FontDirection>;
  fontDisableHeaderBold: Record<string, boolean>;
  customFonts: Array<{
    id: string;
    name: string;
    path?: string;
    url?: string;
    enabled: boolean;
  }>;
  fonts: LangscapeFontOption[];
  treeAlignment?: TreeAlignment;
}

interface DiscoveredFile {
  absPath: string;
  relPath: string;
  mtimeMs: number;
  size: number;
}

interface FontMetaCacheEntry {
  mtimeMs: number;
  size: number;
  family?: string;
  detectedFormat?: string;
}

const fontMetaCache = new Map<string, FontMetaCacheEntry>();

function toPosixPath(value: string): string {
  return value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

function stripSpaces(value: string): string {
  return value.replace(/[\s_-]+/g, "").toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringMap(value: unknown): Record<string, string> {
  if (!isRecord(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") result[toPosixPath(key)] = entry;
  }
  return result;
}

function directionMap(value: unknown): Record<string, FontDirection> {
  if (!isRecord(value)) return {};
  const valid = new Set<string>(FONT_DIRECTIONS);
  const result: Record<string, FontDirection> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && valid.has(entry) && entry !== "ltr") {
      result[toPosixPath(key)] = entry as FontDirection;
    }
  }
  return result;
}

function booleanTrueMap(value: unknown): Record<string, boolean> {
  if (!isRecord(value)) return {};
  const result: Record<string, boolean> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === true) result[toPosixPath(key)] = true;
  }
  return result;
}

function normalizeSettingsFile(raw: unknown): NormalizedSettings {
  const loaded = isRecord(raw) ? (raw as LangscapeSettingsFile) : {};
  const customFonts: NormalizedSettings["customFonts"] = [];

  if (Array.isArray(loaded.customFonts)) {
    loaded.customFonts.forEach((entry, index) => {
      if (!isRecord(entry)) return;
      customFonts.push({
        id: typeof entry.id === "string" ? entry.id : `font-${index}`,
        name: typeof entry.name === "string" ? entry.name : "",
        path: typeof entry.path === "string" ? toPosixPath(entry.path) : undefined,
        url: typeof entry.url === "string" ? entry.url.trim() : undefined,
        enabled: entry.enabled !== false,
      });
    });
  }

  const fonts: LangscapeFontOption[] = [];
  if (Array.isArray(loaded.fonts)) {
    for (const entry of loaded.fonts) {
      if (!isRecord(entry)) continue;
      fonts.push(entry as LangscapeFontOption);
    }
  }

  return {
    fontNicknames: stringMap(loaded.fontNicknames),
    fontAliases: stringMap(loaded.fontAliases),
    fontDirections: directionMap(loaded.fontDirections),
    fontDisableHeaderBold: booleanTrueMap(loaded.fontDisableHeaderBold),
    customFonts,
    fonts,
    treeAlignment:
      loaded.treeAlignment === "left" || loaded.treeAlignment === "center"
        ? loaded.treeAlignment
        : undefined,
  };
}

/**
 * Look up a value in a Langscape path-keyed map (`fontNicknames`, `fontAliases`, etc.)
 * using exact normalized path, case-insensitive path, or unique basename fallback.
 */
function lookupPathMap<T>(
  map: Record<string, T>,
  relPath: string,
  uniqueBasenames: ReadonlySet<string>,
): T | undefined {
  const normalized = toPosixPath(relPath);
  if (normalized in map) return map[normalized];

  const lower = normalized.toLowerCase();
  for (const [key, value] of Object.entries(map)) {
    if (toPosixPath(key).toLowerCase() === lower) return value;
  }

  const base = path.posix.basename(normalized).toLowerCase();
  if (uniqueBasenames.has(base)) {
    for (const [key, value] of Object.entries(map)) {
      if (path.posix.basename(toPosixPath(key)).toLowerCase() === base) {
        return value;
      }
    }
  }

  return undefined;
}

/** Recursively discover font files safely without following symlink cycles. */
function scanFontDirectory(rootDir: string, relBase?: string): DiscoveredFile[] {
  const resolvedRoot = path.resolve(rootDir);
  if (!fs.existsSync(resolvedRoot)) return [];

  let rootReal: string;
  try {
    rootReal = fs.realpathSync(resolvedRoot);
  } catch {
    return [];
  }

  const results: DiscoveredFile[] = [];
  const visitedDirs = new Set<string>([rootReal]);

  const walk = (dirAbs: string, relPrefix: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }

    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (SKIP_DIR_NAMES.has(entry.name)) continue;
      const fullPath = path.join(dirAbs, entry.name);
      const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      let lstat: fs.Stats;
      try {
        lstat = fs.lstatSync(fullPath);
      } catch {
        continue;
      }

      if (lstat.isSymbolicLink()) {
        // Guard against symlink cycles pointing back into the vault/content tree.
        continue;
      }

      if (lstat.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        // Skip nested Obsidian vaults (subdirectories containing `.obsidian`).
        if (fs.existsSync(path.join(fullPath, ".obsidian"))) continue;
        let realSub: string;
        try {
          realSub = fs.realpathSync(fullPath);
        } catch {
          continue;
        }
        if (visitedDirs.has(realSub)) continue;
        visitedDirs.add(realSub);
        walk(fullPath, nextRel);
        continue;
      }

      if (lstat.isFile() && isFontFile(entry.name)) {
        results.push({
          absPath: fullPath,
          relPath: toPosixPath(relBase ? `${relBase}/${nextRel}` : nextRel),
          mtimeMs: lstat.mtimeMs,
          size: lstat.size,
        });
      }
    }
  };

  walk(resolvedRoot, "");
  return results;
}

function inspectFontFileCached(file: DiscoveredFile): FontMetaCacheEntry {
  const cached = fontMetaCache.get(file.absPath);
  if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
    return cached;
  }

  let family: string | undefined;
  let detectedFormat: string | undefined;
  try {
    const buffer = fs.readFileSync(file.absPath);
    const bytes = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
    const inspection = inspectFontData(bytes);
    const parsed = sanitizeFamilyName(inspection.names.family ?? "");
    family = parsed || humanizeFontFilename(file.relPath);
    detectedFormat = inspection.detectedFormat;
  } catch {
    family = humanizeFontFilename(file.relPath);
  }

  const entry: FontMetaCacheEntry = {
    mtimeMs: file.mtimeMs,
    size: file.size,
    family,
    detectedFormat,
  };
  fontMetaCache.set(file.absPath, entry);
  return entry;
}

function resolveSettingsPath(contentDir: string | undefined, explicitPath: string): string | null {
  const cwd = process.cwd();
  const trimmed = explicitPath.trim();

  if (trimmed) {
    const candidates = path.isAbsolute(trimmed)
      ? [trimmed]
      : [
          ...(contentDir ? [path.resolve(contentDir, trimmed)] : []),
          path.resolve(cwd, trimmed),
        ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  const probePaths: string[] = [];
  if (contentDir) {
    probePaths.push(
      path.resolve(contentDir, "langscape.json"),
      path.resolve(contentDir, ".obsidian", "plugins", "langscape", "data.json"),
    );
  }
  probePaths.push(
    path.resolve(cwd, "langscape.json"),
    path.resolve(cwd, ".obsidian", "plugins", "langscape", "data.json"),
  );

  for (const candidate of probePaths) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Ignore inaccessible candidate paths.
    }
  }
  return null;
}

function loadSettingsFile(filePath: string | null): NormalizedSettings {
  if (!filePath) return normalizeSettingsFile({});
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    return normalizeSettingsFile(JSON.parse(raw));
  } catch {
    return normalizeSettingsFile({});
  }
}

function resolveLocalFontPath(
  rawPath: string,
  contentDir: string | undefined,
  fontDirs: readonly string[],
): string | null {
  if (path.isAbsolute(rawPath)) {
    return fs.existsSync(rawPath) ? rawPath : null;
  }
  const candidates: string[] = [];
  if (contentDir) candidates.push(path.resolve(contentDir, rawPath));
  for (const dir of fontDirs) {
    candidates.push(path.resolve(dir, rawPath));
  }
  candidates.push(path.resolve(process.cwd(), rawPath));

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
      // Continue trying remaining roots.
    }
  }
  return null;
}

export function createFontCatalog(
  records: FontRecord[],
  treeAlignment?: TreeAlignment,
): FontCatalog {
  const sorted = records.slice().sort((a, b) => a.displayName.localeCompare(b.displayName));

  const find = (name: string): FontRecord | undefined => {
    const needle = name.trim().toLowerCase();
    if (!needle) return undefined;
    const compact = stripSpaces(needle);

    return (
      sorted.find((r) => (r.nickname ?? "").toLowerCase() === needle) ??
      sorted.find(
        (r) =>
          r.id.toLowerCase() === needle ||
          r.className.replace(/^langscape-font-/, "") === needle,
      ) ??
      sorted.find(
        (r) => r.displayName.toLowerCase() === needle || r.family.toLowerCase() === needle,
      ) ??
      sorted.find((r) => Boolean(r.nickname && stripSpaces(r.nickname) === compact)) ??
      sorted.find(
        (r) => stripSpaces(r.displayName) === compact || stripSpaces(r.family) === compact,
      )
    );
  };

  return {
    records: sorted,
    treeAlignment,
    find,
    toCss(assetPrefix: string): string {
      return buildFontFaceCss(sorted, assetPrefix);
    },
    toAssets(assetPrefix: string): StaticAsset[] {
      const prefix = normalizeAssetPrefix(assetPrefix);
      const assets: StaticAsset[] = [];
      for (const record of sorted) {
        if (record.source === "vault" && record.absPath && record.assetFile) {
          assets.push({
            from: record.absPath,
            to: `${prefix}/${record.assetFile}`,
          });
        }
      }
      return assets;
    },
  };
}

/**
 * Discover and resolve all Langscape fonts from:
 * 1. Font files in Quartz's content directory and optional `fontDirs`
 * 2. Langscape Obsidian `data.json` or standalone `langscape.json` manifest
 * 3. Explicit `options.fonts` overrides in `quartz.config.yaml`
 */
export function loadFontCatalog(
  contentDir: string | undefined,
  options: Pick<LangscapeOptions, "settingsPath" | "fontDirs" | "fonts">,
): FontCatalog {
  const settingsFile = resolveSettingsPath(contentDir, options.settingsPath);
  const settings = loadSettingsFile(settingsFile);

  // Merge explicit `fonts` array from settings file + `quartz.config.yaml` options.
  const explicitFonts: LangscapeFontOption[] = [...settings.fonts, ...options.fonts];

  // Scan content directory + any configured extra font directories.
  const discovered: DiscoveredFile[] = [];
  const seenAbs = new Set<string>();

  const addDiscovered = (files: DiscoveredFile[]): void => {
    for (const file of files) {
      const key = path.resolve(file.absPath);
      if (seenAbs.has(key)) continue;
      seenAbs.add(key);
      discovered.push(file);
    }
  };

  if (contentDir) {
    addDiscovered(scanFontDirectory(contentDir));
  }
  for (const extraDir of options.fontDirs) {
    const resolved = path.isAbsolute(extraDir)
      ? extraDir
      : path.resolve(process.cwd(), extraDir);
    addDiscovered(scanFontDirectory(resolved));
  }

  // Also include explicit local font paths from customFonts / options.fonts even if outside contentDir.
  for (const custom of settings.customFonts) {
    if (!custom.enabled || !custom.path) continue;
    const abs = resolveLocalFontPath(custom.path, contentDir, options.fontDirs);
    if (!abs || seenAbs.has(path.resolve(abs))) continue;
    try {
      const stat = fs.statSync(abs);
      seenAbs.add(path.resolve(abs));
      discovered.push({
        absPath: abs,
        relPath: toPosixPath(custom.path),
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } catch {
      // Ignore missing font file.
    }
  }

  for (const opt of explicitFonts) {
    if (opt.enabled === false || !opt.path) continue;
    const abs = resolveLocalFontPath(opt.path, contentDir, options.fontDirs);
    if (!abs || seenAbs.has(path.resolve(abs))) continue;
    try {
      const stat = fs.statSync(abs);
      seenAbs.add(path.resolve(abs));
      discovered.push({
        absPath: abs,
        relPath: toPosixPath(opt.path),
        mtimeMs: stat.mtimeMs,
        size: stat.size,
      });
    } catch {
      // Ignore missing font file.
    }
  }

  // Determine which basenames are unique across discovered fonts for safe fallback matching.
  const basenameCounts = new Map<string, number>();
  for (const file of discovered) {
    const base = path.posix.basename(file.relPath).toLowerCase();
    basenameCounts.set(base, (basenameCounts.get(base) ?? 0) + 1);
  }
  const uniqueBasenames = new Set<string>(
    [...basenameCounts.entries()].filter(([, count]) => count === 1).map(([base]) => base),
  );

  // Index customFonts by path for quick matching.
  const customByPath = new Map(
    settings.customFonts
      .filter((c): c is typeof c & { path: string } => c.enabled && Boolean(c.path))
      .map((c) => [toPosixPath(c.path).toLowerCase(), c] as const),
  );

  const records: FontRecord[] = [];
  const usedFamilies = new Map<string, number>();
  const matchedExplicitIndices = new Set<number>();

  const addRecord = (record: FontRecord): void => {
    const familyKey = record.family.toLowerCase();
    const count = usedFamilies.get(familyKey) ?? 0;
    usedFamilies.set(familyKey, count + 1);
    if (count > 0) {
      const suffix = ` (${count + 1})`;
      record.family += suffix;
      record.displayName += suffix;
      record.id = `${record.id}-${count + 1}`;
      record.className = classNameForId(record.id);
      if (record.source === "vault" && record.path) {
        record.assetFile = `${record.id}${fontExtensionFromPath(record.path)}`;
      }
    }
    records.push(record);
  };

  // Match explicit font override entry to a discovered file by path or name/family.
  const findMatchingExplicitOverrides = (
    file: DiscoveredFile,
    parsedFamily: string,
  ): LangscapeFontOption[] => {
    const matched: LangscapeFontOption[] = [];
    const fileLower = file.relPath.toLowerCase();
    const fileBase = path.posix.basename(file.relPath).toLowerCase();
    const fileAbs = path.resolve(file.absPath);
    const parsedLower = parsedFamily.toLowerCase();
    const parsedCompact = stripSpaces(parsedFamily);

    explicitFonts.forEach((opt, index) => {
      if (opt.url && !opt.path) return;

      let isMatch = false;
      if (opt.path) {
        const optPosix = toPosixPath(opt.path).toLowerCase();
        const optAbs = resolveLocalFontPath(opt.path, contentDir, options.fontDirs);
        if (
          optPosix === fileLower ||
          (optAbs && path.resolve(optAbs) === fileAbs) ||
          (uniqueBasenames.has(fileBase) && path.posix.basename(optPosix) === fileBase)
        ) {
          isMatch = true;
        }
      } else if (opt.name) {
        const nameLower = opt.name.trim().toLowerCase();
        if (nameLower === parsedLower || stripSpaces(nameLower) === parsedCompact) {
          isMatch = true;
        }
      }

      if (isMatch) {
        matchedExplicitIndices.add(index);
        matched.push(opt);
      }
    });

    return matched;
  };

  // 1. Build records for discovered local font files.
  for (const file of discovered) {
    const meta = inspectFontFileCached(file);
    const parsedFamily = meta.family || humanizeFontFilename(file.relPath);
    const custom =
      customByPath.get(file.relPath.toLowerCase()) ??
      (uniqueBasenames.has(path.posix.basename(file.relPath).toLowerCase())
        ? [...customByPath.values()].find(
            (c) =>
              path.posix.basename(c.path).toLowerCase() ===
              path.posix.basename(file.relPath).toLowerCase(),
          )
        : undefined);

    const overrides = findMatchingExplicitOverrides(file, parsedFamily);
    if (overrides.some((o) => o.enabled === false)) continue;

    let alias = lookupPathMap(settings.fontAliases, file.relPath, uniqueBasenames)?.trim();
    let nickname = lookupPathMap(settings.fontNicknames, file.relPath, uniqueBasenames)?.trim();
    let direction: FontDirection | undefined = lookupPathMap(
      settings.fontDirections,
      file.relPath,
      uniqueBasenames,
    );
    let disableHeaderBold: boolean | undefined = lookupPathMap(
      settings.fontDisableHeaderBold,
      file.relPath,
      uniqueBasenames,
    );
    let forcedName = custom?.name?.trim() || undefined;
    let customId = custom?.id;

    for (const opt of overrides) {
      if (opt.alias?.trim()) alias = opt.alias.trim();
      if (opt.name?.trim()) forcedName = opt.name.trim();
      if (opt.nickname !== undefined) nickname = opt.nickname.trim() || undefined;
      if (opt.direction !== undefined) direction = normalizeFontDirection(opt.direction);
      if (opt.disableHeaderBold !== undefined) disableHeaderBold = opt.disableHeaderBold;
      if (opt.id?.trim()) customId = opt.id.trim();
    }

    const resolvedFamily = sanitizeFamilyName(forcedName || alias || parsedFamily);
    if (!resolvedFamily) continue;

    const id = makeFontId(file.relPath, resolvedFamily);
    const ext = fontExtensionFromPath(file.relPath);
    addRecord({
      id,
      family: resolvedFamily,
      displayName: resolvedFamily,
      className: classNameForId(id),
      source: "vault",
      path: file.relPath,
      absPath: file.absPath,
      assetFile: `${id}${ext}`,
      format: meta.detectedFormat ?? fontFormatFromPath(file.relPath),
      nickname: nickname || undefined,
      direction: direction && direction !== "ltr" ? direction : undefined,
      disableHeaderBold: disableHeaderBold === true || undefined,
      customId,
    });
  }

  // 2. Build records for URL-sourced customFonts from Langscape settings.
  for (const custom of settings.customFonts) {
    if (!custom.enabled || custom.path || !custom.url) continue;
    const displayName = sanitizeFamilyName(custom.name) || humanizeFontFilename(custom.url);
    const id = makeFontId(custom.url, displayName);
    const rawDir = settings.fontDirections[custom.id];
    const direction = rawDir ? normalizeFontDirection(rawDir) : undefined;
    addRecord({
      id,
      family: displayName,
      displayName,
      className: classNameForId(id),
      source: "url",
      url: custom.url,
      format: fontFormatFromPath(custom.url),
      nickname: settings.fontNicknames[custom.id]?.trim() || undefined,
      direction: direction && direction !== "ltr" ? direction : undefined,
      disableHeaderBold: settings.fontDisableHeaderBold[custom.id] === true || undefined,
      customId: custom.id,
    });
  }

  // 3. Build records for unmatched explicit URL fonts (or explicit options with url).
  explicitFonts.forEach((opt, index) => {
    if (matchedExplicitIndices.has(index) || opt.enabled === false) return;
    if (!opt.url) return;
    const url = opt.url.trim();
    if (!url) return;
    const displayName =
      sanitizeFamilyName(opt.alias || opt.name || "") || humanizeFontFilename(url);
    const id = makeFontId(url, displayName);
    const direction = opt.direction ? normalizeFontDirection(opt.direction) : undefined;
    addRecord({
      id,
      family: displayName,
      displayName,
      className: classNameForId(id),
      source: "url",
      url,
      format: fontFormatFromPath(url),
      nickname: opt.nickname?.trim() || undefined,
      direction: direction && direction !== "ltr" ? direction : undefined,
      disableHeaderBold: opt.disableHeaderBold === true || undefined,
      customId: opt.id,
    });
  });

  return createFontCatalog(records, settings.treeAlignment);
}
