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

export interface FontSpan {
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

export interface FontSpanSegment {
  type: "text" | "span";
  text: string;
  name?: string;
}

export interface FindFontSpansOptions {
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

export interface UnclosedFontOpener {
  name: string;
  start: number;
  contentStart: number;
  closeToken: "}" | "'''";
}

const BRACE_OPEN = "{font:";
const TRIPLE_OPEN = "'''";

export function hasFontMarkup(text: string): boolean {
  return (
    text.includes("{font:") ||
    /\{\s*[^{}:\n]+\s*:/.test(text) ||
    text.includes(TRIPLE_OPEN) ||
    text.includes("\\'''")
  );
}

/** Find all well-formed font spans in a text or document string. */
export function findFontSpans(text: string, options: FindFontSpansOptions = {}): FontSpan[] {
  const includeEmpty = options.includeEmpty ?? false;
  const checkEscapes = options.checkBackslashEscapes ?? true;
  const { resolve, canStart } = options;
  const spans: FontSpan[] = [];
  let cursor = 0;

  while (cursor < text.length) {
    const brace = text.indexOf("{", cursor);
    const triple = text.indexOf(TRIPLE_OPEN, cursor);
    if (brace < 0 && triple < 0) break;

    let parsed: FontSpan | undefined;
    let next: number;
    if (brace >= 0 && (triple < 0 || brace < triple)) {
      next = brace + 1;
      if ((!checkEscapes || !isEscaped(text, brace)) && (!canStart || canStart(brace))) {
        parsed = text.startsWith(BRACE_OPEN, brace)
          ? parseBraceSpan(text, brace, resolve)
          : parseNamedBraceSpan(text, brace, includeEmpty, resolve);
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

/**
 * Find the first unclosed font opener in a block's text (used for multi-paragraph
 * font blocks whose closing `}` or `'''` appears in a later sibling block).
 */
export function findUnclosedFontOpener(
  text: string,
  resolve: (name: string) => boolean,
  expectedName?: string,
  canStart?: (offset: number) => boolean,
  checkBackslashEscapes = true,
): UnclosedFontOpener | null {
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
            if (
              name &&
              !/[{}|\r\n]/.test(name) &&
              (!expectedName || name === expectedName) &&
              resolve(name)
            ) {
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
            if (
              name &&
              !/[{}|\r\n"']/.test(name) &&
              (!expectedName || name === expectedName) &&
              resolve(name)
            ) {
              if (close >= 0) {
                cursor = close + 1;
                continue;
              }
              let contentStart = colon + 1;
              while (
                contentStart < text.length &&
                (text[contentStart] === " " || text[contentStart] === "\t")
              ) {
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
          if (
            name &&
            !/[{}|\r\n']/.test(name) &&
            (!expectedName || name === expectedName) &&
            resolve(name)
          ) {
            if (close >= 0) {
              cursor = close + TRIPLE_OPEN.length;
              continue;
            }
            let offset = sep;
            while (offset < tail.length && (tail[offset] === " " || tail[offset] === "\t")) {
              offset++;
            }
            if (offset < tail.length && tail[offset] === "\r") offset++;
            if (offset < tail.length && tail[offset] === "\n") offset++;
            return {
              name,
              start: triple,
              contentStart: triple + TRIPLE_OPEN.length + offset,
              closeToken: "'''",
            };
          }
        }
      }
      cursor = triple + TRIPLE_OPEN.length;
    }
  }
  return null;
}

function parseNamedBraceSpan(
  text: string,
  open: number,
  includeEmpty = false,
  resolve?: (name: string) => boolean,
): FontSpan | undefined {
  const colon = text.indexOf(":", open + 1);
  if (colon < 0) return undefined;
  const name = text.slice(open + 1, colon).trim();
  if (!name || /[{}|\r\n"']/.test(name)) return undefined;
  if (resolve && !resolve(name)) return undefined;
  const close = text.indexOf("}", colon + 1);
  if (close < 0) return undefined;
  let contentStart = colon + 1;
  let contentEnd = close;
  if (includeEmpty) {
    if (contentStart < close && text[contentStart] === " ") contentStart++;
  } else {
    while (
      contentStart < contentEnd &&
      (text[contentStart] === " " || text[contentStart] === "\t")
    ) {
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
  if (!includeEmpty && !content.trim()) return undefined;
  return {
    start: open,
    end: close + 1,
    contentStart,
    contentEnd,
    name,
    content,
  };
}

/** Legacy `{font:Name|text}` span. */
function parseBraceSpan(
  text: string,
  open: number,
  resolve?: (name: string) => boolean,
): FontSpan | undefined {
  const pipe = text.indexOf("|", open + BRACE_OPEN.length);
  if (pipe < 0) return undefined;
  const name = text.slice(open + BRACE_OPEN.length, pipe).trim();
  if (!name || /[{}|\r\n]/.test(name)) return undefined;
  if (resolve && !resolve(name)) return undefined;
  const close = text.indexOf("}", pipe + 1);
  if (close < 0) return undefined;
  const content = text.slice(pipe + 1, close);
  return {
    start: open,
    end: close + 1,
    contentStart: pipe + 1,
    contentEnd: close,
    name,
    content,
  };
}

/** Earlier `'''nickname text'''` span. */
function parseTripleSpan(
  text: string,
  open: number,
  includeEmpty = false,
  resolve?: (name: string) => boolean,
): FontSpan | undefined {
  const close = text.indexOf(TRIPLE_OPEN, open + TRIPLE_OPEN.length);
  if (close < 0) return undefined;
  const inner = text.slice(open + TRIPLE_OPEN.length, close);
  if (!inner) return undefined;

  const separator = inner.search(/\s/);
  if (separator <= 0) return undefined;
  const name = inner.slice(0, separator).trim();
  if (!name || /[{}|\r\n']/.test(name)) return undefined;
  if (resolve && !resolve(name)) return undefined;

  let contentOffset = separator;
  while (
    contentOffset < inner.length &&
    (inner[contentOffset] === " " || inner[contentOffset] === "\t")
  ) {
    contentOffset++;
  }
  if (!includeEmpty) {
    if (contentOffset < inner.length && inner[contentOffset] === "\r") contentOffset++;
    if (contentOffset < inner.length && inner[contentOffset] === "\n") contentOffset++;
  }
  const content = inner.slice(contentOffset);
  if (!content.trim()) return undefined;

  return {
    start: open,
    end: close + TRIPLE_OPEN.length,
    contentStart: open + TRIPLE_OPEN.length + contentOffset,
    contentEnd: close,
    name,
    content,
  };
}

export function parseFontSpanSegments(
  text: string,
  resolve: (name: string) => boolean,
  canStart?: (offset: number) => boolean,
  checkBackslashEscapes = true,
): FontSpanSegment[] {
  const spans = findFontSpans(text, { resolve, canStart, checkBackslashEscapes });
  const cleanText = (s: string) => (checkBackslashEscapes ? unescapeOpeners(s) : s);
  if (spans.length === 0) return [{ type: "text", text: cleanText(text) }];
  const segments: FontSpanSegment[] = [];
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

export function formatFontSpan(name: string, content = ""): string {
  const safeName =
    name
      .trim()
      .replace(/\s+/g, "-")
      .replace(/[{}|'":\r\n]/g, "") || "font";
  const safeContent = content
    .replace(/\r\n?/g, "\n")
    .replace(/\}/g, " ")
    .trim();
  return `{${safeName}: ${safeContent}}`;
}

export function isEscaped(text: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}

export function unescapeOpeners(text: string): string {
  return text
    .replace(/\\(\{font:)/g, "$1")
    .replace(/\\(\{[^{}\n]+:)/g, "$1")
    .replace(/\\'''/g, "'''");
}
