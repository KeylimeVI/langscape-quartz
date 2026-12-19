import { QuartzTransformerPluginInstance, QuartzPageTypePluginInstance, StaticAsset, ProcessedContent } from '@quartz-community/types';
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
type LangscapePluginInstance = QuartzTransformerPluginInstance & QuartzPageTypePluginInstance;
declare const Langscape: (userOpts?: Partial<LangscapeOptions>) => LangscapePluginInstance;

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

interface LexurgyFeatureDef {
    name: string;
    kind: "binary" | "multivalued";
    values: string[];
    /** Default value marked with `*` in Lexurgy, if any. */
    defaultValue?: string;
    isSyllable: boolean;
}
interface LexurgyDiacritic {
    symbol: string;
    position: "after" | "before";
    isSyllable: boolean;
    /** Feature assignments applied when this diacritic attaches to a symbol. */
    features: Record<string, string>;
}
interface LexurgyPhonology {
    /** Base phoneme symbols declared via `Symbol` (and literal `Class` members). */
    symbols: string[];
    /** Declared `Diacritic` entries (segmental and syllable-level). */
    diacritics: LexurgyDiacritic[];
    /** Declared non-syllable `Feature` definitions (binary and multivalued). */
    features: LexurgyFeatureDef[];
    /** Resolved per-symbol feature assignments: symbol -> { featureName: value }. */
    symbolFeatures: Map<string, Record<string, string>>;
    /** Resolved `Class` definitions mapping class name -> member symbols. */
    classes: Map<string, string[]>;
    /** Feature names set by at least one segmental `Diacritic` (e.g. aspirated, long, nasal). */
    diacriticFeatures: Set<string>;
}
/**
 * Extract phoneme symbols, diacritics, features (binary & multivalued),
 * per-symbol feature assignments, and classes from a Lexurgy `.lsc` file.
 */
declare function extractLexurgyPhonology(source: string): LexurgyPhonology;

type PhonStatsInput = {
    id: string;
    kind: "text";
    value: string;
} | {
    id: string;
    kind: "folder-property";
    folder: string;
    property: string;
} | {
    id: string;
    kind: "folder-titles";
    folder: string;
} | {
    id: string;
    kind: "note-property";
    file: string;
    property: string;
} | {
    id: string;
    kind: "note-body";
    file: string;
};
interface PhonemeGroup {
    id: string;
    name: string;
    phonemes: string[];
    /** Whether this group affects chart coloring and grouping. */
    active: boolean;
}
interface PhonologyConfig {
    mode: "custom" | "lexurgy";
    groups: PhonemeGroup[];
    lexurgyFile: string;
    /** Lexurgy selector keys affecting chart colors, e.g. `feature:place`, `class:stop`. */
    lexurgySelectors: string[];
    /** True once the user has explicitly toggled selectors (prevents re-auto-selecting when cleared). */
    lexurgySelectorsCustomized?: boolean;
    caseSensitive: boolean;
}
interface PhonemeStatsDoc {
    inputs: PhonStatsInput[];
    phonology: PhonologyConfig;
}
declare function readPhonemeStatsDoc(source: string): PhonemeStatsDoc;

