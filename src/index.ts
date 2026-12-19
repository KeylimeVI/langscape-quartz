export { Langscape } from "./transformer";
export { Langscape as default } from "./transformer";
export type { LangscapePluginInstance } from "./transformer";

export { createFontCatalog, loadFontCatalog, type FontCatalog } from "./fonts/catalog";
export {
  buildFontFaceCss,
  classNameForId,
  escapeCssString,
  fontDirection,
  fontElementProperties,
  fontFaceSource,
  fontFamilyAttribute,
  fontFamilyValue,
  fontFormatFromPath,
  isFontFile,
  isRtlDirection,
  isVerticalDirection,
  makeFontId,
  normalizeFontDirection,
  noteFontCssClasses,
  slugify,
} from "./fonts/css";
export {
  humanizeFontFilename,
  inspectFontData,
  parseFontNames,
  sanitizeFamilyName,
  type FontInspection,
  type ParsedFontNames,
} from "./fonts/font-name";
export {
  findFontSpans,
  findUnclosedFontOpener,
  formatFontSpan,
  hasFontMarkup,
  isEscaped,
  parseFontSpanSegments,
  unescapeOpeners,
  type FindFontSpansOptions,
  type FontSpan,
  type FontSpanSegment,
  type UnclosedFontOpener,
} from "./fonts/spans";
export {
  findTables,
  hasMarkers,
  hasMerges,
  parseTableAt,
  resolveLayout,
  tableFromDomRows,
  type DomTableRow,
  type MarkdownTable,
  type MergeGroup,
  type TableAlign,
  type TableCell,
  type TableLayout,
} from "./tables/model";
export {
  parseSyntaxTreeLabel,
  parseSyntaxTreeLine,
  serializeSyntaxTree,
  type SyntaxTreeLabelSegment,
  type SyntaxTreeNode,
} from "./trees/model";
export { buildSyntaxTreeHast } from "./trees/render";
export { isAudioOnlyWebmBytes, isAudioOnlyWebmFile } from "./audio/webm";
export { buildPhonstatsHast, evaluatePhonstatsSource } from "./phonstats/render";
export { readPhonemeStatsDoc, type PhonemeStatsDoc } from "./phonstats/model";
export { analyzeWords, type PhonemeStatsReport } from "./phonstats/analyze";
export { extractLexurgyPhonology, type LexurgyPhonology } from "./phonstats/lexurgy";
export { buildLashHast, buildLashCodeHast } from "./lash/render";
export { parseLash } from "./lash/parser";
export { lashToVisual } from "./lash/visual-parse";
export { tokenizeLashLine } from "./lash/highlight";
export { buildLexurgyHast } from "./lexurgy/render";
export { tokenizeLexurgyLine, initialLexurgyState } from "./lexurgy/highlight";

export {
  DEFAULT_LANGSCAPE_OPTIONS,
  FONT_DIRECTIONS,
  type FontDirection,
  type FontRecord,
  type FontSourceKind,
  type LangscapeFontOption,
  type LangscapeOptions,
  type LangscapeSettingsFile,
  type TreeAlignment,
} from "./types";

export type {
  BuildCtx,
  QuartzTransformerPlugin,
  QuartzTransformerPluginInstance,
  StaticAsset,
  StaticResources,
} from "@quartz-community/types";
