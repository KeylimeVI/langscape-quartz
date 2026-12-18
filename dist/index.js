import fs from 'fs';
import path from 'path';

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
    const text = decodeName(view, start, length, platform, encoding).split("\0").join("").trim();
    if (!text) continue;
    records.push({
      platform,
      encoding,
      language,
      nameId,
      text,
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
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") result[toPosixPath(key)] = entry;
  }
  return result;
}
function directionMap(value) {
  if (!isRecord(value)) return {};
  const valid = new Set(FONT_DIRECTIONS);
  const result = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string" && valid.has(entry) && entry !== "ltr") {
      result[toPosixPath(key)] = entry;
    }
  }
  return result;
}
function booleanTrueMap(value) {
  if (!isRecord(value)) return {};
  const result = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === true) result[toPosixPath(key)] = true;
  }
  return result;
}
function normalizeSettingsFile(raw) {
  const loaded = isRecord(raw) ? raw : {};
  const customFonts = [];
  if (Array.isArray(loaded.customFonts)) {
    loaded.customFonts.forEach((entry, index) => {
      if (!isRecord(entry)) return;
      customFonts.push({
        id: typeof entry.id === "string" ? entry.id : `font-${index}`,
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
    const raw = fs.readFileSync(filePath, "utf8");
    return normalizeSettingsFile(JSON.parse(raw));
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
  const find = (name) => {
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
    find,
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
    explicitFonts.forEach((opt, index) => {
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
        matchedExplicitIndices.add(index);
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
  explicitFonts.forEach((opt, index) => {
    if (matchedExplicitIndices.has(index) || opt.enabled === false) return;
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
  const checks = [];
  let index = -1;
  while (++index < tests.length) {
    checks[index] = convert(tests[index]);
  }
  return castFactory(any);
  function any(...parameters) {
    let index2 = -1;
    while (++index2 < checks.length) {
      if (checks[index2].apply(this, parameters)) return true;
    }
    return false;
  }
}
function propertiesFactory(check) {
  const checkAsRecord = (
    /** @type {Record<string, unknown>} */
    check
  );
  return castFactory(all2);
  function all2(node2) {
    const nodeAsRecord = (
      /** @type {Record<string, unknown>} */
      /** @type {unknown} */
      node2
    );
    let key;
    for (key in check) {
      if (nodeAsRecord[key] !== checkAsRecord[key]) return false;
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
  function check(value, index, parent) {
    return Boolean(
      looksLikeANode(value) && testFunction.call(
        this,
        value,
        typeof index === "number" ? index : void 0,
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
  function factory(node2, index, parents) {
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
      const matches = !check || is2(node2, index, parents[parents.length - 1] || void 0);
      let result = empty;
      if (enter && matches) {
        result = toResult(enter(node2, parents, index));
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
        const exitResult = toResult(exit(node2, parents, index));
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
  function overload(node2, parents, index) {
    return visitor(node2, index, parents[parents.length - 1]);
  }
}

// src/fonts/spans.ts
var BRACE_OPEN = "{font:";
var TRIPLE_OPEN = "'''";
function hasFontMarkup(text) {
  return text.includes("{font:") || /\{\s*[^{}:\n]+\s*:/.test(text) || text.includes(TRIPLE_OPEN) || text.includes("\\'''");
}
function findFontSpans(text, options = {}) {
  const includeEmpty = options.includeEmpty ?? false;
  const checkEscapes = options.checkBackslashEscapes ?? true;
  const { resolve, canStart } = options;
  const spans = [];
  let cursor = 0;
  while (cursor < text.length) {
    const brace = text.indexOf("{", cursor);
    const triple = text.indexOf(TRIPLE_OPEN, cursor);
    if (brace < 0 && triple < 0) break;
    let parsed;
    let next;
    if (brace >= 0 && (triple < 0 || brace < triple)) {
      next = brace + 1;
      if ((!checkEscapes || !isEscaped(text, brace)) && (!canStart || canStart(brace))) {
        parsed = text.startsWith(BRACE_OPEN, brace) ? parseBraceSpan(text, brace, resolve) : parseNamedBraceSpan(text, brace, includeEmpty, resolve);
      }
    } else {
      next = triple + TRIPLE_OPEN.length;
      if ((!checkEscapes || !isEscaped(text, triple)) && (!canStart || canStart(triple))) {
        parsed = parseTripleSpan(text, triple, includeEmpty, resolve);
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
function findUnclosedFontOpener(text, resolve, expectedName, canStart, checkBackslashEscapes = true) {
  let cursor = 0;
  while (cursor < text.length) {
    const brace = text.indexOf("{", cursor);
    const triple = text.indexOf(TRIPLE_OPEN, cursor);
    if (brace < 0 && triple < 0) break;
    if (brace >= 0 && (triple < 0 || brace < triple)) {
      if ((!checkBackslashEscapes || !isEscaped(text, brace)) && (!canStart || canStart(brace))) {
        if (text.startsWith(BRACE_OPEN, brace)) {
          const pipe = text.indexOf("|", brace + BRACE_OPEN.length);
          if (pipe >= 0) {
            const name = text.slice(brace + BRACE_OPEN.length, pipe).trim();
            const close = text.indexOf("}", pipe + 1);
            if (name && !/[{}|\r\n]/.test(name) && (!expectedName || name === expectedName) && resolve(name)) {
              if (close >= 0) {
                cursor = close + 1;
                continue;
              }
              return { name, start: brace, contentStart: pipe + 1, closeToken: "}" };
            }
          }
        } else {
          const colon = text.indexOf(":", brace + 1);
          if (colon >= 0) {
            const name = text.slice(brace + 1, colon).trim();
            const close = text.indexOf("}", colon + 1);
            if (name && !/[{}|\r\n"']/.test(name) && (!expectedName || name === expectedName) && resolve(name)) {
              if (close >= 0) {
                cursor = close + 1;
                continue;
              }
              let contentStart = colon + 1;
              while (contentStart < text.length && (text[contentStart] === " " || text[contentStart] === "	")) {
                contentStart++;
              }
              if (contentStart < text.length && text[contentStart] === "\r") contentStart++;
              if (contentStart < text.length && text[contentStart] === "\n") contentStart++;
              return { name, start: brace, contentStart, closeToken: "}" };
            }
          }
        }
      }
      cursor = brace + 1;
    } else {
      if ((!checkBackslashEscapes || !isEscaped(text, triple)) && (!canStart || canStart(triple))) {
        const close = text.indexOf(TRIPLE_OPEN, triple + TRIPLE_OPEN.length);
        const tail = text.slice(triple + TRIPLE_OPEN.length);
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
function parseNamedBraceSpan(text, open, includeEmpty = false, resolve) {
  const colon = text.indexOf(":", open + 1);
  if (colon < 0) return void 0;
  const name = text.slice(open + 1, colon).trim();
  if (!name || /[{}|\r\n"']/.test(name)) return void 0;
  if (resolve && !resolve(name)) return void 0;
  const close = text.indexOf("}", colon + 1);
  if (close < 0) return void 0;
  let contentStart = colon + 1;
  let contentEnd = close;
  if (includeEmpty) {
    if (contentStart < close && text[contentStart] === " ") contentStart++;
  } else {
    while (contentStart < contentEnd && (text[contentStart] === " " || text[contentStart] === "	")) {
      contentStart++;
    }
    if (contentStart < contentEnd && text[contentStart] === "\r") contentStart++;
    if (contentStart < contentEnd && text[contentStart] === "\n") contentStart++;
    if (contentEnd > contentStart && text[contentEnd - 1] === "\n") {
      contentEnd--;
      if (contentEnd > contentStart && text[contentEnd - 1] === "\r") contentEnd--;
    }
  }
  const content = text.slice(contentStart, contentEnd);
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
function parseBraceSpan(text, open, resolve) {
  const pipe = text.indexOf("|", open + BRACE_OPEN.length);
  if (pipe < 0) return void 0;
  const name = text.slice(open + BRACE_OPEN.length, pipe).trim();
  if (!name || /[{}|\r\n]/.test(name)) return void 0;
  if (resolve && !resolve(name)) return void 0;
  const close = text.indexOf("}", pipe + 1);
  if (close < 0) return void 0;
  const content = text.slice(pipe + 1, close);
  return {
    start: open,
    end: close + 1,
    contentStart: pipe + 1,
    contentEnd: close,
    name,
    content
  };
}
function parseTripleSpan(text, open, includeEmpty = false, resolve) {
  const close = text.indexOf(TRIPLE_OPEN, open + TRIPLE_OPEN.length);
  if (close < 0) return void 0;
  const inner = text.slice(open + TRIPLE_OPEN.length, close);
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
function parseFontSpanSegments(text, resolve, canStart, checkBackslashEscapes = true) {
  const spans = findFontSpans(text, { resolve, canStart, checkBackslashEscapes });
  const cleanText = (s) => checkBackslashEscapes ? unescapeOpeners(s) : s;
  if (spans.length === 0) return [{ type: "text", text: cleanText(text) }];
  const segments = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.start > cursor) {
      segments.push({ type: "text", text: cleanText(text.slice(cursor, span.start)) });
    }
    segments.push({ type: "span", text: span.content, name: span.name });
    cursor = span.end;
  }
  if (cursor < text.length) {
    segments.push({ type: "text", text: cleanText(text.slice(cursor)) });
  }
  return segments;
}
function formatFontSpan(name, content = "") {
  const safeName = name.trim().replace(/\s+/g, "-").replace(/[{}|'":\r\n]/g, "") || "font";
  const safeContent = content.replace(/\r\n?/g, "\n").replace(/\}/g, " ").trim();
  return `{${safeName}: ${safeContent}}`;
}
function isEscaped(text, index) {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}
function unescapeOpeners(text) {
  return text.replace(/\\(\{font:)/g, "$1").replace(/\\(\{[^{}\n]+:)/g, "$1").replace(/\\'''/g, "'''");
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
  const raw = source.slice(node2.position.start.offset, node2.position.end.offset);
  const value = node2.value;
  if (!raw.includes("\\")) return escaped;
  let r = 0;
  let v = 0;
  while (r < raw.length && v < value.length) {
    if (raw[r] === "\r" && raw[r + 1] === "\n" && value[v] === "\n") {
      r += 2;
      v += 1;
      continue;
    }
    if (raw[r] === "\\" && r + 1 < raw.length && ASCII_PUNCTUATION.test(raw[r + 1]) && raw[r + 1] === value[v]) {
      escaped.add(v);
      r += 2;
      v += 1;
      continue;
    }
    if (raw[r] === value[v]) {
      r += 1;
      v += 1;
      continue;
    }
    const nextMatch = raw.indexOf(value[v], r);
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
  let text = "";
  const escaped = /* @__PURE__ */ new Set();
  const walk = (parent) => {
    for (const child of parent.children) {
      if (child.type === "text") {
        if (!child.value) continue;
        const start = text.length;
        text += child.value;
        pieces.push({ kind: "text", parent, node: child, start, end: text.length });
        if (source !== null) {
          for (const local of escapedOffsetsForTextNode(child, source)) {
            escaped.add(start + local);
          }
        }
        continue;
      }
      if (child.type === "break") {
        const start = text.length;
        text += "\n";
        pieces.push({ kind: "break", parent, node: child, start, end: start + 1 });
        continue;
      }
      if (SKIP_MDAST_TYPES.has(child.type)) {
        text += "\uFFFC";
        continue;
      }
      if ("children" in child && Array.isArray(child.children)) {
        walk(child);
      } else {
        text += "\uFFFC";
      }
    }
  };
  walk(container);
  return { pieces, text, escaped };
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
    const { pieces, text, escaped } = collectVirtualPieces(container, source);
    if (pieces.length <= 1 || !hasFontMarkup(text)) break;
    const hasSourcePos = source !== null && pieces.some((p) => p.node.position?.start.offset !== void 0);
    const spans = findFontSpans(text, {
      resolve,
      canStart: (offset) => !escaped.has(offset),
      checkBackslashEscapes: !hasSourcePos
    }).filter((span2) => {
      const startPiece = pieces.find((p) => span2.start >= p.start && span2.start < p.end);
      const endPiece = pieces.find((p) => span2.end > p.start && span2.end <= p.end);
      return Boolean(startPiece && endPiece && startPiece !== endPiece);
    });
    if (spans.length === 0) break;
    const span = spans[spans.length - 1];
    if (!span) break;
    const record = catalog.find(span.name);
    if (!record) break;
    const isStandalone = isBlockHost && text.slice(0, span.start).trim().length === 0 && text.slice(span.end).trim().length === 0;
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
      const raw = child.value;
      if (!hasFontMarkup(raw)) continue;
      const escaped = escapedOffsetsForTextNode(child, source);
      const hasSourcePos = source !== null && child.position?.start.offset !== void 0;
      const segments = parseFontSpanSegments(
        raw,
        resolve,
        (offset) => !escaped.has(offset),
        !hasSourcePos
      );
      if (segments.length === 1 && segments[0]?.type === "text") {
        const unescaped = segments[0].text;
        if (unescaped !== raw) child.value = unescaped;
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
  visit(tree, "element", (node2, index, parent) => {
    if (node2.tagName !== RAW_TAG || index === void 0 || !parent) return;
    const textChildren = node2.children.filter(
      (c) => c.type === "text"
    );
    parent.children.splice(index, 1, ...textChildren);
    return index;
  });
};
function classListOf(el) {
  const existing = el.properties?.className;
  if (Array.isArray(existing)) {
    return existing.filter((v) => typeof v === "string");
  }
  if (typeof existing === "string") {
    return existing.split(/\s+/).filter(Boolean);
  }
  return [];
}
function applyTranscludedNoteFonts(root, componentData, pageSlug) {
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
  visit(root, "element", (el) => {
    const classes = classListOf(el);
    if (!classes.includes("transclude")) return;
    const normalizeTargetSlug = (raw) => {
      if (!raw) return void 0;
      const clean = raw.split("#", 1)[0]?.split("?", 1)[0]?.trim();
      if (!clean) return void 0;
      if (clean.startsWith("./") || clean.startsWith("../")) {
        const joined = path.posix.normalize(path.posix.join(currentDir, clean)).replace(/^\/+/, "");
        return joined && !joined.startsWith("..") ? joined : void 0;
      }
      return clean.replace(/^\/+/, "") || void 0;
    };
    let targetSlug = normalizeTargetSlug(
      el.properties?.["data-slug"] ?? el.properties?.dataSlug ?? el.properties?.["data-url"] ?? el.properties?.dataUrl
    );
    if (!targetSlug) {
      visit(el, "element", (child) => {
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
    let targetContainer = el;
    for (const child of el.children) {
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
  const body = trimmed.slice(6, close);
  const parser = new TreeParser(body);
  const root = parser.parseNode();
  parser.skipWhitespace();
  if (!root || parser.position !== body.length) return null;
  return root;
}
var TreeParser = class {
  constructor(text) {
    this.text = text;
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
function serializeSyntaxTree(root) {
  return `{tree: ${serializeNode(root)}}`;
}
function serializeNode(node2) {
  const label = node2.label.trim() ? node2.label.trim() : '""';
  if (node2.children.length === 0) return label;
  return `${label}(${node2.children.map(serializeNode).join(", ")})`;
}

// src/trees/render.ts
function renderFormattedText(text, catalog) {
  if (!catalog || catalog.records.length === 0) {
    return [{ type: "text", value: text }];
  }
  const segments = parseFontSpanSegments(text, (name) => Boolean(catalog.find(name)));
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
function buildLabelElement(text, catalog) {
  const emptyMarker = {
    type: "element",
    tagName: "span",
    properties: { className: ["langscape-tree-empty"] },
    children: [{ type: "text", value: "\u25CB" }]
  };
  if (!text.trim()) {
    return {
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label"] },
      children: [emptyMarker]
    };
  }
  const segments = parseSyntaxTreeLabel(text);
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
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (segment.type === "text") {
      const next = segments[index + 1];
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
  const cleanLabel = (raw) => {
    if (!catalog) return raw.trim() || "empty";
    const segments = parseFontSpanSegments(raw, (name) => Boolean(catalog.find(name)));
    return segments.map((s) => s.text).join("").trim() || "empty";
  };
  const label = cleanLabel(node2.label);
  if (node2.children.length === 0) return label;
  return `${label}(${node2.children.map((c) => describeTreeAria(c, catalog)).join(", ")})`;
}
function buildSyntaxTreeHast(root, catalog, alignment = "center") {
  const treeClasses = ["langscape-tree"];
  if (alignment === "left") treeClasses.push("is-align-left");
  const svg = {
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
      ariaLabel: `Syntax tree: ${describeTreeAria(root, catalog)}`
    },
    children: [svg, buildTreeNodeElement(root, catalog, 1)]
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
    visit(tree, "paragraph", (node2, index, parent) => {
      if (index === void 0 || !parent) return;
      if (hasCodeDescendant(node2)) return;
      const lines = rawParagraphLines(node2, source);
      const fullText = lines.join("\n").trim();
      if (!fullText.includes("{tree:")) return;
      if (fullText.startsWith("{tree:")) {
        const single = makeTreeMdastNode(fullText, catalog, alignment);
        if (single) {
          parent.children.splice(index, 1, single);
          return index + 1;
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
        parent.children.splice(index, 1, ...nodes);
        return index + nodes.length;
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
  let index = -1;
  while (++index < values.length) {
    result[index] = one(values[index], includeImageAlt, includeHtml);
  }
  return result.join("");
}
function node(value) {
  return Boolean(value && typeof value === "object");
}

// src/tables/model.ts
function isEscaped2(line, index) {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && line[i] === "\\"; i--) backslashes++;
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
function unescapeCell(raw) {
  return raw.trim().replace(/\\([|<>^])/g, "$1");
}
function cellMarker(raw) {
  const value = raw.trim();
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
function isSeparatorCell(raw) {
  return /^:?-+:?$/.test(raw.trim());
}
function isSeparatorLine(line) {
  if (!hasUnescapedPipe(line)) return false;
  const spans = splitRowSpans(line);
  return spans.length > 0 && spans.every((span) => isSeparatorCell(span.raw));
}
function separatorToAlign(raw) {
  const value = raw.trim();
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
function padCells(cells, columns) {
  const out = cells.slice(0, columns);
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
  const body = [];
  for (let line = startLine + 2; line <= endLine; line++) {
    body.push({
      cells: parseRow(stripPrefix(lines[line] ?? "", prefix)).cells,
      lineNumber: line
    });
  }
  const columns = Math.max(
    1,
    header.cells.length,
    separator.cells.length,
    ...body.map((row) => row.cells.length)
  );
  const aligns = [];
  for (let i = 0; i < columns; i++) {
    aligns.push(separator.cells[i] ? separatorToAlign(separator.spans[i]?.raw ?? "") : "default");
  }
  return {
    startLine,
    endLine,
    lineNumbers: [startLine, ...body.map((row) => row.lineNumber)],
    rows: [padCells(header.cells, columns), ...body.map((row) => padCells(row.cells, columns))],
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
  const parent = Array.from({ length: rowCount * columns }, (_, index) => index);
  const find = (value) => {
    let root = value;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root] ?? root] ?? root;
      root = parent[root] ?? root;
    }
    return root;
  };
  const union = (a, b) => {
    const rootA = find(a);
    const rootB = find(b);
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
      let valid = false;
      if (directions.left) {
        if (c > 0) {
          union(indexOf(r, c), indexOf(r, c - 1));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge left.`);
        }
      }
      if (directions.up) {
        if (r > 0) {
          union(indexOf(r, c), indexOf(r - 1, c));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge up.`);
        }
      }
      if (directions.right) {
        if (c < columns - 1) {
          union(indexOf(r, c), indexOf(r, c + 1));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge right.`);
        }
      }
      const rowActive = active[r];
      if (rowActive) rowActive[c] = valid;
    }
  }
  const components = /* @__PURE__ */ new Map();
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < columns; c++) {
      const root = find(indexOf(r, c));
      const list = components.get(root) ?? [];
      list.push({ r, c });
      components.set(root, list);
    }
  }
  const byCell = Array.from(
    { length: rowCount },
    () => new Array(columns).fill(null)
  );
  const groups = [];
  for (const cells of components.values()) {
    if (cells.length <= 1) continue;
    const content = cells.filter(({ r, c }) => !active[r]?.[c]);
    if (content.length !== 1) {
      const first = cells[0];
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
    for (const { r, c } of cells) {
      r1 = Math.min(r1, r);
      c1 = Math.min(c1, c);
      r2 = Math.max(r2, r);
      c2 = Math.max(c2, c);
    }
    const area = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (area !== cells.length) {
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
    for (const { r, c } of cells) {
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
    const cells = row.cells.map((text) => {
      const value = text.trim();
      return {
        text: value,
        marker: /^[<>^]+$/.test(value) ? value : null
      };
    });
    while (cells.length < columns) cells.push({ text: "", marker: null });
    return cells.slice(0, columns);
  });
  return {
    startLine: 0,
    endLine: rows.length - 1,
    lineNumbers: rows.map((_, index) => index),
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
function classListOf2(el) {
  const existing = el.properties?.className;
  if (Array.isArray(existing)) {
    return existing.filter((v) => typeof v === "string");
  }
  if (typeof existing === "string") {
    return existing.split(/\s+/).filter(Boolean);
  }
  return [];
}
function addClass(el, ...names) {
  const classes = new Set(classListOf2(el));
  for (const name of names) classes.add(name);
  el.properties = { ...el.properties, className: [...classes] };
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
  let thead = null;
  let tbody = null;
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
      thead = child;
      collectTr(child);
    } else if (child.tagName === "tbody") {
      tbody = child;
      collectTr(child);
    } else if (child.tagName === "tr") {
      rows.push(child);
    }
  }
  const cells = rows.map(
    (row) => row.children.filter(
      (c) => c.type === "element" && (c.tagName === "th" || c.tagName === "td")
    )
  );
  return { thead, tbody, rows, cells };
}
function applyHastTableLayout(tableEl, layout) {
  const { thead, tbody, cells } = extractHastTableRows(tableEl);
  if (cells.length < layout.rows) return false;
  const coveredCells = /* @__PURE__ */ new Set();
  let applied = 0;
  let hasHeaderCrossing = false;
  for (const group of layout.groups) {
    const anchor = cells[group.r]?.[group.c];
    const content = cells[group.contentR]?.[group.contentC];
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
        const covered = cells[r]?.[c];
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
  if (thead) removeCovered(thead);
  if (tbody) removeCovered(tbody);
  removeCovered(tableEl);
  if (hasHeaderCrossing && thead) {
    const headerRows = thead.children.filter(
      (c) => c.type === "element" && c.tagName === "tr"
    );
    for (const row of headerRows) {
      addClass(row, "langscape-table-header-row");
    }
    let targetBody = tbody;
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
    tableEl.children = tableEl.children.filter((child) => child !== thead);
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
function decodeUrlPath(raw) {
  const clean = raw.split(/[?#]/, 1)[0] ?? raw;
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
function upgradeAudioOnlyWebmVideos(root, contentDir, allFiles, pageSlug) {
  if (!contentDir) return;
  const slug = (pageSlug ?? "").replace(/^\/+/, "");
  const pageDir = path.posix.dirname(slug) === "." ? "" : path.posix.dirname(slug);
  visit(root, "element", (node2) => {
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

// src/styles/langscape.scss
var langscape_default = "/* ==========================================================================\n   Langscape for Quartz v5\n   Custom writing-system fonts, directions, syntax trees, and merged tables.\n   ========================================================================== */\n/* Custom fonts ------------------------------------------------------------ */\n.langscape-note-font,\n.langscape-note-font p,\n.langscape-note-font li,\n.langscape-note-font blockquote,\n.langscape-note-font td,\n.langscape-note-font th,\n.langscape-note-font h1,\n.langscape-note-font h2,\n.langscape-note-font h3,\n.langscape-note-font h4,\n.langscape-note-font h5,\n.langscape-note-font h6 {\n  font-family: var(--langscape-font-family, var(--bodyFont)), var(--bodyFont);\n}\n\n.langscape-note-font code,\n.langscape-note-font pre,\n.langscape-font code,\n.langscape-font pre {\n  font-family: var(--codeFont);\n}\n\n.langscape-font.langscape-font {\n  font-family: var(--langscape-font-family, var(--bodyFont)), var(--bodyFont);\n}\n\n.langscape-font::spelling-error,\n.langscape-font::grammar-error {\n  text-decoration: none;\n  background: transparent;\n}\n\n/* Per-font option: disable bolding inside Markdown headers */\n:is(h1, h2, h3, h4, h5, h6) .langscape-font[data-langscape-no-header-bold=true],\n.langscape-note-font:is([data-langscape-no-header-bold=true], .langscape-no-header-bold) :is(h1, h2, h3, h4, h5, h6) {\n  font-weight: 400;\n  font-synthesis-weight: none;\n}\n\n.langscape-font-block {\n  display: block;\n}\n\n.langscape-font-multiline {\n  white-space: pre-wrap;\n}\n\n/* Writing direction: Right-to-left (mirrored) ----------------------------- */\n/* Preserves normal LTR shaping/ligatures and mirrors visually. */\n.langscape-font[data-langscape-dir=rtl] {\n  display: inline-block;\n  transform: scaleX(-1);\n}\n\n.langscape-font-block[data-langscape-dir=rtl] {\n  display: block;\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n  transform: scaleX(-1);\n}\n\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) {\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] code,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) code {\n  display: inline-block;\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] pre,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) pre,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) .langscape-tree-block {\n  display: block;\n  transform: scaleX(-1);\n}\n\n.langscape-font[data-langscape-dir=rtl] pre code,\n.langscape-note-font:is([data-langscape-dir=rtl], .langscape-dir-rtl) pre code {\n  display: inline;\n  transform: none;\n}\n\n/* Writing direction: Right-to-left (native Unicode BiDi) ------------------ */\n.langscape-font[data-langscape-dir=rtl-native],\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) {\n  direction: rtl;\n  unicode-bidi: isolate;\n}\n\n.langscape-font-block[data-langscape-dir=rtl-native],\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) {\n  direction: rtl;\n  text-align: right;\n}\n\n.langscape-font-block[data-langscape-dir=rtl-native] {\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n}\n\n.langscape-font[data-langscape-dir=rtl-native] code,\n.langscape-font[data-langscape-dir=rtl-native] pre,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) code,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) pre,\n.langscape-note-font:is([data-langscape-dir=rtl-native], .langscape-dir-rtl-native) .langscape-tree-block {\n  direction: ltr;\n  unicode-bidi: isolate;\n  text-align: left;\n}\n\n/* Writing direction: Vertical (top-to-bottom, preserving ligatures) ------- */\n.langscape-font[data-langscape-dir=vertical-rl],\n.langscape-note-font:is([data-langscape-dir=vertical-rl], .langscape-dir-vertical-rl) {\n  writing-mode: vertical-rl;\n  text-orientation: sideways;\n}\n\n.langscape-font[data-langscape-dir=vertical-lr],\n.langscape-note-font:is([data-langscape-dir=vertical-lr], .langscape-dir-vertical-lr) {\n  writing-mode: vertical-lr;\n  text-orientation: sideways;\n}\n\nspan.langscape-font[data-langscape-dir^=vertical-]:not(.langscape-font-block) {\n  display: inline-block;\n  vertical-align: middle;\n  line-height: 1.35;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] {\n  width: fit-content;\n  max-width: 100%;\n  margin-left: 0;\n  margin-right: auto;\n  max-height: min(65vh, 28em);\n  overflow-x: auto;\n  overflow-y: hidden;\n  line-height: 1.5;\n  padding: 4px 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p {\n  margin-block: 0.6em;\n  margin-inline: 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p:first-child {\n  margin-block-start: 0;\n}\n\n.langscape-font-block[data-langscape-dir^=vertical-] > p:last-child {\n  margin-block-end: 0;\n}\n\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) {\n  max-height: 75vh;\n  overflow-x: auto;\n}\n\n.langscape-font[data-langscape-dir^=vertical-] code,\n.langscape-font[data-langscape-dir^=vertical-] pre,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) code,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) pre,\n.langscape-note-font:is([data-langscape-dir^=vertical-],\n.langscape-dir-vertical-rl,\n.langscape-dir-vertical-lr) .langscape-tree-block {\n  writing-mode: horizontal-tb;\n  text-orientation: mixed;\n}\n\n/* Syntax trees ------------------------------------------------------------ */\n.langscape-tree-block {\n  margin: 1rem 0;\n  overflow-x: auto;\n  padding: 0.5rem 0.5rem 0.75rem;\n  scrollbar-width: thin;\n}\n\n.langscape-tree {\n  display: flex;\n  justify-content: center;\n  width: max-content;\n  min-width: 100%;\n  position: relative;\n}\n\n.langscape-tree.is-align-left {\n  justify-content: flex-start;\n  padding-left: 2px;\n}\n\n.langscape-tree-edges {\n  position: absolute;\n  inset: 0;\n  overflow: visible;\n  pointer-events: none;\n  color: var(--gray);\n  z-index: 0;\n}\n\n.langscape-tree-node {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  position: relative;\n  flex-shrink: 0;\n  z-index: 1;\n}\n\n.langscape-tree-label-row {\n  position: relative;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n}\n\n.langscape-tree-children {\n  display: flex;\n  justify-content: center;\n  align-items: flex-start;\n  gap: 4px;\n  position: relative;\n  flex-shrink: 0;\n  padding-top: 32px;\n}\n\n.langscape-tree-children > .langscape-tree-node {\n  padding: 0 4px;\n}\n\n.langscape-tree-label {\n  display: inline-block;\n  max-width: 22rem;\n  min-width: 1.9rem;\n  padding: 3px 6px;\n  color: var(--dark);\n  font-family: var(--codeFont);\n  font-size: 1rem;\n  font-weight: 500;\n  line-height: 1.45;\n  text-align: center;\n  white-space: nowrap;\n}\n\n.langscape-tree-label.has-subtext {\n  display: inline-flex;\n  align-items: flex-end;\n  justify-content: center;\n}\n\n.langscape-tree-label-main {\n  white-space: pre;\n  padding-bottom: 0.24em;\n}\n\n.langscape-tree-subtext {\n  display: inline-block;\n  margin-left: 0.14em;\n  font-size: 0.6875em;\n  font-weight: 500;\n  line-height: 1.15;\n  color: var(--gray);\n  white-space: pre;\n}\n\n.langscape-tree-subtext + .langscape-tree-subtext {\n  margin-left: 0.32em;\n}\n\n.langscape-tree-empty {\n  color: var(--gray);\n  opacity: 0.55;\n  font-size: 1.125rem;\n  font-weight: 400;\n}\n\n/* Merged Markdown tables -------------------------------------------------- */\n.langscape-merged-table td.langscape-table-anchor,\n.langscape-merged-table th.langscape-table-anchor {\n  vertical-align: middle;\n}\n\n.langscape-merged-table > tbody > tr.langscape-table-header-row > th {\n  font-weight: 700;\n  text-align: left;\n  padding: 0.4rem 0.7rem;\n  border-bottom: 2px solid var(--gray);\n}\n\n/* Audio-only WebM embeds -------------------------------------------------- */\naudio.langscape-audio {\n  display: block;\n  width: 100%;\n  max-width: 100%;\n  margin: 0.75rem 0;\n}";

// src/scripts/tree-edges.inline.ts
var tree_edges_inline_default = '(()=>{(()=>{let w="http://www.w3.org/2000/svg";function p(e){let t=e.querySelector(":scope > .langscape-tree-edges");if(!t)return;let n=Math.max(e.scrollWidth,e.clientWidth),o=Math.max(e.scrollHeight,e.clientHeight);if(!n||!o)return;t.setAttribute("viewBox",`0 0 ${n} ${o}`),t.setAttribute("width",String(n)),t.setAttribute("height",String(o)),t.style.width=`${n}px`,t.style.height=`${o}px`,t.replaceChildren();let i=e.getBoundingClientRect();if(!i.width||!i.height)return;let h=e.querySelectorAll(".langscape-tree-node");for(let d of h){let c=d.querySelector(":scope > .langscape-tree-label-row > .langscape-tree-label"),f=d.querySelector(":scope > .langscape-tree-children");if(!c||!f)continue;let r=c.getBoundingClientRect();if(!r.width||!r.height)continue;let L=f.querySelectorAll(":scope > .langscape-tree-node");for(let E of L){let m=E.querySelector(":scope > .langscape-tree-label-row > .langscape-tree-label");if(!m)continue;let a=m.getBoundingClientRect();if(!a.width||!a.height)continue;let s=document.createElementNS(w,"line");s.setAttribute("x1",String(r.left-i.left+r.width/2)),s.setAttribute("y1",String(r.bottom-i.top)),s.setAttribute("x2",String(a.left-i.left+a.width/2)),s.setAttribute("y2",String(a.top-i.top)),s.setAttribute("stroke-width","1"),s.setAttribute("stroke","currentColor"),t.appendChild(s)}}}function v(e,t){if(t.classList.contains("is-align-left"))return;let n=e.scrollWidth-e.clientWidth;n>0&&(e.scrollLeft=Math.round(n/2))}function g(){let e=document.querySelectorAll(".langscape-tree-block");for(let t of e){let n=t.querySelector(".langscape-tree");n&&(p(n),v(t,n))}}let l=null;function u(){l?.disconnect(),l=null;let e=document.querySelectorAll(".langscape-tree");if(e.length===0)return;let t=()=>{typeof window.requestAnimationFrame=="function"?window.requestAnimationFrame(()=>{window.requestAnimationFrame(g)}):window.setTimeout(g,0)};if(t(),typeof ResizeObserver<"u"){l=new ResizeObserver(c=>{for(let f of c){let r=f.target;r.isConnected&&p(r)}});for(let c of e)l.observe(c)}let n=()=>g();window.addEventListener("resize",n);let o=document.fonts,i=()=>t();o&&(o.ready.then(i),typeof o.addEventListener=="function"&&o.addEventListener("loadingdone",i));let h=()=>{l?.disconnect(),l=null,window.removeEventListener("resize",n),o&&typeof o.removeEventListener=="function"&&o.removeEventListener("loadingdone",i)},d=window;typeof d.addCleanup=="function"&&d.addCleanup(h)}document.addEventListener("nav",u),document.addEventListener("render",u),document.readyState==="loading"?document.addEventListener("DOMContentLoaded",u,{once:!0}):u()})();})();\n';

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
    const key = `${ctx?.buildId ?? ""}\0${contentDir ?? ""}`;
    if (cachedCatalog && cachedKey === key) {
      return cachedCatalog;
    }
    const catalog = loadFontCatalog(contentDir, {
      settingsPath: opts.settingsPath,
      fontDirs: opts.fontDirs,
      fonts: opts.fonts
    });
    cachedKey = key;
    cachedCatalog = catalog;
    return catalog;
  };
  const getTreeAlignment = (ctx) => {
    if (opts.hasExplicitTreeAlignment) return opts.treeAlignment;
    return getCatalog(ctx).treeAlignment ?? opts.treeAlignment;
  };
  return {
    name: "Langscape",
    markdownPlugins(ctx) {
      const plugins = [];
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
    renderTransforms(ctx) {
      return {
        after: [
          (root, slug, componentData) => {
            if (opts.enableFonts) {
              applyTranscludedNoteFonts(root, componentData, String(slug));
            }
            if (opts.enableAudioWebmFix) {
              upgradeAudioOnlyWebmVideos(
                root,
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
      return { css, js, assets, additionalHead: [] };
    }
  };
};

export { DEFAULT_LANGSCAPE_OPTIONS, FONT_DIRECTIONS, Langscape, buildFontFaceCss, buildSyntaxTreeHast, classNameForId, createFontCatalog, Langscape as default, escapeCssString, findFontSpans, findTables, findUnclosedFontOpener, fontDirection, fontElementProperties, fontFaceSource, fontFamilyAttribute, fontFamilyValue, fontFormatFromPath, formatFontSpan, hasFontMarkup, hasMarkers, hasMerges, humanizeFontFilename, inspectFontData, isAudioOnlyWebmBytes, isAudioOnlyWebmFile, isEscaped, isFontFile, isRtlDirection, isVerticalDirection, loadFontCatalog, makeFontId, normalizeFontDirection, noteFontCssClasses, parseFontNames, parseFontSpanSegments, parseSyntaxTreeLabel, parseSyntaxTreeLine, parseTableAt, resolveLayout, sanitizeFamilyName, serializeSyntaxTree, slugify, tableFromDomRows, unescapeOpeners };
//# sourceMappingURL=index.js.map
//# sourceMappingURL=index.js.map