interface GroupLegendEntry {
    key: string;
    label: string;
    color: string;
    /** Number of distinct phoneme types in this group. */
    phonemeCount: number;
}
interface PhonemeRow {
    phoneme: string;
    count: number;
    /** Fraction of all phoneme tokens (0..1). */
    share: number;
    /** Number of words containing this phoneme at least once. */
    wordCount: number;
    /** Fraction of analyzed words containing this phoneme (0..1). */
    wordShare: number;
    initial: number;
    medial: number;
    final: number;
    groupKey?: string;
    groupLabel?: string;
    color?: string;
}
interface BigramRow {
    pair: string;
    first: string;
    second: string;
    count: number;
    share: number;
}
interface LengthBucket {
    length: number;
    words: number;
    share: number;
}
interface UnmatchedEntry {
    text: string;
    count: number;
}
interface PhonemeStatsReport {
    inventoryMode: "custom" | "lexurgy" | "auto";
    totalWords: number;
    uniqueWords: number;
    totalTokens: number;
    uniquePhonemes: number;
    inventorySize: number;
    averageWordLength: number;
    phonemes: PhonemeRow[];
    bigrams: BigramRow[];
    lengths: LengthBucket[];
    legend: GroupLegendEntry[];
    unusedPhonemes: string[];
    unmatched: UnmatchedEntry[];
}
interface AnalyzeWordsOptions {
    inventoryMode: "custom" | "lexurgy";
    /** Explicit phonemes/digraphs/trigraphs (empty in custom mode enables automatic grapheme mode). */
    phonemes: readonly string[];
    /** Custom user-defined phoneme groups (used for coloring/filtering in custom mode). */
    customGroups?: readonly PhonemeGroup[];
    /** Extracted Lexurgy phonology (supplies diacritics, features, and classes in Lexurgy mode). */
    lexurgy?: LexurgyPhonology | null;
    /** Active Lexurgy selectors affecting chart grouping/colors (`feature:<name>` or `class:<name>`). */
    lexurgySelectors?: readonly string[];
    caseSensitive?: boolean;
}
declare function analyzeWords(words: readonly string[], options: AnalyzeWordsOptions): PhonemeStatsReport;

interface PhonstatsRenderPayload {
    title?: string;
    mode: PhonemeStatsReport["inventoryMode"];
    caseSensitive: boolean;
    lexurgyFile?: string;
    sourceNoteCount: number;
    warnings: string[];
    report: PhonemeStatsReport;
}
/**
 * Evaluate a `.phonstats` JSON document against Quartz's published notes and optional
 * `contentDir` (for `.lsc` files and note bodies), returning the serializable report payload.
 */
declare function evaluatePhonstatsSource(source: string, content: readonly ProcessedContent[], contentDir?: string, title?: string): {
    payload?: PhonstatsRenderPayload;
    error?: string;
};
/**
 * Build CSP-safe HAST (zero inline `style` attributes) for a `.phonstats` viewer.
 * Hydrated interactively by `langscape-views.inline.ts` with bar chart, hover tooltips,
 * group/feature-tensor filters, view/metric switchers, and sideways wheel scroll.
 */
declare function buildPhonstatsHast(source: string, content: readonly ProcessedContent[], contentDir?: string, opts?: {
    title?: string;
    embedded?: boolean;
}): Element;

interface LashRenderOptions {
    title?: string;
    embedded?: boolean;
    /** Optional resolver converting a vault file path (e.g. `Changes/Demo.lsc`) to an href if published. */
    resolveFileHref?: (vaultPath: string) => string | null;
}
/** Build syntax-highlighted line-numbered HAST for Lash source code. */
declare function buildLashCodeHast(source: string): Element;
/**
 * Build read-only interactive HAST for a `.lash` automation script (Visual Builder cards +
 * syntax-highlighted Code tab + Copy button). Zero inline styles, 100% CSP compliant.
 */
declare function buildLashHast(source: string, opts?: LashRenderOptions): Element;

type Field = {
    owner: string;
    key: string;
};
type Expression = {
    line: number;
} & ({
    kind: "text";
    value: string;
} | {
    kind: "ref";
    name: string;
} | {
    kind: "call";
    callee: string;
    args: Expression[];
} | {
    kind: "property";
    field: Field;
} | {
    kind: "note";
    assignments: Assignment[];
} | {
    kind: "lexer";
    keys: Field;
    values: Field;
} | {
    kind: "merge";
    left: Expression;
    right: Expression;
} | {
    kind: "pipe";
    input: Expression;
    stage: Expression;
});
type Assignment = {
    field: Field;
    fields?: Field[];
    value: Expression;
};
type Destination = {
    kind: "file";
    path: string;
    line: number;
} | {
    kind: "property";
    field: Field;
    line: number;
};
interface PipelineBranch {
    value: Expression;
    destinations: Destination[];
}
interface MultiInputPipeline {
    sources: Expression[];
    merges: Expression[];
    stages: Expression[];
    inPlace: boolean;
    extraDestinations: Destination[];
}
type Pipeline = {
    value: Expression;
    destination?: Destination;
    destinations?: Destination[];
    branches?: PipelineBranch[];
    multiInputs?: MultiInputPipeline;
};
/** Parse the entire script before evaluating anything. Lower both arrow directions to one AST. */
declare function parseLash(source: string): Pipeline[];

