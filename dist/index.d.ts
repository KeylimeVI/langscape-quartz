import { QuartzTransformerPlugin, StaticAsset } from '@quartz-community/types';
export { BuildCtx, QuartzTransformerPlugin, QuartzTransformerPluginInstance, StaticAsset, StaticResources } from '@quartz-community/types';
import { LangscapeOptions, FontRecord, TreeAlignment, FontDirection } from './types.js';
export { DEFAULT_LANGSCAPE_OPTIONS, FONT_DIRECTIONS, FontSourceKind, LangscapeFontOption, LangscapeSettingsFile } from './types.js';
import { Properties, Element } from 'hast';

/**
 * Quartz v5 transformer plugin for Langscape.
 *
 * Supports:
 * - Custom writing-system fonts (`{nick: text}`, `{font:Name|text}`, `'''nick text'''`,
 *   multi-line and multi-paragraph font blocks, and `langscape-font` frontmatter) with all
 *   five writing directions (`ltr`, `rtl`, `rtl-native`, `vertical-rl`, `vertical-lr`) and
 *   per-font `disableHeaderBold`
 * - Syntax tree diagrams (`{tree: S(NP, VP)}`) with `[subtext]`, nested custom fonts, and
 *   SPA-aware diagonal SVG connectors
 * - Merged Markdown table cells (`<`, `^`, `>`), preserving escaped markers (`\<`, `\^`, `\>`)
 *   and unifying header-crossing rowspans
 * - Audio-only `.webm` embed detection (upgrades Langscape Quick Audio Recorder clips from
 *   `<video>` to `<audio>`)
 */
declare const Langscape: QuartzTransformerPlugin<Partial<LangscapeOptions>>;

interface FontCatalog {
    records: FontRecord[];
    treeAlignment?: TreeAlignment;
    find(name: string): FontRecord | undefined;
    toCss(assetPrefix: string): string;
    toAssets(assetPrefix: string): StaticAsset[];
}
declare function createFontCatalog(records: FontRecord[], treeAlignment?: TreeAlignment): FontCatalog;
/**
 * Discover and resolve all Langscape fonts from:
 * 1. Font files in Quartz's content directory and optional `fontDirs`
 * 2. Langscape Obsidian `data.json` or standalone `langscape.json` manifest
 * 3. Explicit `options.fonts` overrides in `quartz.config.yaml`
 */
declare function loadFontCatalog(contentDir: string | undefined, options: Pick<LangscapeOptions, "settingsPath" | "fontDirs" | "fonts">): FontCatalog;

declare function fontFormatFromPath(filePath: string): string | undefined;
declare function isFontFile(filePath: string): boolean;
declare function escapeCssString(value: string): string;
declare function slugify(value: string): string;
declare function fontFaceSource(url: string, format?: string): string;
declare function fontFamilyValue(record: Pick<FontRecord, "family">): string;
declare function fontFamilyAttribute(record: Pick<FontRecord, "family">): string;
declare function normalizeFontDirection(value: unknown): FontDirection;
declare function fontDirection(record: Pick<FontRecord, "direction">): FontDirection;
declare function isVerticalDirection(direction: FontDirection): boolean;
declare function isRtlDirection(direction: FontDirection): direction is "rtl" | "rtl-native";
declare function makeFontId(pathOrUrl: string, family: string): string;
declare function classNameForId(id: string): string;
/** Build HAST properties for an inline or block font wrapper matching Langscape's DOM attributes. */
declare function fontElementProperties(record: FontRecord, isBlock: boolean, isMultiline: boolean): Properties;
/** CSS classes applied to a note's `<article>` via `frontmatter.cssclasses` for note-level fonts. */
declare function noteFontCssClasses(record: FontRecord): string[];
/**
 * Generate `@font-face` declarations and per-font `--langscape-font-family` helper rules.
 *
 * Quartz 5.1+ extracts inline plugin CSS into `<output>/static/resource-style-<hash>.css`
 * and copies `externalResources().assets` into `<output>/static/plugins/<to>`, so
 * `url("./plugins/<assetPrefix>/<file>")` resolves correctly on root domains, subpath
 * deployments (e.g. GitHub Pages `/repo/`), `--serve`, and `--offline` builds.
 */
