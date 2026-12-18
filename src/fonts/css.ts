import type { Properties } from "hast";
import type { FontDirection, FontRecord } from "../types";

export function fontFormatFromPath(filePath: string): string | undefined {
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
      return undefined;
  }
}

export function fontExtensionFromPath(filePath: string): string {
  const clean = filePath.split(/[?#]/, 1)[0] ?? filePath;
  const match = /\.(ttf|otf|woff2?|ttc)$/i.exec(clean);
  return match ? match[0].toLowerCase() : ".ttf";
}

export function isFontFile(filePath: string): boolean {
  return /\.(ttf|otf|woff2?|ttc)$/i.test(filePath);
}

export function escapeCssString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ")
    .trim();
}

export function slugify(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 56);
  return slug || "font";
}

export function fontFaceSource(url: string, format?: string): string {
  return `url("${escapeCssString(url)}")${format ? ` format("${escapeCssString(format)}")` : ""}`;
}

export function fontFamilyValue(record: Pick<FontRecord, "family">): string {
  return `"${escapeCssString(record.family)}"`;
}

export function fontFamilyAttribute(record: Pick<FontRecord, "family">): string {
  return `--langscape-font-family: ${fontFamilyValue(record)}`;
}

export function normalizeFontDirection(value: unknown): FontDirection {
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

export function fontDirection(record: Pick<FontRecord, "direction">): FontDirection {
  return normalizeFontDirection(record.direction);
}

export function isVerticalDirection(direction: FontDirection): boolean {
  return direction === "vertical-rl" || direction === "vertical-lr";
}

export function isRtlDirection(direction: FontDirection): direction is "rtl" | "rtl-native" {
  return direction === "rtl" || direction === "rtl-native";
}

export function fontDirectionAttributes(
  record: Pick<FontRecord, "direction">,
): Record<string, string> {
  const dir = fontDirection(record);
  return dir === "ltr" ? {} : { "data-langscape-dir": dir };
}

export function fontHeaderBoldAttributes(
  record: Pick<FontRecord, "disableHeaderBold">,
): Record<string, string> {
  return record.disableHeaderBold ? { "data-langscape-no-header-bold": "true" } : {};
}

export function makeFontId(pathOrUrl: string, family: string): string {
  let hash = 0x811c9dc5;
  const input = `${pathOrUrl}\u0000${family}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${slugify(family)}-${(hash >>> 0).toString(36)}`;
}

export function classNameForId(id: string): string {
  return `langscape-font-${id.replace(/[^a-z0-9-]/gi, "-").toLowerCase()}`;
}

/** Build HAST properties for an inline or block font wrapper matching Langscape's DOM attributes. */
export function fontElementProperties(
  record: FontRecord,
  isBlock: boolean,
  isMultiline: boolean,
): Properties {
  const classes = ["langscape-font", record.className];
  if (isBlock) classes.push("langscape-font-block");
  if (isMultiline) classes.push("langscape-font-multiline");

  const props: Properties = {
    className: classes,
    style: fontFamilyAttribute(record),
    spellCheck: "false",
    "data-langscape-font": record.displayName,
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

/** CSS classes applied to a note's `<article>` via `frontmatter.cssclasses` for note-level fonts. */
export function noteFontCssClasses(record: FontRecord): string[] {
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

export function normalizeAssetPrefix(prefix: string | undefined): string {
  const trimmed = (prefix ?? "langscape/fonts").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const safeParts = trimmed
    .split("/")
    .filter((part) => part.length > 0 && part !== "." && part !== "..");
  return safeParts.length > 0 ? safeParts.join("/") : "langscape/fonts";
}

/**
 * Generate `@font-face` declarations and per-font `--langscape-font-family` helper rules.
 *
 * Quartz 5.1+ extracts inline plugin CSS into `<output>/static/resource-style-<hash>.css`
 * and copies `externalResources().assets` into `<output>/static/plugins/<to>`, so
 * `url("./plugins/<assetPrefix>/<file>")` resolves correctly on root domains, subpath
 * deployments (e.g. GitHub Pages `/repo/`), `--serve`, and `--offline` builds.
 */
export function buildFontFaceCss(records: readonly FontRecord[], assetPrefix: string): string {
  if (records.length === 0) return "";
  const prefix = normalizeAssetPrefix(assetPrefix);
  const chunks: string[] = [];

  for (const record of records) {
    const family = fontFamilyValue(record);
    let srcUrl: string | undefined;

    if (record.source === "url" && record.url) {
      srcUrl = record.url;
    } else if (record.source === "vault" && record.assetFile) {
      srcUrl = `./plugins/${prefix}/${encodeURIComponent(record.assetFile)}`;
    }

    if (srcUrl) {
      chunks.push(
        `@font-face {\n  font-family: ${family};\n  src: ${fontFaceSource(srcUrl, record.format)};\n  font-display: swap;\n}`,
      );
    }

    chunks.push(`.${record.className} {\n  --langscape-font-family: ${family};\n}`);
  }

  return chunks.join("\n\n");
}