type VisualMiniSource = {
    kind: "base-property";
    property: string;
} | {
    kind: "text";
    value: string;
} | {
    kind: "arg";
    index: number;
} | {
    kind: "file-property";
    targetKind: "file" | "binding";
    target: string;
    property: string;
} | {
    kind: "lash-call";
    script: string;
} | {
    kind: "raw";
    code: string;
};
type VisualMiniStage = {
    id: string;
    kind: "lsc";
    file: string;
} | {
    id: string;
    kind: "lexer";
    folder: string;
    keyProperty: string;
    valueFolder?: string;
    valueProperty: string;
} | {
    id: string;
    kind: "lash";
    script: string;
} | {
    id: string;
    kind: "print";
} | {
    id: string;
    kind: "raw";
    code: string;
};
interface VisualMiniExpr {
    source: VisualMiniSource;
    stages: VisualMiniStage[];
}
type VisualPropertyDestination = {
    kind: "property";
    property: string;
} | {
    kind: "same";
};
/** Recursive inner pipeline inside a note C-block: source -> stages -> destinations. */
interface VisualPropertyFlow {
    id: string;
    source: VisualMiniSource | null;
    stages: VisualMiniStage[];
    destinations: VisualPropertyDestination[];
}
type VisualSource = {
    kind: "folder-notes";
    folder: string;
    binding: string;
} | {
    kind: "file";
    path: string;
} | {
    kind: "property";
    targetKind: "folder" | "file" | "binding";
    target: string;
    binding: string;
    property: string;
} | {
    kind: "binding";
    name: string;
} | {
    kind: "new-note";
    flows: VisualPropertyFlow[];
} | {
    kind: "text";
    value: string;
} | {
    kind: "arg";
    index: number;
} | {
    kind: "lash-call";
    script: string;
    args: VisualMiniExpr[];
} | {
    kind: "raw";
    code: string;
};
type VisualStep = {
    id: string;
    kind: "select-property";
    property: string;
} | {
    id: string;
    kind: "update-properties";
    mode: "pipe" | "merge";
    owner?: string;
    flows: VisualPropertyFlow[];
} | {
    id: string;
    kind: "merge-note";
    targetKind: "file" | "folder" | "binding" | "raw";
    target: string;
    binding: string;
} | {
    id: string;
    kind: "lsc";
    file: string;
} | {
    id: string;
    kind: "lexer";
    folder: string;
    keyProperty: string;
    valueFolder?: string;
    valueProperty: string;
} | {
    id: string;
    kind: "lash";
    script: string;
    args: VisualMiniExpr[];
} | {
    id: string;
    kind: "print";
} | {
    id: string;
    kind: "raw-stage";
    op: ">" | "+";
    code: string;
};
type VisualDestination = {
    kind: "in-place";
} | {
    kind: "print";
} | {
    kind: "folder-notes";
    folder: string;
    binding: string;
} | {
    kind: "file";
    path: string;
} | {
    kind: "property";
    targetKind: "folder" | "file" | "binding";
    target: string;
    binding: string;
    property: string;
} | {
    kind: "raw";
    code: string;
};
interface VisualPipeline {
    id: string;
    sources: VisualSource[];
    steps: VisualStep[];
    destinations: VisualDestination[];
}
interface VisualScript {
    pipelines: VisualPipeline[];
}