declare function buildFontFaceCss(records: readonly FontRecord[], assetPrefix: string): string;

/**
 * Minimal OpenType/TrueType metadata inspector (`name` table + container format).
 *
 * Mirrors Langscape's `src/fonts/font-name.ts` so font family names and binary
 * format hints match Obsidian 1:1 with zero configuration.
 */
interface ParsedFontNames {
    family?: string;
    subfamily?: string;
    fullName?: string;
    postScriptName?: string;
    version?: string;
}
interface FontInspection {
    names: ParsedFontNames;
    detectedFormat?: string;
}
declare function inspectFontData(data: Uint8Array): FontInspection;
declare function parseFontNames(data: Uint8Array): ParsedFontNames;
/** Turn `NotoSansRunic-Regular.ttf` into `Noto Sans Runic Regular`. */
declare function humanizeFontFilename(filePath: string): string;
declare function sanitizeFamilyName(name: string): string;

/**
 * Custom-font span syntax parser (exact parity with Langscape `src/fonts/spans.ts`):
 *
 *   {tengwar: elen síla}
 *   {font:Name|text}
 *   '''nickname text'''
 *
 * Font blocks may span multiple lines and multiple paragraphs. Escaped openers
 * (`\{nick:`, `\{font:`, `\'''`) render as literal text without the backslash.
 */
interface FontSpan {
    /** Index of the opening delimiter. */
    start: number;
    /** Index just past the closing delimiter. */
    end: number;
    /** Index of the first content character. */
    contentStart: number;
    /** Index just past the content. */
    contentEnd: number;
    name: string;
    content: string;
}
interface FontSpanSegment {
    type: "text" | "span";
    text: string;
    name?: string;
}
interface FindFontSpansOptions {
    /** Also match empty spans such as `{tengwar: }`. */
    includeEmpty?: boolean;
    /** Optional font-name predicate; unknown openers are skipped without swallowing later spans. */
    resolve?: (name: string) => boolean;
    /** Optional guard deciding whether a span may start at an offset (e.g. outside code). */
    canStart?: (offset: number) => boolean;
    /**
     * Whether to check raw backslash escapes (`\{`, `\'''`) in `text`.
     * Defaults to `true`. Set to `false` when `text` has already been unescaped by
     * CommonMark and `canStart` handles escape positions from the original source.
     */
    checkBackslashEscapes?: boolean;
}
interface UnclosedFontOpener {
    name: string;
    start: number;
    contentStart: number;
    closeToken: "}" | "'''";
}
declare function hasFontMarkup(text: string): boolean;
/** Find all well-formed font spans in a text or document string. */
declare function findFontSpans(text: string, options?: FindFontSpansOptions): FontSpan[];
/**
 * Find the first unclosed font opener in a block's text (used for multi-paragraph
 * font blocks whose closing `}` or `'''` appears in a later sibling block).
 */
declare function findUnclosedFontOpener(text: string, resolve: (name: string) => boolean, expectedName?: string, canStart?: (offset: number) => boolean, checkBackslashEscapes?: boolean): UnclosedFontOpener | null;
declare function parseFontSpanSegments(text: string, resolve: (name: string) => boolean, canStart?: (offset: number) => boolean, checkBackslashEscapes?: boolean): FontSpanSegment[];
declare function formatFontSpan(name: string, content?: string): string;
declare function isEscaped(text: string, index: number): boolean;
declare function unescapeOpeners(text: string): string;

/**
 * Merged cells for ordinary Markdown tables (exact parity with Langscape `src/tables/model.ts`).
 *
 * `<` joins a cell to its left, `^` joins it to the cell above, and `>` joins it to its right.
 * Escaped markers (`\<`, `\^`, `\>`) remain literal cell text.
 */
