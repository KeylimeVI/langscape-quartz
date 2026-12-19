export type FontSourceKind = "vault" | "url";

export type FontDirection = "ltr" | "rtl" | "rtl-native" | "vertical-rl" | "vertical-lr";

export const FONT_DIRECTIONS: readonly FontDirection[] = [
  "ltr",
  "rtl",
  "rtl-native",
  "vertical-rl",
  "vertical-lr",
] as const;

export type TreeAlignment = "center" | "left";

export interface FontRecord {
  id: string;
  /** CSS font-family value. */
  family: string;
  /** Display name (matches family after alias/override resolution). */
  displayName: string;
  /** Optional short code used by `{nickname: text}` and `'''nickname text'''`. */
  nickname?: string;
  /** Per-font writing direction (defaults to `"ltr"` when omitted). */
  direction?: FontDirection;
  /** When true, headings using this font render at normal weight instead of bold. */
  disableHeaderBold?: boolean;
  /** Generated CSS class carrying the `--langscape-font-family` variable. */
  className: string;
  source: FontSourceKind;
  /** Content/vault-relative POSIX path for `source === "vault"`. */
  path?: string;
  /** Absolute filesystem path for `source === "vault"`. */
  absPath?: string;
  /** Remote font URL for `source === "url"`. */
  url?: string;
  /** CSS `format(...)` hint (e.g. `"truetype"`, `"opentype"`, `"woff2"`). */
  format?: string;
  /** Relative asset filename under `static/plugins/<assetPrefix>/` for local fonts. */
  assetFile?: string;
  /** Settings entry id when configured via `customFonts` or explicit `fonts`. */
  customId?: string;
}

export interface LangscapeFontOption {
  /** Optional stable identifier. */
  id?: string;
  /** Font display/family name (or alias when paired with `path`). */
  name?: string;
  /** Alias overriding the parsed OpenType family name. */
  alias?: string;
  /** Short inline span nickname (`{nickname: text}`). */
  nickname?: string;
  /** Relative or absolute path to a local font file. */
  path?: string;
  /** Remote URL to a web font (`.woff2`, `.ttf`, `.otf`, etc.). */
  url?: string;
  /** Per-font writing direction. */
  direction?: FontDirection;
  /** Disable bold weight on headings using this font. */
  disableHeaderBold?: boolean;
  /** Whether this font entry is enabled (defaults to `true`). */
  enabled?: boolean;
}

/**
 * Subset of Langscape's Obsidian `data.json` (or a standalone `langscape.json` manifest)
 * consumed by `@langscape/quartz`.
 */
export interface LangscapeSettingsFile {
  fontNicknames?: Record<string, string>;
  fontAliases?: Record<string, string>;
  fontDirections?: Record<string, FontDirection | string>;
  fontDisableHeaderBold?: Record<string, boolean>;
  customFonts?: Array<{
    id?: string;
    name?: string;
    path?: string;
    url?: string;
    enabled?: boolean;
    sample?: string;
  }>;
  /** Optional simplified font array (alternative to Obsidian's parallel maps). */
  fonts?: LangscapeFontOption[];
  /** Optional default tree alignment from Langscape settings. */
  treeAlignment?: TreeAlignment;
}

export interface LangscapeOptions {
  /** Enable custom writing-system font spans, frontmatter fonts, and `@font-face` CSS. */
  enableFonts: boolean;
  /** Enable `{tree: ...}` syntax tree rendering. */
  enableTrees: boolean;
  /** Enable merged Markdown table cell markers (`<`, `^`, `>`). */
  enableTables: boolean;
  /** Upgrade audio-only `.webm` embeds (e.g. Langscape Quick Audio Recorder) to `<audio>`. */
  enableAudioWebmFix: boolean;
  /** Render `.phonstats` files, embeds, and `phonstats` code blocks as interactive phoneme statistics viewers. */
  enablePhonstats: boolean;
  /** Render `.lash` files, embeds, and `lash` code blocks as read-only Visual + Code views. */
  enableLash: boolean;
  /** Render `.lsc` files, embeds, and `lsc`/`lexurgy` code blocks with Lexurgy syntax highlighting. */
  enableLexurgy: boolean;
  /** Default alignment for syntax trees (`"center"` or `"left"`). */
  treeAlignment: TreeAlignment;
  /**
   * Optional explicit path to a Langscape settings file (e.g. `.obsidian/plugins/langscape/data.json`
   * or `langscape.json`). When empty/omitted, common paths are probed automatically.
   */
  settingsPath: string;
  /**
   * Extra directories to scan for font files in addition to Quartz's content directory.
   */
  fontDirs: string[];
  /** Explicit font declarations or overrides merged on top of discovered fonts and settings. */
  fonts: LangscapeFontOption[];
  /** Target folder below `static/plugins/` where local font assets are emitted. */
  assetPrefix: string;
}

export const DEFAULT_LANGSCAPE_OPTIONS: LangscapeOptions = {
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
  assetPrefix: "langscape/fonts",
};

declare module "vfile" {
  interface DataMap {
    langscapeFont?: FontRecord;
  }
}
