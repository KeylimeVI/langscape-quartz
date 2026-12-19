import fs from 'fs';
import path from 'path';
import { h } from 'preact';
import 'preact/jsx-runtime';

var __defProp = Object.defineProperty;
var __export = (target, all3) => {
  for (var name in all3)
    __defProp(target, name, { get: all3[name], enumerable: true });
};

// src/types.ts
var FONT_DIRECTIONS = [
  "ltr",
  "rtl",
  "rtl-native",
  "vertical-rl",
  "vertical-lr"
];
var DEFAULT_LANGSCAPE_OPTIONS = {
  enableFonts: true,
  enableTrees: true,
  enableTables: true,
  enableAudioWebmFix: true,
  enablePhonstats: true,
  enableLash: true,
  enableLexurgy: true,
  treeAlignment: "center",
  settingsPath: "",
  fontDirs: [],
  fonts: [],
  assetPrefix: "langscape/fonts"
};

// src/fonts/css.ts
function fontFormatFromPath(filePath) {
  const clean = filePath.split(/[?#]/, 1)[0] ?? filePath;
  const ext = clean.split(".").pop()?.toLowerCase();
  switch (ext) {
    case "ttf":
    case "ttc":
      return "truetype";
    case "otf":
      return "opentype";
    case "woff":
      return "woff";
    case "woff2":
      return "woff2";
    default:
      return void 0;
  }
}
function fontExtensionFromPath(filePath) {
  const clean = filePath.split(/[?#]/, 1)[0] ?? filePath;
  const match = /\.(ttf|otf|woff2?|ttc)$/i.exec(clean);
  return match ? match[0].toLowerCase() : ".ttf";
}
function isFontFile(filePath) {
  return /\.(ttf|otf|woff2?|ttc)$/i.test(filePath);
}
function escapeCssString(value) {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r?\n/g, " ").trim();
}
function slugify(value) {
  const slug = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 56);
  return slug || "font";
}
function fontFaceSource(url, format) {
  return `url("${escapeCssString(url)}")${format ? ` format("${escapeCssString(format)}")` : ""}`;
}
function fontFamilyValue(record) {
  return `"${escapeCssString(record.family)}"`;
}
function fontFamilyAttribute(record) {
  return `--langscape-font-family: ${fontFamilyValue(record)}`;
}
function normalizeFontDirection(value) {
  switch (value) {
    case "rtl":
    case "rtl-native":
    case "vertical-rl":
    case "vertical-lr":
      return value;
    default:
      return "ltr";
  }
}
function fontDirection(record) {
  return normalizeFontDirection(record.direction);
}
function isVerticalDirection(direction) {
  return direction === "vertical-rl" || direction === "vertical-lr";
}
function isRtlDirection(direction) {
  return direction === "rtl" || direction === "rtl-native";
}
function makeFontId(pathOrUrl, family) {
  let hash = 2166136261;
  const input = `${pathOrUrl}\0${family}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${slugify(family)}-${(hash >>> 0).toString(36)}`;
}
function classNameForId(id) {
  return `langscape-font-${id.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`;
}
function fontElementProperties(record, isBlock, isMultiline) {
  const classes = ["langscape-font", record.className];
  if (isBlock) classes.push("langscape-font-block");
  if (isMultiline) classes.push("langscape-font-multiline");
  const props = {
    className: classes,
    style: fontFamilyAttribute(record),
    spellCheck: "false",
    "data-langscape-font": record.displayName
  };
  const dir = fontDirection(record);
  if (dir !== "ltr") {
    props["data-langscape-dir"] = dir;
  }
  if (record.disableHeaderBold) {
    props["data-langscape-no-header-bold"] = "true";
  }
  return props;
}
function noteFontCssClasses(record) {
  const classes = ["langscape-note-font", record.className];
  const dir = fontDirection(record);
  if (dir !== "ltr") {
    classes.push(`langscape-dir-${dir}`);
  }
  if (record.disableHeaderBold) {
    classes.push("langscape-no-header-bold");
  }
  return classes;
}
function normalizeAssetPrefix(prefix) {
  const trimmed = (prefix ?? "langscape/fonts").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const safeParts = trimmed.split("/").filter((part) => part.length > 0 && part !== "." && part !== "..");
  return safeParts.length > 0 ? safeParts.join("/") : "langscape/fonts";
}
function buildFontFaceCss(records, assetPrefix) {
  if (records.length === 0) return "";
  const prefix = normalizeAssetPrefix(assetPrefix);
  const chunks = [];
  for (const record of records) {
    const family = fontFamilyValue(record);
    let srcUrl;
    if (record.source === "url" && record.url) {
      srcUrl = record.url;
    } else if (record.source === "vault" && record.assetFile) {
      srcUrl = `./plugins/${prefix}/${encodeURIComponent(record.assetFile)}`;
    }
    if (srcUrl) {
      chunks.push(
        `@font-face {
  font-family: ${family};
  src: ${fontFaceSource(srcUrl, record.format)};
  font-display: swap;
}`
      );
    }
    chunks.push(`.${record.className} {
  --langscape-font-family: ${family};
}`);
  }
  return chunks.join("\n\n");
}

// src/fonts/font-name.ts
var NAME_IDS = {
  family: 1,
  subfamily: 2,
  fullName: 4,
  version: 5,
  postScriptName: 6,
  typographicFamily: 16,
  typographicSubfamily: 17
};
function inspectFontData(data) {
  if (data.byteLength < 12) return { names: {} };
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const signature = readTag(view, 0);
  if (signature === "wOFF") {
    return { names: {}, detectedFormat: "woff" };
  }
  if (signature === "wOF2") {
    return { names: {}, detectedFormat: "woff2" };
  }
  if (signature === "ttcf") {
    if (data.byteLength >= 16) {
      const firstOffset = view.getUint32(12, false);
      if (firstOffset >= 12 && firstOffset + 12 <= data.byteLength) {
        const inner = inspectSfnt(view, firstOffset, data.byteLength);
        return { ...inner, detectedFormat: "truetype" };
      }
    }
    return { names: {}, detectedFormat: "truetype" };
  }
  const detectedFormat = sfntFormat(signature);
  if (!detectedFormat) return { names: {} };
  const result = inspectSfnt(view, 0, data.byteLength);
  return { ...result, detectedFormat };
}
function parseFontNames(data) {
  return inspectFontData(data).names;
}
function sfntFormat(signature) {
  if (signature === "\0\0\0" || signature === "true" || signature === "typ1") {
    return "truetype";
  }
  if (signature === "OTTO") return "opentype";
  return void 0;
}
function inspectSfnt(view, sfntOffset, byteLength) {
  if (sfntOffset + 12 > byteLength) return { names: {} };
  const signature = readTag(view, sfntOffset);
  if (!sfntFormat(signature)) return { names: {} };
  const numTables = view.getUint16(sfntOffset + 4, false);
  if (numTables <= 0 || numTables > 512) return { names: {} };
  let nameTable;
  for (let i = 0; i < numTables; i++) {
    const offset = sfntOffset + 12 + i * 16;
    if (offset + 16 > byteLength) return { names: {} };
    const tag = readTag(view, offset);
    const tableOffset = view.getUint32(offset + 8, false);
    const tableLength = view.getUint32(offset + 12, false);
    if (tableOffset + tableLength > byteLength) continue;
    if (tag === "name") {
      nameTable = { offset: tableOffset, length: tableLength };
      break;
    }
  }
  const names = nameTable ? parseNameTable(view, nameTable.offset, nameTable.length) : {};
  return { names };
}
function parseNameTable(view, tableOffset, tableLength) {
  if (tableLength < 6) return {};
  const format = view.getUint16(tableOffset, false);
  if (format !== 0 && format !== 1) return {};
  const count = view.getUint16(tableOffset + 2, false);
  const stringOffset = view.getUint16(tableOffset + 4, false);
  if (count > 4096) return {};
  const stringsStart = tableOffset + stringOffset;
  const stringsEnd = tableOffset + tableLength;
  const records = [];
  const recordsStart = tableOffset + 6;
  for (let i = 0; i < count; i++) {
    const recordOffset = recordsStart + i * 12;
    if (recordOffset + 12 > tableOffset + tableLength) break;
    const platform = view.getUint16(recordOffset, false);
    const encoding = view.getUint16(recordOffset + 2, false);
    const language = view.getUint16(recordOffset + 4, false);
    const nameId = view.getUint16(recordOffset + 6, false);
    const length = view.getUint16(recordOffset + 8, false);
    const offset = view.getUint16(recordOffset + 10, false);
    const start = stringsStart + offset;
    const end = start + length;
    if (start < tableOffset || end > stringsEnd) continue;
    const text2 = decodeName(view, start, length, platform, encoding).split("\0").join("").trim();
    if (!text2) continue;
    records.push({
      platform,
      encoding,
      language,
      nameId,
      text: text2,
      score: scoreNameRecord(platform, encoding, language)
    });
  }
  const best = (id) => {
    const matches = records.filter((record) => record.nameId === id);
    if (matches.length === 0) return void 0;
    matches.sort((a, b) => b.score - a.score);
    return matches[0]?.text;
  };
  return {
    family: best(NAME_IDS.typographicFamily) ?? best(NAME_IDS.family),
    subfamily: best(NAME_IDS.typographicSubfamily) ?? best(NAME_IDS.subfamily),
    fullName: best(NAME_IDS.fullName),
    version: best(NAME_IDS.version),
    postScriptName: best(NAME_IDS.postScriptName)
  };
}
function decodeName(view, offset, length, platform, encoding) {
  const bytes = new Uint8Array(view.buffer, view.byteOffset + offset, length);
  if (platform === 3 || platform === 0) {
    return decodeUtf16Be(bytes);
  }
  if (platform === 1 && encoding === 0) {
    return new TextDecoder("latin1").decode(bytes);
  }
  return decodeUtf16Be(bytes);
}
function decodeUtf16Be(bytes) {
  try {
    return new TextDecoder("utf-16be").decode(bytes);
  } catch {
    let out = "";
    for (let i = 0; i + 1 < bytes.length; i += 2) {
      out += String.fromCharCode((bytes[i] ?? 0) << 8 | (bytes[i + 1] ?? 0));
    }
    return out;
  }
}
function scoreNameRecord(platform, encoding, language) {
  let score = 0;
  if (platform === 3) score += 100;
  else if (platform === 0) score += 60;
  else if (platform === 1) score += 20;
  if (language === 1033) score += 40;
  if (language === 0) score += 10;
  if (platform === 3 && (encoding === 1 || encoding === 10)) score += 10;
  return score;
}
function readTag(view, offset) {
  let out = "";
  for (let i = 0; i < 4; i++) {
    const code = view.getUint8(offset + i);
    out += code === 0 ? "\0" : String.fromCharCode(code);
  }
  return out;
}
function humanizeFontFilename(filePath) {
  const base = filePath.split(/[\\/]/).pop() ?? filePath;
  const withoutExtension = base.replace(/\.[^.]+$/, "");
  const spaced = withoutExtension.replace(/[_-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  return spaced || "Untitled Font";
}
function sanitizeFamilyName(name) {
  let out = "";
  for (let i = 0; i < name.length; i++) {
    const code = name.charCodeAt(i);
    out += code <= 31 || code === 127 ? " " : name[i];
  }
  return out.replace(/\s+/g, " ").trim();
}

// src/fonts/catalog.ts
var SKIP_DIR_NAMES = /* @__PURE__ */ new Set([".git", "node_modules", ".quartz", ".obsidian", ".trash"]);
var fontMetaCache = /* @__PURE__ */ new Map();
function toPosixPath(value) {
  return value.replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}
function stripSpaces(value) {
  return value.replace(/[\s_-]+/g, "").toLowerCase();
}
function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function stringMap(value) {
  if (!isRecord(value)) return {};
  const result = {};
  for (const [key2, entry] of Object.entries(value)) {
    if (typeof entry === "string") result[toPosixPath(key2)] = entry;
  }
  return result;
}
function directionMap(value) {
  if (!isRecord(value)) return {};
  const valid2 = new Set(FONT_DIRECTIONS);
  const result = {};
  for (const [key2, entry] of Object.entries(value)) {
    if (typeof entry === "string" && valid2.has(entry) && entry !== "ltr") {
      result[toPosixPath(key2)] = entry;
    }
  }
  return result;
}
function booleanTrueMap(value) {
  if (!isRecord(value)) return {};
  const result = {};
  for (const [key2, entry] of Object.entries(value)) {
    if (entry === true) result[toPosixPath(key2)] = true;
  }
  return result;
}
function normalizeSettingsFile(raw3) {
  const loaded = isRecord(raw3) ? raw3 : {};
  const customFonts = [];
  if (Array.isArray(loaded.customFonts)) {
    loaded.customFonts.forEach((entry, index2) => {
      if (!isRecord(entry)) return;
      customFonts.push({
        id: typeof entry.id === "string" ? entry.id : `font-${index2}`,
        name: typeof entry.name === "string" ? entry.name : "",
        path: typeof entry.path === "string" ? toPosixPath(entry.path) : void 0,
        url: typeof entry.url === "string" ? entry.url.trim() : void 0,
        enabled: entry.enabled !== false
      });
    });
  }
  const fonts = [];
  if (Array.isArray(loaded.fonts)) {
    for (const entry of loaded.fonts) {
      if (!isRecord(entry)) continue;
      fonts.push(entry);
    }
  }
  return {
    fontNicknames: stringMap(loaded.fontNicknames),
    fontAliases: stringMap(loaded.fontAliases),
    fontDirections: directionMap(loaded.fontDirections),
    fontDisableHeaderBold: booleanTrueMap(loaded.fontDisableHeaderBold),
    customFonts,
    fonts,
    treeAlignment: loaded.treeAlignment === "left" || loaded.treeAlignment === "center" ? loaded.treeAlignment : void 0
  };
}
function lookupPathMap(map, relPath, uniqueBasenames) {
  const normalized = toPosixPath(relPath);
  if (normalized in map) return map[normalized];
  const lower = normalized.toLowerCase();
  for (const [key2, value] of Object.entries(map)) {
    if (toPosixPath(key2).toLowerCase() === lower) return value;
  }
  const base = path.posix.basename(normalized).toLowerCase();
  if (uniqueBasenames.has(base)) {
    for (const [key2, value] of Object.entries(map)) {
      if (path.posix.basename(toPosixPath(key2)).toLowerCase() === base) {
        return value;
      }
    }
  }
  return void 0;
}
function scanFontDirectory(rootDir, relBase) {
  const resolvedRoot = path.resolve(rootDir);
  if (!fs.existsSync(resolvedRoot)) return [];
  let rootReal;
  try {
    rootReal = fs.realpathSync(resolvedRoot);
  } catch {
    return [];
  }
  const results = [];
  const visitedDirs = /* @__PURE__ */ new Set([rootReal]);
  const walk = (dirAbs, relPrefix) => {
    let entries;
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
      let lstat;
      try {
        lstat = fs.lstatSync(fullPath);
      } catch {
        continue;
      }
      if (lstat.isSymbolicLink()) {
        continue;
      }
      if (lstat.isDirectory()) {
        if (entry.name.startsWith(".")) continue;
        if (fs.existsSync(path.join(fullPath, ".obsidian"))) continue;
        let realSub;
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
          relPath: toPosixPath(nextRel),
          mtimeMs: lstat.mtimeMs,
          size: lstat.size
        });
      }
    }
  };
  walk(resolvedRoot, "");
  return results;
}
function inspectFontFileCached(file) {
  const cached = fontMetaCache.get(file.absPath);
  if (cached && cached.mtimeMs === file.mtimeMs && cached.size === file.size) {
    return cached;
  }
  let family;
  let detectedFormat;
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
  const entry = {
    mtimeMs: file.mtimeMs,
    size: file.size,
    family,
    detectedFormat
  };
  fontMetaCache.set(file.absPath, entry);
  return entry;
}
function resolveSettingsPath(contentDir, explicitPath) {
  const cwd = process.cwd();
  const trimmed = explicitPath.trim();
  if (trimmed) {
    const candidates = path.isAbsolute(trimmed) ? [trimmed] : [
      ...contentDir ? [path.resolve(contentDir, trimmed)] : [],
      path.resolve(cwd, trimmed)
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }
  const probePaths = [];
  if (contentDir) {
    probePaths.push(
      path.resolve(contentDir, "langscape.json"),
      path.resolve(contentDir, ".obsidian", "plugins", "langscape", "data.json")
    );
  }
  probePaths.push(
    path.resolve(cwd, "langscape.json"),
    path.resolve(cwd, ".obsidian", "plugins", "langscape", "data.json")
  );
  for (const candidate of probePaths) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch {
    }
  }
  return null;
}
function loadSettingsFile(filePath) {
  if (!filePath) return normalizeSettingsFile({});
  try {
    const raw3 = fs.readFileSync(filePath, "utf8");
    return normalizeSettingsFile(JSON.parse(raw3));
  } catch {
    return normalizeSettingsFile({});
  }
}
function resolveLocalFontPath(rawPath, contentDir, fontDirs) {
  if (path.isAbsolute(rawPath)) {
    return fs.existsSync(rawPath) ? rawPath : null;
  }
  const candidates = [];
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
    }
  }
  return null;
}
function createFontCatalog(records, treeAlignment) {
  const sorted = records.slice().sort((a, b) => a.displayName.localeCompare(b.displayName));
  const find2 = (name) => {
    const needle = name.trim().toLowerCase();
    if (!needle) return void 0;
    const compact = stripSpaces(needle);
    return sorted.find((r) => (r.nickname ?? "").toLowerCase() === needle) ?? sorted.find(
      (r) => r.id.toLowerCase() === needle || r.className.replace(/^langscape-font-/, "") === needle
    ) ?? sorted.find(
      (r) => r.displayName.toLowerCase() === needle || r.family.toLowerCase() === needle
    ) ?? sorted.find((r) => Boolean(r.nickname && stripSpaces(r.nickname) === compact)) ?? sorted.find(
      (r) => stripSpaces(r.displayName) === compact || stripSpaces(r.family) === compact
    );
  };
  return {
    records: sorted,
    treeAlignment,
    find: find2,
    toCss(assetPrefix) {
      return buildFontFaceCss(sorted, assetPrefix);
    },
    toAssets(assetPrefix) {
      const prefix = normalizeAssetPrefix(assetPrefix);
      const assets = [];
      for (const record of sorted) {
        if (record.source === "vault" && record.absPath && record.assetFile) {
          assets.push({
            from: record.absPath,
            to: `${prefix}/${record.assetFile}`
          });
        }
      }
      return assets;
    }
  };
}
function loadFontCatalog(contentDir, options) {
  const settingsFile = resolveSettingsPath(contentDir, options.settingsPath);
  const settings = loadSettingsFile(settingsFile);
  const explicitFonts = [...settings.fonts, ...options.fonts];
  const discovered = [];
  const seenAbs = /* @__PURE__ */ new Set();
  const addDiscovered = (files) => {
    for (const file of files) {
      const key2 = path.resolve(file.absPath);
      if (seenAbs.has(key2)) continue;
      seenAbs.add(key2);
      discovered.push(file);
    }
  };
  if (contentDir) {
    addDiscovered(scanFontDirectory(contentDir));
  }
  for (const extraDir of options.fontDirs) {
    const resolved = path.isAbsolute(extraDir) ? extraDir : path.resolve(process.cwd(), extraDir);
    addDiscovered(scanFontDirectory(resolved));
  }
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
        size: stat.size
      });
    } catch {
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
        size: stat.size
      });
    } catch {
    }
  }
  const basenameCounts = /* @__PURE__ */ new Map();
  for (const file of discovered) {
    const base = path.posix.basename(file.relPath).toLowerCase();
    basenameCounts.set(base, (basenameCounts.get(base) ?? 0) + 1);
  }
  const uniqueBasenames = new Set(
    [...basenameCounts.entries()].filter(([, count]) => count === 1).map(([base]) => base)
  );
  const customByPath = new Map(
    settings.customFonts.filter((c) => c.enabled && Boolean(c.path)).map((c) => [toPosixPath(c.path).toLowerCase(), c])
  );
  const records = [];
  const usedFamilies = /* @__PURE__ */ new Map();
  const matchedExplicitIndices = /* @__PURE__ */ new Set();
  const addRecord = (record) => {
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
  const findMatchingExplicitOverrides = (file, parsedFamily) => {
    const matched = [];
    const fileLower = file.relPath.toLowerCase();
    const fileBase = path.posix.basename(file.relPath).toLowerCase();
    const fileAbs = path.resolve(file.absPath);
    const parsedLower = parsedFamily.toLowerCase();
    const parsedCompact = stripSpaces(parsedFamily);
    explicitFonts.forEach((opt, index2) => {
      if (opt.url && !opt.path) return;
      let isMatch = false;
      if (opt.path) {
        const optPosix = toPosixPath(opt.path).toLowerCase();
        const optAbs = resolveLocalFontPath(opt.path, contentDir, options.fontDirs);
        if (optPosix === fileLower || optAbs && path.resolve(optAbs) === fileAbs || uniqueBasenames.has(fileBase) && path.posix.basename(optPosix) === fileBase) {
          isMatch = true;
        }
      } else if (opt.name) {
        const nameLower = opt.name.trim().toLowerCase();
        if (nameLower === parsedLower || stripSpaces(nameLower) === parsedCompact) {
          isMatch = true;
        }
      }
      if (isMatch) {
        matchedExplicitIndices.add(index2);
        matched.push(opt);
      }
    });
    return matched;
  };
  for (const file of discovered) {
    const meta = inspectFontFileCached(file);
    const parsedFamily = meta.family || humanizeFontFilename(file.relPath);
    const custom = customByPath.get(file.relPath.toLowerCase()) ?? (uniqueBasenames.has(path.posix.basename(file.relPath).toLowerCase()) ? [...customByPath.values()].find(
      (c) => path.posix.basename(c.path).toLowerCase() === path.posix.basename(file.relPath).toLowerCase()
    ) : void 0);
    const overrides = findMatchingExplicitOverrides(file, parsedFamily);
    if (overrides.some((o) => o.enabled === false)) continue;
    let alias = lookupPathMap(settings.fontAliases, file.relPath, uniqueBasenames)?.trim();
    let nickname = lookupPathMap(settings.fontNicknames, file.relPath, uniqueBasenames)?.trim();
    let direction = lookupPathMap(
      settings.fontDirections,
      file.relPath,
      uniqueBasenames
    );
    let disableHeaderBold = lookupPathMap(
      settings.fontDisableHeaderBold,
      file.relPath,
      uniqueBasenames
    );
    let forcedName = custom?.name?.trim() || void 0;
    let customId = custom?.id;
    for (const opt of overrides) {
      if (opt.alias?.trim()) alias = opt.alias.trim();
      if (opt.name?.trim()) forcedName = opt.name.trim();
      if (opt.nickname !== void 0) nickname = opt.nickname.trim() || void 0;
      if (opt.direction !== void 0) direction = normalizeFontDirection(opt.direction);
      if (opt.disableHeaderBold !== void 0) disableHeaderBold = opt.disableHeaderBold;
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
      nickname: nickname || void 0,
      direction: direction && direction !== "ltr" ? direction : void 0,
      disableHeaderBold: disableHeaderBold === true || void 0,
      customId
    });
  }
  for (const custom of settings.customFonts) {
    if (!custom.enabled || custom.path || !custom.url) continue;
    const displayName = sanitizeFamilyName(custom.name) || humanizeFontFilename(custom.url);
    const id = makeFontId(custom.url, displayName);
    const rawDir = settings.fontDirections[custom.id];
    const direction = rawDir ? normalizeFontDirection(rawDir) : void 0;
    addRecord({
      id,
      family: displayName,
      displayName,
      className: classNameForId(id),
      source: "url",
      url: custom.url,
      format: fontFormatFromPath(custom.url),
      nickname: settings.fontNicknames[custom.id]?.trim() || void 0,
      direction: direction && direction !== "ltr" ? direction : void 0,
      disableHeaderBold: settings.fontDisableHeaderBold[custom.id] === true || void 0,
      customId: custom.id
    });
  }
  explicitFonts.forEach((opt, index2) => {
    if (matchedExplicitIndices.has(index2) || opt.enabled === false) return;
    if (!opt.url) return;
    const url = opt.url.trim();
    if (!url) return;
    const displayName = sanitizeFamilyName(opt.alias || opt.name || "") || humanizeFontFilename(url);
    const id = makeFontId(url, displayName);
    const direction = opt.direction ? normalizeFontDirection(opt.direction) : void 0;
    addRecord({
      id,
      family: displayName,
      displayName,
      className: classNameForId(id),
      source: "url",
      url,
      format: fontFormatFromPath(url),
      nickname: opt.nickname?.trim() || void 0,
      direction: direction && direction !== "ltr" ? direction : void 0,
      disableHeaderBold: opt.disableHeaderBold === true || void 0,
      customId: opt.id
    });
  });
  return createFontCatalog(records, settings.treeAlignment);
}

// node_modules/unist-util-is/lib/index.js
var convert = (
  // Note: overloads in JSDoc can’t yet use different `@template`s.
  /**
   * @type {(
   *   (<Condition extends string>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & {type: Condition}) &
   *   (<Condition extends Props>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & Condition) &
   *   (<Condition extends TestFunction>(test: Condition) => (node: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node & Predicate<Condition, Node>) &
   *   ((test?: null | undefined) => (node?: unknown, index?: number | null | undefined, parent?: Parent | null | undefined, context?: unknown) => node is Node) &
   *   ((test?: Test) => Check)
   * )}
   */
  /**
   * @param {Test} [test]
   * @returns {Check}
   */
  (function(test) {
    if (test === null || test === void 0) {
      return ok;
    }
    if (typeof test === "function") {
      return castFactory(test);
    }
    if (typeof test === "object") {
      return Array.isArray(test) ? anyFactory(test) : (
        // Cast because `ReadonlyArray` goes into the above but `isArray`
        // narrows to `Array`.
        propertiesFactory(
          /** @type {Props} */
          test
        )
      );
    }
    if (typeof test === "string") {
      return typeFactory(test);
    }
    throw new Error("Expected function, string, or object as test");
  })
);
function anyFactory(tests) {
  const checks3 = [];
  let index2 = -1;
  while (++index2 < tests.length) {
    checks3[index2] = convert(tests[index2]);
  }
  return castFactory(any);
  function any(...parameters) {
    let index3 = -1;
    while (++index3 < checks3.length) {
      if (checks3[index3].apply(this, parameters)) return true;
    }
    return false;
  }
}
function propertiesFactory(check) {
  const checkAsRecord = (
    /** @type {Record<string, unknown>} */
    check
  );
  return castFactory(all3);
  function all3(node2) {
    const nodeAsRecord = (
      /** @type {Record<string, unknown>} */
      /** @type {unknown} */
      node2
    );
    let key2;
    for (key2 in check) {
      if (nodeAsRecord[key2] !== checkAsRecord[key2]) return false;
    }
    return true;
  }
}
function typeFactory(check) {
  return castFactory(type);
  function type(node2) {
    return node2 && node2.type === check;
  }
}
function castFactory(testFunction) {
  return check;
  function check(value, index2, parent) {
    return Boolean(
      looksLikeANode(value) && testFunction.call(
        this,
        value,
        typeof index2 === "number" ? index2 : void 0,
        parent || void 0
      )
    );
  }
}
function ok() {
  return true;
}
function looksLikeANode(value) {
  return value !== null && typeof value === "object" && "type" in value;
}

// node_modules/unist-util-visit-parents/lib/color.node.js
function color(d) {
  return "\x1B[33m" + d + "\x1B[39m";
}

// node_modules/unist-util-visit-parents/lib/index.js
var empty = [];
var CONTINUE = true;
var EXIT = false;
var SKIP = "skip";
function visitParents(tree, testOrEnterOrVisitors, enterOrVisitorsOrReverse, reverse) {
  if (!tree || typeof tree !== "object") {
    throw new Error("Unexpected value `" + tree + "` for `tree`, expected node");
  }
  let preorder = true;
  let check;
  let visitors;
  let enter;
  let exit;
  if (typeof enterOrVisitorsOrReverse === "function" || enterOrVisitorsOrReverse && typeof enterOrVisitorsOrReverse === "object") {
    check = /** @type {Test} */
    testOrEnterOrVisitors;
    visitors = enterOrVisitorsOrReverse;
    if (reverse) preorder = false;
  } else {
    visitors = /** @type {Visitors | Visitor} */
    testOrEnterOrVisitors;
    if (enterOrVisitorsOrReverse) preorder = false;
  }
  if (typeof visitors === "function") {
    enter = visitors;
  } else if (visitors && typeof visitors === "object") {
    if (visitors.enter === null || visitors.enter === void 0) ; else if (typeof visitors.enter === "function") {
      enter = visitors.enter;
    } else {
      throw new Error(
        "Unexpected value `" + visitors.enter + "` for `visitors.enter`, expected optional visitor"
      );
    }
    if (typeof visitors.exit === "function") {
      exit = visitors.exit;
    } else {
      throw new Error(
        "Unexpected value `" + visitors.exit + "` for `visitors.exit`, expected visitor (pass a visitor directly if you only want an enter visitor)"
      );
    }
  } else {
    throw new Error(
      "Unexpected value `" + visitors + "` for `enter` or `visitors`, expected visitor or object with visitors"
    );
  }
  const is2 = convert(check);
  const step = preorder ? 1 : -1;
  factory(tree, void 0, [])();
  function factory(node2, index2, parents) {
    const value = (
      /** @type {Record<string, unknown>} */
      node2 && typeof node2 === "object" ? node2 : {}
    );
    if (typeof value.type === "string") {
      const name = (
        // `hast`
        typeof value.tagName === "string" ? value.tagName : (
          // `xast`
          typeof value.name === "string" ? value.name : void 0
        )
      );
      Object.defineProperty(visit2, "name", {
        value: "node (" + color(node2.type + (name ? "<" + name + ">" : "")) + ")"
      });
    }
    return visit2;
    function visit2() {
      const matches = !check || is2(node2, index2, parents[parents.length - 1] || void 0);
      let result = empty;
      if (enter && matches) {
        result = toResult(enter(node2, parents, index2));
        if (result[0] === EXIT) {
          return result;
        }
      }
      if ("children" in node2 && node2.children) {
        const nodeAsParent = (
          /** @type {UnistParent} */
          node2
        );
        if (nodeAsParent.children && result[0] !== SKIP) {
          let offset = (preorder ? -1 : nodeAsParent.children.length) + step;
          const grandparents = [...parents, nodeAsParent];
          while (offset > -1 && offset < nodeAsParent.children.length) {
            const child = nodeAsParent.children[offset];
            const subresult = factory(child, offset, grandparents)();
            if (subresult[0] === EXIT) {
              return subresult;
            }
            offset = typeof subresult[1] === "number" ? subresult[1] : offset + step;
          }
        }
      }
      if (exit && matches) {
        const exitResult = toResult(exit(node2, parents, index2));
        if (exitResult[0] === SKIP) {
          throw new Error(
            "Unexpected value `" + exitResult[0] + "` from `exit`, expected `CONTINUE`, `EXIT`, index, or nothing"
          );
        }
        if (exitResult[0] === EXIT || typeof exitResult[1] === "number") {
          return exitResult;
        }
      }
      return result;
    }
  }
}
function toResult(value) {
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value === "number") {
    return [CONTINUE, value];
  }
  return value === null || value === void 0 ? empty : [value];
}

// node_modules/unist-util-visit/lib/index.js
function visit(tree, testOrEnterOrVisitors, enterOrVisitorsOrReverse, maybeReverse) {
  let check;
  let visitors;
  let reverse;
  if (typeof enterOrVisitorsOrReverse === "function" || enterOrVisitorsOrReverse && typeof enterOrVisitorsOrReverse === "object") {
    check = /** @type {Test} */
    testOrEnterOrVisitors;
    visitors = enterOrVisitorsOrReverse;
    reverse = maybeReverse;
  } else {
    visitors = /** @type {Visitor | Visitors} */
    testOrEnterOrVisitors;
    reverse = enterOrVisitorsOrReverse;
  }
  if (typeof visitors === "function") {
    visitParents(tree, check, wrap(visitors), reverse);
  } else {
    visitParents(tree, check, wrapVisitors(visitors), reverse);
  }
}
function wrapVisitors(visitors) {
  if (!visitors || typeof visitors !== "object") return visitors;
  return {
    enter: typeof visitors.enter === "function" ? wrap(visitors.enter) : visitors.enter,
    exit: typeof visitors.exit === "function" ? wrap(visitors.exit) : visitors.exit
  };
}
function wrap(visitor) {
  return overload;
  function overload(node2, parents, index2) {
    return visitor(node2, index2, parents[parents.length - 1]);
  }
}

// src/fonts/spans.ts
var BRACE_OPEN = "{font:";
var TRIPLE_OPEN = "'''";
function hasFontMarkup(text2) {
  return text2.includes("{font:") || /\{\s*[^{}:\n]+\s*:/.test(text2) || text2.includes(TRIPLE_OPEN) || text2.includes("\\'''");
}
function findFontSpans(text2, options = {}) {
  const includeEmpty = options.includeEmpty ?? false;
  const checkEscapes = options.checkBackslashEscapes ?? true;
  const { resolve, canStart } = options;
  const spans = [];
  let cursor = 0;
  while (cursor < text2.length) {
    const brace = text2.indexOf("{", cursor);
    const triple = text2.indexOf(TRIPLE_OPEN, cursor);
    if (brace < 0 && triple < 0) break;
    let parsed;
    let next;
    if (brace >= 0 && (triple < 0 || brace < triple)) {
      next = brace + 1;
      if ((!checkEscapes || !isEscaped(text2, brace)) && (!canStart || canStart(brace))) {
        parsed = text2.startsWith(BRACE_OPEN, brace) ? parseBraceSpan(text2, brace, resolve) : parseNamedBraceSpan(text2, brace, includeEmpty, resolve);
      }
    } else {
      next = triple + TRIPLE_OPEN.length;
      if ((!checkEscapes || !isEscaped(text2, triple)) && (!canStart || canStart(triple))) {
        parsed = parseTripleSpan(text2, triple, includeEmpty, resolve);
      }
    }
    if (parsed) {
      spans.push(parsed);
      cursor = parsed.end;
    } else {
      cursor = next;
    }
  }
  return spans;
}
function findUnclosedFontOpener(text2, resolve, expectedName, canStart, checkBackslashEscapes = true) {
  let cursor = 0;
  while (cursor < text2.length) {
    const brace = text2.indexOf("{", cursor);
    const triple = text2.indexOf(TRIPLE_OPEN, cursor);
    if (brace < 0 && triple < 0) break;
    if (brace >= 0 && (triple < 0 || brace < triple)) {
      if ((!checkBackslashEscapes || !isEscaped(text2, brace)) && (!canStart || canStart(brace))) {
        if (text2.startsWith(BRACE_OPEN, brace)) {
          const pipe = text2.indexOf("|", brace + BRACE_OPEN.length);
          if (pipe >= 0) {
            const name = text2.slice(brace + BRACE_OPEN.length, pipe).trim();
            const close = text2.indexOf("}", pipe + 1);
            if (name && !/[{}|\r\n]/.test(name) && (!expectedName || name === expectedName) && resolve(name)) {
              if (close >= 0) {
                cursor = close + 1;
                continue;
              }
              return { name, start: brace, contentStart: pipe + 1, closeToken: "}" };
            }
          }
        } else {
          const colon = text2.indexOf(":", brace + 1);
          if (colon >= 0) {
            const name = text2.slice(brace + 1, colon).trim();
            const close = text2.indexOf("}", colon + 1);
            if (name && !/[{}|\r\n"']/.test(name) && (!expectedName || name === expectedName) && resolve(name)) {
              if (close >= 0) {
                cursor = close + 1;
                continue;
              }
              let contentStart = colon + 1;
              while (contentStart < text2.length && (text2[contentStart] === " " || text2[contentStart] === "	")) {
                contentStart++;
              }
              if (contentStart < text2.length && text2[contentStart] === "\r") contentStart++;
              if (contentStart < text2.length && text2[contentStart] === "\n") contentStart++;
              return { name, start: brace, contentStart, closeToken: "}" };
            }
          }
        }
      }
      cursor = brace + 1;
    } else {
      if ((!checkBackslashEscapes || !isEscaped(text2, triple)) && (!canStart || canStart(triple))) {
        const close = text2.indexOf(TRIPLE_OPEN, triple + TRIPLE_OPEN.length);
        const tail = text2.slice(triple + TRIPLE_OPEN.length);
        const sep = tail.search(/\s/);
        if (sep > 0) {
          const name = tail.slice(0, sep).trim();
          if (name && !/[{}|\r\n']/.test(name) && (!expectedName || name === expectedName) && resolve(name)) {
            if (close >= 0) {
              cursor = close + TRIPLE_OPEN.length;
              continue;
            }
            let offset = sep;
            while (offset < tail.length && (tail[offset] === " " || tail[offset] === "	")) {
              offset++;
            }
            if (offset < tail.length && tail[offset] === "\r") offset++;
            if (offset < tail.length && tail[offset] === "\n") offset++;
            return {
              name,
              start: triple,
              contentStart: triple + TRIPLE_OPEN.length + offset,
              closeToken: "'''"
            };
          }
        }
      }
      cursor = triple + TRIPLE_OPEN.length;
    }
  }
  return null;
}
function parseNamedBraceSpan(text2, open, includeEmpty = false, resolve) {
  const colon = text2.indexOf(":", open + 1);
  if (colon < 0) return void 0;
  const name = text2.slice(open + 1, colon).trim();
  if (!name || /[{}|\r\n"']/.test(name)) return void 0;
  if (resolve && !resolve(name)) return void 0;
  const close = text2.indexOf("}", colon + 1);
  if (close < 0) return void 0;
  let contentStart = colon + 1;
  let contentEnd = close;
  if (includeEmpty) {
    if (contentStart < close && text2[contentStart] === " ") contentStart++;
  } else {
    while (contentStart < contentEnd && (text2[contentStart] === " " || text2[contentStart] === "	")) {
      contentStart++;
    }
    if (contentStart < contentEnd && text2[contentStart] === "\r") contentStart++;
    if (contentStart < contentEnd && text2[contentStart] === "\n") contentStart++;
    if (contentEnd > contentStart && text2[contentEnd - 1] === "\n") {
      contentEnd--;
      if (contentEnd > contentStart && text2[contentEnd - 1] === "\r") contentEnd--;
    }
  }
  const content = text2.slice(contentStart, contentEnd);
  if (!includeEmpty && !content.trim()) return void 0;
  return {
    start: open,
    end: close + 1,
    contentStart,
    contentEnd,
    name,
    content
  };
}
function parseBraceSpan(text2, open, resolve) {
  const pipe = text2.indexOf("|", open + BRACE_OPEN.length);
  if (pipe < 0) return void 0;
  const name = text2.slice(open + BRACE_OPEN.length, pipe).trim();
  if (!name || /[{}|\r\n]/.test(name)) return void 0;
  if (resolve && !resolve(name)) return void 0;
  const close = text2.indexOf("}", pipe + 1);
  if (close < 0) return void 0;
  const content = text2.slice(pipe + 1, close);
  return {
    start: open,
    end: close + 1,
    contentStart: pipe + 1,
    contentEnd: close,
    name,
    content
  };
}
function parseTripleSpan(text2, open, includeEmpty = false, resolve) {
  const close = text2.indexOf(TRIPLE_OPEN, open + TRIPLE_OPEN.length);
  if (close < 0) return void 0;
  const inner = text2.slice(open + TRIPLE_OPEN.length, close);
  if (!inner) return void 0;
  const separator = inner.search(/\s/);
  if (separator <= 0) return void 0;
  const name = inner.slice(0, separator).trim();
  if (!name || /[{}|\r\n']/.test(name)) return void 0;
  if (resolve && !resolve(name)) return void 0;
  let contentOffset = separator;
  while (contentOffset < inner.length && (inner[contentOffset] === " " || inner[contentOffset] === "	")) {
    contentOffset++;
  }
  if (!includeEmpty) {
    if (contentOffset < inner.length && inner[contentOffset] === "\r") contentOffset++;
    if (contentOffset < inner.length && inner[contentOffset] === "\n") contentOffset++;
  }
  const content = inner.slice(contentOffset);
  if (!content.trim()) return void 0;
  return {
    start: open,
    end: close + TRIPLE_OPEN.length,
    contentStart: open + TRIPLE_OPEN.length + contentOffset,
    contentEnd: close,
    name,
    content
  };
}
function parseFontSpanSegments(text2, resolve, canStart, checkBackslashEscapes = true) {
  const spans = findFontSpans(text2, { resolve, canStart, checkBackslashEscapes });
  const cleanText = (s) => checkBackslashEscapes ? unescapeOpeners(s) : s;
  if (spans.length === 0) return [{ type: "text", text: cleanText(text2) }];
  const segments = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ type: "text", text: cleanText(text2.slice(cursor, span.start)) });
    }
    segments.push({ type: "span", text: span.content, name: span.name });
    cursor = span.end;
  }
  if (cursor < text2.length) {
    segments.push({ type: "text", text: cleanText(text2.slice(cursor)) });
  }
  return segments;
}
function formatFontSpan(name, content = "") {
  const safeName = name.trim().replace(/\s+/g, "-").replace(/[{}|'":\r\n]/g, "") || "font";
  const safeContent = content.replace(/\r\n?/g, "\n").replace(/\}/g, " ").trim();
  return `{${safeName}: ${safeContent}}`;
}
function isEscaped(text2, index2) {
  let backslashes = 0;
  for (let i = index2 - 1; i >= 0 && text2[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}
function unescapeOpeners(text2) {
  return text2.replace(/\\(\{font:)/g, "$1").replace(/\\(\{[^{}\n]+:)/g, "$1").replace(/\\'''/g, "'''");
}

// src/fonts/plugin.ts
var BLOCK_CONTAINER_TYPES = /* @__PURE__ */ new Set([
  "root",
  "blockquote",
  "callout",
  "listItem"
]);
var SKIP_MDAST_TYPES = /* @__PURE__ */ new Set([
  "code",
  "inlineCode",
  "math",
  "inlineMath",
  "html",
  "yaml",
  "toml",
  "langscapeTree",
  "langscapeFontSpan",
  "langscapeFontBlock",
  "langscapeFontText"
]);
var INLINE_BLOCK_TYPES = /* @__PURE__ */ new Set([
  "paragraph",
  "heading",
  "tableCell",
  "calloutTitle"
]);
var RAW_TAG = "langscape-raw";
var ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;
function escapedOffsetsForTextNode(node2, source) {
  const escaped = /* @__PURE__ */ new Set();
  if (source === null || node2.position?.start.offset === void 0 || node2.position?.end.offset === void 0) {
    return escaped;
  }
  const raw3 = source.slice(node2.position.start.offset, node2.position.end.offset);
  const value = node2.value;
  if (!raw3.includes("\\")) return escaped;
  let r = 0;
  let v = 0;
  while (r < raw3.length && v < value.length) {
    if (raw3[r] === "\r" && raw3[r + 1] === "\n" && value[v] === "\n") {
      r += 2;
      v += 1;
      continue;
    }
    if (raw3[r] === "\\" && r + 1 < raw3.length && ASCII_PUNCTUATION.test(raw3[r + 1]) && raw3[r + 1] === value[v]) {
      escaped.add(v);
      r += 2;
      v += 1;
      continue;
    }
    if (raw3[r] === value[v]) {
      r += 1;
      v += 1;
      continue;
    }
    const nextMatch = raw3.indexOf(value[v], r);
    if (nextMatch >= 0 && nextMatch - r <= 12) {
      r = nextMatch + 1;
      v += 1;
    } else {
      r += 1;
    }
  }
  return escaped;
}
function makeProtectedTextNode(value) {
  return {
    type: "langscapeFontText",
    value,
    data: {
      hName: RAW_TAG,
      hChildren: [{ type: "text", value }]
    }
  };
}
function protectTextDescendants(node2) {
  if (SKIP_MDAST_TYPES.has(node2.type) && node2.type !== "langscapeFontSpan" && node2.type !== "langscapeFontBlock") {
    return;
  }
  if (!("children" in node2) || !Array.isArray(node2.children)) return;
  const parent = node2;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (!child) continue;
    if (child.type === "text") {
      parent.children[i] = makeProtectedTextNode(child.value);
    } else if (!SKIP_MDAST_TYPES.has(child.type)) {
      protectTextDescendants(child);
    }
  }
}
function collectVirtualPieces(container, source = null) {
  const pieces = [];
  let text2 = "";
  const escaped = /* @__PURE__ */ new Set();
  const walk = (parent) => {
    for (const child of parent.children) {
      if (child.type === "text") {
        if (!child.value) continue;
        const start = text2.length;
        text2 += child.value;
        pieces.push({ kind: "text", parent, node: child, start, end: text2.length });
        if (source !== null) {
          for (const local of escapedOffsetsForTextNode(child, source)) {
            escaped.add(start + local);
          }
        }
        continue;
      }
      if (child.type === "break") {
        const start = text2.length;
        text2 += "\n";
        pieces.push({ kind: "break", parent, node: child, start, end: start + 1 });
        continue;
      }
      if (SKIP_MDAST_TYPES.has(child.type)) {
        text2 += "\uFFFC";
        continue;
      }
      if ("children" in child && Array.isArray(child.children)) {
        walk(child);
      } else {
        text2 += "\uFFFC";
      }
    }
  };
  walk(container);
  return { pieces, text: text2, escaped };
}
function deleteVirtualRange(pieces, from, to) {
  if (to <= from) return;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const piece = pieces[i];
    if (!piece) continue;
    const overlapStart = Math.max(from, piece.start);
    const overlapEnd = Math.min(to, piece.end);
    if (overlapEnd <= overlapStart) continue;
    if (piece.kind === "break") {
      const idx = piece.parent.children.indexOf(piece.node);
      if (idx >= 0) piece.parent.children.splice(idx, 1);
    } else {
      const textNode = piece.node;
      const localStart = overlapStart - piece.start;
      const localEnd = overlapEnd - piece.start;
      textNode.value = textNode.value.slice(0, localStart) + textNode.value.slice(localEnd);
      if (textNode.value.length === 0) {
        const idx = piece.parent.children.indexOf(piece.node);
        if (idx >= 0) piece.parent.children.splice(idx, 1);
      }
    }
  }
}
function isBlockEmpty(node2) {
  if (node2.type === "text") return node2.value.trim().length === 0;
  if (node2.type === "break") return true;
  if (node2.type === "image" || node2.type === "html" || node2.type === "thematicBreak" || node2.type === "code" || node2.type === "inlineCode") {
    return false;
  }
  if ("children" in node2 && Array.isArray(node2.children)) {
    return node2.children.every((child) => isBlockEmpty(child));
  }
  return false;
}
function splitDirectChildrenAtOffset(container, splitOffset) {
  let cursor = 0;
  const measure = (node2) => {
    if (node2.type === "text") return node2.value.length;
    if (node2.type === "break") return 1;
    if (SKIP_MDAST_TYPES.has(node2.type)) return 1;
    if ("children" in node2 && Array.isArray(node2.children)) {
      let total = 0;
      for (const c of node2.children) total += measure(c);
      return total;
    }
    return 1;
  };
  const left = [];
  const right = [];
  let splitDone = false;
  for (const child of container.children) {
    if (splitDone) {
      right.push(child);
      continue;
    }
    const len = measure(child);
    const childStart = cursor;
    const childEnd = cursor + len;
    cursor = childEnd;
    if (splitOffset <= childStart) {
      splitDone = true;
      right.push(child);
      continue;
    }
    if (splitOffset >= childEnd) {
      left.push(child);
      continue;
    }
    if (child.type === "text") {
      const local = splitOffset - childStart;
      const before = child.value.slice(0, local);
      const after = child.value.slice(local);
      if (before) left.push({ type: "text", value: before });
      if (after) right.push({ type: "text", value: after });
      splitDone = true;
      continue;
    }
    if ("children" in child && Array.isArray(child.children) && !SKIP_MDAST_TYPES.has(child.type)) {
      const inner = splitDirectChildrenAtOffset(child, splitOffset - childStart);
      if (!inner) return null;
      if (inner.left.length > 0) {
        left.push({ ...child, children: inner.left });
      }
      if (inner.right.length > 0) {
        right.push({ ...child, children: inner.right });
      }
      splitDone = true;
      continue;
    }
    return null;
  }
  return { left, right };
}
function transformMultiBlockSpans(container, catalog, source) {
  const resolve = (name) => Boolean(catalog.find(name));
  let i = 0;
  while (i < container.children.length) {
    const startChild = container.children[i];
    if (!startChild || SKIP_MDAST_TYPES.has(startChild.type) || !("children" in startChild) || !Array.isArray(startChild.children)) {
      i++;
      continue;
    }
    if (BLOCK_CONTAINER_TYPES.has(startChild.type) || startChild.type === "list" || startChild.type === "table") {
      i++;
      continue;
    }
    const startParent = startChild;
    const startCollected = collectVirtualPieces(startParent, source);
    const hasSourcePos = source !== null && startChild.position?.start.offset !== void 0;
    const opener = findUnclosedFontOpener(
      startCollected.text,
      resolve,
      void 0,
      (offset) => !startCollected.escaped.has(offset),
      !hasSourcePos
    );
    if (!opener) {
      i++;
      continue;
    }
    const record = catalog.find(opener.name);
    if (!record) {
      i++;
      continue;
    }
    let closeChildIndex = -1;
    let closeOffset = -1;
    for (let j = i + 1; j < container.children.length; j++) {
      const candidate = container.children[j];
      if (!candidate || SKIP_MDAST_TYPES.has(candidate.type) || BLOCK_CONTAINER_TYPES.has(candidate.type) || candidate.type === "list" || candidate.type === "table" || !("children" in candidate)) {
        continue;
      }
      const collected = collectVirtualPieces(candidate);
      const idx = collected.text.indexOf(opener.closeToken);
      if (idx >= 0) {
        closeChildIndex = j;
        closeOffset = idx;
        break;
      }
    }
    if (closeChildIndex < 0) {
      i++;
      continue;
    }
    const closeChild = container.children[closeChildIndex];
    const middleChildren = container.children.slice(i + 1, closeChildIndex);
    const hasPrefix = startCollected.text.slice(0, opener.start).trim().length > 0;
    deleteVirtualRange(startCollected.pieces, opener.start, opener.contentStart);
    const closeCollected = collectVirtualPieces(closeChild, source);
    const closeEnd = closeOffset + opener.closeToken.length;
    const hasSuffix = closeCollected.text.slice(closeEnd).trim().length > 0;
    let closeDeleteStart = closeOffset;
    if (!hasSuffix && closeDeleteStart > 0 && closeCollected.text[closeDeleteStart - 1] === "\n") {
      closeDeleteStart--;
      if (closeDeleteStart > 0 && closeCollected.text[closeDeleteStart - 1] === "\r") {
        closeDeleteStart--;
      }
    }
    deleteVirtualRange(closeCollected.pieces, closeDeleteStart, closeEnd);
    const replacement = [];
    const wrappedChildren = [];
    if (hasPrefix) {
      const split = splitDirectChildrenAtOffset(startParent, opener.start);
      if (split) {
        startParent.children = split.left;
        if (!isBlockEmpty(startChild)) replacement.push(startChild);
        if (split.right.length > 0) {
          const tailBlock = { ...startChild, children: split.right };
          if (!isBlockEmpty(tailBlock)) wrappedChildren.push(tailBlock);
        }
      } else {
        if (!isBlockEmpty(startChild)) wrappedChildren.push(startChild);
      }
    } else if (!isBlockEmpty(startChild)) {
      wrappedChildren.push(startChild);
    }
    for (const mid of middleChildren) {
      wrappedChildren.push(mid);
    }
    let suffixBlock = null;
    if (hasSuffix) {
      const split = splitDirectChildrenAtOffset(closeChild, closeOffset);
      if (split) {
        if (split.left.length > 0) {
          const headBlock = { ...closeChild, children: split.left };
          if (!isBlockEmpty(headBlock)) wrappedChildren.push(headBlock);
        }
        closeChild.children = split.right;
        if (!isBlockEmpty(closeChild)) {
          suffixBlock = closeChild;
        }
      } else {
        if (!isBlockEmpty(closeChild)) {
          wrappedChildren.push(closeChild);
        }
      }
    } else if (!isBlockEmpty(closeChild)) {
      wrappedChildren.push(closeChild);
    }
    const wrapper = {
      type: "langscapeFontBlock",
      data: {
        hName: "div",
        hProperties: fontElementProperties(record, true, false)
      },
      children: wrappedChildren
    };
    protectTextDescendants(wrapper);
    replacement.push(wrapper);
    if (suffixBlock) replacement.push(suffixBlock);
    container.children.splice(i, closeChildIndex - i + 1, ...replacement);
    i += replacement.length;
  }
  for (const child of container.children) {
    if (!child || SKIP_MDAST_TYPES.has(child.type)) continue;
    if (BLOCK_CONTAINER_TYPES.has(child.type) && "children" in child) {
      transformMultiBlockSpans(child, catalog, source);
    } else if (child.type === "list" && "children" in child) {
      for (const item of child.children) {
        if ("children" in item) transformMultiBlockSpans(item, catalog, source);
      }
    }
  }
}
function transformInlineCrossNodeSpans(container, catalog, source) {
  const resolve = (name) => Boolean(catalog.find(name));
  const isBlockHost = INLINE_BLOCK_TYPES.has(container.type);
  for (let guard = 0; guard < 200; guard++) {
    const { pieces, text: text2, escaped } = collectVirtualPieces(container, source);
    if (pieces.length <= 1 || !hasFontMarkup(text2)) break;
    const hasSourcePos = source !== null && pieces.some((p2) => p2.node.position?.start.offset !== void 0);
    const spans = findFontSpans(text2, {
      resolve,
      canStart: (offset) => !escaped.has(offset),
      checkBackslashEscapes: !hasSourcePos
    }).filter((span2) => {
      const startPiece = pieces.find((p2) => span2.start >= p2.start && span2.start < p2.end);
      const endPiece = pieces.find((p2) => span2.end > p2.start && span2.end <= p2.end);
      return Boolean(startPiece && endPiece && startPiece !== endPiece);
    });
    if (spans.length === 0) break;
    const span = spans[spans.length - 1];
    if (!span) break;
    const record = catalog.find(span.name);
    if (!record) break;
    const isStandalone = isBlockHost && text2.slice(0, span.start).trim().length === 0 && text2.slice(span.end).trim().length === 0;
    const isMultiline = span.content.includes("\n");
    const hasBr = pieces.some(
      (piece) => piece.kind === "break" && piece.start >= span.contentStart && piece.end <= span.contentEnd
    );
    const isBlock = isStandalone && (isMultiline || fontDirection(record) !== "ltr");
    deleteVirtualRange(pieces, span.contentEnd, span.end);
    const afterClose = splitDirectChildrenAtOffset(container, span.contentEnd);
    if (!afterClose) break;
    const rightTail = afterClose.right;
    container.children = afterClose.left;
    const splitOpen = splitDirectChildrenAtOffset(container, span.contentStart);
    if (!splitOpen) {
      container.children = [...afterClose.left, ...rightTail];
      break;
    }
    const spanChildren = splitOpen.right;
    container.children = splitOpen.left;
    const prefixCollected = collectVirtualPieces(container);
    deleteVirtualRange(prefixCollected.pieces, span.start, prefixCollected.text.length);
    const wrapped = {
      type: "langscapeFontSpan",
      data: {
        hName: "span",
        hProperties: fontElementProperties(record, isBlock, isMultiline && !hasBr)
      },
      children: spanChildren
    };
    protectTextDescendants(wrapped);
    container.children = [
      ...container.children,
      wrapped,
      ...rightTail
    ];
  }
}
function transformTextNodeSpans(parent, catalog, source) {
  const resolve = (name) => Boolean(catalog.find(name));
  const isBlockHost = INLINE_BLOCK_TYPES.has(parent.type);
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (!child || SKIP_MDAST_TYPES.has(child.type)) continue;
    if (child.type === "text") {
      const raw3 = child.value;
      if (!hasFontMarkup(raw3)) continue;
      const escaped = escapedOffsetsForTextNode(child, source);
      const hasSourcePos = source !== null && child.position?.start.offset !== void 0;
      const segments = parseFontSpanSegments(
        raw3,
        resolve,
        (offset) => !escaped.has(offset),
        !hasSourcePos
      );
      if (segments.length === 1 && segments[0]?.type === "text") {
        const unescaped = segments[0].text;
        if (unescaped !== raw3) child.value = unescaped;
        continue;
      }
      const onlyTextInParent = isBlockHost && parent.children.length === 1;
      const replacement = [];
      for (const segment of segments) {
        if (segment.type === "text") {
          if (segment.text) {
            replacement.push({ type: "text", value: segment.text });
          }
          continue;
        }
        const record = segment.name ? catalog.find(segment.name) : void 0;
        if (!record) {
          replacement.push({ type: "text", value: unescapeOpeners(segment.text) });
          continue;
        }
        const isMultiline = segment.text.includes("\n");
        const isStandalone = onlyTextInParent && segments.every((seg) => seg === segment || seg.type === "text" && !seg.text.trim());
        const isBlock = isStandalone && (isMultiline || fontDirection(record) !== "ltr");
        const spanNode = {
          type: "langscapeFontSpan",
          data: {
            hName: "span",
            hProperties: fontElementProperties(record, isBlock, isMultiline)
          },
          children: [makeProtectedTextNode(segment.text)]
        };
        replacement.push(spanNode);
      }
      parent.children.splice(i, 1, ...replacement);
      i += replacement.length - 1;
      continue;
    }
    if ("children" in child && Array.isArray(child.children)) {
      if (INLINE_BLOCK_TYPES.has(child.type)) {
        transformInlineCrossNodeSpans(child, catalog, source);
      }
      transformTextNodeSpans(child, catalog, source);
    }
  }
}
function applyFrontmatterFont(file, catalog) {
  const frontmatter = file.data.frontmatter;
  if (!frontmatter || typeof frontmatter !== "object") return void 0;
  const requested = frontmatter["langscape-font"] ?? frontmatter["langscape_font"];
  if (typeof requested !== "string" || !requested.trim()) return void 0;
  const record = catalog.find(requested);
  if (!record) return void 0;
  file.data.langscapeFont = record;
  const existing = Array.isArray(frontmatter.cssclasses) ? frontmatter.cssclasses.filter((c) => typeof c === "string") : typeof frontmatter.cssclasses === "string" && frontmatter.cssclasses.trim() ? [frontmatter.cssclasses.trim()] : [];
  const merged = [...existing];
  for (const cls of noteFontCssClasses(record)) {
    if (!merged.includes(cls)) merged.push(cls);
  }
  frontmatter.cssclasses = merged;
  return record;
}
function remarkLangscapeFonts(getCatalog) {
  return () => (tree, file) => {
    const catalog = getCatalog();
    if (catalog.records.length === 0) return;
    const source = typeof file.value === "string" || Buffer.isBuffer(file.value) ? String(file.value) : null;
    applyFrontmatterFont(file, catalog);
    transformMultiBlockSpans(tree, catalog, source);
    transformTextNodeSpans(tree, catalog, source);
  };
}
var rehypeUnwrapLangscapeRaw = () => (tree) => {
  visit(tree, "element", (node2, index2, parent) => {
    if (node2.tagName !== RAW_TAG || index2 === void 0 || !parent) return;
    const textChildren = node2.children.filter(
      (c) => c.type === "text"
    );
    parent.children.splice(index2, 1, ...textChildren);
    return index2;
  });
};
function classListOf(el4) {
  const existing = el4.properties?.className;
  if (Array.isArray(existing)) {
    return existing.filter((v) => typeof v === "string");
  }
  if (typeof existing === "string") {
    return existing.split(/\s+/).filter(Boolean);
  }
  return [];
}
function applyTranscludedNoteFonts(root2, componentData, pageSlug) {
  const allFiles = componentData.allFiles;
  if (!allFiles || allFiles.length === 0) return;
  const fontBySlug = /* @__PURE__ */ new Map();
  for (const page of allFiles) {
    const record = page.langscapeFont;
    if (page.slug && record) {
      fontBySlug.set(String(page.slug), record);
    }
  }
  if (fontBySlug.size === 0) return;
  const currentSlug = (pageSlug ?? String(componentData.fileData?.slug ?? "")).replace(/^\/+/, "");
  const currentDir = path.posix.dirname(currentSlug) === "." ? "" : path.posix.dirname(currentSlug);
  visit(root2, "element", (el4) => {
    const classes = classListOf(el4);
    if (!classes.includes("transclude")) return;
    const normalizeTargetSlug = (raw3) => {
      if (!raw3) return void 0;
      const clean = raw3.split("#", 1)[0]?.split("?", 1)[0]?.trim();
      if (!clean) return void 0;
      if (clean.startsWith("./") || clean.startsWith("../")) {
        const joined = path.posix.normalize(path.posix.join(currentDir, clean)).replace(/^\/+/, "");
        return joined && !joined.startsWith("..") ? joined : void 0;
      }
      return clean.replace(/^\/+/, "") || void 0;
    };
    let targetSlug = normalizeTargetSlug(
      el4.properties?.["data-slug"] ?? el4.properties?.dataSlug ?? el4.properties?.["data-url"] ?? el4.properties?.dataUrl
    );
    if (!targetSlug) {
      visit(el4, "element", (child) => {
        if (targetSlug) return;
        const candidate = normalizeTargetSlug(
          child.properties?.["data-slug"] ?? child.properties?.dataSlug ?? child.properties?.["data-url"] ?? child.properties?.dataUrl
        );
        if (candidate) targetSlug = candidate;
      });
    }
    if (!targetSlug) return;
    const record = fontBySlug.get(targetSlug);
    if (!record) return;
    let targetContainer = el4;
    for (const child of el4.children) {
      if (child.type === "element" && classListOf(child).includes("markdown-embed-content")) {
        targetContainer = child;
        break;
      }
    }
    const nextClasses = new Set(classListOf(targetContainer));
    nextClasses.add("langscape-note-font");
    nextClasses.add(record.className);
    targetContainer.properties = {
      ...targetContainer.properties,
      className: [...nextClasses],
      style: fontFamilyAttribute(record),
      "data-langscape-font": record.displayName
    };
    const dir = fontDirection(record);
    if (dir !== "ltr") {
      targetContainer.properties["data-langscape-dir"] = dir;
    }
    if (record.disableHeaderBold) {
      targetContainer.properties["data-langscape-no-header-bold"] = "true";
    }
  });
}
var HAST_SKIP_TAGS = /* @__PURE__ */ new Set(["code", "pre", "script", "style", "svg", "textarea"]);
var HAST_SKIP_CLASSES = /* @__PURE__ */ new Set([
  "langscape-font",
  "langscape-ps-root",
  "langscape-lash-root",
  "langscape-lsc-root"
]);
function applyFontsToHast(root2, catalog) {
  if (catalog.records.length === 0) return;
  const walk = (parent) => {
    if (!Array.isArray(parent.children)) return;
    const next = [];
    let changed = false;
    for (const child of parent.children) {
      if (child.type === "element") {
        const classes = classListOf(child);
        if (!HAST_SKIP_TAGS.has(child.tagName.toLowerCase()) && !classes.some((c) => HAST_SKIP_CLASSES.has(c))) {
          walk(child);
        }
        next.push(child);
        continue;
      }
      if (child.type === "text" && hasFontMarkup(child.value)) {
        const segments = parseFontSpanSegments(child.value, (id) => Boolean(catalog.find(id)));
        if (segments.some((seg) => seg.type === "span")) {
          changed = true;
          for (const seg of segments) {
            if (seg.type === "text") {
              if (seg.text) next.push({ type: "text", value: seg.text });
            } else {
              const record = seg.name ? catalog.find(seg.name) : void 0;
              if (!record) {
                next.push({ type: "text", value: seg.text });
                continue;
              }
              const props = fontElementProperties(
                record,
                false,
                seg.text.includes("\n")
              );
              next.push({
                type: "element",
                tagName: "span",
                properties: props,
                children: [{ type: "text", value: seg.text }]
              });
            }
          }
          continue;
        }
      }
      next.push(child);
    }
    if (changed) {
      parent.children = next;
    }
  };
  walk(root2);
}

// src/trees/model.ts
function parseSyntaxTreeLine(line) {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{tree:")) return null;
  let depth = 0;
  let close = -1;
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
      if (depth < 0) return null;
    }
  }
  if (close !== trimmed.length - 1) return null;
  const body3 = trimmed.slice(6, close);
  const parser = new TreeParser(body3);
  const root2 = parser.parseNode();
  parser.skipWhitespace();
  if (!root2 || parser.position !== body3.length) return null;
  return root2;
}
var TreeParser = class {
  constructor(text2) {
    this.text = text2;
  }
  text;
  position = 0;
  parseNode() {
    this.skipWhitespace();
    const label = this.readLabel();
    if (label === null) return null;
    const children = [];
    this.skipWhitespace();
    if (this.peek() !== "(") return { label, children };
    this.position++;
    this.skipWhitespace();
    if (this.peek() === ")") {
      this.position++;
      return { label, children };
    }
    while (this.position < this.text.length) {
      const child = this.parseNode();
      if (!child) return null;
      children.push(child);
      this.skipWhitespace();
      const separator = this.peek();
      if (separator === ",") {
        this.position++;
        this.skipWhitespace();
        continue;
      }
      if (separator === ")") {
        this.position++;
        return { label, children };
      }
      return null;
    }
    return null;
  }
  skipWhitespace() {
    while (this.position < this.text.length && /\s/.test(this.text[this.position] ?? "")) {
      this.position++;
    }
  }
  peek() {
    return this.text[this.position];
  }
  readLabel() {
    if (this.peek() === '"') {
      this.position++;
      let value2 = "";
      while (this.position < this.text.length) {
        const char = this.text[this.position];
        if (char === "\\") {
          const next = this.text[this.position + 1];
          if (next === void 0) return null;
          value2 += next;
          this.position += 2;
          continue;
        }
        if (char === '"') {
          this.position++;
          return value2;
        }
        value2 += char;
        this.position++;
      }
      return null;
    }
    const start = this.position;
    let braces = 0;
    let brackets = 0;
    while (this.position < this.text.length) {
      const char = this.text[this.position];
      if (braces === 0 && char === "\\" && this.position + 1 < this.text.length) {
        const next = this.text[this.position + 1];
        if (next === "[" || next === "]" || next === "\\") {
          this.position += 2;
          continue;
        }
      }
      if (char === "{") {
        braces++;
        this.position++;
        continue;
      }
      if (char === "}") {
        if (braces === 0) break;
        braces--;
        this.position++;
        continue;
      }
      if (braces === 0) {
        if (char === "[") {
          brackets++;
          this.position++;
          continue;
        }
        if (char === "]") {
          if (brackets > 0) brackets--;
          this.position++;
          continue;
        }
        if (brackets === 0 && (char === "(" || char === "," || char === ")")) break;
      }
      this.position++;
    }
    if (this.position === start || braces !== 0 || brackets !== 0) return null;
    const value = this.text.slice(start, this.position).trim();
    return value || null;
  }
};
function parseSyntaxTreeLabel(label) {
  const segments = [];
  let textBuffer = "";
  let textStart = 0;
  let i = 0;
  let braces = 0;
  const flushText = (end) => {
    if (textBuffer.length > 0) {
      segments.push({ type: "text", text: textBuffer, start: textStart, end });
      textBuffer = "";
    }
  };
  while (i < label.length) {
    const char = label[i];
    if (braces === 0 && char === "\\" && i + 1 < label.length) {
      const next = label[i + 1];
      if (next === "[" || next === "]" || next === "\\") {
        if (textBuffer.length === 0) textStart = i;
        textBuffer += next;
        i += 2;
        continue;
      }
    }
    if (char === "{") {
      if (textBuffer.length === 0) textStart = i;
      braces++;
      textBuffer += char;
      i++;
      continue;
    }
    if (char === "}") {
      if (textBuffer.length === 0) textStart = i;
      if (braces > 0) braces--;
      textBuffer += char;
      i++;
      continue;
    }
    if (braces === 0 && char === "[") {
      const subStart = i;
      let j = i + 1;
      let depth = 1;
      let subBraces = 0;
      let subContent = "";
      while (j < label.length && depth > 0) {
        const c = label[j];
        if (subBraces === 0 && c === "\\" && j + 1 < label.length) {
          const next = label[j + 1];
          if (next === "[" || next === "]" || next === "\\") {
            subContent += next;
            j += 2;
            continue;
          }
        }
        if (c === "{") {
          subBraces++;
          subContent += c;
          j++;
          continue;
        }
        if (c === "}") {
          if (subBraces > 0) subBraces--;
          subContent += c;
          j++;
          continue;
        }
        if (subBraces === 0 && c === "[") {
          depth++;
          subContent += c;
          j++;
          continue;
        }
        if (subBraces === 0 && c === "]") {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
          subContent += c;
          j++;
          continue;
        }
        subContent += c;
        j++;
      }
      if (depth === 0) {
        flushText(subStart);
        segments.push({
          type: "subtext",
          text: subContent.trim(),
          start: subStart,
          end: j
        });
        i = j;
        textStart = i;
        continue;
      }
    }
    if (textBuffer.length === 0) textStart = i;
    textBuffer += char;
    i++;
  }
  flushText(label.length);
  return segments;
}
function serializeSyntaxTree(root2) {
  return `{tree: ${serializeNode(root2)}}`;
}
function serializeNode(node2) {
  const label = node2.label.trim() ? node2.label.trim() : '""';
  if (node2.children.length === 0) return label;
  return `${label}(${node2.children.map(serializeNode).join(", ")})`;
}

// src/trees/render.ts
function renderFormattedText(text2, catalog) {
  if (!catalog || catalog.records.length === 0) {
    return [{ type: "text", value: text2 }];
  }
  const segments = parseFontSpanSegments(text2, (name) => Boolean(catalog.find(name)));
  const out = [];
  for (const segment of segments) {
    if (segment.type === "text") {
      if (segment.text) out.push({ type: "text", value: segment.text });
      continue;
    }
    const record = segment.name ? catalog.find(segment.name) : void 0;
    if (!record) {
      out.push({ type: "text", value: segment.text });
      continue;
    }
    out.push({
      type: "element",
      tagName: "span",
      properties: fontElementProperties(record, false, segment.text.includes("\n")),
      children: [{ type: "text", value: segment.text }]
    });
  }
  return out;
}
function buildLabelElement(text2, catalog) {
  const emptyMarker = {
    type: "element",
    tagName: "span",
    properties: { className: ["langscape-tree-empty"] },
    children: [{ type: "text", value: "\u25CB" }]
  };
  if (!text2.trim()) {
    return {
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label"] },
      children: [emptyMarker]
    };
  }
  const segments = parseSyntaxTreeLabel(text2);
  const hasVisibleSubtext = segments.some(
    (segment) => segment.type === "subtext" && segment.text.length > 0
  );
  if (!hasVisibleSubtext) {
    const plain = segments.filter((segment) => segment.type === "text").map((segment) => segment.text).join("").trim();
    if (!plain) {
      return {
        type: "element",
        tagName: "span",
        properties: { className: ["langscape-tree-label"] },
        children: [emptyMarker]
      };
    }
    return {
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label"] },
      children: renderFormattedText(plain, catalog)
    };
  }
  const children = [];
  const hasMainText = segments.some(
    (segment) => segment.type === "text" && segment.text.trim().length > 0
  );
  if (!hasMainText) {
    children.push({
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label-main"] },
      children: [emptyMarker]
    });
  }
  for (let index2 = 0; index2 < segments.length; index2++) {
    const segment = segments[index2];
    if (segment.type === "text") {
      const next = segments[index2 + 1];
      const value = next?.type === "subtext" && next.text.length > 0 ? segment.text.replace(/\s+$/, "") : segment.text;
      if (!value) continue;
      children.push({
        type: "element",
        tagName: "span",
        properties: { className: ["langscape-tree-label-main"] },
        children: renderFormattedText(value, catalog)
      });
      continue;
    }
    if (!segment.text) continue;
    children.push({
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-subtext"] },
      children: renderFormattedText(segment.text, catalog)
    });
  }
  return {
    type: "element",
    tagName: "span",
    properties: { className: ["langscape-tree-label", "has-subtext"] },
    children
  };
}
function buildTreeNodeElement(node2, catalog, level) {
  const children = [
    {
      type: "element",
      tagName: "div",
      properties: { className: ["langscape-tree-label-row"] },
      children: [buildLabelElement(node2.label, catalog)]
    }
  ];
  if (node2.children.length > 0) {
    children.push({
      type: "element",
      tagName: "div",
      properties: { className: ["langscape-tree-children"] },
      children: node2.children.map((child) => buildTreeNodeElement(child, catalog, level + 1))
    });
  }
  return {
    type: "element",
    tagName: "div",
    properties: {
      className: ["langscape-tree-node"],
      role: "treeitem",
      ariaLevel: String(level)
    },
    children
  };
}
function describeTreeAria(node2, catalog) {
  const cleanLabel = (raw3) => {
    if (!catalog) return raw3.trim() || "empty";
    const segments = parseFontSpanSegments(raw3, (name) => Boolean(catalog.find(name)));
    return segments.map((s) => s.text).join("").trim() || "empty";
  };
  const label = cleanLabel(node2.label);
  if (node2.children.length === 0) return label;
  return `${label}(${node2.children.map((c) => describeTreeAria(c, catalog)).join(", ")})`;
}
function buildSyntaxTreeHast(root2, catalog, alignment = "center") {
  const treeClasses = ["langscape-tree"];
  if (alignment === "left") treeClasses.push("is-align-left");
  const svg4 = {
    type: "element",
    tagName: "svg",
    properties: {
      className: ["langscape-tree-edges"],
      ariaHidden: "true"
    },
    children: []
  };
  const treeEl = {
    type: "element",
    tagName: "div",
    properties: {
      className: treeClasses,
      role: "img",
      ariaLabel: `Syntax tree: ${describeTreeAria(root2, catalog)}`
    },
    children: [svg4, buildTreeNodeElement(root2, catalog, 1)]
  };
  return {
    type: "element",
    tagName: "div",
    properties: {
      className: ["langscape-tree-block"],
      "data-langscape-tree-align": alignment
    },
    children: [treeEl]
  };
}

// src/trees/plugin.ts
var CODE_OR_SPECIAL_TYPES = /* @__PURE__ */ new Set(["code", "inlineCode", "math", "inlineMath"]);
function hasCodeDescendant(node2) {
  if (CODE_OR_SPECIAL_TYPES.has(node2.type)) return true;
  if ("children" in node2 && Array.isArray(node2.children)) {
    return node2.children.some((child) => hasCodeDescendant(child));
  }
  return false;
}
function rawParagraphLines(node2, source) {
  if (source !== null && node2.position?.start.offset !== void 0 && node2.position?.end.offset !== void 0) {
    const slice = source.slice(node2.position.start.offset, node2.position.end.offset);
    return slice.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/^\s*(?:>\s?)+/, ""));
  }
  let acc = "";
  const walk = (item) => {
    if (item.type === "text") {
      acc += item.value;
    } else if (item.type === "break") {
      acc += "\n";
    } else if ("children" in item && Array.isArray(item.children)) {
      for (const child of item.children) walk(child);
    }
  };
  walk(node2);
  return acc.replace(/\r\n?/g, "\n").split("\n");
}
function makeTreeMdastNode(rawLine, catalog, alignment) {
  const parsed = parseSyntaxTreeLine(rawLine);
  if (!parsed) return null;
  const hast = buildSyntaxTreeHast(parsed, catalog, alignment);
  return {
    type: "langscapeTree",
    data: {
      hName: hast.tagName,
      hProperties: hast.properties,
      hChildren: hast.children
    }
  };
}
function remarkLangscapeTrees(getCatalog, getAlignment) {
  return () => (tree, file) => {
    const source = typeof file.value === "string" || Buffer.isBuffer(file.value) ? String(file.value) : null;
    const catalog = getCatalog();
    const alignment = getAlignment();
    visit(tree, "paragraph", (node2, index2, parent) => {
      if (index2 === void 0 || !parent) return;
      if (hasCodeDescendant(node2)) return;
      const lines = rawParagraphLines(node2, source);
      const fullText = lines.join("\n").trim();
      if (!fullText.includes("{tree:")) return;
      if (fullText.startsWith("{tree:")) {
        const single = makeTreeMdastNode(fullText, catalog, alignment);
        if (single) {
          parent.children.splice(index2, 1, single);
          return index2 + 1;
        }
      }
      const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
      if (nonEmpty.length > 1 && nonEmpty.every((line) => line.startsWith("{tree:"))) {
        const nodes = [];
        for (const line of nonEmpty) {
          const treeNode = makeTreeMdastNode(line, catalog, alignment);
          if (!treeNode) return;
          nodes.push(treeNode);
        }
        parent.children.splice(index2, 1, ...nodes);
        return index2 + nodes.length;
      }
    });
  };
}

// node_modules/mdast-util-to-string/lib/index.js
var emptyOptions = {};
function toString(value, options) {
  const settings = emptyOptions;
  const includeImageAlt = typeof settings.includeImageAlt === "boolean" ? settings.includeImageAlt : true;
  const includeHtml = typeof settings.includeHtml === "boolean" ? settings.includeHtml : true;
  return one(value, includeImageAlt, includeHtml);
}
function one(value, includeImageAlt, includeHtml) {
  if (node(value)) {
    if ("value" in value) {
      return value.type === "html" && !includeHtml ? "" : value.value;
    }
    if (includeImageAlt && "alt" in value && value.alt) {
      return value.alt;
    }
    if ("children" in value) {
      return all(value.children, includeImageAlt, includeHtml);
    }
  }
  if (Array.isArray(value)) {
    return all(value, includeImageAlt, includeHtml);
  }
  return "";
}
function all(values, includeImageAlt, includeHtml) {
  const result = [];
  let index2 = -1;
  while (++index2 < values.length) {
    result[index2] = one(values[index2], includeImageAlt, includeHtml);
  }
  return result.join("");
}
function node(value) {
  return Boolean(value && typeof value === "object");
}

// src/tables/model.ts
function isEscaped2(line, index2) {
  let backslashes = 0;
  for (let i = index2 - 1; i >= 0 && line[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}
function hasUnescapedPipe(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "|" && !isEscaped2(line, i)) return true;
  }
  return false;
}
function splitRowSpans(line) {
  let first = 0;
  while (first < line.length && /\s/.test(line[first] ?? "")) first++;
  let last = line.length - 1;
  while (last >= 0 && /\s/.test(line[last] ?? "")) last--;
  let start = 0;
  let end = line.length;
  if (first <= last && line[first] === "|" && !isEscaped2(line, first)) {
    start = first + 1;
  }
  if (last >= first && line[last] === "|" && !isEscaped2(line, last)) {
    end = last;
  }
  if (end < start) return [{ raw: "", start, end: start }];
  const spans = [];
  let cellStart = start;
  for (let i = start; i < end; i++) {
    if (line[i] !== "|" || isEscaped2(line, i)) continue;
    spans.push({ raw: line.slice(cellStart, i), start: cellStart, end: i });
    cellStart = i + 1;
  }
  spans.push({ raw: line.slice(cellStart, end), start: cellStart, end });
  return spans;
}
function unescapeCell(raw3) {
  return raw3.trim().replace(/\\([|<>^])/g, "$1");
}
function cellMarker(raw3) {
  const value = raw3.trim();
  return /^[<>^]+$/.test(value) ? value : null;
}
function parseRow(line) {
  const spans = splitRowSpans(line);
  return {
    spans,
    cells: spans.map((span) => ({
      text: unescapeCell(span.raw),
      marker: cellMarker(span.raw)
    }))
  };
}
function isSeparatorCell(raw3) {
  return /^:?-+:?$/.test(raw3.trim());
}
function isSeparatorLine(line) {
  if (!hasUnescapedPipe(line)) return false;
  const spans = splitRowSpans(line);
  return spans.length > 0 && spans.every((span) => isSeparatorCell(span.raw));
}
function separatorToAlign(raw3) {
  const value = raw3.trim();
  const left = value.startsWith(":");
  const right = value.endsWith(":");
  if (left && right) return "center";
  if (left) return "left";
  if (right) return "right";
  return "default";
}
function cellIsMarker(cell) {
  return cell.marker !== null && /[<>^]/.test(cell.marker);
}
function markerDirections(cell) {
  const marker = cell.marker ?? "";
  return {
    left: marker.includes("<"),
    up: marker.includes("^"),
    right: marker.includes(">")
  };
}
function padCells(cells2, columns) {
  const out = cells2.slice(0, columns);
  while (out.length < columns) out.push({ text: "", marker: null });
  return out;
}
function linePrefix(line) {
  return /^\s*(?:>\s?)+/.exec(line)?.[0] ?? "";
}
function stripPrefix(line, prefix) {
  return prefix && line.startsWith(prefix) ? line.slice(prefix.length) : line;
}
function fencedLines(lines) {
  const fenced = new Array(lines.length).fill(false);
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const match = /^\s{0,3}(`{3,}|~{3,})/.exec(lines[i] ?? "");
    if (!fence) {
      if (match && match[1]) {
        fence = { char: match[1][0] ?? "`", length: match[1].length };
        fenced[i] = true;
      }
      continue;
    }
    fenced[i] = true;
    if (match && match[1] && match[1][0] === fence.char && match[1].length >= fence.length) {
      fence = null;
    }
  }
  return fenced;
}
function parseTableAt(lines, startLine) {
  if (startLine < 0 || startLine + 1 >= lines.length) return null;
  const rawHeader = lines[startLine] ?? "";
  const rawSep = lines[startLine + 1] ?? "";
  const prefix = linePrefix(rawHeader);
  const headerLine = stripPrefix(rawHeader, prefix);
  if (!headerLine.trim() || !hasUnescapedPipe(headerLine)) return null;
  if (!isSeparatorLine(stripPrefix(rawSep, prefix))) return null;
  const header = parseRow(headerLine);
  const separator = parseRow(stripPrefix(rawSep, prefix));
  if (separator.cells.length === 0) return null;
  let endLine = startLine + 1;
  while (endLine + 1 < lines.length) {
    const next = stripPrefix(lines[endLine + 1] ?? "", prefix);
    if (!next.trim()) break;
    if (!hasUnescapedPipe(next)) break;
    if (isSeparatorLine(next)) break;
    endLine++;
  }
  const body3 = [];
  for (let line = startLine + 2; line <= endLine; line++) {
    body3.push({
      cells: parseRow(stripPrefix(lines[line] ?? "", prefix)).cells,
      lineNumber: line
    });
  }
  const columns = Math.max(
    1,
    header.cells.length,
    separator.cells.length,
    ...body3.map((row) => row.cells.length)
  );
  const aligns = [];
  for (let i = 0; i < columns; i++) {
    aligns.push(separator.cells[i] ? separatorToAlign(separator.spans[i]?.raw ?? "") : "default");
  }
  return {
    startLine,
    endLine,
    lineNumbers: [startLine, ...body3.map((row) => row.lineNumber)],
    rows: [padCells(header.cells, columns), ...body3.map((row) => padCells(row.cells, columns))],
    aligns,
    columns,
    prefix
  };
}
function findTables(lines, fromLine = 0, toLine = lines.length - 1) {
  const fenced = fencedLines(lines);
  const tables = [];
  const start = Math.max(0, fromLine);
  const end = Math.min(lines.length - 1, toLine);
  for (let line = start; line <= end; line++) {
    if (fenced[line] || fenced[line + 1]) continue;
    const table = parseTableAt(lines, line);
    if (!table) continue;
    tables.push(table);
    line = table.endLine;
  }
  return tables;
}
function hasMarkers(table) {
  return table.rows.some((row) => row.some(cellIsMarker));
}
function resolveLayout(table) {
  const rowCount = table.rows.length;
  const columns = table.columns;
  const warnings = [];
  const parent = Array.from({ length: rowCount * columns }, (_, index2) => index2);
  const find2 = (value) => {
    let root2 = value;
    while (parent[root2] !== root2) {
      parent[root2] = parent[parent[root2] ?? root2] ?? root2;
      root2 = parent[root2] ?? root2;
    }
    return root2;
  };
  const union = (a, b) => {
    const rootA = find2(a);
    const rootB = find2(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };
  const indexOf = (r, c) => r * columns + c;
  const active = Array.from(
    { length: rowCount },
    () => new Array(columns).fill(false)
  );
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < columns; c++) {
      const cell = table.rows[r]?.[c];
      if (!cell || !cellIsMarker(cell)) continue;
      const directions = markerDirections(cell);
      let valid2 = false;
      if (directions.left) {
        if (c > 0) {
          union(indexOf(r, c), indexOf(r, c - 1));
          valid2 = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge left.`);
        }
      }
      if (directions.up) {
        if (r > 0) {
          union(indexOf(r, c), indexOf(r - 1, c));
          valid2 = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge up.`);
        }
      }
      if (directions.right) {
        if (c < columns - 1) {
          union(indexOf(r, c), indexOf(r, c + 1));
          valid2 = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge right.`);
        }
      }
      const rowActive = active[r];
      if (rowActive) rowActive[c] = valid2;
    }
  }
  const components = /* @__PURE__ */ new Map();
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < columns; c++) {
      const root2 = find2(indexOf(r, c));
      const list = components.get(root2) ?? [];
      list.push({ r, c });
      components.set(root2, list);
    }
  }
  const byCell = Array.from(
    { length: rowCount },
    () => new Array(columns).fill(null)
  );
  const groups = [];
  for (const cells2 of components.values()) {
    if (cells2.length <= 1) continue;
    const content = cells2.filter(({ r, c }) => !active[r]?.[c]);
    if (content.length !== 1) {
      const first = cells2[0];
      if (first) {
        warnings.push(
          `Merge group at ${first.r + 1}:${first.c + 1} must contain exactly one content cell.`
        );
      }
      continue;
    }
    let r1 = Infinity;
    let c1 = Infinity;
    let r2 = -Infinity;
    let c2 = -Infinity;
    for (const { r, c } of cells2) {
      r1 = Math.min(r1, r);
      c1 = Math.min(c1, c);
      r2 = Math.max(r2, r);
      c2 = Math.max(c2, c);
    }
    const area = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (area !== cells2.length) {
      warnings.push(
        `Merge group at ${r1 + 1}:${c1 + 1} is not a rectangle; leaving its markers visible.`
      );
      continue;
    }
    const anchor = content[0];
    const group = {
      r: r1,
      c: c1,
      rowSpan: r2 - r1 + 1,
      colSpan: c2 - c1 + 1,
      text: table.rows[anchor.r]?.[anchor.c]?.text ?? "",
      contentR: anchor.r,
      contentC: anchor.c
    };
    groups.push(group);
    for (const { r, c } of cells2) {
      const row = byCell[r];
      if (row) row[c] = group;
    }
  }
  groups.sort((a, b) => a.r - b.r || a.c - b.c);
  return { rows: rowCount, columns, groups, byCell, warnings };
}
function hasMerges(layout) {
  return layout.groups.length > 0;
}
function tableFromDomRows(domRows) {
  if (domRows.length === 0) return null;
  const columns = Math.max(1, ...domRows.map((row) => row.cells.length));
  const rows = domRows.map((row) => {
    const cells2 = row.cells.map((text2) => {
      const value = text2.trim();
      return {
        text: value,
        marker: /^[<>^]+$/.test(value) ? value : null
      };
    });
    while (cells2.length < columns) cells2.push({ text: "", marker: null });
    return cells2.slice(0, columns);
  });
  return {
    startLine: 0,
    endLine: rows.length - 1,
    lineNumbers: rows.map((_, index2) => index2),
    rows,
    aligns: new Array(columns).fill("default"),
    columns,
    prefix: ""
  };
}

// src/tables/plugin.ts
var TABLE_IDX_PROP = "data-langscape-table-idx";
var vfileTableLayouts = /* @__PURE__ */ new WeakMap();
function hastText(node2) {
  if (node2.type === "text") return node2.value;
  if (node2.type === "element") return node2.children.map(hastText).join("");
  return "";
}
function classListOf2(el4) {
  const existing = el4.properties?.className;
  if (Array.isArray(existing)) {
    return existing.filter((v) => typeof v === "string");
  }
  if (typeof existing === "string") {
    return existing.split(/\s+/).filter(Boolean);
  }
  return [];
}
function addClass(el4, ...names) {
  const classes = new Set(classListOf2(el4));
  for (const name of names) classes.add(name);
  el4.properties = { ...el4.properties, className: [...classes] };
}
function resolveTableFromMdast(node2, sourceLines) {
  if (sourceLines && node2.position) {
    const startIdx = node2.position.start.line - 1;
    const parsed = parseTableAt(sourceLines, startIdx);
    if (parsed && parsed.rows.length === node2.children.length) {
      return parsed;
    }
  }
  return tableFromDomRows(
    node2.children.map((row) => ({
      cells: row.children.map((cell) => toString(cell).trim())
    }))
  );
}
var remarkLangscapeTables = () => (tree, file) => {
  const rawSource = typeof file.value === "string" || Buffer.isBuffer(file.value) ? String(file.value) : null;
  const sourceLines = rawSource !== null ? rawSource.replace(/\r\n?/g, "\n").split("\n") : null;
  const layouts = [];
  visit(tree, "table", (node2) => {
    const data = node2.data ??= {};
    const table = resolveTableFromMdast(node2, sourceLines);
    if (!table || !hasMarkers(table)) {
      data.hProperties = { ...data.hProperties, [TABLE_IDX_PROP]: "-1" };
      return;
    }
    const layout = resolveLayout(table);
    if (!hasMerges(layout)) {
      data.hProperties = { ...data.hProperties, [TABLE_IDX_PROP]: "-1" };
      return;
    }
    const idx = layouts.length;
    layouts.push(layout);
    data.hProperties = {
      ...data.hProperties,
      [TABLE_IDX_PROP]: String(idx)
    };
  });
  if (layouts.length > 0) {
    vfileTableLayouts.set(file, layouts);
  }
};
function extractHastTableRows(tableEl) {
  let thead2 = null;
  let tbody3 = null;
  const rows = [];
  const collectTr = (container) => {
    for (const child of container.children) {
      if (child.type === "element" && child.tagName === "tr") {
        rows.push(child);
      }
    }
  };
  for (const child of tableEl.children) {
    if (child.type !== "element") continue;
    if (child.tagName === "thead") {
      thead2 = child;
      collectTr(child);
    } else if (child.tagName === "tbody") {
      tbody3 = child;
      collectTr(child);
    } else if (child.tagName === "tr") {
      rows.push(child);
    }
  }
  const cells2 = rows.map(
    (row) => row.children.filter(
      (c) => c.type === "element" && (c.tagName === "th" || c.tagName === "td")
    )
  );
  return { thead: thead2, tbody: tbody3, rows, cells: cells2 };
}
function applyHastTableLayout(tableEl, layout) {
  const { thead: thead2, tbody: tbody3, cells: cells2 } = extractHastTableRows(tableEl);
  if (cells2.length < layout.rows) return false;
  const coveredCells = /* @__PURE__ */ new Set();
  let applied = 0;
  let hasHeaderCrossing = false;
  for (const group of layout.groups) {
    const anchor = cells2[group.r]?.[group.c];
    const content = cells2[group.contentR]?.[group.contentC];
    if (!anchor || !content) continue;
    if (group.contentR !== group.r || group.contentC !== group.c) {
      anchor.children = content.children;
      content.children = [];
    }
    if (group.rowSpan > 1) {
      anchor.properties = { ...anchor.properties, rowSpan: group.rowSpan };
    }
    if (group.colSpan > 1) {
      anchor.properties = { ...anchor.properties, colSpan: group.colSpan };
    }
    if (group.r === 0 && group.rowSpan > 1) {
      hasHeaderCrossing = true;
    }
    addClass(anchor, "langscape-table-anchor");
    for (let r = group.r; r < group.r + group.rowSpan; r++) {
      for (let c = group.c; c < group.c + group.colSpan; c++) {
        if (r === group.r && c === group.c) continue;
        const covered = cells2[r]?.[c];
        if (covered) coveredCells.add(covered);
      }
    }
    applied++;
  }
  if (applied === 0) return false;
  const removeCovered = (container) => {
    for (const child of container.children) {
      if (child.type === "element" && child.tagName === "tr") {
        child.children = child.children.filter(
          (cell) => !(cell.type === "element" && coveredCells.has(cell))
        );
      }
    }
  };
  if (thead2) removeCovered(thead2);
  if (tbody3) removeCovered(tbody3);
  removeCovered(tableEl);
  if (hasHeaderCrossing && thead2) {
    const headerRows = thead2.children.filter(
      (c) => c.type === "element" && c.tagName === "tr"
    );
    for (const row of headerRows) {
      addClass(row, "langscape-table-header-row");
    }
    let targetBody = tbody3;
    if (!targetBody) {
      targetBody = {
        type: "element",
        tagName: "tbody",
        properties: {},
        children: []
      };
      tableEl.children.push(targetBody);
    }
    targetBody.children.unshift(...headerRows);
    tableEl.children = tableEl.children.filter((child) => child !== thead2);
    addClass(tableEl, "langscape-table-unified");
  }
  addClass(tableEl, "langscape-merged-table");
  tableEl.properties = {
    ...tableEl.properties,
    "data-langscape-table": "true"
  };
  return true;
}
var rehypeLangscapeTables = () => (tree, file) => {
  const layouts = vfileTableLayouts.get(file);
  visit(tree, "element", (node2) => {
    if (node2.tagName !== "table") return;
    const props = node2.properties ?? {};
    const rawIdx = props[TABLE_IDX_PROP] ?? props.dataLangscapeTableIdx;
    delete props[TABLE_IDX_PROP];
    delete props.dataLangscapeTableIdx;
    if (classListOf2(node2).includes("langscape-table-skip")) return;
    let layout;
    if (rawIdx !== void 0 && layouts) {
      const idx = Number(rawIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < layouts.length) {
        layout = layouts[idx];
      }
    }
    if (!layout && rawIdx === void 0) {
      const extracted = extractHastTableRows(node2);
      if (extracted.cells.length > 0) {
        const table = tableFromDomRows(
          extracted.cells.map((row) => ({
            cells: row.map((cell) => hastText(cell).trim())
          }))
        );
        if (table && hasMarkers(table)) {
          const fallbackLayout = resolveLayout(table);
          if (hasMerges(fallbackLayout)) layout = fallbackLayout;
        }
      }
    }
    if (layout) {
      applyHastTableLayout(node2, layout);
    }
  });
};
var EBML_MAGIC = [26, 69, 223, 163];
var ID_SEGMENT = 408125543;
var ID_TRACKS = 374648427;
var ID_TRACK_ENTRY = 174;
var ID_TRACK_TYPE = 131;
var TRACK_TYPE_VIDEO = 1;
var TRACK_TYPE_AUDIO = 2;
var MAX_SCAN_BYTES = 256 * 1024;
function readElementId(buf, offset) {
  if (offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;
  let mask = 128;
  let length = 1;
  while (length <= 4 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 4 || offset + length > buf.length) return null;
  let value = 0;
  for (let i = 0; i < length; i++) {
    value = value * 256 + buf[offset + i];
  }
  return { value, length };
}
function readDataSize(buf, offset) {
  if (offset >= buf.length) return null;
  const first = buf[offset];
  if (first === 0) return null;
  let mask = 128;
  let length = 1;
  while (length <= 8 && (first & mask) === 0) {
    mask >>= 1;
    length++;
  }
  if (length > 8 || offset + length > buf.length) return null;
  let value = first & mask - 1;
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i++) {
    const byte = buf[offset + i];
    if (byte !== 255) allOnes = false;
    value = value * 256 + byte;
  }
  return { value, length, unknown: allOnes };
}
function readUnsignedInt(buf, offset, size) {
  let value = 0;
  for (let i = 0; i < size && offset + i < buf.length; i++) {
    value = value * 256 + buf[offset + i];
  }
  return value;
}
function isAudioOnlyWebmBytes(bytes) {
  if (bytes.length < 4) return false;
  for (let i = 0; i < 4; i++) {
    if (bytes[i] !== EBML_MAGIC[i]) return false;
  }
  let hasAudio = false;
  let hasVideo = false;
  let foundTracks = false;
  const scanTrackEntry = (start, end) => {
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
  const scanTracks = (start, end) => {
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
  const scanContainer = (start, end, depth) => {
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
var webmCache = /* @__PURE__ */ new Map();
function isAudioOnlyWebmFile(absPath) {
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
      new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
    );
    webmCache.set(absPath, { mtimeMs: stat.mtimeMs, size: stat.size, audioOnly });
    return audioOnly;
  } catch {
    return false;
  }
}
function decodeUrlPath(raw3) {
  const clean = raw3.split(/[?#]/, 1)[0] ?? raw3;
  try {
    return decodeURIComponent(clean);
  } catch {
    return clean;
  }
}
function resolveWebmContentFile(src, contentDir, allFiles, pageRelativeDir) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith("//")) return null;
  const decoded = decodeUrlPath(src).replace(/\\/g, "/");
  if (!decoded.toLowerCase().endsWith(".webm")) return null;
  const direct = decoded.startsWith("/") ? decoded.slice(1) : path.posix.normalize(path.posix.join(pageRelativeDir, decoded)).replace(/^\.\//, "");
  const tryCandidate = (rel) => {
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
  const targetSlug = direct.toLowerCase();
  const targetBase = path.posix.basename(targetSlug);
  const slugifySimple = (s) => s.replace(/\s+/g, "-").toLowerCase();
  for (const fp of allFiles) {
    const posix = fp.replace(/\\/g, "/");
    if (!posix.toLowerCase().endsWith(".webm")) continue;
    const slugged = slugifySimple(posix);
    if (posix.toLowerCase() === targetSlug || slugged === targetSlug || path.posix.basename(slugged) === targetBase || path.posix.basename(posix).toLowerCase() === targetBase) {
      const hit = tryCandidate(posix);
      if (hit) return hit;
    }
  }
  return null;
}
function upgradeAudioOnlyWebmVideos(root2, contentDir, allFiles, pageSlug) {
  if (!contentDir) return;
  const slug = (pageSlug ?? "").replace(/^\/+/, "");
  const pageDir = path.posix.dirname(slug) === "." ? "" : path.posix.dirname(slug);
  visit(root2, "element", (node2) => {
    if (node2.tagName !== "video") return;
    const src = node2.properties?.src;
    if (typeof src !== "string" || !src.toLowerCase().includes(".webm")) return;
    const abs = resolveWebmContentFile(src, contentDir, allFiles, pageDir);
    if (!abs || !isAudioOnlyWebmFile(abs)) return;
    node2.tagName = "audio";
    const existing = node2.properties?.className;
    const classes = Array.isArray(existing) ? existing.filter((v) => typeof v === "string") : typeof existing === "string" ? existing.split(/\s+/).filter(Boolean) : [];
    if (!classes.includes("langscape-audio")) classes.push("langscape-audio");
    node2.properties = {
      ...node2.properties,
      controls: true,
      className: classes
    };
  });
}

// node_modules/html-void-elements/index.js
var htmlVoidElements = [
  "area",
  "base",
  "basefont",
  "bgsound",
  "br",
  "col",
  "command",
  "embed",
  "frame",
  "hr",
  "image",
  "img",
  "input",
  "keygen",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr"
];

// node_modules/property-information/lib/util/schema.js
var Schema = class {
  /**
   * @param {SchemaType['property']} property
   *   Property.
   * @param {SchemaType['normal']} normal
   *   Normal.
   * @param {Space | undefined} [space]
   *   Space.
   * @returns
   *   Schema.
   */
  constructor(property, normal, space) {
    this.normal = normal;
    this.property = property;
    if (space) {
      this.space = space;
    }
  }
};
Schema.prototype.normal = {};
Schema.prototype.property = {};
Schema.prototype.space = void 0;

// node_modules/property-information/lib/util/merge.js
function merge(definitions, space) {
  const property = {};
  const normal = {};
  for (const definition of definitions) {
    Object.assign(property, definition.property);
    Object.assign(normal, definition.normal);
  }
  return new Schema(property, normal, space);
}

// node_modules/property-information/lib/normalize.js
function normalize(value) {
  return value.toLowerCase();
}

// node_modules/property-information/lib/util/info.js
var Info = class {
  /**
   * @param {string} property
   *   Property.
   * @param {string} attribute
   *   Attribute.
   * @returns
   *   Info.
   */
  constructor(property, attribute) {
    this.attribute = attribute;
    this.property = property;
  }
};
Info.prototype.attribute = "";
Info.prototype.booleanish = false;
Info.prototype.boolean = false;
Info.prototype.commaOrSpaceSeparated = false;
Info.prototype.commaSeparated = false;
Info.prototype.defined = false;
Info.prototype.mustUseProperty = false;
Info.prototype.number = false;
Info.prototype.overloadedBoolean = false;
Info.prototype.property = "";
Info.prototype.spaceSeparated = false;
Info.prototype.space = void 0;

// node_modules/property-information/lib/util/types.js
var types_exports = {};
__export(types_exports, {
  boolean: () => boolean,
  booleanish: () => booleanish,
  commaOrSpaceSeparated: () => commaOrSpaceSeparated,
  commaSeparated: () => commaSeparated,
  number: () => number,
  overloadedBoolean: () => overloadedBoolean,
  spaceSeparated: () => spaceSeparated
});
var powers = 0;
var boolean = increment();
var booleanish = increment();
var overloadedBoolean = increment();
var number = increment();
var spaceSeparated = increment();
var commaSeparated = increment();
var commaOrSpaceSeparated = increment();
function increment() {
  return 2 ** ++powers;
}

// node_modules/property-information/lib/util/defined-info.js
var checks = (
  /** @type {ReadonlyArray<keyof typeof types>} */
  Object.keys(types_exports)
);
var DefinedInfo = class extends Info {
  /**
   * @constructor
   * @param {string} property
   *   Property.
   * @param {string} attribute
   *   Attribute.
   * @param {number | null | undefined} [mask]
   *   Mask.
   * @param {Space | undefined} [space]
   *   Space.
   * @returns
   *   Info.
   */
  constructor(property, attribute, mask, space) {
    let index2 = -1;
    super(property, attribute);
    mark(this, "space", space);
    if (typeof mask === "number") {
      while (++index2 < checks.length) {
        const check = checks[index2];
        mark(this, checks[index2], (mask & types_exports[check]) === types_exports[check]);
      }
    }
  }
};
DefinedInfo.prototype.defined = true;
function mark(values, key2, value) {
  if (value) {
    values[key2] = value;
  }
}

// node_modules/property-information/lib/util/create.js
function create(definition) {
  const properties = {};
  const normals = {};
  for (const [property, value] of Object.entries(definition.properties)) {
    const info = new DefinedInfo(
      property,
      definition.transform(definition.attributes || {}, property),
      value,
      definition.space
    );
    if (definition.mustUseProperty && definition.mustUseProperty.includes(property)) {
      info.mustUseProperty = true;
    }
    properties[property] = info;
    normals[normalize(property)] = property;
    normals[normalize(info.attribute)] = property;
  }
  return new Schema(properties, normals, definition.space);
}

// node_modules/property-information/lib/aria.js
var aria = create({
  properties: {
    ariaActiveDescendant: null,
    ariaAtomic: booleanish,
    ariaAutoComplete: null,
    ariaBusy: booleanish,
    ariaChecked: booleanish,
    ariaColCount: number,
    ariaColIndex: number,
    ariaColSpan: number,
    ariaControls: spaceSeparated,
    ariaCurrent: null,
    ariaDescribedBy: spaceSeparated,
    ariaDetails: null,
    ariaDisabled: booleanish,
    ariaDropEffect: spaceSeparated,
    ariaErrorMessage: null,
    ariaExpanded: booleanish,
    ariaFlowTo: spaceSeparated,
    ariaGrabbed: booleanish,
    ariaHasPopup: null,
    ariaHidden: booleanish,
    ariaInvalid: null,
    ariaKeyShortcuts: null,
    ariaLabel: null,
    ariaLabelledBy: spaceSeparated,
    ariaLevel: number,
    ariaLive: null,
    ariaModal: booleanish,
    ariaMultiLine: booleanish,
    ariaMultiSelectable: booleanish,
    ariaOrientation: null,
    ariaOwns: spaceSeparated,
    ariaPlaceholder: null,
    ariaPosInSet: number,
    ariaPressed: booleanish,
    ariaReadOnly: booleanish,
    ariaRelevant: null,
    ariaRequired: booleanish,
    ariaRoleDescription: spaceSeparated,
    ariaRowCount: number,
    ariaRowIndex: number,
    ariaRowSpan: number,
    ariaSelected: booleanish,
    ariaSetSize: number,
    ariaSort: null,
    ariaValueMax: number,
    ariaValueMin: number,
    ariaValueNow: number,
    ariaValueText: null,
    role: null
  },
  transform(_, property) {
    return property === "role" ? property : "aria-" + property.slice(4).toLowerCase();
  }
});

// node_modules/property-information/lib/util/case-sensitive-transform.js
function caseSensitiveTransform(attributes, attribute) {
  return attribute in attributes ? attributes[attribute] : attribute;
}

// node_modules/property-information/lib/util/case-insensitive-transform.js
function caseInsensitiveTransform(attributes, property) {
  return caseSensitiveTransform(attributes, property.toLowerCase());
}

// node_modules/property-information/lib/html.js
var html = create({
  attributes: {
    acceptcharset: "accept-charset",
    classname: "class",
    htmlfor: "for",
    httpequiv: "http-equiv"
  },
  mustUseProperty: ["checked", "multiple", "muted", "selected"],
  properties: {
    // Standard Properties.
    abbr: null,
    accept: commaSeparated,
    acceptCharset: spaceSeparated,
    accessKey: spaceSeparated,
    action: null,
    allow: null,
    allowFullScreen: boolean,
    allowPaymentRequest: boolean,
    allowUserMedia: boolean,
    alpha: boolean,
    alt: null,
    as: null,
    async: boolean,
    autoCapitalize: null,
    autoComplete: spaceSeparated,
    autoFocus: boolean,
    autoPlay: boolean,
    blocking: spaceSeparated,
    capture: null,
    charSet: null,
    checked: boolean,
    cite: null,
    className: spaceSeparated,
    closedBy: null,
    colorSpace: null,
    cols: number,
    colSpan: number,
    command: null,
    commandFor: null,
    content: null,
    contentEditable: booleanish,
    controls: boolean,
    controlsList: spaceSeparated,
    coords: number | commaSeparated,
    crossOrigin: null,
    data: null,
    dateTime: null,
    decoding: null,
    default: boolean,
    defer: boolean,
    dir: null,
    dirName: null,
    disabled: boolean,
    download: overloadedBoolean,
    draggable: booleanish,
    encType: null,
    enterKeyHint: null,
    fetchPriority: null,
    form: null,
    formAction: null,
    formEncType: null,
    formMethod: null,
    formNoValidate: boolean,
    formTarget: null,
    headers: spaceSeparated,
    height: number,
    hidden: overloadedBoolean,
    high: number,
    href: null,
    hrefLang: null,
    htmlFor: spaceSeparated,
    httpEquiv: spaceSeparated,
    id: null,
    imageSizes: null,
    imageSrcSet: null,
    inert: boolean,
    inputMode: null,
    integrity: null,
    is: null,
    isMap: boolean,
    itemId: null,
    itemProp: spaceSeparated,
    itemRef: spaceSeparated,
    itemScope: boolean,
    itemType: spaceSeparated,
    kind: null,
    label: null,
    lang: null,
    language: null,
    list: null,
    loading: null,
    loop: boolean,
    low: number,
    manifest: null,
    max: null,
    maxLength: number,
    media: null,
    method: null,
    min: null,
    minLength: number,
    multiple: boolean,
    muted: boolean,
    name: null,
    nonce: null,
    noModule: boolean,
    noValidate: boolean,
    onAbort: null,
    onAfterPrint: null,
    onAuxClick: null,
    onBeforeMatch: null,
    onBeforePrint: null,
    onBeforeToggle: null,
    onBeforeUnload: null,
    onBlur: null,
    onCancel: null,
    onCanPlay: null,
    onCanPlayThrough: null,
    onChange: null,
    onClick: null,
    onClose: null,
    onContextLost: null,
    onContextMenu: null,
    onContextRestored: null,
    onCopy: null,
    onCueChange: null,
    onCut: null,
    onDblClick: null,
    onDrag: null,
    onDragEnd: null,
    onDragEnter: null,
    onDragExit: null,
    onDragLeave: null,
    onDragOver: null,
    onDragStart: null,
    onDrop: null,
    onDurationChange: null,
    onEmptied: null,
    onEnded: null,
    onError: null,
    onFocus: null,
    onFormData: null,
    onHashChange: null,
    onInput: null,
    onInvalid: null,
    onKeyDown: null,
    onKeyPress: null,
    onKeyUp: null,
    onLanguageChange: null,
    onLoad: null,
    onLoadedData: null,
    onLoadedMetadata: null,
    onLoadEnd: null,
    onLoadStart: null,
    onMessage: null,
    onMessageError: null,
    onMouseDown: null,
    onMouseEnter: null,
    onMouseLeave: null,
    onMouseMove: null,
    onMouseOut: null,
    onMouseOver: null,
    onMouseUp: null,
    onOffline: null,
    onOnline: null,
    onPageHide: null,
    onPageShow: null,
    onPaste: null,
    onPause: null,
    onPlay: null,
    onPlaying: null,
    onPopState: null,
    onProgress: null,
    onRateChange: null,
    onRejectionHandled: null,
    onReset: null,
    onResize: null,
    onScroll: null,
    onScrollEnd: null,
    onSecurityPolicyViolation: null,
    onSeeked: null,
    onSeeking: null,
    onSelect: null,
    onSlotChange: null,
    onStalled: null,
    onStorage: null,
    onSubmit: null,
    onSuspend: null,
    onTimeUpdate: null,
    onToggle: null,
    onUnhandledRejection: null,
    onUnload: null,
    onVolumeChange: null,
    onWaiting: null,
    onWheel: null,
    open: boolean,
    optimum: number,
    pattern: null,
    ping: spaceSeparated,
    placeholder: null,
    playsInline: boolean,
    popover: null,
    popoverTarget: null,
    popoverTargetAction: null,
    poster: null,
    preload: null,
    readOnly: boolean,
    referrerPolicy: null,
    rel: spaceSeparated,
    required: boolean,
    reversed: boolean,
    rows: number,
    rowSpan: number,
    sandbox: spaceSeparated,
    scope: null,
    scoped: boolean,
    seamless: boolean,
    selected: boolean,
    shadowRootClonable: boolean,
    shadowRootCustomElementRegistry: boolean,
    shadowRootDelegatesFocus: boolean,
    shadowRootMode: null,
    shadowRootSerializable: boolean,
    shape: null,
    size: number,
    sizes: null,
    slot: null,
    span: number,
    spellCheck: booleanish,
    src: null,
    srcDoc: null,
    srcLang: null,
    srcSet: null,
    start: number,
    step: null,
    style: null,
    tabIndex: number,
    target: null,
    title: null,
    translate: null,
    type: null,
    typeMustMatch: boolean,
    useMap: null,
    value: booleanish,
    width: number,
    wrap: null,
    writingSuggestions: null,
    // Legacy.
    // See: https://html.spec.whatwg.org/#other-elements,-attributes-and-apis
    align: null,
    // Several. Use CSS `text-align` instead,
    aLink: null,
    // `<body>`. Use CSS `a:active {color}` instead
    archive: spaceSeparated,
    // `<object>`. List of URIs to archives
    axis: null,
    // `<td>` and `<th>`. Use `scope` on `<th>`
    background: null,
    // `<body>`. Use CSS `background-image` instead
    bgColor: null,
    // `<body>` and table elements. Use CSS `background-color` instead
    border: number,
    // `<table>`. Use CSS `border-width` instead,
    borderColor: null,
    // `<table>`. Use CSS `border-color` instead,
    bottomMargin: number,
    // `<body>`
    cellPadding: null,
    // `<table>`
    cellSpacing: null,
    // `<table>`
    char: null,
    // Several table elements. When `align=char`, sets the character to align on
    charOff: null,
    // Several table elements. When `char`, offsets the alignment
    classId: null,
    // `<object>`
    clear: null,
    // `<br>`. Use CSS `clear` instead
    code: null,
    // `<object>`
    codeBase: null,
    // `<object>`
    codeType: null,
    // `<object>`
    color: null,
    // `<font>` and `<hr>`. Use CSS instead
    compact: boolean,
    // Lists. Use CSS to reduce space between items instead
    declare: boolean,
    // `<object>`
    event: null,
    // `<script>`
    face: null,
    // `<font>`. Use CSS instead
    frame: null,
    // `<table>`
    frameBorder: null,
    // `<iframe>`. Use CSS `border` instead
    hSpace: number,
    // `<img>` and `<object>`
    leftMargin: number,
    // `<body>`
    link: null,
    // `<body>`. Use CSS `a:link {color: *}` instead
    longDesc: null,
    // `<frame>`, `<iframe>`, and `<img>`. Use an `<a>`
    lowSrc: null,
    // `<img>`. Use a `<picture>`
    marginHeight: number,
    // `<body>`
    marginWidth: number,
    // `<body>`
    noResize: boolean,
    // `<frame>`
    noHref: boolean,
    // `<area>`. Use no href instead of an explicit `nohref`
    noShade: boolean,
    // `<hr>`. Use background-color and height instead of borders
    noWrap: boolean,
    // `<td>` and `<th>`
    object: null,
    // `<applet>`
    profile: null,
    // `<head>`
    prompt: null,
    // `<isindex>`
    rev: null,
    // `<link>`
    rightMargin: number,
    // `<body>`
    rules: null,
    // `<table>`
    scheme: null,
    // `<meta>`
    scrolling: booleanish,
    // `<frame>`. Use overflow in the child context
    standby: null,
    // `<object>`
    summary: null,
    // `<table>`
    text: null,
    // `<body>`. Use CSS `color` instead
    topMargin: number,
    // `<body>`
    valueType: null,
    // `<param>`
    version: null,
    // `<html>`. Use a doctype.
    vAlign: null,
    // Several. Use CSS `vertical-align` instead
    vLink: null,
    // `<body>`. Use CSS `a:visited {color}` instead
    vSpace: number,
    // `<img>` and `<object>`
    // Non-standard Properties.
    allowTransparency: null,
    autoCorrect: null,
    autoSave: null,
    credentialless: boolean,
    disablePictureInPicture: boolean,
    disableRemotePlayback: boolean,
    exportParts: commaSeparated,
    part: spaceSeparated,
    prefix: null,
    property: null,
    results: number,
    security: null,
    unselectable: null
  },
  space: "html",
  transform: caseInsensitiveTransform
});

// node_modules/property-information/lib/svg.js
var svg = create({
  attributes: {
    accentHeight: "accent-height",
    alignmentBaseline: "alignment-baseline",
    arabicForm: "arabic-form",
    baselineShift: "baseline-shift",
    capHeight: "cap-height",
    className: "class",
    clipPath: "clip-path",
    clipRule: "clip-rule",
    colorInterpolation: "color-interpolation",
    colorInterpolationFilters: "color-interpolation-filters",
    colorProfile: "color-profile",
    colorRendering: "color-rendering",
    crossOrigin: "crossorigin",
    dataType: "datatype",
    dominantBaseline: "dominant-baseline",
    enableBackground: "enable-background",
    fillOpacity: "fill-opacity",
    fillRule: "fill-rule",
    floodColor: "flood-color",
    floodOpacity: "flood-opacity",
    fontFamily: "font-family",
    fontSize: "font-size",
    fontSizeAdjust: "font-size-adjust",
    fontStretch: "font-stretch",
    fontStyle: "font-style",
    fontVariant: "font-variant",
    fontWeight: "font-weight",
    glyphName: "glyph-name",
    glyphOrientationHorizontal: "glyph-orientation-horizontal",
    glyphOrientationVertical: "glyph-orientation-vertical",
    hrefLang: "hreflang",
    horizAdvX: "horiz-adv-x",
    horizOriginX: "horiz-origin-x",
    horizOriginY: "horiz-origin-y",
    imageRendering: "image-rendering",
    letterSpacing: "letter-spacing",
    lightingColor: "lighting-color",
    markerEnd: "marker-end",
    markerMid: "marker-mid",
    markerStart: "marker-start",
    maskType: "mask-type",
    navDown: "nav-down",
    navDownLeft: "nav-down-left",
    navDownRight: "nav-down-right",
    navLeft: "nav-left",
    navNext: "nav-next",
    navPrev: "nav-prev",
    navRight: "nav-right",
    navUp: "nav-up",
    navUpLeft: "nav-up-left",
    navUpRight: "nav-up-right",
    onAbort: "onabort",
    onActivate: "onactivate",
    onAfterPrint: "onafterprint",
    onBeforePrint: "onbeforeprint",
    onBegin: "onbegin",
    onCancel: "oncancel",
    onCanPlay: "oncanplay",
    onCanPlayThrough: "oncanplaythrough",
    onChange: "onchange",
    onClick: "onclick",
    onClose: "onclose",
    onCopy: "oncopy",
    onCueChange: "oncuechange",
    onCut: "oncut",
    onDblClick: "ondblclick",
    onDrag: "ondrag",
    onDragEnd: "ondragend",
    onDragEnter: "ondragenter",
    onDragExit: "ondragexit",
    onDragLeave: "ondragleave",
    onDragOver: "ondragover",
    onDragStart: "ondragstart",
    onDrop: "ondrop",
    onDurationChange: "ondurationchange",
    onEmptied: "onemptied",
    onEnd: "onend",
    onEnded: "onended",
    onError: "onerror",
    onFocus: "onfocus",
    onFocusIn: "onfocusin",
    onFocusOut: "onfocusout",
    onHashChange: "onhashchange",
    onInput: "oninput",
    onInvalid: "oninvalid",
    onKeyDown: "onkeydown",
    onKeyPress: "onkeypress",
    onKeyUp: "onkeyup",
    onLoad: "onload",
    onLoadedData: "onloadeddata",
    onLoadedMetadata: "onloadedmetadata",
    onLoadStart: "onloadstart",
    onMessage: "onmessage",
    onMouseDown: "onmousedown",
    onMouseEnter: "onmouseenter",
    onMouseLeave: "onmouseleave",
    onMouseMove: "onmousemove",
    onMouseOut: "onmouseout",
    onMouseOver: "onmouseover",
    onMouseUp: "onmouseup",
    onMouseWheel: "onmousewheel",
    onOffline: "onoffline",
    onOnline: "ononline",
    onPageHide: "onpagehide",
    onPageShow: "onpageshow",
    onPaste: "onpaste",
    onPause: "onpause",
    onPlay: "onplay",
    onPlaying: "onplaying",
    onPopState: "onpopstate",
    onProgress: "onprogress",
    onRateChange: "onratechange",
    onRepeat: "onrepeat",
    onReset: "onreset",
    onResize: "onresize",
    onScroll: "onscroll",
    onSeeked: "onseeked",
    onSeeking: "onseeking",
    onSelect: "onselect",
    onShow: "onshow",
    onStalled: "onstalled",
    onStorage: "onstorage",
    onSubmit: "onsubmit",
    onSuspend: "onsuspend",
    onTimeUpdate: "ontimeupdate",
    onToggle: "ontoggle",
    onUnload: "onunload",
    onVolumeChange: "onvolumechange",
    onWaiting: "onwaiting",
    onZoom: "onzoom",
    overlinePosition: "overline-position",
    overlineThickness: "overline-thickness",
    paintOrder: "paint-order",
    panose1: "panose-1",
    pointerEvents: "pointer-events",
    referrerPolicy: "referrerpolicy",
    renderingIntent: "rendering-intent",
    shapeRendering: "shape-rendering",
    stopColor: "stop-color",
    stopOpacity: "stop-opacity",
    strikethroughPosition: "strikethrough-position",
    strikethroughThickness: "strikethrough-thickness",
    strokeDashArray: "stroke-dasharray",
    strokeDashOffset: "stroke-dashoffset",
    strokeLineCap: "stroke-linecap",
    strokeLineJoin: "stroke-linejoin",
    strokeMiterLimit: "stroke-miterlimit",
    strokeOpacity: "stroke-opacity",
    strokeWidth: "stroke-width",
    tabIndex: "tabindex",
    textAnchor: "text-anchor",
    textDecoration: "text-decoration",
    textRendering: "text-rendering",
    transformOrigin: "transform-origin",
    typeOf: "typeof",
    underlinePosition: "underline-position",
    underlineThickness: "underline-thickness",
    unicodeBidi: "unicode-bidi",
    unicodeRange: "unicode-range",
    unitsPerEm: "units-per-em",
    vAlphabetic: "v-alphabetic",
    vHanging: "v-hanging",
    vIdeographic: "v-ideographic",
    vMathematical: "v-mathematical",
    vectorEffect: "vector-effect",
    vertAdvY: "vert-adv-y",
    vertOriginX: "vert-origin-x",
    vertOriginY: "vert-origin-y",
    wordSpacing: "word-spacing",
    writingMode: "writing-mode",
    xHeight: "x-height",
    // These were camelcased in Tiny. Now lowercased in SVG 2
    playbackOrder: "playbackorder",
    timelineBegin: "timelinebegin"
  },
  properties: {
    about: commaOrSpaceSeparated,
    accentHeight: number,
    accumulate: null,
    additive: null,
    alignmentBaseline: null,
    alphabetic: number,
    amplitude: number,
    arabicForm: null,
    ascent: number,
    attributeName: null,
    attributeType: null,
    azimuth: number,
    bandwidth: null,
    baselineShift: null,
    baseFrequency: null,
    baseProfile: null,
    bbox: null,
    begin: null,
    bias: number,
    by: null,
    calcMode: null,
    capHeight: number,
    className: spaceSeparated,
    clip: null,
    clipPath: null,
    clipPathUnits: null,
    clipRule: null,
    color: null,
    colorInterpolation: null,
    colorInterpolationFilters: null,
    colorProfile: null,
    colorRendering: null,
    content: null,
    contentScriptType: null,
    contentStyleType: null,
    crossOrigin: null,
    cursor: null,
    cx: null,
    cy: null,
    d: null,
    dataType: null,
    defaultAction: null,
    descent: number,
    diffuseConstant: number,
    direction: null,
    display: null,
    dur: null,
    divisor: number,
    dominantBaseline: null,
    download: boolean,
    dx: null,
    dy: null,
    edgeMode: null,
    editable: null,
    elevation: number,
    enableBackground: null,
    end: null,
    event: null,
    exponent: number,
    externalResourcesRequired: null,
    fill: null,
    fillOpacity: number,
    fillRule: null,
    filter: null,
    filterRes: null,
    filterUnits: null,
    floodColor: null,
    floodOpacity: null,
    focusable: null,
    focusHighlight: null,
    fontFamily: null,
    fontSize: null,
    fontSizeAdjust: null,
    fontStretch: null,
    fontStyle: null,
    fontVariant: null,
    fontWeight: null,
    format: null,
    fr: null,
    from: null,
    fx: null,
    fy: null,
    g1: commaSeparated,
    g2: commaSeparated,
    glyphName: commaSeparated,
    glyphOrientationHorizontal: null,
    glyphOrientationVertical: null,
    glyphRef: null,
    gradientTransform: null,
    gradientUnits: null,
    handler: null,
    hanging: number,
    hatchContentUnits: null,
    hatchUnits: null,
    height: null,
    href: null,
    hrefLang: null,
    horizAdvX: number,
    horizOriginX: number,
    horizOriginY: number,
    id: null,
    ideographic: number,
    imageRendering: null,
    initialVisibility: null,
    in: null,
    in2: null,
    intercept: number,
    k: number,
    k1: number,
    k2: number,
    k3: number,
    k4: number,
    kernelMatrix: commaOrSpaceSeparated,
    kernelUnitLength: null,
    keyPoints: null,
    // SEMI_COLON_SEPARATED
    keySplines: null,
    // SEMI_COLON_SEPARATED
    keyTimes: null,
    // SEMI_COLON_SEPARATED
    kerning: null,
    lang: null,
    lengthAdjust: null,
    letterSpacing: null,
    lightingColor: null,
    limitingConeAngle: number,
    local: null,
    markerEnd: null,
    markerMid: null,
    markerStart: null,
    markerHeight: null,
    markerUnits: null,
    markerWidth: null,
    mask: null,
    maskContentUnits: null,
    maskType: null,
    maskUnits: null,
    mathematical: null,
    max: null,
    media: null,
    mediaCharacterEncoding: null,
    mediaContentEncodings: null,
    mediaSize: number,
    mediaTime: null,
    method: null,
    min: null,
    mode: null,
    name: null,
    navDown: null,
    navDownLeft: null,
    navDownRight: null,
    navLeft: null,
    navNext: null,
    navPrev: null,
    navRight: null,
    navUp: null,
    navUpLeft: null,
    navUpRight: null,
    numOctaves: null,
    observer: null,
    offset: null,
    onAbort: null,
    onActivate: null,
    onAfterPrint: null,
    onBeforePrint: null,
    onBegin: null,
    onCancel: null,
    onCanPlay: null,
    onCanPlayThrough: null,
    onChange: null,
    onClick: null,
    onClose: null,
    onCopy: null,
    onCueChange: null,
    onCut: null,
    onDblClick: null,
    onDrag: null,
    onDragEnd: null,
    onDragEnter: null,
    onDragExit: null,
    onDragLeave: null,
    onDragOver: null,
    onDragStart: null,
    onDrop: null,
    onDurationChange: null,
    onEmptied: null,
    onEnd: null,
    onEnded: null,
    onError: null,
    onFocus: null,
    onFocusIn: null,
    onFocusOut: null,
    onHashChange: null,
    onInput: null,
    onInvalid: null,
    onKeyDown: null,
    onKeyPress: null,
    onKeyUp: null,
    onLoad: null,
    onLoadedData: null,
    onLoadedMetadata: null,
    onLoadStart: null,
    onMessage: null,
    onMouseDown: null,
    onMouseEnter: null,
    onMouseLeave: null,
    onMouseMove: null,
    onMouseOut: null,
    onMouseOver: null,
    onMouseUp: null,
    onMouseWheel: null,
    onOffline: null,
    onOnline: null,
    onPageHide: null,
    onPageShow: null,
    onPaste: null,
    onPause: null,
    onPlay: null,
    onPlaying: null,
    onPopState: null,
    onProgress: null,
    onRateChange: null,
    onRepeat: null,
    onReset: null,
    onResize: null,
    onScroll: null,
    onSeeked: null,
    onSeeking: null,
    onSelect: null,
    onShow: null,
    onStalled: null,
    onStorage: null,
    onSubmit: null,
    onSuspend: null,
    onTimeUpdate: null,
    onToggle: null,
    onUnload: null,
    onVolumeChange: null,
    onWaiting: null,
    onZoom: null,
    opacity: null,
    operator: null,
    order: null,
    orient: null,
    orientation: null,
    origin: null,
    overflow: null,
    overlay: null,
    overlinePosition: number,
    overlineThickness: number,
    paintOrder: null,
    panose1: null,
    path: null,
    pathLength: number,
    patternContentUnits: null,
    patternTransform: null,
    patternUnits: null,
    phase: null,
    ping: spaceSeparated,
    pitch: null,
    playbackOrder: null,
    pointerEvents: null,
    points: null,
    pointsAtX: number,
    pointsAtY: number,
    pointsAtZ: number,
    preserveAlpha: null,
    preserveAspectRatio: null,
    primitiveUnits: null,
    propagate: null,
    property: commaOrSpaceSeparated,
    r: null,
    radius: null,
    referrerPolicy: null,
    refX: null,
    refY: null,
    rel: commaOrSpaceSeparated,
    rev: commaOrSpaceSeparated,
    renderingIntent: null,
    repeatCount: null,
    repeatDur: null,
    requiredExtensions: commaOrSpaceSeparated,
    requiredFeatures: commaOrSpaceSeparated,
    requiredFonts: commaOrSpaceSeparated,
    requiredFormats: commaOrSpaceSeparated,
    resource: null,
    restart: null,
    result: null,
    rotate: null,
    rx: null,
    ry: null,
    scale: null,
    seed: null,
    shapeRendering: null,
    side: null,
    slope: null,
    snapshotTime: null,
    specularConstant: number,
    specularExponent: number,
    spreadMethod: null,
    spacing: null,
    startOffset: null,
    stdDeviation: null,
    stemh: null,
    stemv: null,
    stitchTiles: null,
    stopColor: null,
    stopOpacity: null,
    strikethroughPosition: number,
    strikethroughThickness: number,
    string: null,
    stroke: null,
    strokeDashArray: commaOrSpaceSeparated,
    strokeDashOffset: null,
    strokeLineCap: null,
    strokeLineJoin: null,
    strokeMiterLimit: number,
    strokeOpacity: number,
    strokeWidth: null,
    style: null,
    surfaceScale: number,
    syncBehavior: null,
    syncBehaviorDefault: null,
    syncMaster: null,
    syncTolerance: null,
    syncToleranceDefault: null,
    systemLanguage: commaOrSpaceSeparated,
    tabIndex: number,
    tableValues: null,
    target: null,
    targetX: number,
    targetY: number,
    textAnchor: null,
    textDecoration: null,
    textRendering: null,
    textLength: null,
    timelineBegin: null,
    title: null,
    transformBehavior: null,
    type: null,
    typeOf: commaOrSpaceSeparated,
    to: null,
    transform: null,
    transformOrigin: null,
    u1: null,
    u2: null,
    underlinePosition: number,
    underlineThickness: number,
    unicode: null,
    unicodeBidi: null,
    unicodeRange: null,
    unitsPerEm: number,
    values: null,
    vAlphabetic: number,
    vMathematical: number,
    vectorEffect: null,
    vHanging: number,
    vIdeographic: number,
    version: null,
    vertAdvY: number,
    vertOriginX: number,
    vertOriginY: number,
    viewBox: null,
    viewTarget: null,
    visibility: null,
    width: null,
    widths: null,
    wordSpacing: null,
    writingMode: null,
    x: null,
    x1: null,
    x2: null,
    xChannelSelector: null,
    xHeight: number,
    y: null,
    y1: null,
    y2: null,
    yChannelSelector: null,
    z: null,
    zoomAndPan: null
  },
  space: "svg",
  transform: caseSensitiveTransform
});

// node_modules/property-information/lib/xlink.js
var xlink = create({
  properties: {
    xLinkActuate: null,
    xLinkArcRole: null,
    xLinkHref: null,
    xLinkRole: null,
    xLinkShow: null,
    xLinkTitle: null,
    xLinkType: null
  },
  space: "xlink",
  transform(_, property) {
    return "xlink:" + property.slice(5).toLowerCase();
  }
});

// node_modules/property-information/lib/xmlns.js
var xmlns = create({
  attributes: { xmlnsxlink: "xmlns:xlink" },
  properties: { xmlnsXLink: null, xmlns: null },
  space: "xmlns",
  transform: caseInsensitiveTransform
});

// node_modules/property-information/lib/xml.js
var xml = create({
  properties: { xmlBase: null, xmlLang: null, xmlSpace: null },
  space: "xml",
  transform(_, property) {
    return "xml:" + property.slice(3).toLowerCase();
  }
});

// node_modules/property-information/lib/find.js
var cap = /[A-Z]/g;
var dash = /-[a-z]/g;
var valid = /^data[-\w.:]+$/i;
function find(schema, value) {
  const normal = normalize(value);
  let property = value;
  let Type = Info;
  if (normal in schema.normal) {
    return schema.property[schema.normal[normal]];
  }
  if (normal.length > 4 && normal.slice(0, 4) === "data" && valid.test(value)) {
    if (value.charAt(4) === "-") {
      const rest = value.slice(5).replace(dash, camelcase);
      property = "data" + rest.charAt(0).toUpperCase() + rest.slice(1);
    } else {
      const rest = value.slice(4);
      if (!dash.test(rest)) {
        let dashes = rest.replace(cap, kebab);
        if (dashes.charAt(0) !== "-") {
          dashes = "-" + dashes;
        }
        value = "data" + dashes;
      }
    }
    Type = DefinedInfo;
  }
  return new Type(property, value);
}
function kebab($0) {
  return "-" + $0.toLowerCase();
}
function camelcase($0) {
  return $0.charAt(1).toUpperCase();
}

// node_modules/property-information/index.js
var html2 = merge([aria, html, xlink, xmlns, xml], "html");
var svg2 = merge([aria, svg, xlink, xmlns, xml], "svg");

// node_modules/zwitch/index.js
var own = {}.hasOwnProperty;
function zwitch(key2, options) {
  const settings = options || {};
  function one3(value, ...parameters) {
    let fn = one3.invalid;
    const handlers = one3.handlers;
    if (value && own.call(value, key2)) {
      const id = String(value[key2]);
      fn = own.call(handlers, id) ? handlers[id] : one3.unknown;
    }
    if (fn) {
      return fn.call(this, value, ...parameters);
    }
  }
  one3.handlers = settings.handlers || {};
  one3.invalid = settings.invalid;
  one3.unknown = settings.unknown;
  return one3;
}

// node_modules/stringify-entities/lib/core.js
var defaultSubsetRegex = /["&'<>`]/g;
var surrogatePairsRegex = /[\uD800-\uDBFF][\uDC00-\uDFFF]/g;
var controlCharactersRegex = (
  // eslint-disable-next-line no-control-regex, regexp/hexadecimal-escape, regexp/no-control-character, regexp/no-obscure-range -- matching control characters is the point.
  /[\x01-\t\v\f\x0E-\x1F\x7F\x81\x8D\x8F\x90\x9D\xA0-\uFFFF]/g
);
var regexEscapeRegex = /[|\\{}()[\]^$+*?.]/g;
var subsetToRegexCache = /* @__PURE__ */ new WeakMap();
function core(value, options) {
  value = value.replace(
    options.subset ? charactersToExpressionCached(options.subset) : defaultSubsetRegex,
    basic
  );
  if (options.subset || options.escapeOnly) {
    return value;
  }
  return value.replace(surrogatePairsRegex, surrogate).replace(controlCharactersRegex, basic);
  function surrogate(pair, index2, all3) {
    return options.format(
      (pair.charCodeAt(0) - 55296) * 1024 + pair.charCodeAt(1) - 56320 + 65536,
      all3.charCodeAt(index2 + 2),
      options
    );
  }
  function basic(character, index2, all3) {
    return options.format(
      character.charCodeAt(0),
      all3.charCodeAt(index2 + 1),
      options
    );
  }
}
function charactersToExpressionCached(subset) {
  let cached = subsetToRegexCache.get(subset);
  if (!cached) {
    cached = charactersToExpression(subset);
    subsetToRegexCache.set(subset, cached);
  }
  return cached;
}
function charactersToExpression(subset) {
  const groups = [];
  let index2 = -1;
  while (++index2 < subset.length) {
    groups.push(subset[index2].replace(regexEscapeRegex, "\\$&"));
  }
  return new RegExp("(?:" + groups.join("|") + ")", "g");
}

// node_modules/stringify-entities/lib/util/to-hexadecimal.js
var hexadecimalRegex = /[\dA-Fa-f]/;
function toHexadecimal(code, next, omit) {
  const value = "&#x" + code.toString(16).toUpperCase();
  return omit && next && !hexadecimalRegex.test(String.fromCharCode(next)) ? value : value + ";";
}

// node_modules/stringify-entities/lib/util/to-decimal.js
var decimalRegex = /\d/;
function toDecimal(code, next, omit) {
  const value = "&#" + String(code);
  return omit && next && !decimalRegex.test(String.fromCharCode(next)) ? value : value + ";";
}

// node_modules/character-entities-legacy/index.js
var characterEntitiesLegacy = [
  "AElig",
  "AMP",
  "Aacute",
  "Acirc",
  "Agrave",
  "Aring",
  "Atilde",
  "Auml",
  "COPY",
  "Ccedil",
  "ETH",
  "Eacute",
  "Ecirc",
  "Egrave",
  "Euml",
  "GT",
  "Iacute",
  "Icirc",
  "Igrave",
  "Iuml",
  "LT",
  "Ntilde",
  "Oacute",
  "Ocirc",
  "Ograve",
  "Oslash",
  "Otilde",
  "Ouml",
  "QUOT",
  "REG",
  "THORN",
  "Uacute",
  "Ucirc",
  "Ugrave",
  "Uuml",
  "Yacute",
  "aacute",
  "acirc",
  "acute",
  "aelig",
  "agrave",
  "amp",
  "aring",
  "atilde",
  "auml",
  "brvbar",
  "ccedil",
  "cedil",
  "cent",
  "copy",
  "curren",
  "deg",
  "divide",
  "eacute",
  "ecirc",
  "egrave",
  "eth",
  "euml",
  "frac12",
  "frac14",
  "frac34",
  "gt",
  "iacute",
  "icirc",
  "iexcl",
  "igrave",
  "iquest",
  "iuml",
  "laquo",
  "lt",
  "macr",
  "micro",
  "middot",
  "nbsp",
  "not",
  "ntilde",
  "oacute",
  "ocirc",
  "ograve",
  "ordf",
  "ordm",
  "oslash",
  "otilde",
  "ouml",
  "para",
  "plusmn",
  "pound",
  "quot",
  "raquo",
  "reg",
  "sect",
  "shy",
  "sup1",
  "sup2",
  "sup3",
  "szlig",
  "thorn",
  "times",
  "uacute",
  "ucirc",
  "ugrave",
  "uml",
  "uuml",
  "yacute",
  "yen",
  "yuml"
];

// node_modules/character-entities-html4/index.js
var characterEntitiesHtml4 = {
  nbsp: "\xA0",
  iexcl: "\xA1",
  cent: "\xA2",
  pound: "\xA3",
  curren: "\xA4",
  yen: "\xA5",
  brvbar: "\xA6",
  sect: "\xA7",
  uml: "\xA8",
  copy: "\xA9",
  ordf: "\xAA",
  laquo: "\xAB",
  not: "\xAC",
  shy: "\xAD",
  reg: "\xAE",
  macr: "\xAF",
  deg: "\xB0",
  plusmn: "\xB1",
  sup2: "\xB2",
  sup3: "\xB3",
  acute: "\xB4",
  micro: "\xB5",
  para: "\xB6",
  middot: "\xB7",
  cedil: "\xB8",
  sup1: "\xB9",
  ordm: "\xBA",
  raquo: "\xBB",
  frac14: "\xBC",
  frac12: "\xBD",
  frac34: "\xBE",
  iquest: "\xBF",
  Agrave: "\xC0",
  Aacute: "\xC1",
  Acirc: "\xC2",
  Atilde: "\xC3",
  Auml: "\xC4",
  Aring: "\xC5",
  AElig: "\xC6",
  Ccedil: "\xC7",
  Egrave: "\xC8",
  Eacute: "\xC9",
  Ecirc: "\xCA",
  Euml: "\xCB",
  Igrave: "\xCC",
  Iacute: "\xCD",
  Icirc: "\xCE",
  Iuml: "\xCF",
  ETH: "\xD0",
  Ntilde: "\xD1",
  Ograve: "\xD2",
  Oacute: "\xD3",
  Ocirc: "\xD4",
  Otilde: "\xD5",
  Ouml: "\xD6",
  times: "\xD7",
  Oslash: "\xD8",
  Ugrave: "\xD9",
  Uacute: "\xDA",
  Ucirc: "\xDB",
  Uuml: "\xDC",
  Yacute: "\xDD",
  THORN: "\xDE",
  szlig: "\xDF",
  agrave: "\xE0",
  aacute: "\xE1",
  acirc: "\xE2",
  atilde: "\xE3",
  auml: "\xE4",
  aring: "\xE5",
  aelig: "\xE6",
  ccedil: "\xE7",
  egrave: "\xE8",
  eacute: "\xE9",
  ecirc: "\xEA",
  euml: "\xEB",
  igrave: "\xEC",
  iacute: "\xED",
  icirc: "\xEE",
  iuml: "\xEF",
  eth: "\xF0",
  ntilde: "\xF1",
  ograve: "\xF2",
  oacute: "\xF3",
  ocirc: "\xF4",
  otilde: "\xF5",
  ouml: "\xF6",
  divide: "\xF7",
  oslash: "\xF8",
  ugrave: "\xF9",
  uacute: "\xFA",
  ucirc: "\xFB",
  uuml: "\xFC",
  yacute: "\xFD",
  thorn: "\xFE",
  yuml: "\xFF",
  fnof: "\u0192",
  Alpha: "\u0391",
  Beta: "\u0392",
  Gamma: "\u0393",
  Delta: "\u0394",
  Epsilon: "\u0395",
  Zeta: "\u0396",
  Eta: "\u0397",
  Theta: "\u0398",
  Iota: "\u0399",
  Kappa: "\u039A",
  Lambda: "\u039B",
  Mu: "\u039C",
  Nu: "\u039D",
  Xi: "\u039E",
  Omicron: "\u039F",
  Pi: "\u03A0",
  Rho: "\u03A1",
  Sigma: "\u03A3",
  Tau: "\u03A4",
  Upsilon: "\u03A5",
  Phi: "\u03A6",
  Chi: "\u03A7",
  Psi: "\u03A8",
  Omega: "\u03A9",
  alpha: "\u03B1",
  beta: "\u03B2",
  gamma: "\u03B3",
  delta: "\u03B4",
  epsilon: "\u03B5",
  zeta: "\u03B6",
  eta: "\u03B7",
  theta: "\u03B8",
  iota: "\u03B9",
  kappa: "\u03BA",
  lambda: "\u03BB",
  mu: "\u03BC",
  nu: "\u03BD",
  xi: "\u03BE",
  omicron: "\u03BF",
  pi: "\u03C0",
  rho: "\u03C1",
  sigmaf: "\u03C2",
  sigma: "\u03C3",
  tau: "\u03C4",
  upsilon: "\u03C5",
  phi: "\u03C6",
  chi: "\u03C7",
  psi: "\u03C8",
  omega: "\u03C9",
  thetasym: "\u03D1",
  upsih: "\u03D2",
  piv: "\u03D6",
  bull: "\u2022",
  hellip: "\u2026",
  prime: "\u2032",
  Prime: "\u2033",
  oline: "\u203E",
  frasl: "\u2044",
  weierp: "\u2118",
  image: "\u2111",
  real: "\u211C",
  trade: "\u2122",
  alefsym: "\u2135",
  larr: "\u2190",
  uarr: "\u2191",
  rarr: "\u2192",
  darr: "\u2193",
  harr: "\u2194",
  crarr: "\u21B5",
  lArr: "\u21D0",
  uArr: "\u21D1",
  rArr: "\u21D2",
  dArr: "\u21D3",
  hArr: "\u21D4",
  forall: "\u2200",
  part: "\u2202",
  exist: "\u2203",
  empty: "\u2205",
  nabla: "\u2207",
  isin: "\u2208",
  notin: "\u2209",
  ni: "\u220B",
  prod: "\u220F",
  sum: "\u2211",
  minus: "\u2212",
  lowast: "\u2217",
  radic: "\u221A",
  prop: "\u221D",
  infin: "\u221E",
  ang: "\u2220",
  and: "\u2227",
  or: "\u2228",
  cap: "\u2229",
  cup: "\u222A",
  int: "\u222B",
  there4: "\u2234",
  sim: "\u223C",
  cong: "\u2245",
  asymp: "\u2248",
  ne: "\u2260",
  equiv: "\u2261",
  le: "\u2264",
  ge: "\u2265",
  sub: "\u2282",
  sup: "\u2283",
  nsub: "\u2284",
  sube: "\u2286",
  supe: "\u2287",
  oplus: "\u2295",
  otimes: "\u2297",
  perp: "\u22A5",
  sdot: "\u22C5",
  lceil: "\u2308",
  rceil: "\u2309",
  lfloor: "\u230A",
  rfloor: "\u230B",
  lang: "\u2329",
  rang: "\u232A",
  loz: "\u25CA",
  spades: "\u2660",
  clubs: "\u2663",
  hearts: "\u2665",
  diams: "\u2666",
  quot: '"',
  amp: "&",
  lt: "<",
  gt: ">",
  OElig: "\u0152",
  oelig: "\u0153",
  Scaron: "\u0160",
  scaron: "\u0161",
  Yuml: "\u0178",
  circ: "\u02C6",
  tilde: "\u02DC",
  ensp: "\u2002",
  emsp: "\u2003",
  thinsp: "\u2009",
  zwnj: "\u200C",
  zwj: "\u200D",
  lrm: "\u200E",
  rlm: "\u200F",
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  sbquo: "\u201A",
  ldquo: "\u201C",
  rdquo: "\u201D",
  bdquo: "\u201E",
  dagger: "\u2020",
  Dagger: "\u2021",
  permil: "\u2030",
  lsaquo: "\u2039",
  rsaquo: "\u203A",
  euro: "\u20AC"
};

// node_modules/stringify-entities/lib/constant/dangerous.js
var dangerous = [
  "cent",
  "copy",
  "divide",
  "gt",
  "lt",
  "not",
  "para",
  "times"
];

// node_modules/stringify-entities/lib/util/to-named.js
var own2 = {}.hasOwnProperty;
var characters = {};
var key;
for (key in characterEntitiesHtml4) {
  if (own2.call(characterEntitiesHtml4, key)) {
    characters[characterEntitiesHtml4[key]] = key;
  }
}
var notAlphanumericRegex = /[^\dA-Za-z]/;
function toNamed(code, next, omit, attribute) {
  const character = String.fromCharCode(code);
  if (own2.call(characters, character)) {
    const name = characters[character];
    const value = "&" + name;
    if (omit && characterEntitiesLegacy.includes(name) && !dangerous.includes(name) && (!attribute || next && next !== 61 && notAlphanumericRegex.test(String.fromCharCode(next)))) {
      return value;
    }
    return value + ";";
  }
  return "";
}

// node_modules/stringify-entities/lib/util/format-smart.js
function formatSmart(code, next, options) {
  const omit = options.omitOptionalSemicolons && next !== 59;
  let numeric = toHexadecimal(code, next, omit);
  let named;
  if (options.useNamedReferences || options.useShortestReferences) {
    named = toNamed(code, next, omit, options.attribute);
  }
  if ((options.useShortestReferences || !named) && options.useShortestReferences) {
    const decimal = toDecimal(code, next, omit);
    if (decimal.length < numeric.length) {
      numeric = decimal;
    }
  }
  return named && (!options.useShortestReferences || named.length < numeric.length) ? named : numeric;
}

// node_modules/stringify-entities/lib/index.js
function stringifyEntities(value, options) {
  return core(value, Object.assign({ format: formatSmart }, options));
}

// node_modules/hast-util-to-html/lib/handle/comment.js
var htmlCommentRegex = /^>|^->|<!--|-->|--!>|<!-$/g;
var bogusCommentEntitySubset = [">"];
var commentEntitySubset = ["<", ">"];
function comment(node2, _1, _2, state) {
  return state.settings.bogusComments ? "<?" + stringifyEntities(
    node2.value,
    Object.assign({}, state.settings.characterReferences, {
      subset: bogusCommentEntitySubset
    })
  ) + ">" : "<!--" + node2.value.replace(htmlCommentRegex, encode) + "-->";
  function encode($0) {
    return stringifyEntities(
      $0,
      Object.assign({}, state.settings.characterReferences, {
        subset: commentEntitySubset
      })
    );
  }
}

// node_modules/hast-util-to-html/lib/handle/doctype.js
function doctype(_1, _2, _3, state) {
  return "<!" + (state.settings.upperDoctype ? "DOCTYPE" : "doctype") + (state.settings.tightDoctype ? "" : " ") + "html>";
}

// node_modules/ccount/index.js
function ccount(value, character) {
  const source = String(value);
  if (typeof character !== "string") {
    throw new TypeError("Expected character");
  }
  let count = 0;
  let index2 = source.indexOf(character);
  while (index2 !== -1) {
    count++;
    index2 = source.indexOf(character, index2 + character.length);
  }
  return count;
}

// node_modules/comma-separated-tokens/index.js
function stringify(values, options) {
  const settings = options || {};
  const input = values[values.length - 1] === "" ? [...values, ""] : values;
  return input.join(
    (settings.padRight ? " " : "") + "," + (settings.padLeft === false ? "" : " ")
  ).trim();
}

// node_modules/space-separated-tokens/index.js
function stringify2(values) {
  return values.join(" ").trim();
}

// node_modules/hast-util-whitespace/lib/index.js
var re = /[ \t\n\f\r]/g;
function whitespace(thing) {
  return typeof thing === "object" ? thing.type === "text" ? empty2(thing.value) : false : empty2(thing);
}
function empty2(value) {
  return value.replace(re, "") === "";
}

// node_modules/hast-util-to-html/lib/omission/util/siblings.js
var siblingAfter = siblings(1);
var siblingBefore = siblings(-1);
var emptyChildren = [];
function siblings(increment3) {
  return sibling;
  function sibling(parent, index2, includeWhitespace) {
    const siblings2 = parent ? parent.children : emptyChildren;
    let offset = (index2 || 0) + increment3;
    let next = siblings2[offset];
    if (!includeWhitespace) {
      while (next && whitespace(next)) {
        offset += increment3;
        next = siblings2[offset];
      }
    }
    return next;
  }
}

// node_modules/hast-util-to-html/lib/omission/omission.js
var own3 = {}.hasOwnProperty;
function omission(handlers) {
  return omit;
  function omit(node2, index2, parent) {
    return own3.call(handlers, node2.tagName) && handlers[node2.tagName](node2, index2, parent);
  }
}

// node_modules/hast-util-to-html/lib/omission/closing.js
var closing = omission({
  body,
  caption: headOrColgroupOrCaption,
  colgroup: headOrColgroupOrCaption,
  dd,
  dt,
  head: headOrColgroupOrCaption,
  html: html3,
  li,
  optgroup,
  option,
  p,
  rp: rubyElement,
  rt: rubyElement,
  tbody,
  td: cells,
  tfoot,
  th: cells,
  thead,
  tr
});
function headOrColgroupOrCaption(_, index2, parent) {
  const next = siblingAfter(parent, index2, true);
  return !next || next.type !== "comment" && !(next.type === "text" && whitespace(next.value.charAt(0)));
}
function html3(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type !== "comment";
}
function body(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type !== "comment";
}
function p(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return next ? next.type === "element" && (next.tagName === "address" || next.tagName === "article" || next.tagName === "aside" || next.tagName === "blockquote" || next.tagName === "details" || next.tagName === "div" || next.tagName === "dl" || next.tagName === "fieldset" || next.tagName === "figcaption" || next.tagName === "figure" || next.tagName === "footer" || next.tagName === "form" || next.tagName === "h1" || next.tagName === "h2" || next.tagName === "h3" || next.tagName === "h4" || next.tagName === "h5" || next.tagName === "h6" || next.tagName === "header" || next.tagName === "hgroup" || next.tagName === "hr" || next.tagName === "main" || next.tagName === "menu" || next.tagName === "nav" || next.tagName === "ol" || next.tagName === "p" || next.tagName === "pre" || next.tagName === "section" || next.tagName === "table" || next.tagName === "ul") : !parent || // Confusing parent.
  !(parent.type === "element" && (parent.tagName === "a" || parent.tagName === "audio" || parent.tagName === "del" || parent.tagName === "ins" || parent.tagName === "map" || parent.tagName === "noscript" || parent.tagName === "video" || // Custom element.
  parent.tagName.includes("-")));
}
function li(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && next.tagName === "li";
}
function dt(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return Boolean(
    next && next.type === "element" && (next.tagName === "dt" || next.tagName === "dd")
  );
}
function dd(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && (next.tagName === "dt" || next.tagName === "dd");
}
function rubyElement(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && (next.tagName === "rp" || next.tagName === "rt");
}
function optgroup(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && next.tagName === "optgroup";
}
function option(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && (next.tagName === "option" || next.tagName === "optgroup");
}
function thead(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return Boolean(
    next && next.type === "element" && (next.tagName === "tbody" || next.tagName === "tfoot")
  );
}
function tbody(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && (next.tagName === "tbody" || next.tagName === "tfoot");
}
function tfoot(_, index2, parent) {
  return !siblingAfter(parent, index2);
}
function tr(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && next.tagName === "tr";
}
function cells(_, index2, parent) {
  const next = siblingAfter(parent, index2);
  return !next || next.type === "element" && (next.tagName === "td" || next.tagName === "th");
}

// node_modules/hast-util-to-html/lib/omission/opening.js
var opening = omission({
  body: body2,
  colgroup,
  head,
  html: html4,
  tbody: tbody2
});
function html4(node2) {
  const head2 = siblingAfter(node2, -1);
  return !head2 || head2.type !== "comment";
}
function head(node2) {
  const seen = /* @__PURE__ */ new Set();
  for (const child2 of node2.children) {
    if (child2.type === "element" && (child2.tagName === "base" || child2.tagName === "title")) {
      if (seen.has(child2.tagName)) return false;
      seen.add(child2.tagName);
    }
  }
  const child = node2.children[0];
  return !child || child.type === "element";
}
function body2(node2) {
  const head2 = siblingAfter(node2, -1, true);
  return !head2 || head2.type !== "comment" && !(head2.type === "text" && whitespace(head2.value.charAt(0))) && !(head2.type === "element" && (head2.tagName === "meta" || head2.tagName === "link" || head2.tagName === "script" || head2.tagName === "style" || head2.tagName === "template"));
}
function colgroup(node2, index2, parent) {
  const previous = siblingBefore(parent, index2);
  if (parent && previous && previous.type === "element" && previous.tagName === "colgroup" && closing(previous, parent.children.indexOf(previous), parent)) {
    return false;
  }
  const head2 = siblingAfter(node2, -1, true);
  return Boolean(head2 && head2.type === "element" && head2.tagName === "col");
}
function tbody2(node2, index2, parent) {
  const previous = siblingBefore(parent, index2);
  if (parent && previous && previous.type === "element" && (previous.tagName === "thead" || previous.tagName === "tbody") && closing(previous, parent.children.indexOf(previous), parent)) {
    return false;
  }
  const head2 = siblingAfter(node2, -1);
  return Boolean(head2 && head2.type === "element" && head2.tagName === "tr");
}

// node_modules/hast-util-to-html/lib/handle/element.js
var constants = {
  // See: <https://html.spec.whatwg.org/#attribute-name-state>.
  name: [
    ["	\n\f\r &/=>".split(""), "	\n\f\r \"&'/=>`".split("")],
    [`\0	
\f\r "&'/<=>`.split(""), "\0	\n\f\r \"&'/<=>`".split("")]
  ],
  // See: <https://html.spec.whatwg.org/#attribute-value-(unquoted)-state>.
  unquoted: [
    ["	\n\f\r &>".split(""), "\0	\n\f\r \"&'<=>`".split("")],
    ["\0	\n\f\r \"&'<=>`".split(""), "\0	\n\f\r \"&'<=>`".split("")]
  ],
  // See: <https://html.spec.whatwg.org/#attribute-value-(single-quoted)-state>.
  single: [
    ["&'".split(""), "\"&'`".split("")],
    ["\0&'".split(""), "\0\"&'`".split("")]
  ],
  // See: <https://html.spec.whatwg.org/#attribute-value-(double-quoted)-state>.
  double: [
    ['"&'.split(""), "\"&'`".split("")],
    ['\0"&'.split(""), "\0\"&'`".split("")]
  ]
};
var htmlIntegrationPoints = /* @__PURE__ */ new Set(["desc", "foreignObject", "title"]);
function element(node2, index2, parent, state) {
  const { schema } = state;
  const omit = schema.space === "svg" ? false : state.settings.omitOptionalTags;
  let selfClosing = schema.space === "svg" ? state.settings.closeEmptyElements : state.settings.voids.includes(node2.tagName.toLowerCase());
  const parts = [];
  if (schema.space === "html" && node2.tagName === "svg") {
    state.schema = svg2;
  }
  const attributes = serializeAttributes(state, node2.properties);
  if (state.schema.space === "svg" && htmlIntegrationPoints.has(node2.tagName)) {
    state.schema = html2;
  }
  const content = state.all(
    schema.space === "html" && node2.tagName === "template" ? node2.content : node2
  );
  state.schema = schema;
  if (content) selfClosing = false;
  if (attributes || !omit || !opening(node2, index2, parent)) {
    parts.push("<", node2.tagName, attributes ? " " + attributes : "");
    if (selfClosing && (schema.space === "svg" || state.settings.closeSelfClosing)) {
      const last = attributes.charAt(attributes.length - 1);
      if (!state.settings.tightSelfClosing || last === "/" || last && last !== '"' && last !== "'") {
        parts.push(" ");
      }
      parts.push("/");
    }
    parts.push(">");
  }
  parts.push(content);
  if (!selfClosing && (!omit || !closing(node2, index2, parent))) {
    parts.push("</" + node2.tagName + ">");
  }
  return parts.join("");
}
function serializeAttributes(state, properties) {
  const values = [];
  let index2 = -1;
  let key2;
  if (properties) {
    for (key2 in properties) {
      if (properties[key2] !== null && properties[key2] !== void 0) {
        const value = serializeAttribute(state, key2, properties[key2]);
        if (value) values.push(value);
      }
    }
  }
  while (++index2 < values.length) {
    const last = state.settings.tightAttributes ? values[index2].charAt(values[index2].length - 1) : void 0;
    if (index2 !== values.length - 1 && last !== '"' && last !== "'") {
      values[index2] += " ";
    }
  }
  return values.join("");
}
function serializeAttribute(state, key2, value) {
  const info = find(state.schema, key2);
  const x = state.settings.allowParseErrors && state.schema.space === "html" ? 0 : 1;
  const y = state.settings.allowDangerousCharacters ? 0 : 1;
  if (info.overloadedBoolean && (value === info.attribute || value === "")) {
    value = true;
  } else if ((info.boolean || info.overloadedBoolean) && (typeof value !== "string" || value === info.attribute || value === "")) {
    value = Boolean(value);
  }
  if (value === null || value === void 0 || value === false || typeof value === "number" && Number.isNaN(value)) {
    return "";
  }
  const name = stringifyEntities(
    info.attribute,
    Object.assign({}, state.settings.characterReferences, {
      // Always encode without parse errors in non-HTML.
      subset: constants.name[x][y]
    })
  );
  if (value === true) return name;
  value = Array.isArray(value) ? (info.commaSeparated ? stringify : stringify2)(value, {
    padLeft: !state.settings.tightCommaSeparatedLists
  }) : String(value);
  if (state.settings.collapseEmptyAttributes && !value) return name;
  let result;
  if (state.settings.preferUnquoted) {
    result = stringifyEntities(
      value,
      Object.assign({}, state.settings.characterReferences, {
        attribute: true,
        subset: constants.unquoted[x][y]
      })
    );
  }
  if (result !== value) {
    let { quote } = state;
    if (state.settings.quoteSmart && ccount(value, quote) > ccount(value, state.alternative)) {
      quote = state.alternative;
    }
    result = quote + stringifyEntities(
      value,
      Object.assign({}, state.settings.characterReferences, {
        // Always encode without parse errors in non-HTML.
        subset: (quote === "'" ? constants.single : constants.double)[x][y],
        attribute: true
      })
    ) + quote;
  }
  return name + (result ? "=" + result : result);
}

// node_modules/hast-util-to-html/lib/handle/text.js
var textEntitySubset = ["<", "&"];
var raw = /* @__PURE__ */ new Set([
  "iframe",
  "noembed",
  "noframes",
  "plaintext",
  "script",
  "style",
  "xmp"
]);
function text(node2, _, parent, state) {
  return parent && parent.type === "element" && state.schema.space === "html" && raw.has(parent.tagName) ? node2.value : stringifyEntities(
    node2.value,
    Object.assign({}, state.settings.characterReferences, {
      subset: textEntitySubset
    })
  );
}

// node_modules/hast-util-to-html/lib/handle/raw.js
function raw2(node2, index2, parent, state) {
  return state.settings.allowDangerousHtml ? node2.value : text(node2, index2, parent, state);
}

// node_modules/hast-util-to-html/lib/handle/root.js
function root(node2, _1, _2, state) {
  return state.all(node2);
}

// node_modules/hast-util-to-html/lib/handle/index.js
var handle = zwitch("type", {
  invalid,
  unknown,
  handlers: { comment, doctype, element, raw: raw2, root, text }
});
function invalid(node2) {
  throw new Error("Expected node, not `" + node2 + "`");
}
function unknown(node_) {
  const node2 = (
    /** @type {Nodes} */
    node_
  );
  throw new Error("Cannot compile unknown node `" + node2.type + "`");
}

// node_modules/hast-util-to-html/lib/index.js
var emptyOptions2 = {};
var emptyCharacterReferences = {};
var emptyChildren2 = [];
function toHtml(tree, options) {
  const options_ = emptyOptions2;
  const quote = options_.quote || '"';
  if (quote !== '"' && quote !== "'") {
    throw new Error("Invalid quote `" + quote + "`, expected `'` or `\"`");
  }
  const alternative = quote === '"' ? "'" : '"';
  const state = {
    one: one2,
    all: all2,
    settings: {
      omitOptionalTags: options_.omitOptionalTags || false,
      allowParseErrors: options_.allowParseErrors || false,
      allowDangerousCharacters: options_.allowDangerousCharacters || false,
      quoteSmart: options_.quoteSmart || false,
      preferUnquoted: options_.preferUnquoted || false,
      tightAttributes: options_.tightAttributes || false,
      upperDoctype: options_.upperDoctype || false,
      tightDoctype: options_.tightDoctype || false,
      bogusComments: options_.bogusComments || false,
      tightCommaSeparatedLists: options_.tightCommaSeparatedLists || false,
      tightSelfClosing: options_.tightSelfClosing || false,
      collapseEmptyAttributes: options_.collapseEmptyAttributes || false,
      allowDangerousHtml: options_.allowDangerousHtml || false,
      voids: options_.voids || htmlVoidElements,
      characterReferences: options_.characterReferences || emptyCharacterReferences,
      closeSelfClosing: options_.closeSelfClosing || false,
      closeEmptyElements: options_.closeEmptyElements || false
    },
    schema: options_.space === "svg" ? svg2 : html2,
    quote,
    alternative
  };
  return state.one(
    Array.isArray(tree) ? { type: "root", children: tree } : tree,
    void 0,
    void 0
  );
}
function one2(node2, index2, parent) {
  return handle(node2, index2, parent, this);
}
function all2(parent) {
  const results = [];
  const children = parent && parent.children || emptyChildren2;
  let index2 = -1;
  while (++index2 < children.length) {
    results[index2] = this.one(children[index2], index2, parent);
  }
  return results.join("");
}
var __create = Object.create;
var __defProp2 = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export2 = (target, all3) => {
  for (var name2 in all3)
    __defProp2(target, name2, { get: all3[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp2(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  __defProp2(target, "default", { value: mod, enumerable: true }),
  mod
));
var require_cjs = __commonJS({
  "node_modules/inline-style-parser/cjs/index.js"(exports, module) {
    var COMMENT_REGEX = /\/\*[^*]*\*+([^/*][^*]*\*+)*\//g;
    var NEWLINE_REGEX = /\n/g;
    var WHITESPACE_REGEX = /^\s*/;
    var PROPERTY_REGEX = /^(\*?[-#/*\\\w]+(\[[0-9a-z_-]+\])?)\s*/;
    var COLON_REGEX = /^:\s*/;
    var VALUE_REGEX = /^((?:'(?:\\'|.)*?'|"(?:\\"|.)*?"|\([^)]*?\)|[^};])+)/;
    var SEMICOLON_REGEX = /^[;\s]*/;
    var TRIM_REGEX = /^\s+|\s+$/g;
    var NEWLINE = "\n";
    var FORWARD_SLASH = "/";
    var ASTERISK = "*";
    var EMPTY_STRING = "";
    var TYPE_COMMENT = "comment";
    var TYPE_DECLARATION = "declaration";
    function index2(style, options) {
      if (typeof style !== "string") {
        throw new TypeError("First argument must be a string");
      }
      if (!style) return [];
      options = options || {};
      var lineno = 1;
      var column = 1;
      function updatePosition(str) {
        var lines = str.match(NEWLINE_REGEX);
        if (lines) lineno += lines.length;
        var i = str.lastIndexOf(NEWLINE);
        column = ~i ? str.length - i : column + str.length;
      }
      function position3() {
        var start2 = { line: lineno, column };
        return function(node2) {
          node2.position = new Position(start2);
          whitespace2();
          return node2;
        };
      }
      function Position(start2) {
        this.start = start2;
        this.end = { line: lineno, column };
        this.source = options.source;
      }
      Position.prototype.content = style;
      function error(msg) {
        var err = new Error(
          options.source + ":" + lineno + ":" + column + ": " + msg
        );
        err.reason = msg;
        err.filename = options.source;
        err.line = lineno;
        err.column = column;
        err.source = style;
        if (options.silent) ;
        else {
          throw err;
        }
      }
      function match(re2) {
        var m = re2.exec(style);
        if (!m) return;
        var str = m[0];
        updatePosition(str);
        style = style.slice(str.length);
        return m;
      }
      function whitespace2() {
        match(WHITESPACE_REGEX);
      }
      function comments(rules) {
        var c;
        rules = rules || [];
        while (c = comment2()) {
          if (c !== false) {
            rules.push(c);
          }
        }
        return rules;
      }
      function comment2() {
        var pos = position3();
        if (FORWARD_SLASH != style.charAt(0) || ASTERISK != style.charAt(1)) return;
        var i = 2;
        while (EMPTY_STRING != style.charAt(i) && (ASTERISK != style.charAt(i) || FORWARD_SLASH != style.charAt(i + 1))) {
          ++i;
        }
        i += 2;
        if (EMPTY_STRING === style.charAt(i - 1)) {
          return error("End of comment missing");
        }
        var str = style.slice(2, i - 2);
        column += 2;
        updatePosition(str);
        style = style.slice(i);
        column += 2;
        return pos({
          type: TYPE_COMMENT,
          comment: str
        });
      }
      function declaration() {
        var pos = position3();
        var prop = match(PROPERTY_REGEX);
        if (!prop) return;
        comment2();
        if (!match(COLON_REGEX)) return error("property missing ':'");
        var val = match(VALUE_REGEX);
        var ret = pos({
          type: TYPE_DECLARATION,
          property: trim(prop[0].replace(COMMENT_REGEX, EMPTY_STRING)),
          value: val ? trim(val[0].replace(COMMENT_REGEX, EMPTY_STRING)) : EMPTY_STRING
        });
        match(SEMICOLON_REGEX);
        return ret;
      }
      function declarations() {
        var decls = [];
        comments(decls);
        var decl;
        while (decl = declaration()) {
          if (decl !== false) {
            decls.push(decl);
            comments(decls);
          }
        }
        return decls;
      }
      whitespace2();
      return declarations();
    }
    function trim(str) {
      return str ? str.replace(TRIM_REGEX, EMPTY_STRING) : EMPTY_STRING;
    }
    module.exports = index2;
  }
});
var require_cjs2 = __commonJS({
  "node_modules/style-to-object/cjs/index.js"(exports) {
    var __importDefault = exports && exports.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.default = StyleToObject;
    var inline_style_parser_1 = __importDefault(require_cjs());
    function StyleToObject(style, iterator) {
      let styleObject = null;
      if (!style || typeof style !== "string") {
        return styleObject;
      }
      const declarations = (0, inline_style_parser_1.default)(style);
      const hasIterator = typeof iterator === "function";
      declarations.forEach((declaration) => {
        if (declaration.type !== "declaration") {
          return;
        }
        const { property, value } = declaration;
        if (hasIterator) {
          iterator(property, value, declaration);
        } else if (value) {
          styleObject = styleObject || {};
          styleObject[property] = value;
        }
      });
      return styleObject;
    }
  }
});
var require_utilities = __commonJS({
  "node_modules/style-to-js/cjs/utilities.js"(exports) {
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.camelCase = void 0;
    var CUSTOM_PROPERTY_REGEX = /^--[a-zA-Z0-9_-]+$/;
    var HYPHEN_REGEX = /-([a-z])/g;
    var NO_HYPHEN_REGEX = /^[^-]+$/;
    var VENDOR_PREFIX_REGEX = /^-(webkit|moz|ms|o|khtml)-/;
    var MS_VENDOR_PREFIX_REGEX = /^-(ms)-/;
    var skipCamelCase = function(property) {
      return !property || NO_HYPHEN_REGEX.test(property) || CUSTOM_PROPERTY_REGEX.test(property);
    };
    var capitalize2 = function(match, character) {
      return character.toUpperCase();
    };
    var trimHyphen = function(match, prefix) {
      return "".concat(prefix, "-");
    };
    var camelCase = function(property, options) {
      if (options === void 0) {
        options = {};
      }
      if (skipCamelCase(property)) {
        return property;
      }
      property = property.toLowerCase();
      if (options.reactCompat) {
        property = property.replace(MS_VENDOR_PREFIX_REGEX, trimHyphen);
      } else {
        property = property.replace(VENDOR_PREFIX_REGEX, trimHyphen);
      }
      return property.replace(HYPHEN_REGEX, capitalize2);
    };
    exports.camelCase = camelCase;
  }
});
var require_cjs3 = __commonJS({
  "node_modules/style-to-js/cjs/index.js"(exports, module) {
    var __importDefault = exports && exports.__importDefault || function(mod) {
      return mod && mod.__esModule ? mod : { "default": mod };
    };
    var style_to_object_1 = __importDefault(require_cjs2());
    var utilities_1 = require_utilities();
    function StyleToJS(style, options) {
      var output = {};
      if (!style || typeof style !== "string") {
        return output;
      }
      (0, style_to_object_1.default)(style, function(property, value) {
        if (property && value) {
          output[(0, utilities_1.camelCase)(property, options)] = value;
        }
      });
      return output;
    }
    StyleToJS.default = StyleToJS;
    module.exports = StyleToJS;
  }
});
function simplifySlug(fp) {
  const res = stripSlashes(trimSuffix(fp, "index"), true);
  return res.length === 0 ? "/" : res;
}
function slugifyFilePath(fp, excludeExt) {
  fp = stripSlashes(fp);
  const ext = getFileExtension(fp);
  const withoutFileExt = ext ? fp.slice(0, -ext.length) : fp;
  const finalExt = [".md", ".html", void 0].includes(ext) ? "" : ext;
  let slug2 = _sluggify(withoutFileExt);
  if (endsWith(slug2, "_index")) {
    slug2 = slug2.replace(/_index$/, "index");
  }
  const segments = slug2.split("/");
  if (segments.length >= 2 && segments[segments.length - 1] === segments[segments.length - 2]) {
    segments[segments.length - 1] = "index";
    slug2 = segments.join("/");
  }
  return slug2 + (finalExt ?? "");
}
function joinSegments(...args) {
  if (args.length === 0) {
    return "";
  }
  let joined = args.filter((segment) => segment !== "" && segment !== "/").map((segment) => stripSlashes(segment)).join("/");
  const first = args[0];
  const last = args[args.length - 1];
  if (first?.startsWith("/")) {
    joined = "/" + joined;
  }
  if (last?.endsWith("/")) {
    joined = joined + "/";
  }
  return joined;
}
function endsWith(s, suffix) {
  return s === suffix || s.endsWith("/" + suffix);
}
function trimSuffix(s, suffix) {
  if (endsWith(s, suffix)) {
    s = s.slice(0, -suffix.length);
  }
  return s;
}
function stripSlashes(s, onlyStripPrefix) {
  if (s.startsWith("/")) {
    s = s.substring(1);
  }
  if (!onlyStripPrefix && s.endsWith("/")) {
    s = s.slice(0, -1);
  }
  return s;
}
function getFileExtension(s) {
  return s.match(/\.[A-Za-z0-9]+$/)?.[0];
}
function pathToRoot(slug2) {
  let rootPath = slug2.split("/").filter((x) => x !== "").slice(0, -1).map((_) => "..").join("/");
  if (rootPath.length === 0) {
    rootPath = ".";
  }
  return rootPath;
}
function resolveRelative(current, target) {
  const res = joinSegments(pathToRoot(current), simplifySlug(target));
  return res;
}
var SLUG_OPTIONS = /* @__PURE__ */ Symbol.for("@quartz-community/utils/slugOptions");
function getSlugOptions() {
  return globalThis[SLUG_OPTIONS] ?? {};
}
var LATIN_FOLDS = {
  \u0142: "l",
  \u0141: "L",
  \u00F8: "o",
  \u00D8: "O",
  \u0111: "d",
  \u0110: "D",
  \u00F0: "d",
  \u00D0: "D",
  \u0127: "h",
  \u0126: "H",
  \u0167: "t",
  \u0166: "T",
  \u0140: "l",
  \u013F: "L",
  \u0131: "i",
  \u019A: "l",
  \u0180: "b",
  \u0268: "i",
  \u0289: "u",
  \u00DF: "ss",
  "\u1E9E": "SS",
  \u00E6: "ae",
  \u00C6: "AE",
  \u0153: "oe",
  \u0152: "OE",
  \u00FE: "th",
  \u00DE: "Th"
};
var LATIN_FOLD_RE = new RegExp(`[${Object.keys(LATIN_FOLDS).join("")}]`, "gu");
var LATIN_WITH_MARKS_RE = /(\p{Script=Latin})\p{M}+/gu;
function stripDiacritics(s) {
  return s.normalize("NFD").replace(LATIN_WITH_MARKS_RE, "$1").replace(LATIN_FOLD_RE, (c) => LATIN_FOLDS[c] ?? c).normalize("NFC");
}
function slugifyPath(s) {
  const normalized = s.normalize("NFC");
  return (getSlugOptions().stripDiacritics ? stripDiacritics(normalized) : normalized).split("/").map(
    (segment) => segment.replace(/\s/g, "-").replace(/&/g, "-and-").replace(/%/g, "-percent").replace(/\?/g, "").replace(/#/g, "").replace(/[<>:"|*]/g, "").toLowerCase()
  ).join("/").replace(/\/$/, "");
}
function _sluggify(s) {
  return slugifyPath(s);
}
var Schema2 = class {
  /**
   * @param {SchemaType['property']} property
   *   Property.
   * @param {SchemaType['normal']} normal
   *   Normal.
   * @param {Space | undefined} [space]
   *   Space.
   * @returns
   *   Schema.
   */
  constructor(property, normal, space) {
    this.normal = normal;
    this.property = property;
    if (space) {
      this.space = space;
    }
  }
};
Schema2.prototype.normal = {};
Schema2.prototype.property = {};
Schema2.prototype.space = void 0;
function merge2(definitions, space) {
  const property = {};
  const normal = {};
  for (const definition of definitions) {
    Object.assign(property, definition.property);
    Object.assign(normal, definition.normal);
  }
  return new Schema2(property, normal, space);
}
function normalize2(value) {
  return value.toLowerCase();
}
var Info2 = class {
  /**
   * @param {string} property
   *   Property.
   * @param {string} attribute
   *   Attribute.
   * @returns
   *   Info.
   */
  constructor(property, attribute) {
    this.attribute = attribute;
    this.property = property;
  }
};
Info2.prototype.attribute = "";
Info2.prototype.booleanish = false;
Info2.prototype.boolean = false;
Info2.prototype.commaOrSpaceSeparated = false;
Info2.prototype.commaSeparated = false;
Info2.prototype.defined = false;
Info2.prototype.mustUseProperty = false;
Info2.prototype.number = false;
Info2.prototype.overloadedBoolean = false;
Info2.prototype.property = "";
Info2.prototype.spaceSeparated = false;
Info2.prototype.space = void 0;
var types_exports2 = {};
__export2(types_exports2, {
  boolean: () => boolean2,
  booleanish: () => booleanish2,
  commaOrSpaceSeparated: () => commaOrSpaceSeparated2,
  commaSeparated: () => commaSeparated2,
  number: () => number2,
  overloadedBoolean: () => overloadedBoolean2,
  spaceSeparated: () => spaceSeparated2
});
var powers2 = 0;
var boolean2 = increment2();
var booleanish2 = increment2();
var overloadedBoolean2 = increment2();
var number2 = increment2();
var spaceSeparated2 = increment2();
var commaSeparated2 = increment2();
var commaOrSpaceSeparated2 = increment2();
function increment2() {
  return 2 ** ++powers2;
}
var checks2 = (
  /** @type {ReadonlyArray<keyof typeof types>} */
  Object.keys(types_exports2)
);
var DefinedInfo2 = class extends Info2 {
  /**
   * @constructor
   * @param {string} property
   *   Property.
   * @param {string} attribute
   *   Attribute.
   * @param {number | null | undefined} [mask]
   *   Mask.
   * @param {Space | undefined} [space]
   *   Space.
   * @returns
   *   Info.
   */
  constructor(property, attribute, mask, space) {
    let index2 = -1;
    super(property, attribute);
    mark2(this, "space", space);
    if (typeof mask === "number") {
      while (++index2 < checks2.length) {
        const check = checks2[index2];
        mark2(this, checks2[index2], (mask & types_exports2[check]) === types_exports2[check]);
      }
    }
  }
};
DefinedInfo2.prototype.defined = true;
function mark2(values, key2, value) {
  if (value) {
    values[key2] = value;
  }
}
function create2(definition) {
  const properties = {};
  const normals = {};
  for (const [property, value] of Object.entries(definition.properties)) {
    const info = new DefinedInfo2(
      property,
      definition.transform(definition.attributes || {}, property),
      value,
      definition.space
    );
    if (definition.mustUseProperty && definition.mustUseProperty.includes(property)) {
      info.mustUseProperty = true;
    }
    properties[property] = info;
    normals[normalize2(property)] = property;
    normals[normalize2(info.attribute)] = property;
  }
  return new Schema2(properties, normals, definition.space);
}
var aria2 = create2({
  properties: {
    ariaActiveDescendant: null,
    ariaAtomic: booleanish2,
    ariaAutoComplete: null,
    ariaBusy: booleanish2,
    ariaChecked: booleanish2,
    ariaColCount: number2,
    ariaColIndex: number2,
    ariaColSpan: number2,
    ariaControls: spaceSeparated2,
    ariaCurrent: null,
    ariaDescribedBy: spaceSeparated2,
    ariaDetails: null,
    ariaDisabled: booleanish2,
    ariaDropEffect: spaceSeparated2,
    ariaErrorMessage: null,
    ariaExpanded: booleanish2,
    ariaFlowTo: spaceSeparated2,
    ariaGrabbed: booleanish2,
    ariaHasPopup: null,
    ariaHidden: booleanish2,
    ariaInvalid: null,
    ariaKeyShortcuts: null,
    ariaLabel: null,
    ariaLabelledBy: spaceSeparated2,
    ariaLevel: number2,
    ariaLive: null,
    ariaModal: booleanish2,
    ariaMultiLine: booleanish2,
    ariaMultiSelectable: booleanish2,
    ariaOrientation: null,
    ariaOwns: spaceSeparated2,
    ariaPlaceholder: null,
    ariaPosInSet: number2,
    ariaPressed: booleanish2,
    ariaReadOnly: booleanish2,
    ariaRelevant: null,
    ariaRequired: booleanish2,
    ariaRoleDescription: spaceSeparated2,
    ariaRowCount: number2,
    ariaRowIndex: number2,
    ariaRowSpan: number2,
    ariaSelected: booleanish2,
    ariaSetSize: number2,
    ariaSort: null,
    ariaValueMax: number2,
    ariaValueMin: number2,
    ariaValueNow: number2,
    ariaValueText: null,
    role: null
  },
  transform(_, property) {
    return property === "role" ? property : "aria-" + property.slice(4).toLowerCase();
  }
});
function caseSensitiveTransform2(attributes, attribute) {
  return attribute in attributes ? attributes[attribute] : attribute;
}
function caseInsensitiveTransform2(attributes, property) {
  return caseSensitiveTransform2(attributes, property.toLowerCase());
}
var html5 = create2({
  attributes: {
    acceptcharset: "accept-charset",
    classname: "class",
    htmlfor: "for",
    httpequiv: "http-equiv"
  },
  mustUseProperty: ["checked", "multiple", "muted", "selected"],
  properties: {
    // Standard Properties.
    abbr: null,
    accept: commaSeparated2,
    acceptCharset: spaceSeparated2,
    accessKey: spaceSeparated2,
    action: null,
    allow: null,
    allowFullScreen: boolean2,
    allowPaymentRequest: boolean2,
    allowUserMedia: boolean2,
    alpha: boolean2,
    alt: null,
    as: null,
    async: boolean2,
    autoCapitalize: null,
    autoComplete: spaceSeparated2,
    autoFocus: boolean2,
    autoPlay: boolean2,
    blocking: spaceSeparated2,
    capture: null,
    charSet: null,
    checked: boolean2,
    cite: null,
    className: spaceSeparated2,
    closedBy: null,
    colorSpace: null,
    cols: number2,
    colSpan: number2,
    command: null,
    commandFor: null,
    content: null,
    contentEditable: booleanish2,
    controls: boolean2,
    controlsList: spaceSeparated2,
    coords: number2 | commaSeparated2,
    crossOrigin: null,
    data: null,
    dateTime: null,
    decoding: null,
    default: boolean2,
    defer: boolean2,
    dir: null,
    dirName: null,
    disabled: boolean2,
    download: overloadedBoolean2,
    draggable: booleanish2,
    encType: null,
    enterKeyHint: null,
    fetchPriority: null,
    form: null,
    formAction: null,
    formEncType: null,
    formMethod: null,
    formNoValidate: boolean2,
    formTarget: null,
    headers: spaceSeparated2,
    height: number2,
    hidden: overloadedBoolean2,
    high: number2,
    href: null,
    hrefLang: null,
    htmlFor: spaceSeparated2,
    httpEquiv: spaceSeparated2,
    id: null,
    imageSizes: null,
    imageSrcSet: null,
    inert: boolean2,
    inputMode: null,
    integrity: null,
    is: null,
    isMap: boolean2,
    itemId: null,
    itemProp: spaceSeparated2,
    itemRef: spaceSeparated2,
    itemScope: boolean2,
    itemType: spaceSeparated2,
    kind: null,
    label: null,
    lang: null,
    language: null,
    list: null,
    loading: null,
    loop: boolean2,
    low: number2,
    manifest: null,
    max: null,
    maxLength: number2,
    media: null,
    method: null,
    min: null,
    minLength: number2,
    multiple: boolean2,
    muted: boolean2,
    name: null,
    nonce: null,
    noModule: boolean2,
    noValidate: boolean2,
    onAbort: null,
    onAfterPrint: null,
    onAuxClick: null,
    onBeforeMatch: null,
    onBeforePrint: null,
    onBeforeToggle: null,
    onBeforeUnload: null,
    onBlur: null,
    onCancel: null,
    onCanPlay: null,
    onCanPlayThrough: null,
    onChange: null,
    onClick: null,
    onClose: null,
    onContextLost: null,
    onContextMenu: null,
    onContextRestored: null,
    onCopy: null,
    onCueChange: null,
    onCut: null,
    onDblClick: null,
    onDrag: null,
    onDragEnd: null,
    onDragEnter: null,
    onDragExit: null,
    onDragLeave: null,
    onDragOver: null,
    onDragStart: null,
    onDrop: null,
    onDurationChange: null,
    onEmptied: null,
    onEnded: null,
    onError: null,
    onFocus: null,
    onFormData: null,
    onHashChange: null,
    onInput: null,
    onInvalid: null,
    onKeyDown: null,
    onKeyPress: null,
    onKeyUp: null,
    onLanguageChange: null,
    onLoad: null,
    onLoadedData: null,
    onLoadedMetadata: null,
    onLoadEnd: null,
    onLoadStart: null,
    onMessage: null,
    onMessageError: null,
    onMouseDown: null,
    onMouseEnter: null,
    onMouseLeave: null,
    onMouseMove: null,
    onMouseOut: null,
    onMouseOver: null,
    onMouseUp: null,
    onOffline: null,
    onOnline: null,
    onPageHide: null,
    onPageShow: null,
    onPaste: null,
    onPause: null,
    onPlay: null,
    onPlaying: null,
    onPopState: null,
    onProgress: null,
    onRateChange: null,
    onRejectionHandled: null,
    onReset: null,
    onResize: null,
    onScroll: null,
    onScrollEnd: null,
    onSecurityPolicyViolation: null,
    onSeeked: null,
    onSeeking: null,
    onSelect: null,
    onSlotChange: null,
    onStalled: null,
    onStorage: null,
    onSubmit: null,
    onSuspend: null,
    onTimeUpdate: null,
    onToggle: null,
    onUnhandledRejection: null,
    onUnload: null,
    onVolumeChange: null,
    onWaiting: null,
    onWheel: null,
    open: boolean2,
    optimum: number2,
    pattern: null,
    ping: spaceSeparated2,
    placeholder: null,
    playsInline: boolean2,
    popover: null,
    popoverTarget: null,
    popoverTargetAction: null,
    poster: null,
    preload: null,
    readOnly: boolean2,
    referrerPolicy: null,
    rel: spaceSeparated2,
    required: boolean2,
    reversed: boolean2,
    rows: number2,
    rowSpan: number2,
    sandbox: spaceSeparated2,
    scope: null,
    scoped: boolean2,
    seamless: boolean2,
    selected: boolean2,
    shadowRootClonable: boolean2,
    shadowRootCustomElementRegistry: boolean2,
    shadowRootDelegatesFocus: boolean2,
    shadowRootMode: null,
    shadowRootSerializable: boolean2,
    shape: null,
    size: number2,
    sizes: null,
    slot: null,
    span: number2,
    spellCheck: booleanish2,
    src: null,
    srcDoc: null,
    srcLang: null,
    srcSet: null,
    start: number2,
    step: null,
    style: null,
    tabIndex: number2,
    target: null,
    title: null,
    translate: null,
    type: null,
    typeMustMatch: boolean2,
    useMap: null,
    value: booleanish2,
    width: number2,
    wrap: null,
    writingSuggestions: null,
    // Legacy.
    // See: https://html.spec.whatwg.org/#other-elements,-attributes-and-apis
    align: null,
    // Several. Use CSS `text-align` instead,
    aLink: null,
    // `<body>`. Use CSS `a:active {color}` instead
    archive: spaceSeparated2,
    // `<object>`. List of URIs to archives
    axis: null,
    // `<td>` and `<th>`. Use `scope` on `<th>`
    background: null,
    // `<body>`. Use CSS `background-image` instead
    bgColor: null,
    // `<body>` and table elements. Use CSS `background-color` instead
    border: number2,
    // `<table>`. Use CSS `border-width` instead,
    borderColor: null,
    // `<table>`. Use CSS `border-color` instead,
    bottomMargin: number2,
    // `<body>`
    cellPadding: null,
    // `<table>`
    cellSpacing: null,
    // `<table>`
    char: null,
    // Several table elements. When `align=char`, sets the character to align on
    charOff: null,
    // Several table elements. When `char`, offsets the alignment
    classId: null,
    // `<object>`
    clear: null,
    // `<br>`. Use CSS `clear` instead
    code: null,
    // `<object>`
    codeBase: null,
    // `<object>`
    codeType: null,
    // `<object>`
    color: null,
    // `<font>` and `<hr>`. Use CSS instead
    compact: boolean2,
    // Lists. Use CSS to reduce space between items instead
    declare: boolean2,
    // `<object>`
    event: null,
    // `<script>`
    face: null,
    // `<font>`. Use CSS instead
    frame: null,
    // `<table>`
    frameBorder: null,
    // `<iframe>`. Use CSS `border` instead
    hSpace: number2,
    // `<img>` and `<object>`
    leftMargin: number2,
    // `<body>`
    link: null,
    // `<body>`. Use CSS `a:link {color: *}` instead
    longDesc: null,
    // `<frame>`, `<iframe>`, and `<img>`. Use an `<a>`
    lowSrc: null,
    // `<img>`. Use a `<picture>`
    marginHeight: number2,
    // `<body>`
    marginWidth: number2,
    // `<body>`
    noResize: boolean2,
    // `<frame>`
    noHref: boolean2,
    // `<area>`. Use no href instead of an explicit `nohref`
    noShade: boolean2,
    // `<hr>`. Use background-color and height instead of borders
    noWrap: boolean2,
    // `<td>` and `<th>`
    object: null,
    // `<applet>`
    profile: null,
    // `<head>`
    prompt: null,
    // `<isindex>`
    rev: null,
    // `<link>`
    rightMargin: number2,
    // `<body>`
    rules: null,
    // `<table>`
    scheme: null,
    // `<meta>`
    scrolling: booleanish2,
    // `<frame>`. Use overflow in the child context
    standby: null,
    // `<object>`
    summary: null,
    // `<table>`
    text: null,
    // `<body>`. Use CSS `color` instead
    topMargin: number2,
    // `<body>`
    valueType: null,
    // `<param>`
    version: null,
    // `<html>`. Use a doctype.
    vAlign: null,
    // Several. Use CSS `vertical-align` instead
    vLink: null,
    // `<body>`. Use CSS `a:visited {color}` instead
    vSpace: number2,
    // `<img>` and `<object>`
    // Non-standard Properties.
    allowTransparency: null,
    autoCorrect: null,
    autoSave: null,
    credentialless: boolean2,
    disablePictureInPicture: boolean2,
    disableRemotePlayback: boolean2,
    exportParts: commaSeparated2,
    part: spaceSeparated2,
    prefix: null,
    property: null,
    results: number2,
    security: null,
    unselectable: null
  },
  space: "html",
  transform: caseInsensitiveTransform2
});
var svg3 = create2({
  attributes: {
    accentHeight: "accent-height",
    alignmentBaseline: "alignment-baseline",
    arabicForm: "arabic-form",
    baselineShift: "baseline-shift",
    capHeight: "cap-height",
    className: "class",
    clipPath: "clip-path",
    clipRule: "clip-rule",
    colorInterpolation: "color-interpolation",
    colorInterpolationFilters: "color-interpolation-filters",
    colorProfile: "color-profile",
    colorRendering: "color-rendering",
    crossOrigin: "crossorigin",
    dataType: "datatype",
    dominantBaseline: "dominant-baseline",
    enableBackground: "enable-background",
    fillOpacity: "fill-opacity",
    fillRule: "fill-rule",
    floodColor: "flood-color",
    floodOpacity: "flood-opacity",
    fontFamily: "font-family",
    fontSize: "font-size",
    fontSizeAdjust: "font-size-adjust",
    fontStretch: "font-stretch",
    fontStyle: "font-style",
    fontVariant: "font-variant",
    fontWeight: "font-weight",
    glyphName: "glyph-name",
    glyphOrientationHorizontal: "glyph-orientation-horizontal",
    glyphOrientationVertical: "glyph-orientation-vertical",
    hrefLang: "hreflang",
    horizAdvX: "horiz-adv-x",
    horizOriginX: "horiz-origin-x",
    horizOriginY: "horiz-origin-y",
    imageRendering: "image-rendering",
    letterSpacing: "letter-spacing",
    lightingColor: "lighting-color",
    markerEnd: "marker-end",
    markerMid: "marker-mid",
    markerStart: "marker-start",
    maskType: "mask-type",
    navDown: "nav-down",
    navDownLeft: "nav-down-left",
    navDownRight: "nav-down-right",
    navLeft: "nav-left",
    navNext: "nav-next",
    navPrev: "nav-prev",
    navRight: "nav-right",
    navUp: "nav-up",
    navUpLeft: "nav-up-left",
    navUpRight: "nav-up-right",
    onAbort: "onabort",
    onActivate: "onactivate",
    onAfterPrint: "onafterprint",
    onBeforePrint: "onbeforeprint",
    onBegin: "onbegin",
    onCancel: "oncancel",
    onCanPlay: "oncanplay",
    onCanPlayThrough: "oncanplaythrough",
    onChange: "onchange",
    onClick: "onclick",
    onClose: "onclose",
    onCopy: "oncopy",
    onCueChange: "oncuechange",
    onCut: "oncut",
    onDblClick: "ondblclick",
    onDrag: "ondrag",
    onDragEnd: "ondragend",
    onDragEnter: "ondragenter",
    onDragExit: "ondragexit",
    onDragLeave: "ondragleave",
    onDragOver: "ondragover",
    onDragStart: "ondragstart",
    onDrop: "ondrop",
    onDurationChange: "ondurationchange",
    onEmptied: "onemptied",
    onEnd: "onend",
    onEnded: "onended",
    onError: "onerror",
    onFocus: "onfocus",
    onFocusIn: "onfocusin",
    onFocusOut: "onfocusout",
    onHashChange: "onhashchange",
    onInput: "oninput",
    onInvalid: "oninvalid",
    onKeyDown: "onkeydown",
    onKeyPress: "onkeypress",
    onKeyUp: "onkeyup",
    onLoad: "onload",
    onLoadedData: "onloadeddata",
    onLoadedMetadata: "onloadedmetadata",
    onLoadStart: "onloadstart",
    onMessage: "onmessage",
    onMouseDown: "onmousedown",
    onMouseEnter: "onmouseenter",
    onMouseLeave: "onmouseleave",
    onMouseMove: "onmousemove",
    onMouseOut: "onmouseout",
    onMouseOver: "onmouseover",
    onMouseUp: "onmouseup",
    onMouseWheel: "onmousewheel",
    onOffline: "onoffline",
    onOnline: "ononline",
    onPageHide: "onpagehide",
    onPageShow: "onpageshow",
    onPaste: "onpaste",
    onPause: "onpause",
    onPlay: "onplay",
    onPlaying: "onplaying",
    onPopState: "onpopstate",
    onProgress: "onprogress",
    onRateChange: "onratechange",
    onRepeat: "onrepeat",
    onReset: "onreset",
    onResize: "onresize",
    onScroll: "onscroll",
    onSeeked: "onseeked",
    onSeeking: "onseeking",
    onSelect: "onselect",
    onShow: "onshow",
    onStalled: "onstalled",
    onStorage: "onstorage",
    onSubmit: "onsubmit",
    onSuspend: "onsuspend",
    onTimeUpdate: "ontimeupdate",
    onToggle: "ontoggle",
    onUnload: "onunload",
    onVolumeChange: "onvolumechange",
    onWaiting: "onwaiting",
    onZoom: "onzoom",
    overlinePosition: "overline-position",
    overlineThickness: "overline-thickness",
    paintOrder: "paint-order",
    panose1: "panose-1",
    pointerEvents: "pointer-events",
    referrerPolicy: "referrerpolicy",
    renderingIntent: "rendering-intent",
    shapeRendering: "shape-rendering",
    stopColor: "stop-color",
    stopOpacity: "stop-opacity",
    strikethroughPosition: "strikethrough-position",
    strikethroughThickness: "strikethrough-thickness",
    strokeDashArray: "stroke-dasharray",
    strokeDashOffset: "stroke-dashoffset",
    strokeLineCap: "stroke-linecap",
    strokeLineJoin: "stroke-linejoin",
    strokeMiterLimit: "stroke-miterlimit",
    strokeOpacity: "stroke-opacity",
    strokeWidth: "stroke-width",
    tabIndex: "tabindex",
    textAnchor: "text-anchor",
    textDecoration: "text-decoration",
    textRendering: "text-rendering",
    transformOrigin: "transform-origin",
    typeOf: "typeof",
    underlinePosition: "underline-position",
    underlineThickness: "underline-thickness",
    unicodeBidi: "unicode-bidi",
    unicodeRange: "unicode-range",
    unitsPerEm: "units-per-em",
    vAlphabetic: "v-alphabetic",
    vHanging: "v-hanging",
    vIdeographic: "v-ideographic",
    vMathematical: "v-mathematical",
    vectorEffect: "vector-effect",
    vertAdvY: "vert-adv-y",
    vertOriginX: "vert-origin-x",
    vertOriginY: "vert-origin-y",
    wordSpacing: "word-spacing",
    writingMode: "writing-mode",
    xHeight: "x-height",
    // These were camelcased in Tiny. Now lowercased in SVG 2
    playbackOrder: "playbackorder",
    timelineBegin: "timelinebegin"
  },
  properties: {
    about: commaOrSpaceSeparated2,
    accentHeight: number2,
    accumulate: null,
    additive: null,
    alignmentBaseline: null,
    alphabetic: number2,
    amplitude: number2,
    arabicForm: null,
    ascent: number2,
    attributeName: null,
    attributeType: null,
    azimuth: number2,
    bandwidth: null,
    baselineShift: null,
    baseFrequency: null,
    baseProfile: null,
    bbox: null,
    begin: null,
    bias: number2,
    by: null,
    calcMode: null,
    capHeight: number2,
    className: spaceSeparated2,
    clip: null,
    clipPath: null,
    clipPathUnits: null,
    clipRule: null,
    color: null,
    colorInterpolation: null,
    colorInterpolationFilters: null,
    colorProfile: null,
    colorRendering: null,
    content: null,
    contentScriptType: null,
    contentStyleType: null,
    crossOrigin: null,
    cursor: null,
    cx: null,
    cy: null,
    d: null,
    dataType: null,
    defaultAction: null,
    descent: number2,
    diffuseConstant: number2,
    direction: null,
    display: null,
    dur: null,
    divisor: number2,
    dominantBaseline: null,
    download: boolean2,
    dx: null,
    dy: null,
    edgeMode: null,
    editable: null,
    elevation: number2,
    enableBackground: null,
    end: null,
    event: null,
    exponent: number2,
    externalResourcesRequired: null,
    fill: null,
    fillOpacity: number2,
    fillRule: null,
    filter: null,
    filterRes: null,
    filterUnits: null,
    floodColor: null,
    floodOpacity: null,
    focusable: null,
    focusHighlight: null,
    fontFamily: null,
    fontSize: null,
    fontSizeAdjust: null,
    fontStretch: null,
    fontStyle: null,
    fontVariant: null,
    fontWeight: null,
    format: null,
    fr: null,
    from: null,
    fx: null,
    fy: null,
    g1: commaSeparated2,
    g2: commaSeparated2,
    glyphName: commaSeparated2,
    glyphOrientationHorizontal: null,
    glyphOrientationVertical: null,
    glyphRef: null,
    gradientTransform: null,
    gradientUnits: null,
    handler: null,
    hanging: number2,
    hatchContentUnits: null,
    hatchUnits: null,
    height: null,
    href: null,
    hrefLang: null,
    horizAdvX: number2,
    horizOriginX: number2,
    horizOriginY: number2,
    id: null,
    ideographic: number2,
    imageRendering: null,
    initialVisibility: null,
    in: null,
    in2: null,
    intercept: number2,
    k: number2,
    k1: number2,
    k2: number2,
    k3: number2,
    k4: number2,
    kernelMatrix: commaOrSpaceSeparated2,
    kernelUnitLength: null,
    keyPoints: null,
    // SEMI_COLON_SEPARATED
    keySplines: null,
    // SEMI_COLON_SEPARATED
    keyTimes: null,
    // SEMI_COLON_SEPARATED
    kerning: null,
    lang: null,
    lengthAdjust: null,
    letterSpacing: null,
    lightingColor: null,
    limitingConeAngle: number2,
    local: null,
    markerEnd: null,
    markerMid: null,
    markerStart: null,
    markerHeight: null,
    markerUnits: null,
    markerWidth: null,
    mask: null,
    maskContentUnits: null,
    maskType: null,
    maskUnits: null,
    mathematical: null,
    max: null,
    media: null,
    mediaCharacterEncoding: null,
    mediaContentEncodings: null,
    mediaSize: number2,
    mediaTime: null,
    method: null,
    min: null,
    mode: null,
    name: null,
    navDown: null,
    navDownLeft: null,
    navDownRight: null,
    navLeft: null,
    navNext: null,
    navPrev: null,
    navRight: null,
    navUp: null,
    navUpLeft: null,
    navUpRight: null,
    numOctaves: null,
    observer: null,
    offset: null,
    onAbort: null,
    onActivate: null,
    onAfterPrint: null,
    onBeforePrint: null,
    onBegin: null,
    onCancel: null,
    onCanPlay: null,
    onCanPlayThrough: null,
    onChange: null,
    onClick: null,
    onClose: null,
    onCopy: null,
    onCueChange: null,
    onCut: null,
    onDblClick: null,
    onDrag: null,
    onDragEnd: null,
    onDragEnter: null,
    onDragExit: null,
    onDragLeave: null,
    onDragOver: null,
    onDragStart: null,
    onDrop: null,
    onDurationChange: null,
    onEmptied: null,
    onEnd: null,
    onEnded: null,
    onError: null,
    onFocus: null,
    onFocusIn: null,
    onFocusOut: null,
    onHashChange: null,
    onInput: null,
    onInvalid: null,
    onKeyDown: null,
    onKeyPress: null,
    onKeyUp: null,
    onLoad: null,
    onLoadedData: null,
    onLoadedMetadata: null,
    onLoadStart: null,
    onMessage: null,
    onMouseDown: null,
    onMouseEnter: null,
    onMouseLeave: null,
    onMouseMove: null,
    onMouseOut: null,
    onMouseOver: null,
    onMouseUp: null,
    onMouseWheel: null,
    onOffline: null,
    onOnline: null,
    onPageHide: null,
    onPageShow: null,
    onPaste: null,
    onPause: null,
    onPlay: null,
    onPlaying: null,
    onPopState: null,
    onProgress: null,
    onRateChange: null,
    onRepeat: null,
    onReset: null,
    onResize: null,
    onScroll: null,
    onSeeked: null,
    onSeeking: null,
    onSelect: null,
    onShow: null,
    onStalled: null,
    onStorage: null,
    onSubmit: null,
    onSuspend: null,
    onTimeUpdate: null,
    onToggle: null,
    onUnload: null,
    onVolumeChange: null,
    onWaiting: null,
    onZoom: null,
    opacity: null,
    operator: null,
    order: null,
    orient: null,
    orientation: null,
    origin: null,
    overflow: null,
    overlay: null,
    overlinePosition: number2,
    overlineThickness: number2,
    paintOrder: null,
    panose1: null,
    path: null,
    pathLength: number2,
    patternContentUnits: null,
    patternTransform: null,
    patternUnits: null,
    phase: null,
    ping: spaceSeparated2,
    pitch: null,
    playbackOrder: null,
    pointerEvents: null,
    points: null,
    pointsAtX: number2,
    pointsAtY: number2,
    pointsAtZ: number2,
    preserveAlpha: null,
    preserveAspectRatio: null,
    primitiveUnits: null,
    propagate: null,
    property: commaOrSpaceSeparated2,
    r: null,
    radius: null,
    referrerPolicy: null,
    refX: null,
    refY: null,
    rel: commaOrSpaceSeparated2,
    rev: commaOrSpaceSeparated2,
    renderingIntent: null,
    repeatCount: null,
    repeatDur: null,
    requiredExtensions: commaOrSpaceSeparated2,
    requiredFeatures: commaOrSpaceSeparated2,
    requiredFonts: commaOrSpaceSeparated2,
    requiredFormats: commaOrSpaceSeparated2,
    resource: null,
    restart: null,
    result: null,
    rotate: null,
    rx: null,
    ry: null,
    scale: null,
    seed: null,
    shapeRendering: null,
    side: null,
    slope: null,
    snapshotTime: null,
    specularConstant: number2,
    specularExponent: number2,
    spreadMethod: null,
    spacing: null,
    startOffset: null,
    stdDeviation: null,
    stemh: null,
    stemv: null,
    stitchTiles: null,
    stopColor: null,
    stopOpacity: null,
    strikethroughPosition: number2,
    strikethroughThickness: number2,
    string: null,
    stroke: null,
    strokeDashArray: commaOrSpaceSeparated2,
    strokeDashOffset: null,
    strokeLineCap: null,
    strokeLineJoin: null,
    strokeMiterLimit: number2,
    strokeOpacity: number2,
    strokeWidth: null,
    style: null,
    surfaceScale: number2,
    syncBehavior: null,
    syncBehaviorDefault: null,
    syncMaster: null,
    syncTolerance: null,
    syncToleranceDefault: null,
    systemLanguage: commaOrSpaceSeparated2,
    tabIndex: number2,
    tableValues: null,
    target: null,
    targetX: number2,
    targetY: number2,
    textAnchor: null,
    textDecoration: null,
    textRendering: null,
    textLength: null,
    timelineBegin: null,
    title: null,
    transformBehavior: null,
    type: null,
    typeOf: commaOrSpaceSeparated2,
    to: null,
    transform: null,
    transformOrigin: null,
    u1: null,
    u2: null,
    underlinePosition: number2,
    underlineThickness: number2,
    unicode: null,
    unicodeBidi: null,
    unicodeRange: null,
    unitsPerEm: number2,
    values: null,
    vAlphabetic: number2,
    vMathematical: number2,
    vectorEffect: null,
    vHanging: number2,
    vIdeographic: number2,
    version: null,
    vertAdvY: number2,
    vertOriginX: number2,
    vertOriginY: number2,
    viewBox: null,
    viewTarget: null,
    visibility: null,
    width: null,
    widths: null,
    wordSpacing: null,
    writingMode: null,
    x: null,
    x1: null,
    x2: null,
    xChannelSelector: null,
    xHeight: number2,
    y: null,
    y1: null,
    y2: null,
    yChannelSelector: null,
    z: null,
    zoomAndPan: null
  },
  space: "svg",
  transform: caseSensitiveTransform2
});
var xlink2 = create2({
  properties: {
    xLinkActuate: null,
    xLinkArcRole: null,
    xLinkHref: null,
    xLinkRole: null,
    xLinkShow: null,
    xLinkTitle: null,
    xLinkType: null
  },
  space: "xlink",
  transform(_, property) {
    return "xlink:" + property.slice(5).toLowerCase();
  }
});
var xmlns2 = create2({
  attributes: { xmlnsxlink: "xmlns:xlink" },
  properties: { xmlnsXLink: null, xmlns: null },
  space: "xmlns",
  transform: caseInsensitiveTransform2
});
var xml2 = create2({
  properties: { xmlBase: null, xmlLang: null, xmlSpace: null },
  space: "xml",
  transform(_, property) {
    return "xml:" + property.slice(3).toLowerCase();
  }
});
merge2([aria2, html5, xlink2, xmlns2, xml2], "html");
merge2([aria2, svg3, xlink2, xmlns2, xml2], "svg");
__toESM(require_cjs3());
function stringifyPosition(value) {
  if (!value || typeof value !== "object") {
    return "";
  }
  if ("position" in value || "type" in value) {
    return position2(value.position);
  }
  if ("start" in value || "end" in value) {
    return position2(value);
  }
  if ("line" in value || "column" in value) {
    return point2(value);
  }
  return "";
}
function point2(point3) {
  return index(point3 && point3.line) + ":" + index(point3 && point3.column);
}
function position2(pos) {
  return point2(pos && pos.start) + "-" + point2(pos && pos.end);
}
function index(value) {
  return value && typeof value === "number" ? value : 1;
}
var VFileMessage = class extends Error {
  /**
   * Create a message for `reason`.
   *
   * > 🪦 **Note**: also has obsolete signatures.
   *
   * @overload
   * @param {string} reason
   * @param {Options | null | undefined} [options]
   * @returns
   *
   * @overload
   * @param {string} reason
   * @param {Node | NodeLike | null | undefined} parent
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @overload
   * @param {string} reason
   * @param {Point | Position | null | undefined} place
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @overload
   * @param {string} reason
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @overload
   * @param {Error | VFileMessage} cause
   * @param {Node | NodeLike | null | undefined} parent
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @overload
   * @param {Error | VFileMessage} cause
   * @param {Point | Position | null | undefined} place
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @overload
   * @param {Error | VFileMessage} cause
   * @param {string | null | undefined} [origin]
   * @returns
   *
   * @param {Error | VFileMessage | string} causeOrReason
   *   Reason for message, should use markdown.
   * @param {Node | NodeLike | Options | Point | Position | string | null | undefined} [optionsOrParentOrPlace]
   *   Configuration (optional).
   * @param {string | null | undefined} [origin]
   *   Place in code where the message originates (example:
   *   `'my-package:my-rule'` or `'my-rule'`).
   * @returns
   *   Instance of `VFileMessage`.
   */
  // eslint-disable-next-line complexity
  constructor(causeOrReason, optionsOrParentOrPlace, origin) {
    super();
    if (typeof optionsOrParentOrPlace === "string") {
      origin = optionsOrParentOrPlace;
      optionsOrParentOrPlace = void 0;
    }
    let reason = "";
    let options = {};
    let legacyCause = false;
    if (optionsOrParentOrPlace) {
      if ("line" in optionsOrParentOrPlace && "column" in optionsOrParentOrPlace) {
        options = { place: optionsOrParentOrPlace };
      } else if ("start" in optionsOrParentOrPlace && "end" in optionsOrParentOrPlace) {
        options = { place: optionsOrParentOrPlace };
      } else if ("type" in optionsOrParentOrPlace) {
        options = {
          ancestors: [optionsOrParentOrPlace],
          place: optionsOrParentOrPlace.position
        };
      } else {
        options = { ...optionsOrParentOrPlace };
      }
    }
    if (typeof causeOrReason === "string") {
      reason = causeOrReason;
    } else if (!options.cause && causeOrReason) {
      legacyCause = true;
      reason = causeOrReason.message;
      options.cause = causeOrReason;
    }
    if (!options.ruleId && !options.source && typeof origin === "string") {
      const index2 = origin.indexOf(":");
      if (index2 === -1) {
        options.ruleId = origin;
      } else {
        options.source = origin.slice(0, index2);
        options.ruleId = origin.slice(index2 + 1);
      }
    }
    if (!options.place && options.ancestors && options.ancestors) {
      const parent = options.ancestors[options.ancestors.length - 1];
      if (parent) {
        options.place = parent.position;
      }
    }
    const start2 = options.place && "start" in options.place ? options.place.start : options.place;
    this.ancestors = options.ancestors || void 0;
    this.cause = options.cause || void 0;
    this.column = start2 ? start2.column : void 0;
    this.fatal = void 0;
    this.file = "";
    this.message = reason;
    this.line = start2 ? start2.line : void 0;
    this.name = stringifyPosition(options.place) || "1:1";
    this.place = options.place || void 0;
    this.reason = this.message;
    this.ruleId = options.ruleId || void 0;
    this.source = options.source || void 0;
    this.stack = legacyCause && options.cause && typeof options.cause.stack === "string" ? options.cause.stack : "";
    this.actual = void 0;
    this.expected = void 0;
    this.note = void 0;
    this.url = void 0;
  }
};
VFileMessage.prototype.file = "";
VFileMessage.prototype.name = "";
VFileMessage.prototype.reason = "";
VFileMessage.prototype.message = "";
VFileMessage.prototype.stack = "";
VFileMessage.prototype.column = void 0;
VFileMessage.prototype.line = void 0;
VFileMessage.prototype.ancestors = void 0;
VFileMessage.prototype.cause = void 0;
VFileMessage.prototype.fatal = void 0;
VFileMessage.prototype.place = void 0;
VFileMessage.prototype.ruleId = void 0;
VFileMessage.prototype.source = void 0;

// src/phonstats/analyze.ts
var PHONSTATS_PALETTE = [
  "#4f8ff7",
  "#e06c55",
  "#34b38a",
  "#d99b26",
  "#9b72f2",
  "#df6297",
  "#2fa6c4",
  "#7eb842",
  "#6675e8",
  "#e6833c",
  "#c461cf",
  "#5aa173"
];
var UNGROUPED_COLOR = "var(--langscape-ps-bar-neutral, #7c8ea6)";
var UNGROUPED_KEY = "__other__";
function getGroupPaletteColor(index2) {
  if (index2 >= 0 && index2 < PHONSTATS_PALETTE.length) {
    return PHONSTATS_PALETTE[index2];
  }
  const hue = Math.round(Math.abs(index2) * 137.508 % 360);
  return `hsl(${hue}, 62%, 54%)`;
}
var cachedSegmenter;
function getGraphemeSegmenter() {
  if (cachedSegmenter !== void 0) return cachedSegmenter;
  const intlAny = Intl;
  cachedSegmenter = typeof intlAny?.Segmenter === "function" ? new intlAny.Segmenter(void 0, { granularity: "grapheme" }) : null;
  return cachedSegmenter;
}
function splitGraphemes(text2) {
  const seg = getGraphemeSegmenter();
  if (seg) {
    return [...seg.segment(text2)].map((entry) => entry.segment);
  }
  const out = [];
  for (const ch of text2) {
    if (out.length > 0 && /\p{M}/u.test(ch)) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}
function nextGraphemeLength(text2, offset) {
  const slice = text2.slice(offset);
  const seg = getGraphemeSegmenter();
  if (seg) {
    for (const entry of seg.segment(slice)) {
      return entry.segment.length;
    }
  }
  const first = slice.codePointAt(0);
  let len = first !== void 0 && first > 65535 ? 2 : 1;
  while (offset + len < text2.length) {
    const cp = text2.codePointAt(offset + len);
    const chLen = cp !== void 0 && cp > 65535 ? 2 : 1;
    const ch = text2.slice(offset + len, offset + len + chLen);
    if (!/\p{M}/u.test(ch)) break;
    len += chLen;
  }
  return len;
}
function startsWithCombiningMark(text2, offset) {
  if (offset >= text2.length) return false;
  const cp = text2.codePointAt(offset);
  if (cp === void 0) return false;
  return /\p{M}/u.test(String.fromCodePoint(cp));
}
function analyzeWords(words, options) {
  const caseSensitive = options.caseSensitive !== false;
  const lexurgy = options.inventoryMode === "lexurgy" ? options.lexurgy ?? null : null;
  const diacritics = lexurgy?.diacritics ?? [];
  const hasCombiningDiacritic = diacritics.some((d) => /\p{M}/u.test(d.symbol));
  const matchForm = hasCombiningDiacritic ? "NFD" : "NFC";
  const normalize3 = (s) => {
    const nfc = s.normalize("NFC");
    return caseSensitive ? nfc : nfc.toLocaleLowerCase();
  };
  const normalizeMatch = (s) => {
    const norm = s.normalize(matchForm);
    return caseSensitive ? norm : norm.toLocaleLowerCase();
  };
  const useAuto = options.inventoryMode === "custom" && options.phonemes.length === 0;
  const effectiveMode = useAuto ? "auto" : options.inventoryMode;
  const canonicalByKey = /* @__PURE__ */ new Map();
  const inventoryKeys = [];
  const matchEntries = [];
  for (const raw3 of options.phonemes) {
    const nfc = raw3.normalize("NFC").trim();
    if (!nfc) continue;
    const key2 = normalize3(nfc);
    if (!canonicalByKey.has(key2)) {
      canonicalByKey.set(key2, nfc);
      inventoryKeys.push(key2);
      matchEntries.push({
        matchKey: normalizeMatch(nfc),
        display: nfc,
        displayKey: key2
      });
    }
  }
  matchEntries.sort(
    (a, b) => b.matchKey.length - a.matchKey.length || a.matchKey.localeCompare(b.matchKey)
  );
  const beforeDiacritics = [];
  const afterDiacritics = [];
  const syllableDiacritics = [];
  for (const d of diacritics) {
    const display = d.symbol.normalize("NFC");
    const key2 = normalizeMatch(display);
    if (!key2) continue;
    if (d.isSyllable) {
      syllableDiacritics.push(key2);
    } else if (d.position === "before") {
      beforeDiacritics.push({ key: key2, display, features: d.features });
    } else {
      afterDiacritics.push({ key: key2, display, features: d.features });
    }
  }
  beforeDiacritics.sort((a, b) => b.key.length - a.key.length);
  afterDiacritics.sort((a, b) => b.key.length - a.key.length);
  syllableDiacritics.sort((a, b) => b.length - a.length);
  const inventoryHasDot = matchEntries.some((e) => e.matchKey.includes(".")) || beforeDiacritics.some((d) => d.key.includes(".")) || afterDiacritics.some((d) => d.key.includes("."));
  const inventoryHasHyphen = matchEntries.some((e) => e.matchKey.includes("-")) || beforeDiacritics.some((d) => d.key.includes("-")) || afterDiacritics.some((d) => d.key.includes("-"));
  const symbolFeaturesByKey = /* @__PURE__ */ new Map();
  if (lexurgy) {
    for (const [sym, feats] of lexurgy.symbolFeatures) {
      symbolFeaturesByKey.set(normalize3(sym), feats);
    }
  }
  const tokenFeatures = /* @__PURE__ */ new Map();
  const tokenBaseKey = /* @__PURE__ */ new Map();
  const tryMatchEntry = (norm, startPos, leadDisplay, leadFeatures) => {
    for (const entry of matchEntries) {
      if (!norm.startsWith(entry.matchKey, startPos)) continue;
      let endPos = startPos + entry.matchKey.length;
      let display = leadDisplay + entry.display;
      const trailingFeatures = {};
      if (afterDiacritics.length > 0 || syllableDiacritics.length > 0) {
        let attached = true;
        while (attached && endPos < norm.length) {
          attached = false;
          for (const d of afterDiacritics) {
            if (norm.startsWith(d.key, endPos)) {
              display += d.display;
              endPos += d.key.length;
              if (Object.keys(d.features).length > 0) {
                Object.assign(trailingFeatures, d.features);
              }
              attached = true;
              break;
            }
          }
          if (attached) continue;
          for (const syl of syllableDiacritics) {
            if (norm.startsWith(syl, endPos)) {
              endPos += syl.length;
              attached = true;
              break;
            }
          }
        }
      }
      if (startsWithCombiningMark(norm, endPos) && !matchEntries.some((candidate) => norm.startsWith(candidate.matchKey, endPos))) {
        continue;
      }
      const finalDisplay = display.normalize("NFC");
      if (!tokenBaseKey.has(finalDisplay)) {
        tokenBaseKey.set(finalDisplay, entry.displayKey);
      }
      if (lexurgy && !tokenFeatures.has(finalDisplay)) {
        const directFeats = symbolFeaturesByKey.get(normalize3(finalDisplay));
        tokenFeatures.set(finalDisplay, {
          ...symbolFeaturesByKey.get(entry.displayKey) ?? {},
          ...directFeats ?? {},
          ...leadFeatures,
          ...trailingFeatures
        });
      }
      return { display: finalDisplay, nextPos: endPos };
    }
    return null;
  };
  const tokenizeExplicit = (word) => {
    const norm = normalizeMatch(word);
    const tokens = [];
    const unmatched2 = [];
    let pos = 0;
    while (pos < norm.length) {
      let skipped = false;
      for (const syl of syllableDiacritics) {
        if (norm.startsWith(syl, pos)) {
          pos += syl.length;
          skipped = true;
          break;
        }
      }
      if (skipped) continue;
      const ch = norm[pos];
      if (ch === "." && !inventoryHasDot || ch === "-" && !inventoryHasHyphen) {
        pos++;
        continue;
      }
      let leadDisplay = "";
      const leadFeatures = {};
      let afterLead = pos;
      if (beforeDiacritics.length > 0) {
        let matchedLead = true;
        while (matchedLead && afterLead < norm.length) {
          matchedLead = false;
          for (const d of beforeDiacritics) {
            if (norm.startsWith(d.key, afterLead)) {
              leadDisplay += d.display;
              Object.assign(leadFeatures, d.features);
              afterLead += d.key.length;
              matchedLead = true;
              break;
            }
          }
        }
      }
      const matched = tryMatchEntry(norm, pos, "", {}) ?? (afterLead > pos ? tryMatchEntry(norm, afterLead, leadDisplay, leadFeatures) : null);
      if (matched) {
        tokens.push(matched.display);
        pos = matched.nextPos;
        continue;
      }
      const step = nextGraphemeLength(norm, pos);
      const piece = norm.slice(pos, pos + step).normalize("NFC");
      if (piece.trim() && !/^\p{P}$/u.test(piece)) {
        unmatched2.push(piece);
      }
      tokens.push(null);
      pos += step;
    }
    return { tokens, unmatched: unmatched2 };
  };
  const tokenizeAuto = (word) => {
    const norm = normalize3(word);
    const tokens = [];
    for (const grapheme of splitGraphemes(norm)) {
      if (!grapheme.trim() || /^[\p{P}\p{Z}]+$/u.test(grapheme)) {
        if (tokens.length > 0 && tokens[tokens.length - 1] !== null) {
          tokens.push(null);
        }
        continue;
      }
      tokens.push(grapheme);
    }
    return { tokens, unmatched: [] };
  };
  const counts = /* @__PURE__ */ new Map();
  const bigramCounts = /* @__PURE__ */ new Map();
  const lengthCounts = /* @__PURE__ */ new Map();
  const unmatchedCounts = /* @__PURE__ */ new Map();
  const uniqueWordSet = /* @__PURE__ */ new Set();
  let analyzedWords = 0;
  let totalTokens = 0;
  let totalBigrams = 0;
  for (const rawWord of words) {
    const trimmed = rawWord.trim();
    if (!trimmed) continue;
    const { tokens, unmatched: unmatched2 } = useAuto ? tokenizeAuto(trimmed) : tokenizeExplicit(trimmed);
    for (const piece of unmatched2) {
      unmatchedCounts.set(piece, (unmatchedCounts.get(piece) ?? 0) + 1);
    }
    const matchedOnly = tokens.filter((tok) => tok !== null);
    if (matchedOnly.length === 0) continue;
    analyzedWords++;
    uniqueWordSet.add(normalize3(trimmed));
    totalTokens += matchedOnly.length;
    lengthCounts.set(matchedOnly.length, (lengthCounts.get(matchedOnly.length) ?? 0) + 1);
    const seenInWord = /* @__PURE__ */ new Set();
    for (let i = 0; i < matchedOnly.length; i++) {
      const phoneme = matchedOnly[i];
      let bucket = counts.get(phoneme);
      if (!bucket) {
        bucket = { count: 0, words: 0, initial: 0, medial: 0, final: 0 };
        counts.set(phoneme, bucket);
      }
      bucket.count++;
      if (!seenInWord.has(phoneme)) {
        seenInWord.add(phoneme);
        bucket.words++;
      }
      if (i === 0) bucket.initial++;
      else if (i === matchedOnly.length - 1) bucket.final++;
      else bucket.medial++;
    }
    for (let i = 0; i + 1 < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (!a || !b) continue;
      const key2 = `${a}\0${b}`;
      let entry = bigramCounts.get(key2);
      if (!entry) {
        entry = { first: a, second: b, count: 0 };
        bigramCounts.set(key2, entry);
      }
      entry.count++;
      totalBigrams++;
    }
  }
  const phonemes = [...counts.entries()].map(([phoneme, stat]) => ({
    phoneme,
    count: stat.count,
    share: totalTokens > 0 ? stat.count / totalTokens : 0,
    wordCount: stat.words,
    wordShare: analyzedWords > 0 ? stat.words / analyzedWords : 0,
    initial: stat.initial,
    medial: stat.medial,
    final: stat.final
  })).sort((a, b) => b.count - a.count || a.phoneme.localeCompare(b.phoneme));
  const legend = assignGroupColors(phonemes, {
    inventoryMode: effectiveMode,
    customGroups: options.customGroups,
    lexurgy,
    lexurgySelectors: options.lexurgySelectors,
    normalize: normalize3,
    tokenFeatures,
    tokenBaseKey
  });
  const usedNormalized = new Set(phonemes.map((row) => normalize3(row.phoneme)));
  const unusedPhonemes = useAuto ? [] : inventoryKeys.filter((key2) => !usedNormalized.has(key2)).map((key2) => canonicalByKey.get(key2) ?? key2);
  const bigrams = [...bigramCounts.values()].map((entry) => ({
    pair: `${entry.first} \u2192 ${entry.second}`,
    first: entry.first,
    second: entry.second,
    count: entry.count,
    share: totalBigrams > 0 ? entry.count / totalBigrams : 0
  })).sort((a, b) => b.count - a.count || a.pair.localeCompare(b.pair));
  const lengths = [...lengthCounts.entries()].map(([length, wordCount]) => ({
    length,
    words: wordCount,
    share: analyzedWords > 0 ? wordCount / analyzedWords : 0
  })).sort((a, b) => a.length - b.length);
  const unmatched = [...unmatchedCounts.entries()].map(([text2, count]) => ({ text: text2, count })).sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));
  return {
    inventoryMode: effectiveMode,
    totalWords: analyzedWords,
    uniqueWords: uniqueWordSet.size,
    totalTokens,
    uniquePhonemes: phonemes.length,
    inventorySize: useAuto ? phonemes.length : inventoryKeys.length,
    averageWordLength: analyzedWords > 0 ? totalTokens / analyzedWords : 0,
    phonemes,
    bigrams,
    lengths,
    legend,
    unusedPhonemes,
    unmatched
  };
}
function assignGroupColors(rows, ctx) {
  if (rows.length === 0) return [];
  if (ctx.inventoryMode === "custom" && ctx.customGroups && ctx.customGroups.length > 0) {
    const activeGroups = ctx.customGroups.map((group, index2) => ({
      group,
      color: getGroupPaletteColor(index2),
      members: new Set(group.phonemes.map((p2) => ctx.normalize(p2)))
    })).filter((entry) => entry.group.active && entry.members.size > 0);
    if (activeGroups.length === 0) return [];
    let nextComboColorIndex = ctx.customGroups.length;
    const comboColorMap = /* @__PURE__ */ new Map();
    let ungroupedCount = 0;
    for (const row of rows) {
      const key2 = ctx.normalize(row.phoneme);
      const hits = activeGroups.filter((entry) => entry.members.has(key2));
      if (hits.length === 0) {
        ungroupedCount++;
        continue;
      }
      if (hits.length === 1) {
        const hit = hits[0];
        const gKey = hit.group.id;
        row.groupKey = gKey;
        row.groupLabel = hit.group.name;
        row.color = hit.color;
        const existing = comboColorMap.get(gKey);
        if (existing) {
          existing.count++;
        } else {
          comboColorMap.set(gKey, {
            label: hit.group.name,
            color: hit.color,
            count: 1,
            order: ctx.customGroups.indexOf(hit.group)
          });
        }
      } else {
        const gKey = hits.map((h3) => h3.group.id).join("+");
        const label = hits.map((h3) => h3.group.name).join(" \xB7 ");
        let existing = comboColorMap.get(gKey);
        if (!existing) {
          existing = {
            label,
            color: getGroupPaletteColor(nextComboColorIndex++),
            count: 0,
            order: 1e3 + nextComboColorIndex
          };
          comboColorMap.set(gKey, existing);
        }
        existing.count++;
        row.groupKey = gKey;
        row.groupLabel = label;
        row.color = existing.color;
      }
    }
    const legend = [...comboColorMap.entries()].sort((a, b) => a[1].order - b[1].order).map(([key2, entry]) => ({
      key: key2,
      label: entry.label,
      color: entry.color,
      phonemeCount: entry.count
    }));
    if (ungroupedCount > 0 && legend.length > 0) {
      for (const row of rows) {
        if (!row.groupKey) {
          row.groupKey = UNGROUPED_KEY;
          row.groupLabel = "Other";
          row.color = UNGROUPED_COLOR;
        }
      }
      legend.push({
        key: UNGROUPED_KEY,
        label: "Other",
        color: UNGROUPED_COLOR,
        phonemeCount: ungroupedCount
      });
    }
    return legend;
  }
  if (ctx.inventoryMode === "lexurgy" && ctx.lexurgy && ctx.lexurgySelectors && ctx.lexurgySelectors.length > 0) {
    const lexurgy = ctx.lexurgy;
    const featureMap = new Map(lexurgy.features.map((f) => [f.name, f]));
    const classMemberSets = /* @__PURE__ */ new Map();
    for (const [name, members] of lexurgy.classes) {
      classMemberSets.set(name, new Set(members.map((m) => ctx.normalize(m))));
    }
    const activeSelectors = [];
    for (const rawSel of ctx.lexurgySelectors) {
      if (rawSel.startsWith("class:")) {
        const name = rawSel.slice("class:".length);
        const members = classMemberSets.get(name);
        if (members) activeSelectors.push({ kind: "class", name, members });
      } else if (rawSel.startsWith("feature:")) {
        const name = rawSel.slice("feature:".length);
        const def = featureMap.get(name);
        if (def) {
          activeSelectors.push({
            kind: "feature",
            name: def.name,
            featKind: def.kind,
            values: def.values
          });
        }
      }
    }
    if (activeSelectors.length === 0) return [];
    const rowCombos = /* @__PURE__ */ new Map();
    const comboStats = /* @__PURE__ */ new Map();
    for (const row of rows) {
      const normP = ctx.normalize(row.phoneme);
      const baseKey = ctx.tokenBaseKey.get(row.phoneme) ?? normP;
      const feats = ctx.tokenFeatures.get(row.phoneme) ?? {};
      const matchedNonBinary = activeSelectors.some((sel) => {
        if (sel.kind === "class") return sel.members.has(normP) || sel.members.has(baseKey);
        if (sel.featKind === "multivalued") return Boolean(feats[sel.name]);
        return false;
      });
      const parts = [];
      const sortTuple = [];
      for (const sel of activeSelectors) {
        if (sel.kind === "class") {
          const hit = sel.members.has(normP) || sel.members.has(baseKey);
          if (hit) {
            parts.push(sel.name);
            sortTuple.push(0);
          } else {
            sortTuple.push(999);
          }
        } else if (sel.featKind === "multivalued") {
          const val = feats[sel.name];
          if (val) {
            parts.push(val);
            const idx = sel.values.indexOf(val);
            sortTuple.push(idx >= 0 ? idx : 500);
          } else {
            sortTuple.push(999);
          }
        } else {
          const explicit = feats[sel.name];
          if (explicit) {
            parts.push(explicit);
            sortTuple.push(explicit.startsWith("+") ? 0 : 1);
          } else if (activeSelectors.length === 1 || lexurgy.diacriticFeatures.has(sel.name) || matchedNonBinary) {
            parts.push(`-${sel.name}`);
            sortTuple.push(1);
          } else {
            sortTuple.push(999);
          }
        }
      }
      if (parts.length === 0) continue;
      const comboKey = parts.join(" \xB7 ");
      rowCombos.set(row, { key: comboKey, sortTuple });
      const existing = comboStats.get(comboKey);
      if (existing) {
        existing.count++;
      } else {
        comboStats.set(comboKey, { label: comboKey, sortTuple, count: 1 });
      }
    }
    if (comboStats.size === 0) return [];
    const sortedCombos = [...comboStats.entries()].sort((a, b) => {
      const ta = a[1].sortTuple;
      const tb = b[1].sortTuple;
      const len = Math.min(ta.length, tb.length);
      for (let i = 0; i < len; i++) {
        if (ta[i] !== tb[i]) return ta[i] - tb[i];
      }
      return a[0].localeCompare(b[0]);
    });
    const colorByCombo = /* @__PURE__ */ new Map();
    const legend = sortedCombos.map(([key2, info], idx) => {
      const color2 = getGroupPaletteColor(idx);
      colorByCombo.set(key2, color2);
      return {
        key: key2,
        label: info.label,
        color: color2,
        phonemeCount: info.count
      };
    });
    let ungroupedCount = 0;
    for (const row of rows) {
      const combo = rowCombos.get(row);
      if (combo) {
        row.groupKey = combo.key;
        row.groupLabel = combo.key;
        row.color = colorByCombo.get(combo.key);
      } else {
        ungroupedCount++;
        row.groupKey = UNGROUPED_KEY;
        row.groupLabel = "Other";
        row.color = UNGROUPED_COLOR;
      }
    }
    if (ungroupedCount > 0) {
      legend.push({
        key: UNGROUPED_KEY,
        label: "Other",
        color: UNGROUPED_COLOR,
        phonemeCount: ungroupedCount
      });
    }
    return legend;
  }
  return [];
}

// src/phonstats/lexurgy.ts
function stripComment(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && i + 1 < line.length) {
      i++;
      continue;
    }
    if (line[i] === "#") return line.slice(0, i);
  }
  return line;
}
function unescapeLexurgyToken(raw3) {
  return raw3.trim().replace(/\\(.)/g, "$1").normalize("NFC");
}
function splitTopLevelCommas(text2) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text2.length; i++) {
    const ch = text2[i];
    if (ch === "\\" && i + 1 < text2.length) {
      i++;
      continue;
    }
    if (ch === "[" || ch === "(" || ch === "{") depth++;
    else if ((ch === "]" || ch === ")" || ch === "}") && depth > 0) depth--;
    else if (ch === "," && depth === 0) {
      parts.push(text2.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text2.slice(start));
  return parts;
}
function parseFeatureTokens(matrixContent) {
  return matrixContent.trim().split(/[\s,]+/).map((tok) => tok.trim()).filter(Boolean);
}
function extractLexurgyPhonology(source) {
  const rawLines = source.split(/\r?\n/);
  const symbols = [];
  const seenSymbols = /* @__PURE__ */ new Set();
  const diacritics = [];
  const seenDiacritics = /* @__PURE__ */ new Set();
  const rawClasses = /* @__PURE__ */ new Map();
  const features = [];
  const featureByLowerName = /* @__PURE__ */ new Map();
  const valueToFeature = /* @__PURE__ */ new Map();
  const syllableFeatureTokens = /* @__PURE__ */ new Set();
  const symbolFeatures = /* @__PURE__ */ new Map();
  const diacriticFeatures = /* @__PURE__ */ new Set();
  const registerFeature = (def) => {
    const lower = def.name.toLowerCase();
    if (featureByLowerName.has(lower)) return;
    featureByLowerName.set(lower, def);
    if (!def.isSyllable) {
      features.push(def);
    }
    for (const v of def.values) {
      const vl = v.toLowerCase();
      if (def.isSyllable) {
        syllableFeatureTokens.add(vl);
      } else {
        valueToFeature.set(vl, { featureName: def.name, value: v });
      }
    }
    if (def.isSyllable) {
      syllableFeatureTokens.add(lower);
    }
  };
  const resolveFeatureTokens = (tokens) => {
    const resolved = {};
    for (const rawTok of tokens) {
      const tok = rawTok.trim();
      if (!tok || tok === "!" || tok === "*") continue;
      const lower = tok.toLowerCase();
      const mapped = valueToFeature.get(lower);
      if (mapped) {
        resolved[mapped.featureName] = mapped.value;
        continue;
      }
      if (tok.startsWith("+") || tok.startsWith("-")) {
        const sign = tok[0];
        const base = tok.slice(1).trim();
        if (!base) continue;
        if (syllableFeatureTokens.has(lower) || syllableFeatureTokens.has(base.toLowerCase())) {
          continue;
        }
        const existing2 = featureByLowerName.get(base.toLowerCase());
        const featName2 = existing2 ? existing2.name : base;
        if (!existing2) {
          registerFeature({
            name: featName2,
            kind: "binary",
            values: [`+${featName2}`, `-${featName2}`],
            isSyllable: false
          });
        }
        resolved[featName2] = `${sign}${featName2}`;
        continue;
      }
      if (syllableFeatureTokens.has(lower)) continue;
      const existing = featureByLowerName.get(lower);
      const featName = existing ? existing.name : tok;
      if (!existing) {
        registerFeature({
          name: featName,
          kind: "binary",
          values: [`+${featName}`, `-${featName}`],
          isSyllable: false
        });
      }
      resolved[featName] = `+${featName}`;
    }
    return resolved;
  };
  const defaultMultivaluedFeatures = () => {
    const defaults = {};
    for (const def of features) {
      if (def.defaultValue) {
        defaults[def.name] = def.defaultValue;
      }
    }
    return defaults;
  };
  const addSymbol = (sym, featTokens) => {
    const clean = unescapeLexurgyToken(sym);
    if (!clean) return;
    if (!seenSymbols.has(clean)) {
      seenSymbols.add(clean);
      symbols.push(clean);
    }
    if (featTokens && featTokens.length > 0) {
      const merged = {
        ...defaultMultivaluedFeatures(),
        ...symbolFeatures.get(clean) ?? {},
        ...resolveFeatureTokens(featTokens)
      };
      symbolFeatures.set(clean, merged);
    } else if (!symbolFeatures.has(clean)) {
      const defaults = defaultMultivaluedFeatures();
      if (Object.keys(defaults).length > 0) {
        symbolFeatures.set(clean, defaults);
      }
    }
  };
  let i = 0;
  while (i < rawLines.length) {
    const rawLine = rawLines[i];
    i++;
    const uncommented = stripComment(rawLine);
    const stripped = uncommented.trim();
    if (!stripped) continue;
    if (/^[ \t]/.test(uncommented) || /=>/.test(stripped)) continue;
    const featureMatch = /^Feature\s*(?:\(\s*([^)]+)\s*\))?\s+(.+)$/i.exec(stripped);
    if (featureMatch) {
      const mod = (featureMatch[1] ?? "").trim().toLowerCase();
      const isSyllable = mod === "syllable";
      for (const part of splitTopLevelCommas(featureMatch[2])) {
        const clean = part.trim();
        if (!clean) continue;
        const multi = /^([A-Za-z0-9_-]+)\s*\(([^)]+)\)/.exec(clean);
        if (multi) {
          const name = multi[1].trim();
          const values = [];
          let defaultValue;
          for (const rawVal of multi[2].split(/[\s,]+/)) {
            const trimmed = rawVal.trim();
            if (!trimmed) continue;
            const isDef = trimmed.startsWith("*");
            const val = isDef ? trimmed.slice(1).trim() : trimmed;
            if (!val) continue;
            if (isDef && val.toLowerCase() !== "null") {
              defaultValue = val;
            }
            if (val.toLowerCase() !== "null" && !values.includes(val)) {
              values.push(val);
            }
          }
          if (name && values.length > 0) {
            registerFeature({
              name,
              kind: "multivalued",
              values,
              defaultValue,
              isSyllable
            });
          }
        } else {
          const isDef = clean.startsWith("*");
          const withoutStar = isDef ? clean.slice(1).trim() : clean;
          const sign = withoutStar.startsWith("+") || withoutStar.startsWith("-") ? withoutStar[0] : "";
          const base = withoutStar.replace(/^[+-]/, "").trim();
          if (!base) continue;
          const defaultValue = isDef && sign ? `${sign}${base}` : void 0;
          registerFeature({
            name: base,
            kind: "binary",
            values: [`+${base}`, `-${base}`],
            defaultValue,
            isSyllable
          });
        }
      }
      continue;
    }
    const symbolMatch = /^Symbol\s+(.+)$/i.exec(stripped);
    if (symbolMatch) {
      for (const item of splitTopLevelCommas(symbolMatch[1])) {
        const trimmed = item.trim();
        if (!trimmed) continue;
        const bracketIdx = trimmed.indexOf("[");
        if (bracketIdx > 0) {
          const sym = trimmed.slice(0, bracketIdx).trim();
          const closeIdx = trimmed.indexOf("]", bracketIdx);
          const feats = closeIdx > bracketIdx ? parseFeatureTokens(trimmed.slice(bracketIdx + 1, closeIdx)) : [];
          addSymbol(sym, feats);
        } else if (bracketIdx < 0) {
          addSymbol(trimmed);
        }
      }
      continue;
    }
    const diacriticMatch = /^Diacritic\s+(.+)$/i.exec(stripped);
    if (diacriticMatch) {
      const rest = diacriticMatch[1].trim();
      const bracketIdx = rest.indexOf("[");
      const head2 = (bracketIdx >= 0 ? rest.slice(0, bracketIdx) : rest).trim();
      const closeIdx = bracketIdx >= 0 ? rest.indexOf("]", bracketIdx) : -1;
      const featTokens = bracketIdx >= 0 && closeIdx > bracketIdx ? parseFeatureTokens(rest.slice(bracketIdx + 1, closeIdx)) : [];
      const modifiers = [];
      const headWithoutMods = head2.replace(/\(([^)]+)\)/g, (_m, mod) => {
        modifiers.push(mod.trim().toLowerCase());
        return "";
      }).trim();
      const sym = unescapeLexurgyToken(headWithoutMods);
      if (sym && !seenDiacritics.has(sym)) {
        seenDiacritics.add(sym);
        const position = modifiers.includes("before") ? "before" : "after";
        const isSyllable = featTokens.length > 0 && featTokens.every((f) => {
          const lower = f.toLowerCase();
          return syllableFeatureTokens.has(lower) || syllableFeatureTokens.has(lower.replace(/^[+-]/, ""));
        });
        const resolved = isSyllable ? {} : resolveFeatureTokens(featTokens);
        if (!isSyllable) {
          for (const key2 of Object.keys(resolved)) {
            diacriticFeatures.add(key2);
          }
        }
        diacritics.push({ symbol: sym, position, isSyllable, features: resolved });
      }
      continue;
    }
    const classStart = /^Class\s+([A-Za-z0-9_-]+)\s*\{(.*)$/i.exec(stripped);
    if (classStart) {
      const className = classStart[1];
      let body3 = classStart[2];
      while (!body3.includes("}") && i < rawLines.length) {
        body3 += " " + stripComment(rawLines[i]).trim();
        i++;
      }
      const closeBrace = body3.indexOf("}");
      const inner = closeBrace >= 0 ? body3.slice(0, closeBrace) : body3;
      const members = splitTopLevelCommas(inner).map((m) => m.trim()).filter(Boolean);
      rawClasses.set(className, members);
      continue;
    }
  }
  const classes = /* @__PURE__ */ new Map();
  const resolveClass = (name, stack = /* @__PURE__ */ new Set()) => {
    const cached = classes.get(name);
    if (cached) return cached;
    if (stack.has(name)) return [];
    const members = rawClasses.get(name);
    if (!members) return [];
    stack.add(name);
    const resolved = [];
    const seen = /* @__PURE__ */ new Set();
    for (const member of members) {
      if (member.startsWith("@")) {
        for (const sub of resolveClass(member.slice(1), stack)) {
          if (!seen.has(sub)) {
            seen.add(sub);
            resolved.push(sub);
          }
        }
      } else {
        const clean = unescapeLexurgyToken(member);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          resolved.push(clean);
        }
      }
    }
    stack.delete(name);
    classes.set(name, resolved);
    return resolved;
  };
  for (const name of rawClasses.keys()) {
    const members = resolveClass(name);
    for (const member of members) {
      addSymbol(member);
    }
  }
  return { symbols, diacritics, features, symbolFeatures, classes, diacriticFeatures };
}

// src/phonstats/model.ts
var inputCounter = 0;
var groupCounter = 0;
function nextPhonInputId() {
  return `ps${++inputCounter}`;
}
function nextPhonGroupId() {
  return `pg${++groupCounter}`;
}
function createDefaultPhonemeGroups() {
  return [
    { id: nextPhonGroupId(), name: "Consonants", phonemes: [], active: true },
    { id: nextPhonGroupId(), name: "Vowels", phonemes: [], active: true }
  ];
}
function createEmptyPhonemeStatsDoc() {
  return {
    inputs: [{ id: nextPhonInputId(), kind: "text", value: "" }],
    phonology: {
      mode: "custom",
      groups: createDefaultPhonemeGroups(),
      lexurgyFile: "",
      lexurgySelectors: [],
      caseSensitive: true
    }
  };
}
function parsePhonemeList(raw3) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const part of raw3.split(/[\s,]+/)) {
    const token = part.normalize("NFC").trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}
function collectCustomPhonemes(groups) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const group of groups) {
    for (const raw3 of group.phonemes) {
      const token = raw3.normalize("NFC").trim();
      if (!token || seen.has(token)) continue;
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}
function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asString(value) {
  return typeof value === "string" ? value : "";
}
function parseInput(entry) {
  if (!isObject(entry)) return null;
  const id = typeof entry.id === "string" && entry.id.trim() ? entry.id : nextPhonInputId();
  switch (entry.kind) {
    case "folder-property":
      return {
        id,
        kind: "folder-property",
        folder: asString(entry.folder),
        property: asString(entry.property)
      };
    case "folder-titles":
      return {
        id,
        kind: "folder-titles",
        folder: asString(entry.folder)
      };
    case "note-property":
      return {
        id,
        kind: "note-property",
        file: asString(entry.file),
        property: asString(entry.property)
      };
    case "note-body":
      return {
        id,
        kind: "note-body",
        file: asString(entry.file)
      };
    case "text":
      return {
        id,
        kind: "text",
        value: asString(entry.value)
      };
    default:
      return null;
  }
}
function parseGroup(entry, fallbackIndex) {
  if (!isObject(entry)) return null;
  const id = typeof entry.id === "string" && entry.id.trim() ? entry.id : nextPhonGroupId();
  const name = asString(entry.name).trim() || `Group ${fallbackIndex + 1}`;
  const phonemes = Array.isArray(entry.phonemes) ? parsePhonemeList(
    entry.phonemes.filter((item) => typeof item === "string").join(" ")
  ) : typeof entry.phonemes === "string" ? parsePhonemeList(entry.phonemes) : [];
  return {
    id,
    name,
    phonemes,
    active: entry.active !== false
  };
}
function readPhonemeStatsDoc(source) {
  const json = source.replace(/^\uFEFF/, "");
  if (!json.trim()) return createEmptyPhonemeStatsDoc();
  let raw3;
  try {
    raw3 = JSON.parse(json);
  } catch (error) {
    throw new Error(
      `Invalid phoneme statistics JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!isObject(raw3)) {
    throw new Error("Expected a JSON object in the phoneme statistics file.");
  }
  let inputs = [];
  if (Array.isArray(raw3.inputs)) {
    for (const item of raw3.inputs) {
      const parsed = parseInput(item);
      if (parsed) inputs.push(parsed);
    }
  } else {
    inputs = [{ id: nextPhonInputId(), kind: "text", value: "" }];
  }
  const rawPhon = isObject(raw3.phonology) ? raw3.phonology : {};
  const mode = rawPhon.mode === "lexurgy" ? "lexurgy" : "custom";
  let groups;
  if (Array.isArray(rawPhon.groups)) {
    groups = [];
    rawPhon.groups.forEach((item, idx) => {
      const parsed = parseGroup(item, idx);
      if (parsed) groups.push(parsed);
    });
  } else if (rawPhon.customPhonemes !== void 0) {
    const legacy = Array.isArray(rawPhon.customPhonemes) ? parsePhonemeList(
      rawPhon.customPhonemes.filter((item) => typeof item === "string").join(" ")
    ) : typeof rawPhon.customPhonemes === "string" ? parsePhonemeList(rawPhon.customPhonemes) : [];
    groups = legacy.length > 0 ? [{ id: nextPhonGroupId(), name: "Phonemes", phonemes: legacy, active: true }] : createDefaultPhonemeGroups();
  } else {
    groups = createDefaultPhonemeGroups();
  }
  const lexurgySelectors = Array.isArray(rawPhon.lexurgySelectors) ? [
    ...new Set(
      rawPhon.lexurgySelectors.filter((item) => typeof item === "string").map((item) => item.trim()).filter(Boolean)
    )
  ] : [];
  const lexurgySelectorsCustomized = typeof rawPhon.lexurgySelectorsCustomized === "boolean" ? rawPhon.lexurgySelectorsCustomized : lexurgySelectors.length > 0;
  return {
    inputs,
    phonology: {
      mode,
      groups,
      lexurgyFile: asString(rawPhon.lexurgyFile).trim(),
      lexurgySelectors,
      ...lexurgySelectorsCustomized ? { lexurgySelectorsCustomized: true } : {},
      caseSensitive: rawPhon.caseSensitive !== false
    }
  };
}

// src/phonstats/corpus.ts
var EDGE_PUNCT = /* @__PURE__ */ new Set([
  ".",
  ",",
  "!",
  "?",
  ";",
  ":",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  '"',
  "'",
  "\u201C",
  "\u201D",
  "\u2018",
  "\u2019",
  "/",
  "\\",
  "\u2026",
  "\u2014",
  "\u2013",
  "|",
  "*",
  "_",
  "~",
  "`"
]);
function trimEdgePunctuation(token, preservedChars) {
  let start = 0;
  let end = token.length;
  while (start < end && EDGE_PUNCT.has(token[start]) && !preservedChars.has(token[start])) {
    start++;
  }
  while (end > start && EDGE_PUNCT.has(token[end - 1]) && !preservedChars.has(token[end - 1])) {
    end--;
  }
  return token.slice(start, end);
}
function extractWordsFromText(text2, preservedChars = /* @__PURE__ */ new Set()) {
  const words = [];
  const splitComma = !preservedChars.has(",");
  const splitSemi = !preservedChars.has(";");
  const pattern = splitComma && splitSemi ? /[\s,;]+/ : splitComma ? /[\s,]+/ : splitSemi ? /[\s;]+/ : /\s+/;
  for (const raw3 of text2.split(pattern)) {
    const clean = trimEdgePunctuation(raw3.trim(), preservedChars);
    if (clean) words.push(clean);
  }
  return words;
}
function stripMarkdownForWords(source) {
  let text2 = source.replace(/^\uFEFF/, "");
  const fmOpen = /^---[ \t]*\r?\n/.exec(text2);
  if (fmOpen) {
    const rest = text2.slice(fmOpen[0].length);
    const fmClose = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (fmClose) {
      text2 = rest.slice(fmClose.index + fmClose[0].length);
    }
  }
  text2 = text2.replace(/^[ \t]*(?:```|~~~)[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$/gm, " ");
  text2 = text2.replace(/`[^`\n]+`/g, " ");
  text2 = text2.replace(/!\[\[[^\]]*\]\]/g, " ");
  text2 = text2.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
  text2 = text2.replace(/\[\[([^\]]+)\]\]/g, "$1");
  text2 = text2.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text2 = text2.replace(/<[^>]+>/g, " ");
  text2 = text2.replace(/\{font:[^|}]+\|([^}]*)\}/g, "$1");
  text2 = text2.replace(/'''[^\s']+\s+([\s\S]*?)'''/g, "$1");
  text2 = text2.replace(/\{\s*[^{}:\n]+\s*:\s*([^}]*)\}/g, "$1");
  text2 = text2.replace(/^[ \t]*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, "");
  return text2;
}
function normalizePosix(raw3) {
  return raw3.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}
function normalizeFolder(folder) {
  const cleaned = normalizePosix(folder.trim());
  return cleaned || "/";
}
function resolveInsideDir(rootDir, relPath) {
  const cleaned = normalizePosix(relPath.trim());
  if (!cleaned || cleaned.split("/").some((p2) => !p2 || p2 === "." || p2 === "..")) {
    return null;
  }
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(absRoot, cleaned);
  if (absTarget !== absRoot && !absTarget.startsWith(absRoot + path.sep)) {
    return null;
  }
  return absTarget;
}
function collectPreservedChars(phonemes, lexurgy) {
  const set = /* @__PURE__ */ new Set();
  const addChars = (s) => {
    for (const ch of s) set.add(ch);
  };
  for (const p2 of phonemes) addChars(p2);
  if (lexurgy) {
    for (const s of lexurgy.symbols) addChars(s);
    for (const d of lexurgy.diacritics) addChars(d.symbol);
  }
  return set;
}
function extractPublishedNotes(content) {
  const notes = [];
  for (const [, vfile] of content) {
    const rel = typeof vfile.data.relativePath === "string" ? normalizePosix(vfile.data.relativePath) : "";
    if (!rel || !rel.toLowerCase().endsWith(".md")) continue;
    const base = rel.slice(rel.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    const fm = vfile.data.frontmatter && typeof vfile.data.frontmatter === "object" ? vfile.data.frontmatter : {};
    const rawText = typeof vfile.value === "string" ? vfile.value : Buffer.isBuffer(vfile.value) ? vfile.value.toString("utf8") : typeof vfile.data.text === "string" ? vfile.data.text : void 0;
    notes.push({ relativePath: rel, basename: base, frontmatter: fm, rawText });
  }
  return notes.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}
function propertyStrings(fm, property) {
  const val = fm[property];
  if (typeof val === "string") return [val];
  if (typeof val === "number") return [String(val)];
  if (Array.isArray(val)) {
    return val.filter((item) => typeof item === "string" || typeof item === "number").map((item) => String(item));
  }
  return [];
}
function directNotesInFolder(notes, folder) {
  const norm = normalizeFolder(folder);
  const prefix = norm === "/" ? "" : `${norm}/`;
  return notes.filter((note) => {
    if (!note.relativePath.startsWith(prefix)) return false;
    return !note.relativePath.slice(prefix.length).includes("/");
  });
}
function findNoteByPath(notes, rawPath) {
  const cleaned = normalizePosix(rawPath.trim());
  if (!cleaned) return void 0;
  const withExt = cleaned.toLowerCase().endsWith(".md") ? cleaned : `${cleaned}.md`;
  return notes.find(
    (note) => note.relativePath === withExt || note.relativePath.toLowerCase() === withExt.toLowerCase()
  );
}
function resolveQuartzCorpus(doc, content, contentDir) {
  const warnings = [];
  let lexurgyPhonology = null;
  if (doc.phonology.mode === "lexurgy" && doc.phonology.lexurgyFile.trim()) {
    const lscRel = normalizePosix(doc.phonology.lexurgyFile.trim());
    const absLsc = contentDir ? resolveInsideDir(contentDir, lscRel) : null;
    if (absLsc && fs.existsSync(absLsc)) {
      try {
        const lscText = fs.readFileSync(absLsc, "utf8");
        lexurgyPhonology = extractLexurgyPhonology(lscText);
        if (lexurgyPhonology.symbols.length === 0) {
          warnings.push(`No Symbol or Class declarations found in "${lscRel}".`);
        }
      } catch (error) {
        warnings.push(
          `Could not read "${lscRel}": ${error instanceof Error ? error.message : String(error)}`
        );
      }
    } else {
      warnings.push(`Lexurgy file not published: "${lscRel}".`);
    }
  }
  const customPhonemes = collectCustomPhonemes(doc.phonology.groups);
  const preservedChars = collectPreservedChars(
    doc.phonology.mode === "custom" ? customPhonemes : [],
    lexurgyPhonology
  );
  const notes = extractPublishedNotes(content);
  const words = [];
  const touchedNotes = /* @__PURE__ */ new Set();
  for (const input of doc.inputs) {
    switch (input.kind) {
      case "text": {
        if (input.value.trim()) {
          words.push(...extractWordsFromText(input.value, preservedChars));
        }
        break;
      }
      case "folder-titles": {
        const matched = directNotesInFolder(notes, input.folder);
        if (matched.length === 0) {
          warnings.push(`No published notes found in folder "${normalizeFolder(input.folder)}".`);
        }
        for (const note of matched) {
          touchedNotes.add(note.relativePath);
          words.push(...extractWordsFromText(note.basename, preservedChars));
        }
        break;
      }
      case "folder-property": {
        const prop = input.property.trim();
        if (!prop) break;
        const matched = directNotesInFolder(notes, input.folder);
        if (matched.length === 0) {
          warnings.push(`No published notes found in folder "${normalizeFolder(input.folder)}".`);
        }
        for (const note of matched) {
          const vals = propertyStrings(note.frontmatter, prop);
          if (vals.length > 0) touchedNotes.add(note.relativePath);
          for (const val of vals) {
            words.push(...extractWordsFromText(val, preservedChars));
          }
        }
        break;
      }
      case "note-property": {
        const prop = input.property.trim();
        if (!prop || !input.file.trim()) break;
        const note = findNoteByPath(notes, input.file);
        if (!note) {
          warnings.push(`Note not published: "${normalizePosix(input.file)}".`);
          break;
        }
        touchedNotes.add(note.relativePath);
        for (const val of propertyStrings(note.frontmatter, prop)) {
          words.push(...extractWordsFromText(val, preservedChars));
        }
        break;
      }
      case "note-body": {
        if (!input.file.trim()) break;
        const note = findNoteByPath(notes, input.file);
        if (!note) {
          warnings.push(`Note not published: "${normalizePosix(input.file)}".`);
          break;
        }
        touchedNotes.add(note.relativePath);
        let raw3 = note.rawText ?? "";
        if (!raw3 && contentDir) {
          const absNote = resolveInsideDir(contentDir, note.relativePath);
          if (absNote && fs.existsSync(absNote)) {
            raw3 = fs.readFileSync(absNote, "utf8");
          }
        }
        words.push(...extractWordsFromText(stripMarkdownForWords(raw3), preservedChars));
        break;
      }
    }
  }
  return {
    words,
    sourceNoteCount: touchedNotes.size,
    warnings,
    lexurgyPhonology
  };
}

// src/phonstats/render.ts
function el(tagName, properties, children = []) {
  return { type: "element", tagName, properties, children };
}
function txt(value) {
  return { type: "text", value };
}
function formatPct(share) {
  return `${(share * 100).toFixed(1)}%`;
}
function summarizeInputs(doc) {
  const labels = [];
  for (const input of doc.inputs) {
    switch (input.kind) {
      case "text":
        if (input.value.trim()) labels.push("Word list");
        break;
      case "folder-property":
        labels.push(`${input.folder || "/"}:${input.property || "?"}`);
        break;
      case "folder-titles":
        labels.push(`${input.folder || "/"} (titles)`);
        break;
      case "note-property":
        labels.push(`${input.file}:${input.property || "?"}`);
        break;
      case "note-body":
        labels.push(input.file);
        break;
    }
  }
  return labels;
}
function evaluatePhonstatsSource(source, content, contentDir, title) {
  let doc;
  try {
    doc = readPhonemeStatsDoc(source);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  const corpus = resolveQuartzCorpus(doc, content, contentDir);
  const customPhonemes = collectCustomPhonemes(doc.phonology.groups);
  let lexurgySelectors = doc.phonology.lexurgySelectors;
  if (doc.phonology.mode === "lexurgy" && !doc.phonology.lexurgySelectorsCustomized && lexurgySelectors.length === 0 && corpus.lexurgyPhonology) {
    const firstFeature = corpus.lexurgyPhonology.features.find((f) => !f.isSyllable);
    if (firstFeature) {
      lexurgySelectors = [`feature:${firstFeature.name}`];
    } else if (corpus.lexurgyPhonology.classes.size > 0) {
      const firstClass = corpus.lexurgyPhonology.classes.keys().next().value;
      if (firstClass) lexurgySelectors = [`class:${firstClass}`];
    }
  }
  const phonemes = doc.phonology.mode === "lexurgy" ? corpus.lexurgyPhonology?.symbols ?? [] : customPhonemes;
  const report = analyzeWords(corpus.words, {
    inventoryMode: doc.phonology.mode,
    phonemes,
    customGroups: doc.phonology.mode === "custom" ? doc.phonology.groups : void 0,
    lexurgy: doc.phonology.mode === "lexurgy" ? corpus.lexurgyPhonology : null,
    lexurgySelectors,
    caseSensitive: doc.phonology.caseSensitive
  });
  return {
    payload: {
      title,
      mode: report.inventoryMode,
      caseSensitive: doc.phonology.caseSensitive,
      lexurgyFile: doc.phonology.mode === "lexurgy" ? doc.phonology.lexurgyFile : void 0,
      sourceNoteCount: corpus.sourceNoteCount,
      warnings: corpus.warnings,
      report
    }
  };
}
function buildPhonstatsHast(source, content, contentDir, opts = {}) {
  const { payload, error } = evaluatePhonstatsSource(source, content, contentDir, opts.title);
  if (error || !payload) {
    return el("div", { className: ["langscape-ps-root", "langscape-ps-error"] }, [
      el("p", { className: ["langscape-ps-error-msg"] }, [
        txt(`Could not render phoneme statistics: ${error ?? "Unknown error"}`)
      ])
    ]);
  }
  const { report } = payload;
  const doc = readPhonemeStatsDoc(source);
  const inputLabels = summarizeInputs(doc);
  const summaryItems = [
    ["Words", report.totalWords.toLocaleString("en-US")],
    ["Tokens", report.totalTokens.toLocaleString("en-US")],
    ["Phonemes", report.uniquePhonemes.toLocaleString("en-US")],
    ["Avg. length", report.averageWordLength.toFixed(2)]
  ];
  const children = [];
  if (opts.embedded && opts.title) {
    children.push(
      el("div", { className: ["langscape-view-header"] }, [
        el("span", { className: ["langscape-view-badge"] }, [txt("Phoneme statistics")]),
        el("span", { className: ["langscape-view-title"] }, [txt(opts.title)])
      ])
    );
  }
  const metaPills = [];
  for (const label of inputLabels.slice(0, 4)) {
    metaPills.push(el("span", { className: ["langscape-ps-pill"] }, [txt(label)]));
  }
  if (payload.lexurgyFile) {
    metaPills.push(
      el("span", { className: ["langscape-ps-pill", "is-accent"] }, [
        txt(`Lexurgy: ${payload.lexurgyFile}`)
      ])
    );
  }
  children.push(
    el("div", { className: ["langscape-ps-summary"] }, [
      el(
        "div",
        { className: ["langscape-ps-summary-metrics"] },
        summaryItems.map(
          ([label, value]) => el("div", { className: ["langscape-ps-summary-item"] }, [
            el("span", { className: ["langscape-ps-summary-value"] }, [txt(value)]),
            el("span", { className: ["langscape-ps-summary-label"] }, [txt(label)])
          ])
        )
      ),
      ...metaPills.length > 0 ? [el("div", { className: ["langscape-ps-meta-pills"] }, metaPills)] : []
    ])
  );
  if (payload.warnings.length > 0) {
    children.push(
      el(
        "div",
        { className: ["langscape-ps-warnings"] },
        payload.warnings.map((w) => el("div", { className: ["langscape-ps-warning"] }, [txt(w)]))
      )
    );
  }
  children.push(
    el("section", {
      className: ["langscape-ps-chart-card"],
      dataLangscapePsChart: "true"
    })
  );
  if (report.phonemes.length > 0) {
    const headerRow = el("tr", {}, [
      el("th", {}, [txt("Phoneme")]),
      ...report.legend.length > 0 ? [el("th", {}, [txt("Group")])] : [],
      el("th", {}, [txt("Count")]),
      el("th", {}, [txt("Share")]),
      el("th", {}, [txt("Words")]),
      el("th", {}, [txt("Initial")]),
      el("th", {}, [txt("Medial")]),
      el("th", {}, [txt("Final")])
    ]);
    const bodyRows = report.phonemes.map(
      (row) => el("tr", {}, [
        el("td", { className: ["langscape-ps-cell-phoneme"] }, [txt(row.phoneme)]),
        ...report.legend.length > 0 ? [el("td", {}, [txt(row.groupLabel ?? "")])] : [],
        el("td", {}, [txt(String(row.count))]),
        el("td", {}, [txt(formatPct(row.share))]),
        el("td", {}, [txt(`${row.wordCount} (${formatPct(row.wordShare)})`)]),
        el("td", {}, [txt(String(row.initial))]),
        el("td", {}, [txt(String(row.medial))]),
        el("td", {}, [txt(String(row.final))])
      ])
    );
    children.push(
      el(
        "div",
        { className: ["langscape-ps-table-wrap"], dataLangscapePsTable: "true" },
        [
          el("table", { className: ["langscape-ps-table"] }, [
            el("thead", {}, [headerRow]),
            el("tbody", {}, bodyRows)
          ])
        ]
      )
    );
  } else {
    children.push(
      el("p", { className: ["langscape-ps-empty"] }, [
        txt("No matching phonemes found in the published inputs.")
      ])
    );
  }
  children.push(
    el("code", { className: ["langscape-ps-data"], hidden: true }, [
      txt(JSON.stringify(payload))
    ])
  );
  return el(
    "div",
    {
      className: [
        "langscape-ps-root",
        ...opts.embedded ? ["is-embedded"] : []
      ],
      dataLangscapePsRoot: "true"
    },
    children
  );
}

// src/lash/parser.ts
function tokenize(source) {
  const tokens = [];
  const pattern = /[ \t]+|#[^\n]*|\n|><<|<<|>>|[{}(),:;<>+]|"(?:\\[^\n]|[^"\\\n])*"|`[^`\n]+`|[^\s#{}(),:;<>+"`]+/gy;
  let line = 1;
  source = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  while (pattern.lastIndex < source.length) {
    const text2 = pattern.exec(source)?.[0];
    if (!text2) throw new Error(`Line ${line}: unexpected character or unterminated quote.`);
    if (!/^[ \t#]/.test(text2)) tokens.push({ text: text2, line });
    if (text2 === "\n") line++;
  }
  tokens.push({ text: "", line });
  return tokens;
}
function parseLash(source) {
  const tokens = tokenize(source);
  let cursor = 0;
  const peek = () => tokens[cursor].text;
  function accept(text2) {
    if (peek() !== text2) return false;
    cursor++;
    return true;
  }
  const fail = (message) => {
    throw new Error(`Line ${tokens[cursor].line}: ${message} Found ${peek() ? JSON.stringify(peek()) : "end of script"}.`);
  };
  function expect(text2) {
    if (!accept(text2)) fail(`Expected '${text2}'.`);
  }
  function skipLines() {
    while (accept("\n")) {
    }
  }
  function name() {
    const text2 = peek();
    if (!text2 || /^[\n{}(),:;<>+"]/.test(text2)) fail("Expected a name or path.");
    cursor++;
    return text2.startsWith("`") ? text2.slice(1, -1) : text2;
  }
  function field() {
    const owner = peek() === ":" ? "" : name();
    expect(":");
    return { owner, key: name() };
  }
  function atom() {
    const { line, text: text2 } = tokens[cursor];
    if (accept("(")) {
      skipLines();
      const inner = expression();
      skipLines();
      expect(")");
      return inner;
    }
    if (accept("{")) {
      const assignments = [];
      skipLines();
      while (!accept("}")) {
        const parsed = constructorStatement();
        const fields = [];
        for (const target of parsed.targets) {
          if (target.kind !== "property") return fail("A constructor must write to a property.");
          fields.push(target.field);
        }
        if (!fields.length) return fail("A constructor must write to a property.");
        assignments.push(
          fields.length === 1 ? { field: fields[0], value: parsed.value } : { field: fields[0], fields, value: parsed.value }
        );
        separator("}");
      }
      return { kind: "note", assignments, line };
    }
    if (text2.startsWith('"')) {
      let value;
      try {
        value = JSON.parse(text2);
      } catch {
        return fail("Invalid string escape.");
      }
      cursor++;
      return { kind: "text", value, line };
    }
    if (text2 === ":" || tokens[cursor + 1]?.text === ":") return { kind: "property", field: field(), line };
    const ref = name();
    if (ref === "lexer" && accept("(")) {
      skipLines();
      const keys = field();
      skipLines();
      expect(",");
      skipLines();
      const values = field();
      skipLines();
      expect(")");
      return { kind: "lexer", keys, values, line };
    }
    if (accept("(")) {
      const args = [];
      skipLines();
      if (!accept(")")) {
        for (; ; ) {
          args.push(expression());
          skipLines();
          if (accept(")")) break;
          expect(",");
          skipLines();
        }
      }
      return { kind: "call", callee: ref, args, line };
    }
    return { kind: "ref", name: ref, line };
  }
  function mergeFrom(first) {
    let expr = first;
    while (accept("+")) {
      skipLines();
      expr = { kind: "merge", left: expr, right: atom(), line: expr.line };
    }
    return expr;
  }
  function merge3() {
    return mergeFrom(atom());
  }
  function expressionFrom(first) {
    let expr = mergeFrom(first);
    const direction = peek();
    if (direction === "<") {
      const stages = [expr];
      while (accept("<")) {
        skipLines();
        stages.push(merge3());
      }
      expr = stages.pop();
      for (const stage of stages.reverse()) expr = { kind: "pipe", input: expr, stage, line: stage.line };
    } else {
      while (accept(">")) {
        skipLines();
        const stage = merge3();
        expr = { kind: "pipe", input: expr, stage, line: stage.line };
      }
    }
    if (peek() === "<" || peek() === ">") fail("Parenthesize mixed pipe directions.");
    return expr;
  }
  function expression() {
    return expressionFrom(atom());
  }
  function pipeThrough(input, action) {
    if (action.kind === "pipe") {
      return {
        kind: "pipe",
        input: pipeThrough(input, action.input),
        stage: action.stage,
        line: action.line
      };
    }
    return { kind: "pipe", input, stage: action, line: action.line };
  }
  function flattenPipeStages(expr) {
    const out = [];
    const walk = (node2) => {
      if (node2.kind === "pipe") {
        walk(node2.input);
        out.push(node2.stage);
      } else {
        out.push(node2);
      }
    };
    walk(expr);
    return out;
  }
  function parseTargetList() {
    const targets = [atom()];
    while (accept(",")) {
      skipLines();
      targets.push(atom());
    }
    return targets;
  }
  function toDestination(target) {
    if (target.kind === "ref") {
      return { kind: "file", path: target.name, line: target.line };
    }
    if (target.kind === "property") {
      if (!target.field.owner) {
        throw new Error(`Line ${target.line}: Expected a file before ':' in destination property.`);
      }
      return { kind: "property", field: target.field, line: target.line };
    }
    throw new Error(`Line ${target.line}: Expected a Markdown destination path or property.`);
  }
  function constructorStatement() {
    const first = atom();
    if (accept(",")) {
      const targets = [first];
      do {
        skipLines();
        targets.push(atom());
      } while (accept(","));
      if (!accept("<<")) fail("Expected '<<'.");
      skipLines();
      return { value: expression(), targets };
    }
    const left = expressionFrom(first);
    if (accept("><<")) {
      if (left.kind !== "ref" && left.kind !== "property") {
        throw new Error(`Line ${left.line}: Expected a file or property before '><<'.`);
      }
      skipLines();
      const action = expression();
      const targets = [left];
      if (accept(">>")) {
        skipLines();
        targets.push(...parseTargetList());
      }
      return { value: pipeThrough(left, action), targets };
    }
    if (accept("<<")) {
      skipLines();
      return { value: expression(), targets: [left] };
    }
    if (accept(">>")) {
      skipLines();
      return { value: left, targets: parseTargetList() };
    }
    return { value: left, targets: [] };
  }
  function pipelineStatement() {
    const first = atom();
    if (!accept(",")) {
      const left = expressionFrom(first);
      if (accept("><<")) {
        if (left.kind !== "ref" && left.kind !== "property") {
          throw new Error(`Line ${left.line}: Expected a file or property before '><<'.`);
        }
        skipLines();
        const action = expression();
        const targets = [left];
        if (accept(">>")) {
          skipLines();
          targets.push(...parseTargetList());
        }
        const destinations2 = targets.map(toDestination);
        return {
          value: pipeThrough(left, action),
          destination: destinations2[0],
          destinations: destinations2
        };
      }
      if (accept("<<")) {
        skipLines();
        const destinations2 = [toDestination(left)];
        return { value: expression(), destination: destinations2[0], destinations: destinations2 };
      }
      if (accept(">>")) {
        skipLines();
        const destinations2 = parseTargetList().map(toDestination);
        return { value: left, destination: destinations2[0], destinations: destinations2 };
      }
      return { value: left };
    }
    const items = [first];
    do {
      skipLines();
      items.push(atom());
    } while (accept(","));
    if (accept("<<")) {
      skipLines();
      const destinations2 = items.map(toDestination);
      return { value: expression(), destination: destinations2[0], destinations: destinations2 };
    }
    if (accept("><<")) {
      for (const src of items) {
        if (src.kind !== "ref" && src.kind !== "property") {
          throw new Error(`Line ${src.line}: Expected a file or property before '><<'.`);
        }
      }
      skipLines();
      const action = expression();
      const extraDestinations = [];
      if (accept(">>")) {
        skipLines();
        extraDestinations.push(...parseTargetList().map(toDestination));
      }
      const branches2 = items.map((src) => ({
        value: pipeThrough(src, action),
        destinations: [toDestination(src), ...extraDestinations]
      }));
      return {
        value: branches2[0].value,
        destination: branches2[0].destinations[0],
        destinations: branches2[0].destinations,
        branches: branches2,
        multiInputs: {
          sources: items,
          merges: [],
          stages: flattenPipeStages(action),
          inPlace: true,
          extraDestinations
        }
      };
    }
    const merges = [];
    while (accept("+")) {
      skipLines();
      merges.push(atom());
    }
    const stages = [];
    while (accept(">")) {
      skipLines();
      stages.push(merge3());
    }
    if (peek() === "<") fail("Parenthesize mixed pipe directions.");
    const destinations = [];
    if (accept(">>")) {
      skipLines();
      destinations.push(...parseTargetList().map(toDestination));
    }
    const branches = items.map((src) => {
      let expr = src;
      for (const m of merges) expr = { kind: "merge", left: expr, right: m, line: expr.line };
      for (const s of stages) expr = { kind: "pipe", input: expr, stage: s, line: s.line };
      return { value: expr, destinations };
    });
    return {
      value: branches[0].value,
      destination: destinations[0],
      destinations: destinations.length ? destinations : void 0,
      branches,
      multiInputs: {
        sources: items,
        merges,
        stages,
        inPlace: false,
        extraDestinations: destinations
      }
    };
  }
  function separator(end) {
    if (peek() !== end && !accept(";") && !accept("\n")) fail("Expected a newline or ';'.");
    skipLines();
  }
  const script = [];
  skipLines();
  while (peek()) {
    script.push(pipelineStatement());
    separator("");
  }
  if (!script.length) fail("Enter a Lash pipeline.");
  return script;
}

// src/lash/highlight.ts
var NEEDS_BACKTICKS = /[\s#{}(),:;<>+"`]/;
function formatLashToken(value) {
  return NEEDS_BACKTICKS.test(value) ? `\`${value}\`` : value;
}
var LASH_TOKEN_CLASS = {
  comment: "langscape-syntax-comment",
  string: "langscape-syntax-string",
  operator: "langscape-syntax-operator",
  punctuation: "langscape-syntax-punctuation",
  keyword: "langscape-syntax-keyword",
  variable: "langscape-syntax-capture",
  property: "langscape-syntax-featureName",
  stage: "langscape-syntax-ruleName",
  path: "langscape-syntax-elementName"
};
var EMBEDDED_VAR = /\$\d+|\$[a-zA-Z_][a-zA-Z_0-9]*|\*/g;
var STANDALONE_VAR = /^(?:\$\d+|\$[a-zA-Z_][a-zA-Z_0-9]*|\*)$/;
var KEYWORDS = /* @__PURE__ */ new Set(["lexer", "print"]);
var DELIMITERS = /[\s#{}(),:;<>+"`]/;
function tokenizeLashLine(line) {
  const tokens = [];
  const push = (from, to, tag) => {
    if (to > from) tokens.push({ from, to, tag });
  };
  const pushWithVars = (from, to, baseTag) => {
    const slice = line.slice(from, to);
    let offset = 0;
    for (const match of slice.matchAll(EMBEDDED_VAR)) {
      const idx = match.index ?? 0;
      if (idx > offset) push(from + offset, from + idx, baseTag);
      push(from + idx, from + idx + match[0].length, "variable");
      offset = idx + match[0].length;
    }
    if (offset < slice.length) push(from + offset, to, baseTag);
  };
  let i = 0;
  let afterColon = false;
  while (i < line.length) {
    const ch = line[i];
    if (ch === " " || ch === "	") {
      i++;
      continue;
    }
    if (ch === "#") {
      push(i, line.length, "comment");
      break;
    }
    if (ch === '"') {
      const start2 = i++;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += Math.min(2, line.length - i);
          continue;
        }
        if (line[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      push(start2, i, "string");
      afterColon = false;
      continue;
    }
    if (line.startsWith("><<", i)) {
      push(i, i + 3, "operator");
      i += 3;
      afterColon = false;
      continue;
    }
    if (line.startsWith("<<", i) || line.startsWith(">>", i)) {
      push(i, i + 2, "operator");
      i += 2;
      afterColon = false;
      continue;
    }
    if (ch === ">" || ch === "<" || ch === "+") {
      push(i, i + 1, "operator");
      i++;
      afterColon = false;
      continue;
    }
    if (ch && "{}(),;:".includes(ch)) {
      push(i, i + 1, "punctuation");
      afterColon = ch === ":";
      i++;
      continue;
    }
    if (ch === "`") {
      const start2 = i++;
      while (i < line.length && line[i] !== "`") i++;
      const closed = i < line.length && line[i] === "`";
      if (closed) i++;
      if (afterColon) {
        push(start2, i, "property");
        afterColon = false;
      } else {
        const inner = line.slice(start2 + 1, closed ? i - 1 : i);
        const tag = /\.(?:lsc|lash)$/i.test(inner) ? "stage" : "path";
        pushWithVars(start2, i, tag);
      }
      continue;
    }
    const start = i;
    while (i < line.length && !DELIMITERS.test(line[i])) i++;
    if (i === start) {
      i++;
      continue;
    }
    const word = line.slice(start, i);
    if (afterColon) {
      push(start, i, "property");
      afterColon = false;
    } else if (KEYWORDS.has(word)) {
      push(start, i, "keyword");
    } else if (STANDALONE_VAR.test(word)) {
      push(start, i, "variable");
    } else {
      const tag = /\.(?:lsc|lash)$/i.test(word) ? "stage" : "path";
      pushWithVars(start, i, tag);
    }
  }
  return tokens;
}

// src/lash/visual-types.ts
var FOLDER_NOTE_PATTERN = /^(?:(.+)\/)?(\*|\$[a-zA-Z_][a-zA-Z_0-9]*)\.md$/i;
var NAMED_VAR_EXACT = /^\$[a-zA-Z_][a-zA-Z_0-9]*$/;
var POSITIONAL_ARG_EXACT = /^\$(\d+)$/;
var idCounter = 0;
function nextVisualId(prefix = "v") {
  return `${prefix}${++idCounter}`;
}
function normalizeBindingName(raw3) {
  const trimmed = raw3.trim();
  if (!trimmed || trimmed === "*") return "*";
  const withoutDollar = trimmed.startsWith("$") ? trimmed.slice(1) : trimmed;
  const cleaned = withoutDollar.replace(/[^a-zA-Z0-9_]/g, "");
  if (!cleaned || !/^[a-zA-Z_]/.test(cleaned)) return "*";
  return `$${cleaned}`;
}
function parseFolderNotePattern(path6) {
  const match = FOLDER_NOTE_PATTERN.exec(path6);
  if (!match) return null;
  const folder = match[1] ?? "/";
  if (/[$*]/.test(folder)) return null;
  return { folder, binding: match[2] };
}
function buildFolderNotePattern(folder, binding) {
  const cleanBinding = normalizeBindingName(binding);
  if (folder.trim() === "/") return `${cleanBinding}.md`;
  const cleanFolder = folder.replace(/^\/+|\/+$/g, "");
  return cleanFolder ? `${cleanFolder}/${cleanBinding}.md` : `${cleanBinding}.md`;
}
function sourceOwnerHint(source) {
  if (source.kind === "folder-notes") return normalizeBindingName(source.binding);
  if (source.kind === "binding") return source.name;
  if (source.kind === "file") return source.path;
  return void 0;
}

// src/lash/visual-parse.ts
function formatField(field) {
  const key2 = formatLashToken(field.key);
  return field.owner ? `${formatLashToken(field.owner)}:${key2}` : `:${key2}`;
}
function astExprToLash(expr) {
  switch (expr.kind) {
    case "text":
      return JSON.stringify(expr.value);
    case "ref":
      return formatLashToken(expr.name);
    case "property":
      return formatField(expr.field);
    case "lexer":
      return `lexer(${formatField(expr.keys)}, ${formatField(expr.values)})`;
    case "call":
      return `${formatLashToken(expr.callee)}(${expr.args.map(astExprToLash).join(", ")})`;
    case "note": {
      if (!expr.assignments.length) return "{}";
      const lines = expr.assignments.map((a) => {
        const targets = (a.fields ?? [a.field]).map(formatField).join(", ");
        return `  ${astExprToLash(a.value)} >> ${targets}`;
      });
      return `{
${lines.join("\n")}
}`;
    }
    case "merge": {
      const left = expr.left.kind === "pipe" ? `(${astExprToLash(expr.left)})` : astExprToLash(expr.left);
      const right = expr.right.kind === "pipe" ? `(${astExprToLash(expr.right)})` : astExprToLash(expr.right);
      return `${left} + ${right}`;
    }
    case "pipe": {
      const input = astExprToLash(expr.input);
      const stage = expr.stage.kind === "pipe" ? `(${astExprToLash(expr.stage)})` : astExprToLash(expr.stage);
      return `${input} > ${stage}`;
    }
  }
}
function parseMiniExpr(expr, baseOwner) {
  const stages = [];
  let cur = expr;
  while (cur.kind === "pipe") {
    const st = cur.stage;
    if (st.kind === "ref" && st.name === "print") {
      stages.unshift({ id: nextVisualId("ms"), kind: "print" });
    } else if (st.kind === "ref" && /\.lsc$/i.test(st.name)) {
      stages.unshift({ id: nextVisualId("ms"), kind: "lsc", file: st.name });
    } else if (st.kind === "ref" && /\.lash$/i.test(st.name)) {
      stages.unshift({ id: nextVisualId("ms"), kind: "lash", script: st.name });
    } else if (st.kind === "lexer") {
      stages.unshift({
        id: nextVisualId("ms"),
        kind: "lexer",
        folder: st.keys.owner,
        keyProperty: st.keys.key,
        valueFolder: st.values.owner,
        valueProperty: st.values.key
      });
    } else {
      stages.unshift({ id: nextVisualId("ms"), kind: "raw", code: astExprToLash(st) });
    }
    cur = cur.input;
  }
  let source;
  if (cur.kind === "text") {
    source = { kind: "text", value: cur.value };
  } else if (cur.kind === "ref" && POSITIONAL_ARG_EXACT.test(cur.name)) {
    source = { kind: "arg", index: Number(cur.name.slice(1)) };
  } else if (cur.kind === "property") {
    const owner = cur.field.owner;
    if (!owner || baseOwner && owner === baseOwner) {
      source = { kind: "base-property", property: cur.field.key };
    } else if (owner === "*" || NAMED_VAR_EXACT.test(owner)) {
      source = {
        kind: "file-property",
        targetKind: "binding",
        target: owner,
        property: cur.field.key
      };
    } else {
      source = {
        kind: "file-property",
        targetKind: "file",
        target: owner,
        property: cur.field.key
      };
    }
  } else if (cur.kind === "call" && cur.args.length === 0 && /\.lash$/i.test(cur.callee)) {
    source = { kind: "lash-call", script: cur.callee };
  } else if (cur.kind === "ref" && /\.lash$/i.test(cur.name)) {
    source = { kind: "lash-call", script: cur.name };
  } else {
    source = { kind: "raw", code: astExprToLash(cur) };
  }
  return { source, stages };
}
function parsePropertyFlows(expr, baseOwner) {
  const allFields = expr.assignments.flatMap((a) => a.fields ?? [a.field]);
  const owners = new Set(allFields.map((f) => f.owner).filter(Boolean));
  const commonOwner = owners.size === 1 ? [...owners][0] : baseOwner;
  const flows = expr.assignments.map((a) => {
    const mini = parseMiniExpr(a.value, commonOwner);
    const targets = a.fields ?? [a.field];
    const destinations = targets.map((field) => {
      const isSameInPlace = mini.source.kind === "base-property" && mini.source.property === field.key && mini.stages.length > 0;
      return isSameInPlace ? { kind: "same" } : { kind: "property", property: field.key };
    });
    return {
      id: nextVisualId("pf"),
      source: mini.source,
      stages: mini.stages,
      destinations
    };
  });
  return { owner: owners.size === 1 ? [...owners][0] : void 0, flows };
}
function parseVisualSource(expr) {
  if (expr.kind === "text") return { kind: "text", value: expr.value };
  if (expr.kind === "ref") {
    if (POSITIONAL_ARG_EXACT.test(expr.name)) {
      return { kind: "arg", index: Number(expr.name.slice(1)) };
    }
    if (NAMED_VAR_EXACT.test(expr.name)) {
      return { kind: "binding", name: expr.name };
    }
    if (/\.lash$/i.test(expr.name)) {
      return { kind: "lash-call", script: expr.name, args: [] };
    }
    const folderMatch = parseFolderNotePattern(expr.name);
    if (folderMatch) {
      return { kind: "folder-notes", folder: folderMatch.folder, binding: folderMatch.binding };
    }
    if (!/[$*]/.test(expr.name) && /\.md$/i.test(expr.name)) {
      return { kind: "file", path: expr.name };
    }
    return { kind: "raw", code: astExprToLash(expr) };
  }
  if (expr.kind === "call" && /\.lash$/i.test(expr.callee)) {
    return {
      kind: "lash-call",
      script: expr.callee,
      args: expr.args.map((arg) => parseMiniExpr(arg))
    };
  }
  if (expr.kind === "property") {
    const { owner, key: key2 } = expr.field;
    if (NAMED_VAR_EXACT.test(owner)) {
      return { kind: "property", targetKind: "binding", target: owner, binding: owner, property: key2 };
    }
    const folderMatch = parseFolderNotePattern(owner);
    if (folderMatch) {
      return {
        kind: "property",
        targetKind: "folder",
        target: folderMatch.folder,
        binding: folderMatch.binding,
        property: key2
      };
    }
    if (owner && !/[$*]/.test(owner)) {
      return { kind: "property", targetKind: "file", target: owner, binding: "*", property: key2 };
    }
    return { kind: "raw", code: astExprToLash(expr) };
  }
  if (expr.kind === "note") {
    const { flows } = parsePropertyFlows(expr);
    return { kind: "new-note", flows };
  }
  return { kind: "raw", code: astExprToLash(expr) };
}
function sourceTargetSpec(source, steps) {
  const firstProp = steps[0]?.kind === "select-property" ? steps[0].property : null;
  if (source.kind === "folder-notes") {
    const path6 = buildFolderNotePattern(source.folder, source.binding);
    return firstProp ? { kind: "property", owner: path6, key: firstProp } : { kind: "file", path: path6 };
  }
  if (source.kind === "file") {
    return firstProp ? { kind: "property", owner: source.path, key: firstProp } : { kind: "file", path: source.path };
  }
  if (source.kind === "binding") {
    return firstProp ? { kind: "property", owner: source.name, key: firstProp } : { kind: "file", path: source.name };
  }
  if (source.kind === "property") {
    const owner = source.targetKind === "folder" ? buildFolderNotePattern(source.target, source.binding) : source.target;
    return { kind: "property", owner, key: source.property };
  }
  return null;
}
function parseVisualDestination(dest, sources, steps) {
  const srcSpec = sources.length === 1 ? sourceTargetSpec(sources[0], steps) : null;
  if (dest.kind === "file") {
    if (srcSpec?.kind === "file" && srcSpec.path === dest.path) {
      return { kind: "in-place" };
    }
    const folderMatch2 = parseFolderNotePattern(dest.path);
    if (folderMatch2) {
      return { kind: "folder-notes", folder: folderMatch2.folder, binding: folderMatch2.binding };
    }
    if (!/[$*]/.test(dest.path)) {
      return { kind: "file", path: dest.path };
    }
    return { kind: "raw", code: formatLashToken(dest.path) };
  }
  if (srcSpec?.kind === "property" && srcSpec.owner === dest.field.owner && srcSpec.key === dest.field.key) {
    return { kind: "in-place" };
  }
  const { owner, key: key2 } = dest.field;
  if (NAMED_VAR_EXACT.test(owner) || owner === "*") {
    return { kind: "property", targetKind: "binding", target: owner, binding: owner, property: key2 };
  }
  const folderMatch = parseFolderNotePattern(owner);
  if (folderMatch) {
    return {
      kind: "property",
      targetKind: "folder",
      target: folderMatch.folder,
      binding: folderMatch.binding,
      property: key2
    };
  }
  if (owner && !/[$*]/.test(owner)) {
    return { kind: "property", targetKind: "file", target: owner, binding: "*", property: key2 };
  }
  return { kind: "raw", code: formatField(dest.field) };
}
function parseStepChain(chain, ownerHint) {
  const steps = [];
  for (const item of chain) {
    if (item.op === "+") {
      if (item.expr.kind === "note") {
        const { owner, flows } = parsePropertyFlows(item.expr, ownerHint);
        steps.push({
          id: nextVisualId("s"),
          kind: "update-properties",
          mode: "merge",
          owner: owner ?? ownerHint,
          flows
        });
      } else if (item.expr.kind === "ref") {
        if (NAMED_VAR_EXACT.test(item.expr.name)) {
          steps.push({
            id: nextVisualId("s"),
            kind: "merge-note",
            targetKind: "binding",
            target: item.expr.name,
            binding: item.expr.name
          });
        } else {
          const folderMatch = parseFolderNotePattern(item.expr.name);
          if (folderMatch) {
            steps.push({
              id: nextVisualId("s"),
              kind: "merge-note",
              targetKind: "folder",
              target: folderMatch.folder,
              binding: folderMatch.binding
            });
          } else if (!/[$*]/.test(item.expr.name)) {
            steps.push({
              id: nextVisualId("s"),
              kind: "merge-note",
              targetKind: "file",
              target: item.expr.name,
              binding: "*"
            });
          } else {
            steps.push({
              id: nextVisualId("s"),
              kind: "raw-stage",
              op: "+",
              code: astExprToLash(item.expr)
            });
          }
        }
      } else {
        steps.push({
          id: nextVisualId("s"),
          kind: "raw-stage",
          op: "+",
          code: astExprToLash(item.expr)
        });
      }
      continue;
    }
    const stage = item.expr;
    if (stage.kind === "note") {
      const { owner, flows } = parsePropertyFlows(stage);
      steps.push({
        id: nextVisualId("s"),
        kind: "update-properties",
        mode: "pipe",
        owner,
        flows
      });
    } else if (stage.kind === "lexer") {
      steps.push({
        id: nextVisualId("s"),
        kind: "lexer",
        folder: stage.keys.owner,
        keyProperty: stage.keys.key,
        valueFolder: stage.values.owner,
        valueProperty: stage.values.key
      });
    } else if (stage.kind === "ref" && stage.name === "print") {
      steps.push({ id: nextVisualId("s"), kind: "print" });
    } else if (stage.kind === "ref" && /\.lsc$/i.test(stage.name)) {
      steps.push({ id: nextVisualId("s"), kind: "lsc", file: stage.name });
    } else if (stage.kind === "ref" && /\.lash$/i.test(stage.name)) {
      steps.push({ id: nextVisualId("s"), kind: "lash", script: stage.name, args: [] });
    } else if (stage.kind === "call" && /\.lash$/i.test(stage.callee)) {
      steps.push({
        id: nextVisualId("s"),
        kind: "lash",
        script: stage.callee,
        args: stage.args.map((arg) => parseMiniExpr(arg))
      });
    } else {
      steps.push({
        id: nextVisualId("s"),
        kind: "raw-stage",
        op: ">",
        code: astExprToLash(stage)
      });
    }
  }
  return steps;
}
function stripTrailingPrint(steps) {
  let hasTrailingPrint = false;
  while (steps.length > 0 && steps[steps.length - 1].kind === "print") {
    steps.pop();
    hasTrailingPrint = true;
  }
  return hasTrailingPrint;
}
function pipelineAstToVisual(pipeline) {
  if (pipeline.multiInputs) {
    const { sources: rawSources, merges, stages, inPlace, extraDestinations } = pipeline.multiInputs;
    const sources2 = rawSources.map(parseVisualSource);
    const chain2 = [
      ...merges.map((expr) => ({ op: "+", expr })),
      ...stages.map((expr) => ({ op: ">", expr }))
    ];
    const steps2 = parseStepChain(chain2);
    const hasTrailingPrint2 = stripTrailingPrint(steps2);
    const destinations2 = [];
    if (inPlace) destinations2.push({ kind: "in-place" });
    for (const dest of extraDestinations) {
      destinations2.push(parseVisualDestination(dest, sources2, steps2));
    }
    if (hasTrailingPrint2) destinations2.push({ kind: "print" });
    return {
      id: nextVisualId("p"),
      sources: sources2,
      steps: steps2,
      destinations: destinations2
    };
  }
  const chain = [];
  let cur = pipeline.value;
  while (cur.kind === "pipe" || cur.kind === "merge") {
    if (cur.kind === "pipe") {
      chain.unshift({ op: ">", expr: cur.stage });
      cur = cur.input;
    } else {
      chain.unshift({ op: "+", expr: cur.right });
      cur = cur.left;
    }
  }
  let sources;
  let initialSteps = [];
  if (cur.kind === "ref" && /\.lash$/i.test(cur.name)) {
    sources = [];
    initialSteps = [{ id: nextVisualId("s"), kind: "lash", script: cur.name, args: [] }];
  } else if (cur.kind === "call" && /\.lash$/i.test(cur.callee)) {
    sources = [];
    initialSteps = [
      {
        id: nextVisualId("s"),
        kind: "lash",
        script: cur.callee,
        args: cur.args.map((arg) => parseMiniExpr(arg))
      }
    ];
  } else {
    sources = [parseVisualSource(cur)];
  }
  const ownerHint = sources.length === 1 ? sourceOwnerHint(sources[0]) : void 0;
  const steps = [...initialSteps, ...parseStepChain(chain, ownerHint)];
  const hasTrailingPrint = stripTrailingPrint(steps);
  const rawDests = pipeline.destinations ?? (pipeline.destination ? [pipeline.destination] : []);
  const destinations = rawDests.map(
    (d) => parseVisualDestination(d, sources, steps)
  );
  if (hasTrailingPrint) destinations.push({ kind: "print" });
  return {
    id: nextVisualId("p"),
    sources,
    steps,
    destinations
  };
}
function lashToVisual(source) {
  if (!source.trim()) return { pipelines: [] };
  const ast = parseLash(source);
  return { pipelines: ast.map(pipelineAstToVisual) };
}

// src/lash/render.ts
function el2(tagName, properties, children = []) {
  return { type: "element", tagName, properties, children };
}
function txt2(value) {
  return { type: "text", value };
}
function fileChip(vaultPath, kindClass, resolveFileHref) {
  const href = resolveFileHref?.(vaultPath);
  if (href) {
    return el2(
      "a",
      {
        href,
        className: ["langscape-lash-chip", kindClass, "internal", "internal-link"]
      },
      [txt2(vaultPath)]
    );
  }
  return el2("code", { className: ["langscape-lash-chip", kindClass] }, [txt2(vaultPath)]);
}
function renderMiniSource(source, opts) {
  if (!source) return el2("span", { className: ["langscape-lash-muted"] }, [txt2("(input)")]);
  switch (source.kind) {
    case "base-property":
      return el2("span", { className: ["langscape-lash-inline"] }, [
        el2("span", { className: ["langscape-lash-tag"] }, [txt2("property")]),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(source.property)])
      ]);
    case "text":
      return el2("code", { className: ["langscape-lash-chip", "is-string"] }, [
        txt2(JSON.stringify(source.value))
      ]);
    case "arg":
      return el2("code", { className: ["langscape-lash-chip", "is-var"] }, [txt2(`$${source.index}`)]);
    case "file-property":
      return el2("span", { className: ["langscape-lash-inline"] }, [
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [txt2(source.target)]),
        txt2(":"),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(source.property)])
      ]);
    case "lash-call":
      return fileChip(source.script, "is-stage", opts.resolveFileHref);
    case "raw":
      return el2("code", { className: ["langscape-lash-chip"] }, [txt2(source.code)]);
  }
}
function renderMiniStage(stage, opts) {
  switch (stage.kind) {
    case "lsc":
      return el2("span", { className: ["langscape-lash-inline"] }, [
        el2("span", { className: ["langscape-lash-tag", "is-stage"] }, [txt2("Lexurgy")]),
        fileChip(stage.file, "is-stage", opts.resolveFileHref)
      ]);
    case "lexer":
      return el2("span", { className: ["langscape-lash-inline"] }, [
        el2("span", { className: ["langscape-lash-tag", "is-keyword"] }, [txt2("Lexer")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt2(`${stage.folder}:${stage.keyProperty} \u2192 ${stage.valueFolder ?? stage.folder}:${stage.valueProperty}`)
        ])
      ]);
    case "lash":
      return el2("span", { className: ["langscape-lash-inline"] }, [
        el2("span", { className: ["langscape-lash-tag", "is-stage"] }, [txt2("Lash")]),
        fileChip(stage.script, "is-stage", opts.resolveFileHref)
      ]);
    case "print":
      return el2("span", { className: ["langscape-lash-tag", "is-keyword"] }, [txt2("print")]);
    case "raw":
      return el2("code", { className: ["langscape-lash-chip"] }, [txt2(stage.code)]);
  }
}
function renderMiniExpr(expr, opts) {
  const parts = [renderMiniSource(expr.source, opts)];
  for (const st of expr.stages) {
    parts.push(el2("span", { className: ["langscape-lash-arrow-inline"] }, [txt2("\u203A")]));
    parts.push(renderMiniStage(st, opts));
  }
  return el2("span", { className: ["langscape-lash-mini-expr"] }, parts);
}
function renderPropDest(dest) {
  if (dest.kind === "same") {
    return el2("span", { className: ["langscape-lash-tag", "is-dest"] }, [txt2("in-place")]);
  }
  return el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(dest.property)]);
}
function renderPropertyFlow(flow, opts) {
  const parts = [];
  if (flow.source) {
    parts.push(renderMiniSource(flow.source, opts));
  }
  for (const st of flow.stages) {
    if (parts.length > 0) {
      parts.push(el2("span", { className: ["langscape-lash-arrow-inline"] }, [txt2("\u2192")]));
    }
    parts.push(renderMiniStage(st, opts));
  }
  if (flow.destinations.length > 0) {
    if (parts.length > 0) {
      parts.push(el2("span", { className: ["langscape-lash-arrow-inline"] }, [txt2("\u21D2")]));
    }
    for (let i = 0; i < flow.destinations.length; i++) {
      if (i > 0) parts.push(txt2(", "));
      parts.push(renderPropDest(flow.destinations[i]));
    }
  }
  return el2("div", { className: ["langscape-lash-subflow"] }, parts);
}
function renderSourceBlock(source, opts) {
  switch (source.kind) {
    case "folder-notes": {
      const folderLabel = source.folder ? `${source.folder}/` : "";
      const bind = source.binding && source.binding !== "*" ? `$${source.binding}` : "*";
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Folder notes")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt2(`${folderLabel}${bind}.md`)
        ])
      ]);
    }
    case "file":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Note")]),
        fileChip(source.path, "is-path", opts.resolveFileHref)
      ]);
    case "property": {
      const target = source.targetKind === "folder" ? `${source.target ? `${source.target}/` : ""}${source.binding && source.binding !== "*" ? `$${source.binding}` : "*"}.md` : source.target;
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Property")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [txt2(target)]),
        txt2(":"),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(source.property)])
      ]);
    }
    case "binding":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Binding")]),
        el2("code", { className: ["langscape-lash-chip", "is-var"] }, [txt2(`$${source.name}`)])
      ]);
    case "new-note":
      return el2("div", { className: ["langscape-lash-block", "is-source", "is-nested"] }, [
        el2("div", { className: ["langscape-lash-block-head"] }, [
          el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("New note")])
        ]),
        el2(
          "div",
          { className: ["langscape-lash-subflows"] },
          source.flows.map((f) => renderPropertyFlow(f, opts))
        )
      ]);
    case "text":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Text")]),
        el2("code", { className: ["langscape-lash-chip", "is-string"] }, [
          txt2(JSON.stringify(source.value))
        ])
      ]);
    case "arg":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Argument")]),
        el2("code", { className: ["langscape-lash-chip", "is-var"] }, [txt2(`$${source.index}`)])
      ]);
    case "lash-call":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Run Lash")]),
        fileChip(source.script, "is-stage", opts.resolveFileHref),
        ...source.args.map((arg) => renderMiniExpr(arg, opts))
      ]);
    case "raw":
      return el2("div", { className: ["langscape-lash-block", "is-source"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Expression")]),
        el2("code", { className: ["langscape-lash-chip"] }, [txt2(source.code)])
      ]);
  }
}
function renderStepBlock(step, opts) {
  switch (step.kind) {
    case "select-property":
      return el2("div", { className: ["langscape-lash-block", "is-step"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Select property")]),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(step.property)])
      ]);
    case "update-properties":
      return el2("div", { className: ["langscape-lash-block", "is-step", "is-nested"] }, [
        el2("div", { className: ["langscape-lash-block-head"] }, [
          el2("span", { className: ["langscape-lash-block-kind"] }, [
            txt2(step.mode === "merge" ? "Merge properties" : "Update properties")
          ]),
          ...step.owner ? [el2("code", { className: ["langscape-lash-chip", "is-var"] }, [txt2(step.owner)])] : []
        ]),
        el2(
          "div",
          { className: ["langscape-lash-subflows"] },
          step.flows.map((f) => renderPropertyFlow(f, opts))
        )
      ]);
    case "merge-note": {
      const label = step.targetKind === "folder" ? `${step.target ? `${step.target}/` : ""}${step.binding && step.binding !== "*" ? `$${step.binding}` : "*"}.md` : step.target;
      return el2("div", { className: ["langscape-lash-block", "is-step"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Merge note")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [txt2(label)])
      ]);
    }
    case "lsc":
      return el2("div", { className: ["langscape-lash-block", "is-step", "is-stage"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Sound changes")]),
        fileChip(step.file, "is-stage", opts.resolveFileHref)
      ]);
    case "lexer":
      return el2("div", { className: ["langscape-lash-block", "is-step"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Dictionary lexer")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt2(`${step.folder}:${step.keyProperty}`)
        ]),
        el2("span", { className: ["langscape-lash-arrow-inline"] }, [txt2("\u2192")]),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [
          txt2(`${step.valueFolder ?? step.folder}:${step.valueProperty}`)
        ])
      ]);
    case "lash":
      return el2("div", { className: ["langscape-lash-block", "is-step", "is-stage"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Lash script")]),
        fileChip(step.script, "is-stage", opts.resolveFileHref),
        ...step.args.map((arg) => renderMiniExpr(arg, opts))
      ]);
    case "print":
      return el2("div", { className: ["langscape-lash-block", "is-step"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Print")])
      ]);
    case "raw-stage":
      return el2("div", { className: ["langscape-lash-block", "is-step"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [
          txt2(step.op === "+" ? "Merge" : "Stage")
        ]),
        el2("code", { className: ["langscape-lash-chip"] }, [txt2(step.code)])
      ]);
  }
}
function renderDestinationBlock(dest, opts) {
  switch (dest.kind) {
    case "in-place":
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Save in place")]),
        el2("code", { className: ["langscape-lash-chip", "is-op"] }, [txt2("><<")])
      ]);
    case "print":
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Output")]),
        el2("code", { className: ["langscape-lash-chip", "is-keyword"] }, [txt2("print")])
      ]);
    case "folder-notes": {
      const folderLabel = dest.folder ? `${dest.folder}/` : "";
      const bind = dest.binding && dest.binding !== "*" ? `$${dest.binding}` : "*";
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Save to folder")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt2(`${folderLabel}${bind}.md`)
        ])
      ]);
    }
    case "file":
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Save to note")]),
        fileChip(dest.path, "is-path", opts.resolveFileHref)
      ]);
    case "property": {
      const target = dest.targetKind === "folder" ? `${dest.target ? `${dest.target}/` : ""}${dest.binding && dest.binding !== "*" ? `$${dest.binding}` : "*"}.md` : dest.target;
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Save to property")]),
        el2("code", { className: ["langscape-lash-chip", "is-path"] }, [txt2(target)]),
        txt2(":"),
        el2("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt2(dest.property)])
      ]);
    }
    case "raw":
      return el2("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el2("span", { className: ["langscape-lash-block-kind"] }, [txt2("Save to")]),
        el2("code", { className: ["langscape-lash-chip"] }, [txt2(dest.code)])
      ]);
  }
}
function renderPipelineCard(pipeline, index2, total, opts) {
  const nodes = [];
  if (total > 1) {
    nodes.push(
      el2("div", { className: ["langscape-lash-pipeline-title"] }, [txt2(`Pipeline ${index2 + 1}`)])
    );
  }
  const flowChildren = [];
  const pushArrow = () => {
    if (flowChildren.length > 0) {
      flowChildren.push(
        el2("div", { className: ["langscape-lash-connector"], ariaHidden: "true" }, [txt2("\u2193")])
      );
    }
  };
  if (pipeline.sources.length > 0) {
    flowChildren.push(
      el2(
        "div",
        { className: ["langscape-lash-row"] },
        pipeline.sources.map((s) => renderSourceBlock(s, opts))
      )
    );
  }
  for (const step of pipeline.steps) {
    pushArrow();
    flowChildren.push(renderStepBlock(step, opts));
  }
  if (pipeline.destinations.length > 0) {
    pushArrow();
    flowChildren.push(
      el2(
        "div",
        { className: ["langscape-lash-row"] },
        pipeline.destinations.map((d) => renderDestinationBlock(d, opts))
      )
    );
  }
  nodes.push(el2("div", { className: ["langscape-lash-flow"] }, flowChildren));
  return el2("section", { className: ["langscape-lash-pipeline"] }, nodes);
}
function buildLashCodeHast(source) {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const lineNodes = lines.map((line, idx) => {
    const tokens = tokenizeLashLine(line);
    const spans = [];
    let cursor = 0;
    for (const tok of tokens) {
      if (tok.from > cursor) spans.push(txt2(line.slice(cursor, tok.from)));
      spans.push(
        el2("span", { className: [LASH_TOKEN_CLASS[tok.tag]] }, [txt2(line.slice(tok.from, tok.to))])
      );
      cursor = tok.to;
    }
    if (cursor < line.length) spans.push(txt2(line.slice(cursor)));
    if (spans.length === 0) spans.push(txt2(" "));
    return el2("div", { className: ["langscape-code-line"] }, [
      el2("span", { className: ["langscape-code-ln"], ariaHidden: "true" }, [txt2(String(idx + 1))]),
      el2("span", { className: ["langscape-code-text"] }, spans)
    ]);
  });
  return el2("pre", { className: ["langscape-code-pre", "langscape-lash-code"] }, [
    el2("code", {}, lineNodes)
  ]);
}
function buildLashHast(source, opts = {}) {
  let visualPipelines = [];
  let parseError = null;
  try {
    parseLash(source);
    const script = lashToVisual(source);
    visualPipelines = script.pipelines.filter(
      (p2) => p2.sources.length > 0 || p2.steps.length > 0 || p2.destinations.length > 0
    );
  } catch (error) {
    parseError = error instanceof Error ? error.message : String(error);
  }
  const hasVisual = visualPipelines.length > 0 && !parseError;
  const headerChildren = [
    el2("div", { className: ["langscape-view-ident"] }, [
      el2("span", { className: ["langscape-view-badge"] }, [txt2("Lash automation")]),
      ...opts.embedded && opts.title ? [el2("span", { className: ["langscape-view-title"] }, [txt2(opts.title)])] : []
    ]),
    el2("div", { className: ["langscape-view-controls"] }, [
      ...hasVisual ? [
        el2(
          "div",
          { className: ["langscape-view-tabs"], role: "tablist", ariaLabel: "Lash view mode" },
          [
            el2(
              "button",
              {
                type: "button",
                role: "tab",
                className: ["langscape-view-tab", "is-active"],
                ariaSelected: "true",
                dataLangscapeLashTab: "visual"
              },
              [txt2("Visual")]
            ),
            el2(
              "button",
              {
                type: "button",
                role: "tab",
                className: ["langscape-view-tab"],
                ariaSelected: "false",
                dataLangscapeLashTab: "code"
              },
              [txt2("Code")]
            )
          ]
        )
      ] : [],
      el2(
        "button",
        {
          type: "button",
          className: ["langscape-copy-btn"],
          dataLangscapeCopy: "true"
        },
        [txt2("Copy")]
      )
    ])
  ];
  const panels = [];
  if (hasVisual) {
    panels.push(
      el2(
        "div",
        {
          className: ["langscape-lash-panel", "is-active"],
          dataLangscapeLashPanel: "visual"
        },
        visualPipelines.map(
          (pipeline, idx) => renderPipelineCard(pipeline, idx, visualPipelines.length, opts)
        )
      )
    );
  }
  panels.push(
    el2(
      "div",
      {
        className: ["langscape-lash-panel", ...hasVisual ? [] : ["is-active"]],
        dataLangscapeLashPanel: "code",
        ...hasVisual ? { hidden: true } : {}
      },
      [
        ...parseError ? [el2("div", { className: ["langscape-lash-note"] }, [txt2(`Syntax note: ${parseError}`)])] : [],
        buildLashCodeHast(source)
      ]
    )
  );
  panels.push(
    el2("code", { className: ["langscape-copy-source"], hidden: true }, [
      txt2(source.replace(/^\uFEFF/, ""))
    ])
  );
  return el2(
    "div",
    {
      className: ["langscape-lash-root", ...opts.embedded ? ["is-embedded"] : []],
      dataLangscapeLashRoot: "true"
    },
    [el2("div", { className: ["langscape-view-header"] }, headerChildren), ...panels]
  );
}

// src/lexurgy/highlight.ts
var DECLARATIONS = /^(Feature|Diacritic|Symbol|Class|Element|Syllables|Deromanizer|Romanizer)\b/i;
var RULE_HEADER = /^([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\s*:/;
var BLOCK_TYPE = /^(Then|Else)\b\s*:/i;
var NAME = /^[A-Za-z0-9_]+/;
function tokenizeLexurgyLine(line, state) {
  const tokens = [];
  const push = (from, to, tag) => {
    if (to > from) tokens.push({ from, to, tag });
  };
  const commentAt = findComment(line);
  const limit = commentAt >= 0 ? commentAt : line.length;
  let i = 0;
  while (i < limit && (line[i] === " " || line[i] === "	")) i++;
  const statementStart = i;
  const rest = line.slice(i, limit);
  state.decl = void 0;
  const declaration = DECLARATIONS.exec(rest);
  if (declaration) {
    const keyword = declaration[1];
    push(statementStart, statementStart + keyword.length, "keyword");
    state.decl = keyword.toLowerCase();
    i = statementStart + keyword.length;
    i = tokenizeDeclarationPrefix(line, i, limit, state, push);
  } else {
    const blockMatch = BLOCK_TYPE.exec(rest);
    if (blockMatch) {
      const keyword = blockMatch[1];
      push(statementStart, statementStart + keyword.length, "keyword");
      i = statementStart + keyword.length;
      while (i < limit && (line[i] === " " || line[i] === "	")) i++;
      if (line[i] === ":") {
        push(i, i + 1, "punctuation");
        i++;
      }
    } else {
      const header = RULE_HEADER.exec(rest);
      if (header) {
        const name = header[1];
        push(statementStart, statementStart + name.length, "ruleName");
        i = statementStart + name.length;
        while (i < limit && (line[i] === " " || line[i] === "	")) i++;
        if (line[i] === ":") {
          push(i, i + 1, "punctuation");
          i++;
        }
        state.decl = void 0;
      }
    }
  }
  scanExpression(line, i, limit, state, push);
  if (commentAt >= 0) push(commentAt, line.length, "comment");
  return tokens;
}
function tokenizeDeclarationPrefix(line, start, limit, state, push) {
  let i = start;
  const skip = () => {
    while (i < limit && (line[i] === " " || line[i] === "	")) i++;
  };
  skip();
  switch (state.decl) {
    case "feature": {
      const modifier = /^\((Syllable|syllable)\)/.exec(line.slice(i, limit));
      if (modifier) {
        push(i, i + modifier[0].length, "keyword");
        i += modifier[0].length;
        return i;
      }
      if (line[i] === "+" || line[i] === "-") return i;
      const name = NAME.exec(line.slice(i, limit));
      if (name) {
        push(i, i + name[0].length, "featureName");
        i += name[0].length;
      }
      return i;
    }
    case "symbol":
    case "diacritic": {
      while (i < limit && line[i] !== "[") {
        while (i < limit && (line[i] === " " || line[i] === "	")) i++;
        if (i >= limit || line[i] === "[") break;
        if (line[i] === ",") {
          push(i, i + 1, "punctuation");
          i++;
          continue;
        }
        const symbolStart = i;
        while (i < limit && line[i] !== "," && line[i] !== "[") i++;
        let end = i;
        while (end > symbolStart && /[ \t]/.test(line[end - 1])) end--;
        push(symbolStart, end, "symbol");
      }
      return i;
    }
    case "class": {
      const name = NAME.exec(line.slice(i, limit));
      if (name) {
        push(i, i + name[0].length, "elementName");
        i += name[0].length;
      }
      return i;
    }
    case "element": {
      const name = NAME.exec(line.slice(i, limit));
      if (name) {
        push(i, i + name[0].length, "elementName");
        i += name[0].length;
      }
      return i;
    }
    case "romanizer":
    case "deromanizer": {
      if (line[i] === "-") {
        push(i, i + 1, "operator");
        i++;
        skip();
        const ruleName = NAME.exec(line.slice(i, limit))?.[0];
        if (ruleName) {
          push(i, i + ruleName.length, "ruleName");
          i += ruleName.length;
        }
      }
      skip();
      const literal = /^Literal\b/i.exec(line.slice(i, limit));
      if (literal) {
        push(i, i + literal[0].length, "keyword");
        i += literal[0].length;
      }
      return i;
    }
    default:
      return i;
  }
}
function scanExpression(line, start, limit, state, push) {
  let i = start;
  while (i < limit) {
    const ch = line[i];
    if (ch === " " || ch === "	") {
      i++;
      continue;
    }
    if (ch === "[") {
      push(i, i + 1, "punctuation");
      state.matrixDepth++;
      i++;
      continue;
    }
    if (ch === "]") {
      push(i, i + 1, "punctuation");
      state.matrixDepth = Math.max(0, state.matrixDepth - 1);
      i++;
      continue;
    }
    if (ch === "{") {
      push(i, i + 1, "punctuation");
      state.braceDepth++;
      i++;
      continue;
    }
    if (ch === "}") {
      push(i, i + 1, "punctuation");
      state.braceDepth = Math.max(0, state.braceDepth - 1);
      i++;
      continue;
    }
    if (ch === "(") {
      push(i, i + 1, "punctuation");
      if (state.decl === "feature") state.featureListDepth++;
      i++;
      continue;
    }
    if (ch === ")") {
      push(i, i + 1, "punctuation");
      state.featureListDepth = Math.max(0, state.featureListDepth - 1);
      i++;
      continue;
    }
    if (ch === "," || ch === ":") {
      push(i, i + 1, "punctuation");
      i++;
      continue;
    }
    if (state.matrixDepth > 0 || state.featureListDepth > 0) {
      const signed = /^[+-][A-Za-z0-9_]+/.exec(line.slice(i, limit));
      if (signed) {
        push(i, i + signed[0].length, "featureValue");
        i += signed[0].length;
        continue;
      }
      const capture2 = /^\$[A-Za-z0-9_]+/.exec(line.slice(i, limit));
      if (capture2) {
        push(i, i + capture2[0].length, "capture");
        i += capture2[0].length;
        continue;
      }
      if (ch === "!" || ch === "*" || ch === "$") {
        push(i, i + 1, "operator");
        i++;
        continue;
      }
      const name2 = NAME.exec(line.slice(i, limit));
      if (name2) {
        push(i, i + name2[0].length, "featureValue");
        i += name2[0].length;
        continue;
      }
      push(i, i + 1, "operator");
      i++;
      continue;
    }
    if (state.decl === "feature" && (ch === "+" || ch === "-")) {
      const signed = /^[+-][A-Za-z0-9_]+/.exec(line.slice(i, limit));
      if (signed) {
        push(i, i + signed[0].length, "featureValue");
        i += signed[0].length;
        continue;
      }
    }
    const capture = /^~?\$\.?\d+/.exec(line.slice(i, limit));
    if (capture) {
      push(i, i + capture[0].length, "capture");
      i += capture[0].length;
      continue;
    }
    if (ch === "$") {
      const len = line[i + 1] === "$" ? 2 : 1;
      push(i, i + len, "operator");
      i += len;
      continue;
    }
    if (ch === "@") {
      const name2 = /^@[A-Za-z0-9_-]+/.exec(line.slice(i, limit));
      if (name2) {
        push(i, i + name2[0].length, "elementRef");
        i += name2[0].length;
        continue;
      }
    }
    if (ch === "=") {
      const arrow = /^(?:<=>|=>|==>|->|<=)/.exec(line.slice(i, limit));
      if (arrow) {
        push(i, i + arrow[0].length, "operator");
        i += arrow[0].length;
        continue;
      }
    }
    if (ch === "/") {
      const len = line[i + 1] === "/" ? 2 : 1;
      push(i, i + len, "operator");
      i += len;
      continue;
    }
    if (ch === "&") {
      const len = line[i + 1] === "!" ? 2 : 1;
      push(i, i + len, "operator");
      i += len;
      continue;
    }
    if (ch === "*") {
      const repeat = /^\*(?:\([^)]*\)|\d+)?/.exec(line.slice(i, limit));
      const len = repeat?.[0].length ?? 1;
      push(i, i + len, "operator");
      i += len;
      continue;
    }
    if (ch && "_!?.+->".includes(ch)) {
      push(i, i + 1, "operator");
      i++;
      continue;
    }
    if (ch === "\\") {
      i += Math.min(2, limit - i);
      continue;
    }
    if (ch && /[0-9]/.test(ch)) {
      const number3 = /^\d+(?:-\d+)?/.exec(line.slice(i, limit));
      const len = number3?.[0].length ?? 1;
      push(i, i + len, "number");
      i += len;
      continue;
    }
    const name = NAME.exec(line.slice(i, limit));
    if (name) {
      if (state.decl === "class" && state.braceDepth > 0) {
        push(i, i + name[0].length, "elementName");
      }
      i += name[0].length;
      continue;
    }
    const textStart = i;
    while (i < limit && !/[\s[\]{}()@$*!?/&<>+=,:."]/.test(line[i])) i++;
    if (i === textStart) i++;
    if (state.decl === "symbol" || state.decl === "diacritic") {
      push(textStart, i, "symbol");
    }
  }
}
function findComment(line) {
  for (let i = 0; i < line.length; i++) {
    if (line[i] !== "#") continue;
    let backslashes = 0;
    for (let j = i - 1; j >= 0 && line[j] === "\\"; j--) backslashes++;
    if (backslashes % 2 === 0) return i;
  }
  return -1;
}
function initialLexurgyState() {
  return {
    decl: void 0,
    matrixDepth: 0,
    featureListDepth: 0,
    braceDepth: 0
  };
}

// src/lexurgy/render.ts
function el3(tagName, properties, children = []) {
  return { type: "element", tagName, properties, children };
}
function txt3(value) {
  return { type: "text", value };
}
function buildLexurgyHast(source, opts = {}) {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const state = initialLexurgyState();
  const rules = [];
  const lineNodes = lines.map((line, idx) => {
    const tokens = tokenizeLexurgyLine(line, state);
    const spans = [];
    let cursor = 0;
    for (const tok of tokens) {
      if (tok.tag === "ruleName") {
        rules.push(line.slice(tok.from, tok.to));
      }
      if (tok.from > cursor) spans.push(txt3(line.slice(cursor, tok.from)));
      if (tok.tag === "text") {
        spans.push(txt3(line.slice(tok.from, tok.to)));
      } else {
        spans.push(
          el3("span", { className: [`langscape-syntax-${tok.tag}`] }, [
            txt3(line.slice(tok.from, tok.to))
          ])
        );
      }
      cursor = tok.to;
    }
    if (cursor < line.length) spans.push(txt3(line.slice(cursor)));
    if (spans.length === 0) spans.push(txt3(" "));
    return el3("div", { className: ["langscape-code-line"] }, [
      el3("span", { className: ["langscape-code-ln"], ariaHidden: "true" }, [txt3(String(idx + 1))]),
      el3("span", { className: ["langscape-code-text"] }, spans)
    ]);
  });
  const children = [
    el3("div", { className: ["langscape-view-header"] }, [
      el3("div", { className: ["langscape-view-ident"] }, [
        el3("span", { className: ["langscape-view-badge"] }, [txt3("Lexurgy sound changes")]),
        ...opts.embedded && opts.title ? [el3("span", { className: ["langscape-view-title"] }, [txt3(opts.title)])] : []
      ]),
      el3("div", { className: ["langscape-view-controls"] }, [
        el3(
          "button",
          { type: "button", className: ["langscape-copy-btn"], dataLangscapeCopy: "true" },
          [txt3("Copy")]
        )
      ])
    ])
  ];
  if (rules.length > 0) {
    children.push(
      el3("div", { className: ["langscape-lsc-rules"] }, [
        el3("span", { className: ["langscape-lsc-rules-label"] }, [
          txt3(`${rules.length} ${rules.length === 1 ? "rule" : "rules"}`)
        ]),
        ...rules.slice(0, 18).map((r) => el3("span", { className: ["langscape-lsc-rule-pill"] }, [txt3(r)])),
        ...rules.length > 18 ? [el3("span", { className: ["langscape-lsc-rule-pill"] }, [txt3(`+${rules.length - 18}`)])] : []
      ])
    );
  }
  children.push(
    el3("pre", { className: ["langscape-code-pre", "langscape-lsc-code"] }, [
      el3("code", {}, lineNodes)
    ])
  );
  children.push(
    el3("code", { className: ["langscape-copy-source"], hidden: true }, [
      txt3(source.replace(/^\uFEFF/, ""))
    ])
  );
  return el3(
    "div",
    {
      className: ["langscape-lsc-root", ...opts.embedded ? ["is-embedded"] : []],
      dataLangscapeLscRoot: "true"
    },
    children
  );
}

// src/pages/plugin.ts
var EMBED_LINE_RE = /^!\[\[([^\]|#]+?\.(phonstats|lash|lsc))(?:\|[^\]]*)?\]\]$/i;
function normalizePosix2(raw3) {
  return raw3.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}
function resolveInsideDir2(rootDir, relPath) {
  const cleaned = normalizePosix2(relPath.trim());
  if (!cleaned || cleaned.split("/").some((p2) => !p2 || p2 === "." || p2 === "..")) {
    return null;
  }
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(absRoot, cleaned);
  if (absTarget !== absRoot && !absTarget.startsWith(absRoot + path.sep)) {
    return null;
  }
  return absTarget;
}
function kindFromExtension(filePath) {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".phonstats")) return "phonstats";
  if (lower.endsWith(".lash")) return "lash";
  if (lower.endsWith(".lsc")) return "lexurgy";
  return null;
}
function isKindEnabled(kind, opts) {
  if (kind === "phonstats") return opts.enablePhonstats;
  if (kind === "lash") return opts.enableLash;
  return opts.enableLexurgy;
}
function basenameWithoutExt(filePath) {
  const name = filePath.slice(filePath.lastIndexOf("/") + 1);
  return name.replace(/\.(phonstats|lash|lsc)$/i, "") || name;
}
function makeFileLookup(allFiles, ext) {
  const map = /* @__PURE__ */ new Map();
  const lowerExt = ext.toLowerCase();
  for (const fp of allFiles) {
    const posix = normalizePosix2(fp);
    if (!posix.toLowerCase().endsWith(lowerExt)) continue;
    map.set(posix.toLowerCase(), posix);
    const slug = slugifyFilePath(posix);
    map.set(slug.toLowerCase(), posix);
    const base = posix.slice(posix.lastIndexOf("/") + 1).toLowerCase();
    if (!map.has(base)) map.set(base, posix);
  }
  return map;
}
function resolveVaultFileHref(currentSlug, allSlugs, allFiles) {
  const slugSet = new Set(allSlugs.map((s) => String(s)));
  const fileByLower = /* @__PURE__ */ new Map();
  for (const fp of allFiles) {
    const norm = normalizePosix2(fp);
    fileByLower.set(norm.toLowerCase(), norm);
  }
  return (vaultPath) => {
    const norm = normalizePosix2(vaultPath);
    const matched = fileByLower.get(norm.toLowerCase());
    if (!matched) return null;
    const targetSlug = slugifyFilePath(matched);
    if (!slugSet.has(String(targetSlug))) return null;
    return resolveRelative(currentSlug, targetSlug);
  };
}
function remarkLangscapeViews(opts) {
  return () => {
    return (tree, file) => {
      const embeds = file.data.langscapeViewEmbeds ?? [];
      const inlineBlocks = file.data.langscapeViewBlocks ?? [];
      const walk = (parent) => {
        if (!Array.isArray(parent.children)) return;
        for (let i = 0; i < parent.children.length; i++) {
          const child = parent.children[i];
          if (child.type === "code") {
            const lang = (child.lang ?? "").trim().toLowerCase();
            let kind = null;
            if (lang === "phonstats") kind = "phonstats";
            else if (lang === "lash") kind = "lash";
            else if (lang === "lsc" || lang === "lexurgy") kind = "lexurgy";
            if (kind && isKindEnabled(kind, opts)) {
              const blockIdx = inlineBlocks.length;
              inlineBlocks.push({ kind, source: child.value });
              parent.children[i] = {
                type: "paragraph",
                data: {
                  hName: "div",
                  hProperties: {
                    "data-langscape-view-block": String(blockIdx),
                    "data-langscape-view-kind": kind
                  }
                },
                children: []
              };
              continue;
            }
          }
          if (child.type === "paragraph" && child.children.length === 1 && child.children[0]?.type === "text") {
            const trimmed = child.children[0].value.trim();
            const match = EMBED_LINE_RE.exec(trimmed);
            if (match) {
              const target = match[1].trim();
              const kind = kindFromExtension(target);
              if (kind && isKindEnabled(kind, opts)) {
                const embedIdx = embeds.length;
                embeds.push({ kind, target });
                parent.children[i] = {
                  type: "paragraph",
                  data: {
                    hName: "div",
                    hProperties: {
                      "data-langscape-view-embed": String(embedIdx),
                      "data-langscape-view-kind": kind,
                      "data-langscape-view-target": target
                    }
                  },
                  children: []
                };
                continue;
              }
            }
          }
          if ("children" in child && Array.isArray(child.children)) {
            walk(child);
          }
        }
      };
      walk(tree);
      if (embeds.length > 0) {
        file.data.langscapeViewEmbeds = embeds;
      }
      if (inlineBlocks.length > 0) {
        file.data.langscapeViewBlocks = inlineBlocks;
      }
    };
  };
}
function createLangscapeViewTreeTransform(opts, getContent) {
  return (root2, slug, componentData) => {
    const ctx = componentData.ctx;
    const contentDir = ctx?.argv?.directory;
    const allFiles = ctx?.allFiles ?? [];
    const allSlugs = ctx?.allSlugs ?? [];
    const fileData = componentData.fileData;
    const embeds = fileData.langscapeViewEmbeds ?? [];
    const inlineBlocks = fileData.langscapeViewBlocks ?? [];
    if (embeds.length === 0 && inlineBlocks.length === 0) return;
    const lookups = {
      phonstats: makeFileLookup(allFiles, ".phonstats"),
      lash: makeFileLookup(allFiles, ".lash"),
      lexurgy: makeFileLookup(allFiles, ".lsc")
    };
    const resolveHref = resolveVaultFileHref(slug, allSlugs, allFiles);
    const content = getContent();
    visit(root2, "element", (node2, index2, parent) => {
      if (!parent || index2 === void 0) return;
      const props = node2.properties ?? {};
      const blockIdxRaw = props["dataLangscapeViewBlock"] ?? props["data-langscape-view-block"];
      if (blockIdxRaw !== void 0) {
        const block = inlineBlocks[Number(blockIdxRaw)];
        if (!block || !isKindEnabled(block.kind, opts)) return;
        let rendered;
        if (block.kind === "phonstats") {
          rendered = buildPhonstatsHast(block.source, content, contentDir, { embedded: true });
        } else if (block.kind === "lash") {
          rendered = buildLashHast(block.source, {
            embedded: true,
            resolveFileHref: resolveHref
          });
        } else {
          rendered = buildLexurgyHast(block.source, { embedded: true });
        }
        parent.children[index2] = rendered;
        return;
      }
      const embedIdxRaw = props["dataLangscapeViewEmbed"] ?? props["data-langscape-view-embed"];
      if (embedIdxRaw !== void 0) {
        const embed = embeds[Number(embedIdxRaw)];
        if (!embed || !isKindEnabled(embed.kind, opts)) return;
        const targetNorm = normalizePosix2(embed.target).toLowerCase();
        const targetSlug = slugifyFilePath(normalizePosix2(embed.target)).toLowerCase();
        const filePath = lookups[embed.kind].get(targetNorm) ?? lookups[embed.kind].get(targetSlug) ?? lookups[embed.kind].get(targetNorm.slice(targetNorm.lastIndexOf("/") + 1));
        if (!filePath || !contentDir) {
          node2.tagName = "div";
          node2.properties = { className: ["langscape-view-missing"] };
          node2.children = [{ type: "text", value: `Embedded file not published: ${embed.target}` }];
          return;
        }
        const absPath = resolveInsideDir2(contentDir, filePath);
        if (!absPath || !fs.existsSync(absPath)) {
          node2.tagName = "div";
          node2.properties = { className: ["langscape-view-missing"] };
          node2.children = [{ type: "text", value: `Embedded file not found: ${embed.target}` }];
          return;
        }
        let raw3;
        try {
          raw3 = fs.readFileSync(absPath, "utf8");
        } catch {
          return;
        }
        const title = basenameWithoutExt(filePath);
        let rendered;
        if (embed.kind === "phonstats") {
          rendered = buildPhonstatsHast(raw3, content, contentDir, { title, embedded: true });
        } else if (embed.kind === "lash") {
          rendered = buildLashHast(raw3, { title, embedded: true, resolveFileHref: resolveHref });
        } else {
          rendered = buildLexurgyHast(raw3, { title, embedded: true });
        }
        parent.children[index2] = rendered;
      }
    });
  };
}
var LangscapePageBody = ({ fileData }) => {
  const html6 = fileData.langscapePageHtml;
  const content = typeof html6 === "string" ? html6 : "";
  return h("article", {
    class: "popover-hint langscape-virtual-page",
    dangerouslySetInnerHTML: { __html: content }
  });
};
function createLangscapePageTypeHooks(opts) {
  const extensions = [];
  if (opts.enablePhonstats) extensions.push(".phonstats");
  if (opts.enableLash) extensions.push(".lash");
  if (opts.enableLexurgy) extensions.push(".lsc");
  let lastContent = [];
  return {
    priority: 25,
    fileExtensions: extensions,
    layout: "content",
    body: () => LangscapePageBody,
    match({ fileData }) {
      return typeof fileData.langscapePageKind === "string";
    },
    generate({ content, ctx }) {
      lastContent = content;
      const contentDir = ctx.argv.directory;
      const allFiles = ctx.allFiles ?? [];
      const virtualPages = [];
      const candidateFiles = allFiles.filter((fp) => {
        const kind = kindFromExtension(fp);
        return kind !== null && isKindEnabled(kind, opts);
      });
      const projectedSlugs = [
        ...ctx.allSlugs ?? [],
        ...candidateFiles.map((fp) => slugifyFilePath(normalizePosix2(fp)))
      ];
      for (const fp of candidateFiles) {
        const posix = normalizePosix2(fp);
        const kind = kindFromExtension(posix);
        if (!kind) continue;
        const absPath = resolveInsideDir2(contentDir, posix);
        if (!absPath || !fs.existsSync(absPath)) continue;
        let raw3;
        try {
          raw3 = fs.readFileSync(absPath, "utf8");
        } catch {
          continue;
        }
        const slug = slugifyFilePath(posix);
        const title = basenameWithoutExt(posix);
        const resolveHref = resolveVaultFileHref(slug, projectedSlugs, allFiles);
        let hast;
        let description;
        if (kind === "phonstats") {
          hast = buildPhonstatsHast(raw3, content, contentDir, { title, embedded: false });
          description = `Phoneme statistics: ${title}`;
        } else if (kind === "lash") {
          hast = buildLashHast(raw3, { title, embedded: false, resolveFileHref: resolveHref });
          description = `Lash automation script: ${title}`;
        } else {
          hast = buildLexurgyHast(raw3, { title, embedded: false });
          description = `Lexurgy sound changes: ${title}`;
        }
        const pageHtml = toHtml(hast);
        virtualPages.push({
          slug,
          title,
          data: {
            filePath: joinSegments(contentDir, posix),
            relativePath: posix,
            frontmatter: { title, tags: [] },
            description,
            text: `${title} ${description}`,
            langscapePageKind: kind,
            langscapePageHtml: pageHtml
          }
        });
      }
      return virtualPages;
    },
    treeTransforms(_ctx) {
      return [createLangscapeViewTreeTransform(opts, () => lastContent)];
    }
  };
}

// src/styles/langscape.scss
var langscape_default = "/* ==========================================================================\n   Langscape for Quartz v5\n   Custom writing-system fonts, directions, syntax trees, and merged tables.\n   ========================================================================== */\n/* Custom fonts ------------------------------------------------------------ */\n.langscape-note-font,\n.langscape-note-font p,\n.langscape-note-font li,\n.langscape-note-font blockquote,\n.langscape-note-font td,\n.langscape-note-font th,\n.langscape-note-font h1,\n.langscape-note-font h2,\n.langscape-note-font h3,\n.langscape-note-font h4,\n.langscape-note-font h5,\n.langscape-note-font h6 {\n  font-family: var(--langscape-font-family, var(--bodyFont)), var(--bodyFont);\n}\n\n.langscape-note-font code,\n.langscape-note-font pre,\n.langscape-font code,\n.langscape-font pre {\n  font-family: var(--codeFont);\n}\n\n.langscape-font.langscape-font {\n  font-family: var(--langscape-font-family, var(--bodyFont)), var(--bodyFont);\n}\n\n.langscape-font::spelling-error,\n.langscape-font::grammar-error {\n  text-decoration: none;\n  background: transparent;\n}\n\n/* Per-font option: disable bolding inside Markdown headers */\n:is(h1, h2, h3, h4, h5, h6) .langscape-font[data-langscape-no-header-bold=true],\n.langscape-note-font:is([data-langscape-no-header-bold=true], .langscape-no-header-bold) :is(h1, h2, h3, h4, h5, h6) {\n  font-weight: 400;\n  font-synthesis-weight: none;\n}\n\n.langscape-font-block {\n  display: block;\n}\n\n.langscape-font-multiline {\n  white-space: pre-wrap;\n}\n\n/* Writing direction: Right-to-left (mirrored) ----------------------------- */\n/* Preserves normal LTR shaping/ligatures and mirrors visually. */\n.langscape-font[data-langscape-dir=rtl] {\n  display: inline-block;\n  transform: scaleX(-1);\n}\n\n.langscape-font-block[data-langscape-dir=rtl] {\n  display: block;\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n  transform: scaleX(-1);\n}\n\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) {\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] code,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) code {\n  display: inline-block;\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] pre,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) pre,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) .langscape-tree-block {\n  display: block;\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] pre code,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) pre code {\n  display: inline;\n  transform: none;\n}\n\n/* Writing direction: Right-to-left (native Unicode BiDi) ------------------ */\n.langscape-font[data-langscape-dir=rtl-native],\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) {\n  direction: rtl;\n  unicode-bidi: isolate;\n}\n\n.langscape-font-block[data-langscape-dir=rtl-native],\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) {\n  direction: rtl;\n  text-align: right;\n}\n\n.langscape-font-block[data-langscape-dir=rtl-native] {\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n}\n\n.langscape-font[data-langscape-dir=rtl-native] code,\n.langscape-font[data-langscape-dir=rtl-native] pre,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) code,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) pre,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) .langscape-tree-block {\n  direction: ltr;\n  unicode-bidi: isolate;\n  text-align: left;\n}\n\n/* Writing direction: Vertical (top-to-bottom, preserving ligatures) ------- */\n.langscape-font[data-langscape-dir=vertical-rl],\n.langscape-note-font:is([data-langscape-dir=vertical-rl], .langscape-dir-vertical-rl) {\n  writing-mode: vertical-rl;\n  text-orientation: sideways;\n}\n\n.langscape-font[data-langscape-dir=vertical-lr],\n.langscape-note-font:is([data-langscape-dir=vertical-lr], .langscape-dir-vertical-lr) {\n  writing-mode: vertical-lr;\n  text-orientation: sideways;\n}\n\nspan.langscape-font[data-langscape-dir^=vertical-]:not(.langscape-font-block) {\n  display: inline-block;\n  vertical-align: middle;\n  line-height: 1.35;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] {\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n  max-height: min(65vh, 28em);\n  overflow-x: auto;\n  overflow-y: hidden;\n  line-height: 1.5;\n  padding: 4px 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p {\n  margin-block: 0.6em;\n  margin-inline: 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p:first-child {\n  margin-block-start: 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p:last-child {\n  margin-block-end: 0;\n}\n\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) {\n  max-height: 75vh;\n  overflow-x: auto;\n}\n\n.langscape-font[data-langscape-dir^=vertical-] code,\n.langscape-font[data-langscape-dir^=vertical-] pre,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) code,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) pre,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) .langscape-tree-block {\n  writing-mode: horizontal-tb;\n  text-orientation: mixed;\n}\n\n/* Syntax trees ------------------------------------------------------------ */\n.langscape-tree-block {\n  margin: 1rem 0;\n  overflow-x: auto;\n  padding: 0.5rem 0.5rem 0.75rem;\n  scrollbar-width: thin;\n}\n\n.langscape-tree {\n  display: flex;\n  justify-content: center;\n  width: max-content;\n  min-width: 100%;\n  position: relative;\n}\n\n.langscape-tree.is-align-left {\n  justify-content: flex-start;\n  padding-left: 2px;\n}\n\n.langscape-tree-edges {\n  position: absolute;\n  inset: 0;\n  overflow: visible;\n  pointer-events: none;\n  color: var(--gray);\n  z-index: 0;\n}\n\n.langscape-tree-node {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  position: relative;\n  flex-shrink: 0;\n  z-index: 1;\n}\n\n.langscape-tree-label-row {\n  position: relative;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.langscape-tree-children {\n  display: flex;\n  justify-content: center;\n  align-items: flex-start;\n  gap: 4px;\n  position: relative;\n  flex-shrink: 0;\n  padding-top: 32px;\n}\n\n.langscape-tree-children > .langscape-tree-node {\n  padding: 0 4px;\n}\n\n.langscape-tree-label {\n  display: inline-block;\n  max-width: 22rem;\n  min-width: 1.9rem;\n  padding: 3px 6px;\n  color: var(--dark);\n  font-family: var(--codeFont);\n  font-size: 1rem;\n  font-weight: 500;\n  line-height: 1.45;\n  text-align: center;\n  white-space: nowrap;\n}\n\n.langscape-tree-label.has-subtext {\n  display: inline-flex;\n  align-items: flex-end;\n  justify-content: center;\n}\n\n.langscape-tree-label-main {\n  white-space: pre;\n  padding-bottom: 0.24em;\n}\n\n.langscape-tree-subtext {\n  display: inline-block;\n  margin-left: 0.14em;\n  font-size: 0.6875em;\n  font-weight: 500;\n  line-height: 1.15;\n  color: var(--gray);\n  white-space: pre;\n}\n\n.langscape-tree-subtext + .langscape-tree-subtext {\n  margin-left: 0.32em;\n}\n\n.langscape-tree-empty {\n  color: var(--gray);\n  opacity: 0.55;\n  font-size: 1.125rem;\n  font-weight: 400;\n}\n\n/* Merged Markdown tables -------------------------------------------------- */\n.langscape-merged-table td.langscape-table-anchor,\n.langscape-merged-table th.langscape-table-anchor {\n  vertical-align: middle;\n}\n\n.langscape-merged-table > tbody > tr.langscape-table-header-row > th {\n  font-weight: 700;\n  text-align: left;\n  padding: 0.4rem 0.7rem;\n  border-bottom: 2px solid var(--gray);\n}\n\n/* Audio-only WebM embeds -------------------------------------------------- */\naudio.langscape-audio {\n  display: block;\n  width: 100%;\n  max-width: 100%;\n  margin: 0.75rem 0;\n}\n\n/* Shared view headers, tabs, and syntax highlighting ---------------------- */\n.langscape-view-header {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 0.5rem 0.75rem;\n  padding: 0.55rem 0.85rem;\n  border-bottom: 1px solid var(--lightgray);\n  background: color-mix(in srgb, var(--lightgray) 35%, var(--light));\n}\n\n.langscape-view-ident {\n  display: flex;\n  align-items: center;\n  gap: 0.5rem;\n  min-width: 0;\n}\n\n.langscape-view-badge {\n  font-size: 0.72rem;\n  font-weight: 600;\n  letter-spacing: 0.03em;\n  text-transform: uppercase;\n  padding: 0.14rem 0.48rem;\n  border-radius: 999px;\n  background: var(--highlight);\n  color: var(--secondary);\n}\n\n.langscape-view-title {\n  font-weight: 600;\n  font-size: 0.92rem;\n  color: var(--dark);\n}\n\n.langscape-view-controls {\n  display: flex;\n  align-items: center;\n  gap: 0.4rem;\n}\n\n.langscape-view-tabs {\n  display: inline-flex;\n  border: 1px solid var(--lightgray);\n  border-radius: 6px;\n  overflow: hidden;\n  background: var(--light);\n}\n\n.langscape-view-tab,\n.langscape-copy-btn,\n.langscape-ps-toggle-btn {\n  appearance: none;\n  border: 1px solid var(--lightgray);\n  background: var(--light);\n  color: var(--darkgray);\n  font-family: var(--bodyFont);\n  font-size: 0.78rem;\n  font-weight: 500;\n  padding: 0.22rem 0.6rem;\n  border-radius: 6px;\n  cursor: pointer;\n  line-height: 1.3;\n}\n\n.langscape-view-tab {\n  border: 0;\n  border-radius: 0;\n}\n\n.langscape-view-tab.is-active,\n.langscape-ps-toggle-btn.is-active {\n  background: var(--secondary);\n  color: var(--light);\n  border-color: var(--secondary);\n}\n\n.langscape-copy-btn:hover,\n.langscape-ps-toggle-btn:hover {\n  border-color: var(--secondary);\n  color: var(--dark);\n}\n\n.langscape-view-missing {\n  padding: 0.75rem 1rem;\n  border: 1px dashed var(--lightgray);\n  border-radius: 8px;\n  color: var(--gray);\n  font-size: 0.9rem;\n  margin: 0.75rem 0;\n}\n\n/* Code blocks (Lash & Lexurgy) -------------------------------------------- */\n.langscape-code-pre {\n  margin: 0;\n  padding: 0.75rem 0;\n  overflow-x: auto;\n  background: transparent;\n  border: 0;\n  font-family: var(--codeFont);\n  font-size: 0.86rem;\n  line-height: 1.55;\n}\n\n.langscape-code-pre > code {\n  display: block;\n  background: transparent;\n  padding: 0;\n  border: 0;\n}\n\n.langscape-code-line {\n  display: flex;\n  padding: 0 0.85rem;\n  white-space: pre;\n}\n\n.langscape-code-ln {\n  flex: none;\n  width: 2.2rem;\n  padding-right: 0.75rem;\n  text-align: right;\n  color: var(--gray);\n  opacity: 0.65;\n  user-select: none;\n}\n\n.langscape-code-text {\n  flex: 1 1 auto;\n}\n\n.langscape-syntax-comment {\n  color: var(--gray);\n  font-style: italic;\n}\n\n.langscape-syntax-keyword {\n  color: #7c3aed;\n  font-weight: 600;\n}\n\n.langscape-syntax-operator {\n  color: #b45309;\n  font-weight: 600;\n}\n\n.langscape-syntax-punctuation {\n  color: var(--gray);\n}\n\n.langscape-syntax-string {\n  color: #15803d;\n}\n\n.langscape-syntax-capture {\n  color: #0369a1;\n  font-weight: 600;\n}\n\n.langscape-syntax-featureName {\n  color: #0f766e;\n}\n\n.langscape-syntax-featureValue {\n  color: #0e7490;\n}\n\n.langscape-syntax-ruleName {\n  color: #be185d;\n  font-weight: 600;\n}\n\n.langscape-syntax-elementName {\n  color: var(--secondary);\n  font-weight: 600;\n}\n\n.langscape-syntax-elementRef {\n  color: #9333ea;\n}\n\n.langscape-syntax-symbol {\n  color: #b91c1c;\n  font-weight: 600;\n}\n\n.langscape-syntax-number {\n  color: #c2410c;\n}\n\n:root[saved-theme=dark] .langscape-syntax-keyword {\n  color: #c4b5fd;\n}\n:root[saved-theme=dark] .langscape-syntax-operator {\n  color: #fbbf24;\n}\n:root[saved-theme=dark] .langscape-syntax-string {\n  color: #86efac;\n}\n:root[saved-theme=dark] .langscape-syntax-capture {\n  color: #7dd3fc;\n}\n:root[saved-theme=dark] .langscape-syntax-featureName {\n  color: #5eead4;\n}\n:root[saved-theme=dark] .langscape-syntax-featureValue {\n  color: #67e8f9;\n}\n:root[saved-theme=dark] .langscape-syntax-ruleName {\n  color: #f9a8d4;\n}\n:root[saved-theme=dark] .langscape-syntax-elementRef {\n  color: #d8b4fe;\n}\n:root[saved-theme=dark] .langscape-syntax-symbol {\n  color: #fca5a5;\n}\n:root[saved-theme=dark] .langscape-syntax-number {\n  color: #fdba74;\n}\n\n/* Phoneme statistics viewer (.phonstats) ---------------------------------- */\n.langscape-ps-root {\n  display: flex;\n  flex-direction: column;\n  gap: 0.75rem;\n  margin: 0.75rem 0;\n}\n\n.langscape-ps-root.is-embedded {\n  border: 1px solid var(--lightgray);\n  border-radius: 10px;\n  padding: 0 0 0.85rem;\n  overflow: hidden;\n}\n\n.langscape-ps-root.is-embedded > .langscape-ps-summary,\n.langscape-ps-root.is-embedded > .langscape-ps-chart-card,\n.langscape-ps-root.is-embedded > .langscape-ps-table-wrap,\n.langscape-ps-root.is-embedded > .langscape-ps-warnings {\n  margin-inline: 0.85rem;\n}\n\n.langscape-ps-summary {\n  display: flex;\n  align-items: center;\n  justify-content: space-between;\n  flex-wrap: wrap;\n  gap: 0.65rem 1rem;\n  padding: 0.65rem 0.9rem;\n  border: 1px solid var(--lightgray);\n  border-radius: 8px;\n  background: color-mix(in srgb, var(--lightgray) 28%, var(--light));\n}\n\n.langscape-ps-summary-metrics {\n  display: flex;\n  align-items: baseline;\n  flex-wrap: wrap;\n  gap: 0.75rem 1.4rem;\n}\n\n.langscape-ps-summary-item {\n  display: inline-flex;\n  align-items: baseline;\n  gap: 0.35rem;\n}\n\n.langscape-ps-summary-value {\n  font-size: 1.05rem;\n  font-weight: 700;\n  color: var(--dark);\n  font-variant-numeric: tabular-nums;\n}\n\n.langscape-ps-summary-label {\n  font-size: 0.78rem;\n  color: var(--gray);\n}\n\n.langscape-ps-meta-pills {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 0.35rem;\n}\n\n.langscape-ps-pill {\n  font-size: 0.75rem;\n  padding: 0.12rem 0.5rem;\n  border-radius: 999px;\n  border: 1px solid var(--lightgray);\n  background: var(--light);\n  color: var(--darkgray);\n}\n\n.langscape-ps-pill.is-accent {\n  border-color: var(--secondary);\n  color: var(--secondary);\n}\n\n.langscape-ps-warnings {\n  display: flex;\n  flex-direction: column;\n  gap: 0.3rem;\n  padding: 0.55rem 0.8rem;\n  border-radius: 8px;\n  border: 1px solid #d97706;\n  background: color-mix(in srgb, #f59e0b 12%, var(--light));\n  font-size: 0.84rem;\n}\n\n.langscape-ps-chart-card {\n  position: relative;\n  border: 1px solid var(--lightgray);\n  border-radius: 8px;\n  background: var(--light);\n  padding: 0.85rem 1rem 0.75rem;\n  overflow: visible;\n}\n\n.langscape-ps-chart-card:empty {\n  display: none;\n}\n\n.langscape-ps-chart-bar {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0.5rem 0.75rem;\n  margin-bottom: 0.45rem;\n}\n\n.langscape-ps-select {\n  font-family: var(--bodyFont);\n  font-size: 0.78rem;\n  padding: 0.22rem 0.5rem;\n  border: 1px solid var(--lightgray);\n  border-radius: 6px;\n  background: var(--light);\n  color: var(--dark);\n}\n\n.langscape-ps-legend {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0.25rem;\n  flex: 1 1 auto;\n}\n\n.langscape-ps-legend-item {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.35rem;\n  padding: 0.15rem 0.5rem;\n  border-radius: 999px;\n  border: 1px solid transparent;\n  background: transparent;\n  font-family: var(--bodyFont);\n  font-size: 0.74rem;\n  color: var(--gray);\n  cursor: pointer;\n}\n\n.langscape-ps-legend-item:hover {\n  background: var(--highlight);\n  color: var(--dark);\n}\n\n.langscape-ps-legend-item.is-selected {\n  background: var(--highlight);\n  border-color: var(--secondary);\n  color: var(--dark);\n  font-weight: 600;\n}\n\n.langscape-ps-legend-dot {\n  display: inline-block;\n  width: 8px;\n  height: 8px;\n  border-radius: 999px;\n  flex: none;\n}\n\n.langscape-ps-controls-right {\n  display: flex;\n  align-items: center;\n  gap: 0.35rem;\n  margin-inline-start: auto;\n}\n\n.langscape-ps-chart {\n  display: flex;\n  align-items: stretch;\n  gap: 0.25rem;\n  padding-top: 0.5rem;\n}\n\n.langscape-ps-yaxis {\n  position: relative;\n  width: 2.5rem;\n  flex: none;\n  height: 220px;\n  margin-bottom: 28px;\n}\n\n.langscape-ps-ytick {\n  position: absolute;\n  right: 4px;\n  transform: translateY(50%);\n  font-size: 0.7rem;\n  color: var(--gray);\n  font-variant-numeric: tabular-nums;\n  line-height: 1;\n  white-space: nowrap;\n}\n\n.langscape-ps-plot-scroll {\n  flex: 1 1 auto;\n  min-width: 0;\n  overflow-x: auto;\n  overflow-y: hidden;\n}\n\n.langscape-ps-plot {\n  position: relative;\n  min-width: 100%;\n  width: fit-content;\n  border-left: 1px solid var(--lightgray);\n}\n\n.langscape-ps-grid {\n  position: absolute;\n  left: 0;\n  right: 0;\n  top: 0;\n  height: 220px;\n  border-bottom: 1px solid var(--gray);\n  pointer-events: none;\n}\n\n.langscape-ps-gridline {\n  position: absolute;\n  left: 0;\n  right: 0;\n  border-top: 1px solid var(--lightgray);\n  opacity: 0.65;\n}\n\n.langscape-ps-bars {\n  position: relative;\n  display: flex;\n  align-items: stretch;\n  gap: 3px;\n  padding-inline: 6px;\n  width: 100%;\n}\n\n.langscape-ps-bar-col {\n  flex: 1 1 0;\n  min-width: 28px;\n  max-width: 52px;\n  display: flex;\n  flex-direction: column;\n  align-items: stretch;\n  padding: 0;\n  border: 0;\n  background: transparent;\n  cursor: default;\n}\n\n.langscape-ps-bar-track {\n  height: 220px;\n  display: flex;\n  align-items: flex-end;\n  justify-content: center;\n  padding-inline: 3px;\n}\n\n.langscape-ps-bar-rect {\n  width: 100%;\n  min-height: 2px;\n  border-radius: 3px 3px 0 0;\n  transition: opacity 0.12s ease;\n}\n\n.langscape-ps-bar-col:hover .langscape-ps-bar-rect,\n.langscape-ps-bar-col:focus-visible .langscape-ps-bar-rect {\n  opacity: 0.82;\n}\n\n.langscape-ps-xlabel {\n  height: 28px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  font-family: var(--codeFont);\n  font-size: 0.78rem;\n  color: var(--darkgray);\n  white-space: nowrap;\n}\n\n.langscape-ps-tooltip {\n  position: absolute;\n  z-index: 20;\n  pointer-events: none;\n  min-width: 150px;\n  padding: 0.45rem 0.65rem;\n  border-radius: 7px;\n  border: 1px solid var(--lightgray);\n  background: var(--light);\n  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);\n  font-size: 0.76rem;\n  color: var(--darkgray);\n}\n\n.langscape-ps-tooltip.is-hidden {\n  display: none;\n}\n\n.langscape-ps-tooltip-head {\n  display: flex;\n  align-items: center;\n  gap: 0.45rem;\n  margin-bottom: 0.25rem;\n}\n\n.langscape-ps-phoneme-token {\n  font-family: var(--codeFont);\n  font-weight: 700;\n  font-size: 0.92rem;\n  color: var(--dark);\n}\n\n.langscape-ps-tooltip-group {\n  font-size: 0.7rem;\n  padding: 0.05rem 0.4rem;\n  border-radius: 999px;\n  border: 1px solid var(--lightgray);\n  color: var(--darkgray);\n}\n\n.langscape-ps-tooltip-line {\n  line-height: 1.4;\n  font-variant-numeric: tabular-nums;\n}\n\n.langscape-ps-table-wrap {\n  overflow-x: auto;\n}\n\n.langscape-ps-table {\n  width: 100%;\n  border-collapse: collapse;\n  font-size: 0.85rem;\n  font-variant-numeric: tabular-nums;\n}\n\n.langscape-ps-cell-phoneme {\n  font-family: var(--codeFont);\n  font-weight: 600;\n}\n\n/* Lash automation viewer (.lash) & Lexurgy (.lsc) ------------------------- */\n.langscape-lash-root,\n.langscape-lsc-root {\n  border: 1px solid var(--lightgray);\n  border-radius: 10px;\n  background: var(--light);\n  overflow: hidden;\n  margin: 0.75rem 0;\n}\n\n.langscape-lash-panel {\n  padding: 0.85rem;\n}\n\n.langscape-lash-panel[data-langscape-lash-panel=code] {\n  padding: 0;\n}\n\n.langscape-lash-pipeline {\n  display: flex;\n  flex-direction: column;\n  gap: 0.5rem;\n}\n\n.langscape-lash-pipeline + .langscape-lash-pipeline {\n  margin-top: 1rem;\n  padding-top: 1rem;\n  border-top: 1px dashed var(--lightgray);\n}\n\n.langscape-lash-pipeline-title {\n  font-size: 0.76rem;\n  font-weight: 600;\n  text-transform: uppercase;\n  letter-spacing: 0.04em;\n  color: var(--gray);\n}\n\n.langscape-lash-flow {\n  display: flex;\n  flex-direction: column;\n  align-items: stretch;\n  gap: 0.35rem;\n}\n\n.langscape-lash-row {\n  display: flex;\n  flex-wrap: wrap;\n  gap: 0.45rem;\n}\n\n.langscape-lash-connector {\n  text-align: center;\n  font-size: 0.85rem;\n  line-height: 1;\n  color: var(--gray);\n  user-select: none;\n}\n\n.langscape-lash-block {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0.4rem 0.5rem;\n  padding: 0.5rem 0.75rem;\n  border-radius: 8px;\n  border: 1px solid var(--lightgray);\n  border-left-width: 3px;\n  background: color-mix(in srgb, var(--lightgray) 20%, var(--light));\n  font-size: 0.85rem;\n}\n\n.langscape-lash-block.is-nested {\n  flex-direction: column;\n  align-items: stretch;\n}\n\n.langscape-lash-block.is-source {\n  border-left-color: #2563eb;\n}\n\n.langscape-lash-block.is-step {\n  border-left-color: #7c3aed;\n}\n\n.langscape-lash-block.is-stage {\n  border-left-color: #be185d;\n}\n\n.langscape-lash-block.is-dest {\n  border-left-color: #15803d;\n}\n\n.langscape-lash-block-head {\n  display: flex;\n  align-items: center;\n  gap: 0.45rem;\n}\n\n.langscape-lash-block-kind {\n  font-size: 0.72rem;\n  font-weight: 700;\n  text-transform: uppercase;\n  letter-spacing: 0.03em;\n  color: var(--gray);\n}\n\n.langscape-lash-subflows {\n  display: flex;\n  flex-direction: column;\n  gap: 0.35rem;\n  margin-top: 0.25rem;\n  padding-left: 0.65rem;\n  border-left: 2px solid var(--lightgray);\n}\n\n.langscape-lash-subflow {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0.3rem 0.4rem;\n  font-size: 0.82rem;\n}\n\n.langscape-lash-inline,\n.langscape-lash-mini-expr {\n  display: inline-flex;\n  align-items: center;\n  gap: 0.25rem;\n}\n\n.langscape-lash-tag {\n  font-size: 0.7rem;\n  font-weight: 600;\n  padding: 0.08rem 0.4rem;\n  border-radius: 4px;\n  background: var(--highlight);\n  color: var(--darkgray);\n}\n\n.langscape-lash-chip {\n  font-family: var(--codeFont);\n  font-size: 0.8rem;\n  padding: 0.08rem 0.42rem;\n  border-radius: 5px;\n  border: 1px solid var(--lightgray);\n  background: var(--light);\n  color: var(--dark);\n  text-decoration: none;\n}\n\na.langscape-lash-chip:hover {\n  border-color: var(--secondary);\n  color: var(--secondary);\n}\n\n.langscape-lash-arrow-inline {\n  color: var(--gray);\n  font-weight: 600;\n}\n\n.langscape-lash-note {\n  padding: 0.45rem 0.85rem;\n  font-size: 0.8rem;\n  color: var(--gray);\n  border-bottom: 1px solid var(--lightgray);\n}\n\n.langscape-lsc-rules {\n  display: flex;\n  align-items: center;\n  flex-wrap: wrap;\n  gap: 0.3rem;\n  padding: 0.5rem 0.85rem;\n  border-bottom: 1px solid var(--lightgray);\n  font-size: 0.76rem;\n}\n\n.langscape-lsc-rules-label {\n  font-weight: 600;\n  color: var(--gray);\n  margin-right: 0.25rem;\n}\n\n.langscape-lsc-rule-pill {\n  font-family: var(--codeFont);\n  font-size: 0.74rem;\n  padding: 0.08rem 0.42rem;\n  border-radius: 999px;\n  background: var(--highlight);\n  color: var(--dark);\n}";

// src/scripts/tree-edges.inline.ts
var tree_edges_inline_default = '(()=>{(()=>{let w="http://www.w3.org/2000/svg";function p(e){let t=e.querySelector(":scope > .langscape-tree-edges");if(!t)return;let n=Math.max(e.scrollWidth,e.clientWidth),o=Math.max(e.scrollHeight,e.clientHeight);if(!n||!o)return;t.setAttribute("viewBox",`0 0 ${n} ${o}`),t.setAttribute("width",String(n)),t.setAttribute("height",String(o)),t.style.width=`${n}px`,t.style.height=`${o}px`,t.replaceChildren();let i=e.getBoundingClientRect();if(!i.width||!i.height)return;let h=e.querySelectorAll(".langscape-tree-node");for(let d of h){let c=d.querySelector(":scope > .langscape-tree-label-row > .langscape-tree-label"),f=d.querySelector(":scope > .langscape-tree-children");if(!c||!f)continue;let r=c.getBoundingClientRect();if(!r.width||!r.height)continue;let L=f.querySelectorAll(":scope > .langscape-tree-node");for(let E of L){let m=E.querySelector(":scope > .langscape-tree-label-row > .langscape-tree-label");if(!m)continue;let a=m.getBoundingClientRect();if(!a.width||!a.height)continue;let s=document.createElementNS(w,"line");s.setAttribute("x1",String(r.left-i.left+r.width/2)),s.setAttribute("y1",String(r.bottom-i.top)),s.setAttribute("x2",String(a.left-i.left+a.width/2)),s.setAttribute("y2",String(a.top-i.top)),s.setAttribute("stroke-width","1"),s.setAttribute("stroke","currentColor"),t.appendChild(s)}}}function v(e,t){if(t.classList.contains("is-align-left"))return;let n=e.scrollWidth-e.clientWidth;n>0&&(e.scrollLeft=Math.round(n/2))}function g(){let e=document.querySelectorAll(".langscape-tree-block");for(let t of e){let n=t.querySelector(".langscape-tree");n&&(p(n),v(t,n))}}let l=null;function u(){l?.disconnect(),l=null;let e=document.querySelectorAll(".langscape-tree");if(e.length===0)return;let t=()=>{typeof window.requestAnimationFrame=="function"?window.requestAnimationFrame(()=>{window.requestAnimationFrame(g)}):window.setTimeout(g,0)};if(t(),typeof ResizeObserver<"u"){l=new ResizeObserver(c=>{for(let f of c){let r=f.target;r.isConnected&&p(r)}});for(let c of e)l.observe(c)}let n=()=>g();window.addEventListener("resize",n);let o=document.fonts,i=()=>t();o&&(o.ready.then(i),typeof o.addEventListener=="function"&&o.addEventListener("loadingdone",i));let h=()=>{l?.disconnect(),l=null,window.removeEventListener("resize",n),o&&typeof o.removeEventListener=="function"&&o.removeEventListener("loadingdone",i)},d=window;typeof d.addCleanup=="function"&&d.addCleanup(h)}document.addEventListener("nav",u),document.addEventListener("render",u),document.readyState==="loading"?document.addEventListener("DOMContentLoaded",u,{once:!0}):u()})();})();\n';

// src/scripts/langscape-views.inline.ts
var langscape_views_inline_default = '(()=>{(()=>{let y="__all__",k="#7c8ea6";function _(n){let p=Math.max(n,1),l=[1,2,5,10,20,25],m=l[l.length-1];for(let s of l)if(Math.ceil(p/s)<=8){m=s;break}let r=Math.max(m,Math.ceil(p/m)*m),u=[];for(let s=0;s<=r;s+=m)u.push(s);return{max:r,ticks:u}}function A(n){return`${(n*100).toFixed(1)}%`}function F(n,p,l,m){if(p==="bigrams")return n.bigrams.slice(0,60).map(e=>({label:e.pair,count:e.count,pct:e.share*100,color:k,tooltipLines:[`${e.count.toLocaleString()} (${A(e.share)})`]}));if(p==="lengths")return n.lengths.map(e=>({label:String(e.length),count:e.words,pct:e.share*100,color:k,tooltipLines:[`${e.length} phonemes`,`${e.words.toLocaleString()} words (${A(e.share)})`]}));let r=n.phonemes;m!==y&&(r=r.filter(e=>e.groupKey===m));let u=r.reduce((e,o)=>e+o.initial,0)||1,s=r.reduce((e,o)=>e+o.medial,0)||1,L=r.reduce((e,o)=>e+o.final,0)||1,x=r.reduce((e,o)=>e+o.count,0)||1,f=r.map(e=>{let o=e.count,h=m===y?e.share:e.count/x;l==="words"?(o=e.wordCount,h=e.wordShare):l==="initial"?(o=e.initial,h=e.initial/u):l==="medial"?(o=e.medial,h=e.medial/s):l==="final"&&(o=e.final,h=e.final/L);let C=e.color&&!e.color.startsWith("var(")?e.color:k;return{label:e.phoneme,count:o,pct:h*100,color:C,groupLabel:e.groupLabel,tooltipLines:[`${e.count.toLocaleString()} (${A(e.share)})`,`Words: ${e.wordCount.toLocaleString()} (${Math.round(e.wordShare*100)}%)`,`Initial ${e.initial} \\xB7 Medial ${e.medial} \\xB7 Final ${e.final}`]}});return l!=="all"&&f.sort((e,o)=>o.count-e.count||e.label.localeCompare(o.label)),f.filter(e=>e.count>0||l==="all")}function O(n){if(n.dataset.langscapeInit==="1")return;let p=n.querySelector(".langscape-ps-data"),l=n.querySelector("[data-langscape-ps-chart]");if(!p||!l)return;let m;try{m=JSON.parse(p.textContent??"")}catch{return}let r=m.report;if(!r)return;n.dataset.langscapeInit="1";let u=n.querySelector("[data-langscape-ps-table]"),s=!1;u&&(u.hidden=!0);let L="phonemes",x="all",f=y,e=()=>{l.replaceChildren();let o=document.createElement("div");if(o.className="langscape-ps-chart-bar",L==="phonemes"&&r.legend.length>0){let t=document.createElement("select");t.className="langscape-ps-select",t.setAttribute("aria-label","Filter phoneme group");let a=document.createElement("option");a.value=y,a.textContent="All phonemes",t.appendChild(a);for(let c of r.legend){let d=document.createElement("option");d.value=c.key,d.textContent=c.label,t.appendChild(d)}t.value=f,t.addEventListener("change",()=>{f=t.value,e()}),o.appendChild(t);let i=document.createElement("div");i.className="langscape-ps-legend";for(let c of r.legend){let d=document.createElement("button");d.type="button",d.className=`langscape-ps-legend-item${f===c.key?" is-selected":""}`,d.dataset.psLegend=c.key;let E=document.createElement("span");E.className="langscape-ps-legend-dot",E.style.background=c.color,d.appendChild(E);let $=document.createElement("span");$.textContent=c.label,d.appendChild($),d.addEventListener("click",()=>{f=f===c.key?y:c.key,e()}),i.appendChild(d)}o.appendChild(i)}let h=document.createElement("div");h.className="langscape-ps-controls-right";let C=document.createElement("select");C.className="langscape-ps-select",C.setAttribute("aria-label","Chart view");for(let[t,a]of[["phonemes","Phonemes"],["bigrams","Bigrams"],["lengths","Word lengths"]]){let i=document.createElement("option");i.value=t,i.textContent=a,C.appendChild(i)}if(C.value=L,C.addEventListener("change",()=>{L=C.value,e()}),h.appendChild(C),L==="phonemes"){let t=document.createElement("select");t.className="langscape-ps-select",t.setAttribute("aria-label","Chart metric");for(let[a,i]of[["all","All tokens"],["words","Word coverage"],["initial","Initial"],["medial","Medial"],["final","Final"]]){let c=document.createElement("option");c.value=a,c.textContent=i,t.appendChild(c)}t.value=x,t.addEventListener("change",()=>{x=t.value,e()}),h.appendChild(t)}if(u){let t=document.createElement("button");t.type="button",t.className=`langscape-ps-toggle-btn${s?" is-active":""}`,t.textContent=s?"Hide table":"Table",t.addEventListener("click",()=>{s=!s,u.hidden=!s,t.classList.toggle("is-active",s),t.textContent=s?"Hide table":"Table"}),h.appendChild(t)}o.appendChild(h),l.appendChild(o);let R=F(r,L,x,f);if(R.length===0){let t=document.createElement("div");t.className="langscape-ps-empty",t.textContent="No matching entries.",l.appendChild(t);return}let G=Math.max(...R.map(t=>t.pct),1),{max:P,ticks:I}=_(G),N=document.createElement("div");N.className="langscape-ps-chart";let B=document.createElement("div");B.className="langscape-ps-yaxis";for(let t of I){let a=document.createElement("span");a.className="langscape-ps-ytick",a.textContent=`${t}%`,a.style.bottom=`${t/P*100}%`,B.appendChild(a)}N.appendChild(B);let g=document.createElement("div");g.className="langscape-ps-plot-scroll",g.addEventListener("wheel",t=>{let a=g.scrollWidth-g.clientWidth;if(a<=1||Math.abs(t.deltaY)<=Math.abs(t.deltaX))return;let i=g.scrollLeft+t.deltaY;(t.deltaY<0&&g.scrollLeft>0||t.deltaY>0&&g.scrollLeft<a)&&(g.scrollLeft=Math.max(0,Math.min(a,i)),t.preventDefault())},{passive:!1});let S=document.createElement("div");S.className="langscape-ps-plot";let T=document.createElement("div");T.className="langscape-ps-grid",T.setAttribute("aria-hidden","true");for(let t of I){if(t===0)continue;let a=document.createElement("div");a.className="langscape-ps-gridline",a.style.bottom=`${t/P*100}%`,T.appendChild(a)}S.appendChild(T);let H=document.createElement("div");H.className="langscape-ps-bars";let b=document.createElement("div");b.className="langscape-ps-tooltip is-hidden";let Y=(t,a)=>{b.replaceChildren(),b.classList.remove("is-hidden");let i=document.createElement("div");i.className="langscape-ps-tooltip-head";let c=document.createElement("span");if(c.className="langscape-ps-phoneme-token",c.textContent=a.label,i.appendChild(c),a.groupLabel){let v=document.createElement("span");v.className="langscape-ps-tooltip-group",v.textContent=a.groupLabel,v.style.borderColor=a.color,i.appendChild(v)}b.appendChild(i);for(let v of a.tooltipLines){let w=document.createElement("div");w.className="langscape-ps-tooltip-line",w.textContent=v,b.appendChild(w)}let d=l.getBoundingClientRect(),E=t.getBoundingClientRect(),$=t.querySelector(".langscape-ps-bar-rect")?.getBoundingClientRect()??E,q=b.getBoundingClientRect(),X=E.left-d.left+E.width/2,K=Math.max(8,Math.min(X-q.width/2,Math.max(8,d.width-q.width-8))),U=Math.max(4,$.top-d.top-q.height-8);b.style.left=`${Math.round(K)}px`,b.style.top=`${Math.round(U)}px`},D=()=>b.classList.add("is-hidden");for(let t of R){let a=document.createElement("button");a.type="button",a.className="langscape-ps-bar-col",a.setAttribute("aria-label",`${t.label}: ${t.tooltipLines.join(", ")}`);let i=document.createElement("span");i.className="langscape-ps-bar-track";let c=document.createElement("span");c.className="langscape-ps-bar-rect",c.style.height=`${Math.max(1.5,Math.min(100,t.pct/P*100))}%`,c.style.background=t.color,i.appendChild(c),a.appendChild(i);let d=document.createElement("span");d.className="langscape-ps-xlabel",d.textContent=t.label,a.appendChild(d),a.addEventListener("mouseenter",()=>Y(a,t)),a.addEventListener("focus",()=>Y(a,t)),a.addEventListener("mouseleave",D),a.addEventListener("blur",D),H.appendChild(a)}S.appendChild(H),g.appendChild(S),N.appendChild(g),l.appendChild(N),l.appendChild(b)};e()}function V(n){if(n.dataset.langscapeInit==="1")return;n.dataset.langscapeInit="1";let p=Array.from(n.querySelectorAll("[data-langscape-lash-tab]")),l=Array.from(n.querySelectorAll("[data-langscape-lash-panel]"));for(let m of p)m.addEventListener("click",()=>{let r=m.dataset.langscapeLashTab;for(let u of p){let s=u.dataset.langscapeLashTab===r;u.classList.toggle("is-active",s),u.setAttribute("aria-selected",s?"true":"false")}for(let u of l){let s=u.dataset.langscapeLashPanel===r;u.classList.toggle("is-active",s),u.hidden=!s}});W(n)}function W(n){let p=n.querySelector("[data-langscape-copy]"),l=n.querySelector(".langscape-copy-source");!p||!l||p.addEventListener("click",async()=>{let m=l.textContent??"";try{await navigator.clipboard.writeText(m);let r=p.textContent??"Copy";p.textContent="Copied",window.setTimeout(()=>{p.textContent=r},1400)}catch{}})}function M(){document.querySelectorAll("[data-langscape-ps-root]").forEach(O),document.querySelectorAll("[data-langscape-lash-root]").forEach(V),document.querySelectorAll("[data-langscape-lsc-root]").forEach(n=>{n.dataset.langscapeInit!=="1"&&(n.dataset.langscapeInit="1",W(n))})}document.addEventListener("nav",M),document.addEventListener("render",M),document.readyState==="loading"?document.addEventListener("DOMContentLoaded",M,{once:!0}):M()})();})();\n';

// src/transformer.ts
function resolveOptions(userOpts) {
  return {
    ...DEFAULT_LANGSCAPE_OPTIONS,
    ...userOpts,
    fontDirs: Array.isArray(userOpts?.fontDirs) ? userOpts.fontDirs : [],
    fonts: Array.isArray(userOpts?.fonts) ? userOpts.fonts : [],
    hasExplicitTreeAlignment: userOpts?.treeAlignment !== void 0
  };
}
var Langscape = (userOpts) => {
  const opts = resolveOptions(userOpts);
  let cachedKey = null;
  let cachedCatalog = null;
  const getCatalog = (ctx) => {
    const contentDir = ctx?.argv?.directory;
    const key2 = `${ctx?.buildId ?? ""}\0${contentDir ?? ""}`;
    if (cachedCatalog && cachedKey === key2) {
      return cachedCatalog;
    }
    const catalog = loadFontCatalog(contentDir, {
      settingsPath: opts.settingsPath,
      fontDirs: opts.fontDirs,
      fonts: opts.fonts
    });
    cachedKey = key2;
    cachedCatalog = catalog;
    return catalog;
  };
  const getTreeAlignment = (ctx) => {
    if (opts.hasExplicitTreeAlignment) return opts.treeAlignment;
    return getCatalog(ctx).treeAlignment ?? opts.treeAlignment;
  };
  const pageHooks = createLangscapePageTypeHooks({
    enablePhonstats: opts.enablePhonstats,
    enableLash: opts.enableLash,
    enableLexurgy: opts.enableLexurgy
  });
  return {
    name: "Langscape",
    ...pageHooks,
    markdownPlugins(ctx) {
      const plugins = [];
      if (opts.enablePhonstats || opts.enableLash || opts.enableLexurgy) {
        plugins.push(
          remarkLangscapeViews({
            enablePhonstats: opts.enablePhonstats,
            enableLash: opts.enableLash,
            enableLexurgy: opts.enableLexurgy
          })
        );
      }
      if (opts.enableTrees) {
        plugins.push(
          remarkLangscapeTrees(
            () => opts.enableFonts ? getCatalog(ctx) : null,
            () => getTreeAlignment(ctx)
          )
        );
      }
      if (opts.enableTables) {
        plugins.push(remarkLangscapeTables);
      }
      if (opts.enableFonts) {
        plugins.push(remarkLangscapeFonts(() => getCatalog(ctx)));
      }
      return plugins;
    },
    htmlPlugins(ctx) {
      const plugins = [];
      if (opts.enableFonts) {
        plugins.push(rehypeUnwrapLangscapeRaw);
      }
      if (opts.enableTables) {
        plugins.push(rehypeLangscapeTables);
      }
      if (opts.enableAudioWebmFix) {
        plugins.push(() => (tree, file) => {
          upgradeAudioOnlyWebmVideos(
            tree,
            ctx?.argv?.directory,
            ctx?.allFiles ?? [],
            file.data.slug ? String(file.data.slug) : void 0
          );
        });
      }
      return plugins;
    },
    virtualPageHtmlPlugins(ctx) {
      if (!opts.enableFonts) return [];
      return [
        () => (tree) => {
          applyFontsToHast(tree, getCatalog(ctx));
        }
      ];
    },
    renderTransforms(ctx) {
      return {
        after: [
          (root2, slug, componentData) => {
            if (opts.enableFonts) {
              applyTranscludedNoteFonts(root2, componentData, String(slug));
              applyFontsToHast(root2, getCatalog(ctx));
            }
            if (opts.enableAudioWebmFix) {
              upgradeAudioOnlyWebmVideos(
                root2,
                ctx?.argv?.directory,
                ctx?.allFiles ?? [],
                String(slug)
              );
            }
          }
        ]
      };
    },
    externalResources(ctx) {
      const css = [];
      const js = [];
      const assets = [];
      let combinedCss = langscape_default;
      if (opts.enableFonts) {
        const catalog = getCatalog(ctx);
        const fontFaceCss = catalog.toCss(opts.assetPrefix);
        if (fontFaceCss) {
          combinedCss = `${fontFaceCss}

${combinedCss}`;
        }
        assets.push(...catalog.toAssets(opts.assetPrefix));
      }
      css.push({
        content: combinedCss,
        inline: true
      });
      if (opts.enableTrees) {
        js.push({
          script: tree_edges_inline_default,
          loadTime: "afterDOMReady",
          contentType: "inline"
        });
      }
      if (opts.enablePhonstats || opts.enableLash || opts.enableLexurgy) {
        js.push({
          script: langscape_views_inline_default,
          loadTime: "afterDOMReady",
          contentType: "inline"
        });
      }
      return { css, js, assets, additionalHead: [] };
    }
  };
};

export { DEFAULT_LANGSCAPE_OPTIONS, FONT_DIRECTIONS, Langscape, analyzeWords, buildFontFaceCss, buildLashCodeHast, buildLashHast, buildLexurgyHast, buildPhonstatsHast, buildSyntaxTreeHast, classNameForId, createFontCatalog, Langscape as default, escapeCssString, evaluatePhonstatsSource, extractLexurgyPhonology, findFontSpans, findTables, findUnclosedFontOpener, fontDirection, fontElementProperties, fontFaceSource, fontFamilyAttribute, fontFamilyValue, fontFormatFromPath, formatFontSpan, hasFontMarkup, hasMarkers, hasMerges, humanizeFontFilename, initialLexurgyState, inspectFontData, isAudioOnlyWebmBytes, isAudioOnlyWebmFile, isEscaped, isFontFile, isRtlDirection, isVerticalDirection, lashToVisual, loadFontCatalog, makeFontId, normalizeFontDirection, noteFontCssClasses, parseFontNames, parseFontSpanSegments, parseLash, parseSyntaxTreeLabel, parseSyntaxTreeLine, parseTableAt, readPhonemeStatsDoc, resolveLayout, sanitizeFamilyName, serializeSyntaxTree, slugify, tableFromDomRows, tokenizeLashLine, tokenizeLexurgyLine, unescapeOpeners };
//# sourceMappingURL=index.js.map
//# sourceMappingURL=index.js.map