type TableAlign = "default" | "left" | "center" | "right";
interface TableCell {
    /** Unescaped cell text. */
    text: string;
    /** Raw marker string (`<`, `^`, `>`, `<^`, ...) when the cell is a merge marker. */
    marker: string | null;
}
interface MarkdownTable {
    startLine: number;
    endLine: number;
    lineNumbers: number[];
    /** Header row first, then body rows. */
    rows: TableCell[][];
    aligns: TableAlign[];
    columns: number;
    /** Common line prefix, e.g. `> ` for a table inside a blockquote/callout. */
    prefix: string;
}
interface MergeGroup {
    r: number;
    c: number;
    rowSpan: number;
    colSpan: number;
    text: string;
    /** Cell that holds the content (differs from `(r, c)` when `>` markers are used). */
    contentR: number;
    contentC: number;
}
interface TableLayout {
    rows: number;
    columns: number;
    groups: MergeGroup[];
    byCell: Array<Array<MergeGroup | null>>;
    warnings: string[];
}
interface DomTableRow {
    cells: string[];
}
declare function parseTableAt(lines: string[], startLine: number): MarkdownTable | null;
declare function findTables(lines: string[], fromLine?: number, toLine?: number): MarkdownTable[];
declare function hasMarkers(table: MarkdownTable): boolean;
declare function resolveLayout(table: MarkdownTable): TableLayout;
declare function hasMerges(layout: TableLayout): boolean;
declare function tableFromDomRows(domRows: DomTableRow[]): MarkdownTable | null;

/**
 * Syntax tree parser & label subtext parser (exact parity with Langscape `src/trees/model.ts`).
 *
 * A syntax tree is a complete Markdown line/paragraph:
 *
 *   {tree: VP(NP({Noto-Sans-Gothic: 𐌰𐍆𐌰}), V(see), NP(Det(the), Adj[+def](blue), N(sky)))}
 */
interface SyntaxTreeNode {
    label: string;
    children: SyntaxTreeNode[];
}
interface SyntaxTreeLabelSegment {
    type: "text" | "subtext";
    text: string;
    /** Raw start offset in the node label string (including `[` for subtext). */
    start: number;
    /** Raw end offset (exclusive) in the node label string (including `]` for subtext). */
    end: number;
}
declare function parseSyntaxTreeLine(line: string): SyntaxTreeNode | null;
/**
 * Split a node label into plain text and `[...]` subtext (feature) segments.
 * Brackets inside `{font: ...}` spans are left untouched; `\[` / `\]` escape
 * literal brackets in node text.
 */
declare function parseSyntaxTreeLabel(label: string): SyntaxTreeLabelSegment[];
declare function serializeSyntaxTree(root: SyntaxTreeNode): string;

/**
 * Render a parsed `SyntaxTreeNode` into Langscape's HAST DOM structure.
 * The client-side `tree-edges.inline.ts` script populates `<svg class="langscape-tree-edges">`
 * with exact diagonal lines after fonts and layout settle (and on Quartz SPA `nav` events).
 */
declare function buildSyntaxTreeHast(root: SyntaxTreeNode, catalog: FontCatalog | null, alignment?: TreeAlignment): Element;

declare function isAudioOnlyWebmBytes(bytes: Uint8Array): boolean;
declare function isAudioOnlyWebmFile(absPath: string): boolean;

export { type DomTableRow, type FindFontSpansOptions, type FontCatalog, FontDirection, type FontInspection, FontRecord, type FontSpan, type FontSpanSegment, Langscape, LangscapeOptions, type MarkdownTable, type MergeGroup, type ParsedFontNames, type SyntaxTreeLabelSegment, type SyntaxTreeNode, type TableAlign, type TableCell, type TableLayout, TreeAlignment, type UnclosedFontOpener, buildFontFaceCss, buildSyntaxTreeHast, classNameForId, createFontCatalog, Langscape as default, escapeCssString, findFontSpans, findTables, findUnclosedFontOpener, fontDirection, fontElementProperties, fontFaceSource, fontFamilyAttribute, fontFamilyValue, fontFormatFromPath, formatFontSpan, hasFontMarkup, hasMarkers, hasMerges, humanizeFontFilename, inspectFontData, isAudioOnlyWebmBytes, isAudioOnlyWebmFile, isEscaped, isFontFile, isRtlDirection, isVerticalDirection, loadFontCatalog, makeFontId, normalizeFontDirection, noteFontCssClasses, parseFontNames, parseFontSpanSegments, parseSyntaxTreeLabel, parseSyntaxTreeLine, parseTableAt, resolveLayout, sanitizeFamilyName, serializeSyntaxTree, slugify, tableFromDomRows, unescapeOpeners };