/** Convert Lash source text into an editable VisualScript. Throws if Lash syntax is invalid. */
declare function lashToVisual(source: string): VisualScript;

type LashTokenTag = "comment" | "string" | "operator" | "punctuation" | "keyword" | "variable" | "property" | "stage" | "path";
interface LashToken {
    from: number;
    to: number;
    tag: LashTokenTag;
}
/**
 * Forgiving line tokenizer for Lash syntax highlighting.
 * Never throws on incomplete input while the user is editing.
 */
declare function tokenizeLashLine(line: string): LashToken[];

interface LexurgyRenderOptions {
    title?: string;
    embedded?: boolean;
}
/**
 * Build syntax-highlighted line-numbered HAST for a Lexurgy `.lsc` sound-change file
 * (or fenced `lsc` / `lexurgy` code block). Zero inline styles, 100% CSP compliant.
 */
declare function buildLexurgyHast(source: string, opts?: LexurgyRenderOptions): Element;

type LexurgyTokenTag = "comment" | "keyword" | "ruleName" | "featureName" | "featureValue" | "elementName" | "elementRef" | "capture" | "operator" | "punctuation" | "symbol" | "number" | "text";
interface LexurgyToken {
    from: number;
    to: number;
    tag: LexurgyTokenTag;
}
interface LexurgyHighlightState {
    /** Declaration active on the current line. */
    decl?: string;
    /** Square-bracket matrix nesting. */
    matrixDepth: number;
    /** Parentheses in a `Feature name (a, b)` value list. */
    featureListDepth: number;
    /** Brace nesting for `Class name { ... }`. */
    braceDepth: number;
}
/**
 * Independent Lexurgy tokenizer.
 *
 * The Lexurgy web editor's grammar is GPL-3.0, so this is not a copy of it;
 * it is a small tokenizer written against the documented SC syntax. It is
 * intentionally forgiving, because this editor accepts half-written files.
 */
declare function tokenizeLexurgyLine(line: string, state: LexurgyHighlightState): LexurgyToken[];
declare function initialLexurgyState(): LexurgyHighlightState;

export { type DomTableRow, type FindFontSpansOptions, type FontCatalog, FontDirection, type FontInspection, FontRecord, type FontSpan, type FontSpanSegment, Langscape, LangscapeOptions, type LangscapePluginInstance, type LexurgyPhonology, type MarkdownTable, type MergeGroup, type ParsedFontNames, type PhonemeStatsDoc, type PhonemeStatsReport, type SyntaxTreeLabelSegment, type SyntaxTreeNode, type TableAlign, type TableCell, type TableLayout, TreeAlignment, type UnclosedFontOpener, analyzeWords, buildFontFaceCss, buildLashCodeHast, buildLashHast, buildLexurgyHast, buildPhonstatsHast, buildSyntaxTreeHast, classNameForId, createFontCatalog, Langscape as default, escapeCssString, evaluatePhonstatsSource, extractLexurgyPhonology, findFontSpans, findTables, findUnclosedFontOpener, fontDirection, fontElementProperties, fontFaceSource, fontFamilyAttribute, fontFamilyValue, fontFormatFromPath, formatFontSpan, hasFontMarkup, hasMarkers, hasMerges, humanizeFontFilename, initialLexurgyState, inspectFontData, isAudioOnlyWebmBytes, isAudioOnlyWebmFile, isEscaped, isFontFile, isRtlDirection, isVerticalDirection, lashToVisual, loadFontCatalog, makeFontId, normalizeFontDirection, noteFontCssClasses, parseFontNames, parseFontSpanSegments, parseLash, parseSyntaxTreeLabel, parseSyntaxTreeLine, parseTableAt, readPhonemeStatsDoc, resolveLayout, sanitizeFamilyName, serializeSyntaxTree, slugify, tableFromDomRows, tokenizeLashLine, tokenizeLexurgyLine, unescapeOpeners };
