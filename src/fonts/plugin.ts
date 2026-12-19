import path from "node:path";
import type { Root as MdastRoot, Content as MdastContent, Parent as MdastParent, Text as MdastText } from "mdast";
import type { Element as HastElement, ElementContent, Root as HastRoot } from "hast";
import type { Properties } from "hast";
import type { Plugin } from "unified";
import type { VFile } from "vfile";
import { visit } from "unist-util-visit";
import type { QuartzComponentProps, QuartzPluginData } from "@quartz-community/types";
import type { FontRecord } from "../types";
import type { FontCatalog } from "./catalog";
import {
  fontDirection,
  fontElementProperties,
  fontFamilyAttribute,
  noteFontCssClasses,
} from "./css";
import {
  findFontSpans,
  findUnclosedFontOpener,
  hasFontMarkup,
  parseFontSpanSegments,
  unescapeOpeners,
} from "./spans";

const BLOCK_CONTAINER_TYPES = new Set([
  "root",
  "blockquote",
  "callout",
  "listItem",
]);

const SKIP_MDAST_TYPES = new Set([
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
  "langscapeFontText",
]);

const INLINE_BLOCK_TYPES = new Set([
  "paragraph",
  "heading",
  "tableCell",
  "calloutTitle",
]);

const RAW_TAG = "langscape-raw";

interface LangscapeFontTextNode {
  type: "langscapeFontText";
  value: string;
  data: {
    hName: typeof RAW_TAG;
    hChildren: Array<{ type: "text"; value: string }>;
  };
}

interface LangscapeFontSpanNode {
  type: "langscapeFontSpan";
  data: {
    hName: "span";
    hProperties: ReturnType<typeof fontElementProperties>;
  };
  children: MdastContent[];
}

interface LangscapeFontBlockNode {
  type: "langscapeFontBlock";
  data: {
    hName: "div";
    hProperties: ReturnType<typeof fontElementProperties>;
  };
  children: MdastContent[];
}

interface VirtualPiece {
  kind: "text" | "break";
  parent: MdastParent;
  node: MdastContent;
  start: number;
  end: number;
}

const ASCII_PUNCTUATION = /[!-/:-@[-`{-~]/;

/**
 * Detect character offsets in a parsed MDAST `text` node that were backslash-escaped
 * in the raw Markdown source (e.g. `\{got:` or `\'''`). CommonMark unescapes ASCII
 * punctuation before transformers run, so inspecting `file.value` keeps escaped openers literal.
 */
function escapedOffsetsForTextNode(node: MdastText, source: string | null): Set<number> {
  const escaped = new Set<number>();
  if (
    source === null ||
    node.position?.start.offset === undefined ||
    node.position?.end.offset === undefined
  ) {
    return escaped;
  }
  const raw = source.slice(node.position.start.offset, node.position.end.offset);
  const value = node.value;
  if (!raw.includes("\\")) return escaped;

  let r = 0;
  let v = 0;
  while (r < raw.length && v < value.length) {
    if (raw[r] === "\r" && raw[r + 1] === "\n" && value[v] === "\n") {
      r += 2;
      v += 1;
      continue;
    }
    if (
      raw[r] === "\\" &&
      r + 1 < raw.length &&
      ASCII_PUNCTUATION.test(raw[r + 1]!) &&
      raw[r + 1] === value[v]
    ) {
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
    // Resync after entities or quote/prefix trimming.
    const nextMatch = raw.indexOf(value[v]!, r);
    if (nextMatch >= 0 && nextMatch - r <= 12) {
      r = nextMatch + 1;
      v += 1;
    } else {
      r += 1;
    }
  }

  return escaped;
}

function makeProtectedTextNode(value: string): LangscapeFontTextNode {
  return {
    type: "langscapeFontText",
    value,
    data: {
      hName: RAW_TAG,
      hChildren: [{ type: "text", value }],
    },
  };
}

/**
 * Convert plain MDAST `text` leaf nodes inside a font span/block to `langscapeFontText`
 * so downstream plugins like `remark-smartypants` (order 30) never replace ASCII quotes
 * or dashes that conlang fonts map to script glyphs (e.g. Tengwar tehtar).
 */
function protectTextDescendants(node: MdastContent | MdastParent): void {
  if (SKIP_MDAST_TYPES.has(node.type) && node.type !== "langscapeFontSpan" && node.type !== "langscapeFontBlock") {
    return;
  }
  if (!("children" in node) || !Array.isArray(node.children)) return;
  const parent = node as MdastParent;
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (!child) continue;
    if (child.type === "text") {
      parent.children[i] = makeProtectedTextNode(child.value) as unknown as MdastContent;
    } else if (!SKIP_MDAST_TYPES.has(child.type)) {
      protectTextDescendants(child);
    }
  }
}

/** Collect virtual text and `<br>` pieces from a phrasing subtree. */
function collectVirtualPieces(
  container: MdastParent,
  source: string | null = null,
): { pieces: VirtualPiece[]; text: string; escaped: Set<number> } {
  const pieces: VirtualPiece[] = [];
  let text = "";
  const escaped = new Set<number>();

  const walk = (parent: MdastParent): void => {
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
        walk(child as MdastParent);
      } else {
        text += "\uFFFC";
      }
    }
  };

  walk(container);
  return { pieces, text, escaped };
}

/** Delete a character range `[from, to)` across collected virtual pieces. */
function deleteVirtualRange(pieces: VirtualPiece[], from: number, to: number): void {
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
      const textNode = piece.node as MdastText;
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

function isBlockEmpty(node: MdastContent): boolean {
  if (node.type === "text") return node.value.trim().length === 0;
  if (node.type === "break") return true;
  if (node.type === "image" || node.type === "html" || node.type === "thematicBreak" || node.type === "code" || node.type === "inlineCode") {
    return false;
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.every((child) => isBlockEmpty(child as MdastContent));
  }
  return false;
}

/**
 * Split a direct child list of a phrasing parent at a virtual offset `splitOffset`.
 * Returns `{ left, right }` child arrays, splitting a `text` node if needed.
 * Only splits at top-level children of `container` (direct children or boundaries).
 */
function splitDirectChildrenAtOffset(
  container: MdastParent,
  splitOffset: number,
): { left: MdastContent[]; right: MdastContent[] } | null {
  let cursor = 0;

  const measure = (node: MdastContent): number => {
    if (node.type === "text") return node.value.length;
    if (node.type === "break") return 1;
    if (SKIP_MDAST_TYPES.has(node.type)) return 1;
    if ("children" in node && Array.isArray(node.children)) {
      let total = 0;
      for (const c of node.children) total += measure(c as MdastContent);
      return total;
    }
    return 1;
  };

  const left: MdastContent[] = [];
  const right: MdastContent[] = [];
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

    // Offset falls inside this direct child.
    if (child.type === "text") {
      const local = splitOffset - childStart;
      const before = child.value.slice(0, local);
      const after = child.value.slice(local);
      if (before) left.push({ type: "text", value: before });
      if (after) right.push({ type: "text", value: after });
      splitDone = true;
      continue;
    }

    // Offset falls inside an inline wrapper child (e.g. emphasis/strong); clone-split it.
    if ("children" in child && Array.isArray(child.children) && !SKIP_MDAST_TYPES.has(child.type)) {
      const inner = splitDirectChildrenAtOffset(child as MdastParent, splitOffset - childStart);
      if (!inner) return null;
      if (inner.left.length > 0) {
        left.push({ ...child, children: inner.left } as MdastContent);
      }
      if (inner.right.length > 0) {
        right.push({ ...child, children: inner.right } as MdastContent);
      }
      splitDone = true;
      continue;
    }

    return null;
  }

  return { left, right };
}

/**
 * Wrap sibling multi-paragraph font blocks inside `container` (`root`, `blockquote`, `callout`,
 * `listItem`), mirroring Langscape's `decorateMultiBlockSpans`.
 */
function transformMultiBlockSpans(
  container: MdastParent,
  catalog: FontCatalog,
  source: string | null,
): void {
  const resolve = (name: string) => Boolean(catalog.find(name));

  // Recurse into child block containers first? No, outer multi-block spans may enclose
  // nested blockquotes/lists, so handle this level first then recurse into children.
  let i = 0;
  while (i < container.children.length) {
    const startChild = container.children[i];
    if (
      !startChild ||
      SKIP_MDAST_TYPES.has(startChild.type) ||
      !("children" in startChild) ||
      !Array.isArray(startChild.children)
    ) {
      i++;
      continue;
    }

    // Don't treat nested block containers (like blockquotes/lists) as the opener block itself;
    // they'll be processed when we recurse into them.
    if (BLOCK_CONTAINER_TYPES.has(startChild.type) || startChild.type === "list" || startChild.type === "table") {
      i++;
      continue;
    }

    const startParent = startChild as MdastParent;
    const startCollected = collectVirtualPieces(startParent, source);
    const hasSourcePos = source !== null && startChild.position?.start.offset !== undefined;
    const opener = findUnclosedFontOpener(
      startCollected.text,
      resolve,
      undefined,
      (offset) => !startCollected.escaped.has(offset),
      !hasSourcePos,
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
      if (
        !candidate ||
        SKIP_MDAST_TYPES.has(candidate.type) ||
        BLOCK_CONTAINER_TYPES.has(candidate.type) ||
        candidate.type === "list" ||
        candidate.type === "table" ||
        !("children" in candidate)
      ) {
        continue;
      }
      const collected = collectVirtualPieces(candidate as MdastParent);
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

    const closeChild = container.children[closeChildIndex] as MdastParent;
    const middleChildren = container.children.slice(i + 1, closeChildIndex);

    const hasPrefix = startCollected.text.slice(0, opener.start).trim().length > 0;
    deleteVirtualRange(startCollected.pieces, opener.start, opener.contentStart);

    const closeCollected = collectVirtualPieces(closeChild, source);
    const closeEnd = closeOffset + opener.closeToken.length;
    const hasSuffix = closeCollected.text.slice(closeEnd).trim().length > 0;
    // Strip an optional single newline immediately before a standalone closing delimiter.
    let closeDeleteStart = closeOffset;
    if (!hasSuffix && closeDeleteStart > 0 && closeCollected.text[closeDeleteStart - 1] === "\n") {
      closeDeleteStart--;
      if (closeDeleteStart > 0 && closeCollected.text[closeDeleteStart - 1] === "\r") {
        closeDeleteStart--;
      }
    }
    deleteVirtualRange(closeCollected.pieces, closeDeleteStart, closeEnd);

    const replacement: MdastContent[] = [];
    const wrappedChildren: MdastContent[] = [];

    if (hasPrefix) {
      const split = splitDirectChildrenAtOffset(startParent, opener.start);
      if (split) {
        startParent.children = split.left;
        if (!isBlockEmpty(startChild)) replacement.push(startChild);
        if (split.right.length > 0) {
          const tailBlock = { ...startChild, children: split.right } as MdastContent;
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

    let suffixBlock: MdastContent | null = null;
    if (hasSuffix) {
      const split = splitDirectChildrenAtOffset(closeChild, closeOffset);
      if (split) {
        if (split.left.length > 0) {
          const headBlock = { ...closeChild, children: split.left } as unknown as MdastContent;
          if (!isBlockEmpty(headBlock)) wrappedChildren.push(headBlock);
        }
        closeChild.children = split.right;
        if (!isBlockEmpty(closeChild as unknown as MdastContent)) {
          suffixBlock = closeChild as unknown as MdastContent;
        }
      } else {
        if (!isBlockEmpty(closeChild as unknown as MdastContent)) {
          wrappedChildren.push(closeChild as unknown as MdastContent);
        }
      }
    } else if (!isBlockEmpty(closeChild as unknown as MdastContent)) {
      wrappedChildren.push(closeChild as unknown as MdastContent);
    }

    const wrapper: LangscapeFontBlockNode = {
      type: "langscapeFontBlock",
      data: {
        hName: "div",
        hProperties: fontElementProperties(record, true, false),
      },
      children: wrappedChildren,
    };
    protectTextDescendants(wrapper as unknown as MdastParent);
    replacement.push(wrapper as unknown as MdastContent);
    if (suffixBlock) replacement.push(suffixBlock);

    container.children.splice(i, closeChildIndex - i + 1, ...replacement);
    i += replacement.length;
  }

  // Recurse into nested block containers.
  for (const child of container.children) {
    if (!child || SKIP_MDAST_TYPES.has(child.type)) continue;
    if (BLOCK_CONTAINER_TYPES.has(child.type) && "children" in child) {
      transformMultiBlockSpans(child as MdastParent, catalog, source);
    } else if (child.type === "list" && "children" in child) {
      for (const item of (child as MdastParent).children) {
        if ("children" in item) transformMultiBlockSpans(item as MdastParent, catalog, source);
      }
    }
  }
}

/**
 * Transform multi-node inline font spans within a phrasing container (e.g.
 * `{tengwar: **bold** and [[link]]}` or spans broken by `<br>` soft/hard breaks).
 */
function transformInlineCrossNodeSpans(
  container: MdastParent,
  catalog: FontCatalog,
  source: string | null,
): void {
  const resolve = (name: string) => Boolean(catalog.find(name));
  const isBlockHost = INLINE_BLOCK_TYPES.has(container.type);

  for (let guard = 0; guard < 200; guard++) {
    const { pieces, text, escaped } = collectVirtualPieces(container, source);
    if (pieces.length <= 1 || !hasFontMarkup(text)) break;

    const hasSourcePos = source !== null && pieces.some((p) => p.node.position?.start.offset !== undefined);
    const spans = findFontSpans(text, {
      resolve,
      canStart: (offset) => !escaped.has(offset),
      checkBackslashEscapes: !hasSourcePos,
    }).filter((span) => {
      const startPiece = pieces.find((p) => span.start >= p.start && span.start < p.end);
      const endPiece = pieces.find((p) => span.end > p.start && span.end <= p.end);
      return Boolean(startPiece && endPiece && startPiece !== endPiece);
    });
    if (spans.length === 0) break;

    const span = spans[spans.length - 1];
    if (!span) break;
    const record = catalog.find(span.name);
    if (!record) break;

    const isStandalone =
      isBlockHost &&
      text.slice(0, span.start).trim().length === 0 &&
      text.slice(span.end).trim().length === 0;
    const isMultiline = span.content.includes("\n");
    const hasBr = pieces.some(
      (piece) =>
        piece.kind === "break" && piece.start >= span.contentStart && piece.end <= span.contentEnd,
    );
    const isBlock = isStandalone && (isMultiline || fontDirection(record) !== "ltr");

    // 1. Delete closing delimiter.
    deleteVirtualRange(pieces, span.contentEnd, span.end);

    // 2. Split out the span's content range from the container's children.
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

    // 3. Delete opening delimiter from prefix children.
    const prefixCollected = collectVirtualPieces(container);
    deleteVirtualRange(prefixCollected.pieces, span.start, prefixCollected.text.length);

    // 4. Wrap spanChildren in `langscapeFontSpan` and protect inner text nodes.
    const wrapped: LangscapeFontSpanNode = {
      type: "langscapeFontSpan",
      data: {
        hName: "span",
        hProperties: fontElementProperties(record, isBlock, isMultiline && !hasBr),
      },
      children: spanChildren,
    };
    protectTextDescendants(wrapped as unknown as MdastParent);

    container.children = [
      ...container.children,
      wrapped as unknown as MdastContent,
      ...rightTail,
    ];
  }
}

/**
 * Transform single-text-node spans and unescape `\{nick:`, `\{font:`, `\'''` openers.
 */
function transformTextNodeSpans(
  parent: MdastParent,
  catalog: FontCatalog,
  source: string | null,
): void {
  const resolve = (name: string) => Boolean(catalog.find(name));
  const isBlockHost = INLINE_BLOCK_TYPES.has(parent.type);

  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (!child || SKIP_MDAST_TYPES.has(child.type)) continue;

    if (child.type === "text") {
      const raw = child.value;
      if (!hasFontMarkup(raw)) continue;

      const escaped = escapedOffsetsForTextNode(child, source);
      const hasSourcePos = source !== null && child.position?.start.offset !== undefined;
      const segments = parseFontSpanSegments(
        raw,
        resolve,
        (offset) => !escaped.has(offset),
        !hasSourcePos,
      );
      if (segments.length === 1 && segments[0]?.type === "text") {
        const unescaped = segments[0].text;
        if (unescaped !== raw) child.value = unescaped;
        continue;
      }

      const onlyTextInParent = isBlockHost && parent.children.length === 1;
      const replacement: MdastContent[] = [];

      for (const segment of segments) {
        if (segment.type === "text") {
          if (segment.text) {
            replacement.push({ type: "text", value: segment.text });
          }
          continue;
        }
        const record = segment.name ? catalog.find(segment.name) : undefined;
        if (!record) {
          replacement.push({ type: "text", value: unescapeOpeners(segment.text) });
          continue;
        }
        const isMultiline = segment.text.includes("\n");
        const isStandalone =
          onlyTextInParent &&
          segments.every((seg) => seg === segment || (seg.type === "text" && !seg.text.trim()));
        const isBlock = isStandalone && (isMultiline || fontDirection(record) !== "ltr");

        const spanNode: LangscapeFontSpanNode = {
          type: "langscapeFontSpan",
          data: {
            hName: "span",
            hProperties: fontElementProperties(record, isBlock, isMultiline),
          },
          children: [makeProtectedTextNode(segment.text) as unknown as MdastContent],
        };
        replacement.push(spanNode as unknown as MdastContent);
      }

      parent.children.splice(i, 1, ...replacement);
      i += replacement.length - 1;
      continue;
    }

    if ("children" in child && Array.isArray(child.children)) {
      if (INLINE_BLOCK_TYPES.has(child.type)) {
        transformInlineCrossNodeSpans(child as MdastParent, catalog, source);
      }
      transformTextNodeSpans(child as MdastParent, catalog, source);
    }
  }
}

/** Apply note-level `langscape-font` / `langscape_font` frontmatter property. */
export function applyFrontmatterFont(file: VFile, catalog: FontCatalog): FontRecord | undefined {
  const frontmatter = file.data.frontmatter as Record<string, unknown> | undefined;
  if (!frontmatter || typeof frontmatter !== "object") return undefined;

  const requested = frontmatter["langscape-font"] ?? frontmatter["langscape_font"];
  if (typeof requested !== "string" || !requested.trim()) return undefined;

  const record = catalog.find(requested);
  if (!record) return undefined;

  file.data.langscapeFont = record;

  const existing = Array.isArray(frontmatter.cssclasses)
    ? frontmatter.cssclasses.filter((c): c is string => typeof c === "string")
    : typeof frontmatter.cssclasses === "string" && frontmatter.cssclasses.trim()
      ? [frontmatter.cssclasses.trim()]
      : [];

  const merged = [...existing];
  for (const cls of noteFontCssClasses(record)) {
    if (!merged.includes(cls)) merged.push(cls);
  }
  frontmatter.cssclasses = merged;

  return record;
}

/** Remark plugin: transforms Langscape font spans, multi-paragraph font blocks, and frontmatter fonts. */
export function remarkLangscapeFonts(getCatalog: () => FontCatalog): Plugin<[], MdastRoot> {
  return () => (tree: MdastRoot, file: VFile) => {
    const catalog = getCatalog();
    if (catalog.records.length === 0) return;

    const source =
      typeof file.value === "string" || Buffer.isBuffer(file.value)
        ? String(file.value)
        : null;

    applyFrontmatterFont(file, catalog);
    transformMultiBlockSpans(tree as unknown as MdastParent, catalog, source);
    transformTextNodeSpans(tree as unknown as MdastParent, catalog, source);
  };
}

/**
 * Rehype plugin: unwraps temporary `<langscape-raw>` elements back into plain HAST text nodes.
 * This ensures zero custom HTML tags remain in the output while having protected conlang text
 * from `remark-smartypants`.
 */
export const rehypeUnwrapLangscapeRaw: Plugin<[], HastRoot> = () => (tree: HastRoot) => {
  visit(tree, "element", (node: HastElement, index, parent) => {
    if (node.tagName !== RAW_TAG || index === undefined || !parent) return;
    const textChildren: ElementContent[] = node.children.filter(
      (c): c is ElementContent => c.type === "text",
    );
    parent.children.splice(index, 1, ...textChildren);
    return index;
  });
};

function classListOf(el: HastElement): string[] {
  const existing: unknown = el.properties?.className;
  if (Array.isArray(existing)) {
    return existing.filter((v): v is string => typeof v === "string");
  }
  if (typeof existing === "string") {
    return existing.split(/\s+/).filter(Boolean);
  }
  return [];
}

/**
 * Render-time HAST transform: propagates `langscape-font` from transcluded notes onto their
 * embedded `.markdown-embed-content` container so transcluded conlang notes keep their font
 * and writing direction inside host notes.
 */
export function applyTranscludedNoteFonts(
  root: HastRoot,
  componentData: QuartzComponentProps,
  pageSlug?: string,
): void {
  const allFiles = componentData.allFiles as QuartzPluginData[] | undefined;
  if (!allFiles || allFiles.length === 0) return;

  const fontBySlug = new Map<string, FontRecord>();
  for (const page of allFiles) {
    const record = (page as Record<string, unknown>).langscapeFont as FontRecord | undefined;
    if (page.slug && record) {
      fontBySlug.set(String(page.slug), record);
    }
  }
  if (fontBySlug.size === 0) return;

  const currentSlug = (pageSlug ?? String(componentData.fileData?.slug ?? "")).replace(/^\/+/, "");
  const currentDir = path.posix.dirname(currentSlug) === "." ? "" : path.posix.dirname(currentSlug);

  visit(root, "element", (el: HastElement) => {
    const classes = classListOf(el);
    if (!classes.includes("transclude")) return;

    const normalizeTargetSlug = (raw: string | undefined): string | undefined => {
      if (!raw) return undefined;
      const clean = raw.split("#", 1)[0]?.split("?", 1)[0]?.trim();
      if (!clean) return undefined;
      if (clean.startsWith("./") || clean.startsWith("../")) {
        const joined = path.posix.normalize(path.posix.join(currentDir, clean)).replace(/^\/+/, "");
        return joined && !joined.startsWith("..") ? joined : undefined;
      }
      return clean.replace(/^\/+/, "") || undefined;
    };

    let targetSlug = normalizeTargetSlug(
      (el.properties?.["data-slug"] as string | undefined) ??
        (el.properties?.dataSlug as string | undefined) ??
        (el.properties?.["data-url"] as string | undefined) ??
        (el.properties?.dataUrl as string | undefined),
    );

    if (!targetSlug) {
      // Fallback: inspect descendant link attributes inside the transclude container.
      visit(el, "element", (child: HastElement) => {
        if (targetSlug) return;
        const candidate = normalizeTargetSlug(
          (child.properties?.["data-slug"] as string | undefined) ??
            (child.properties?.dataSlug as string | undefined) ??
            (child.properties?.["data-url"] as string | undefined) ??
            (child.properties?.dataUrl as string | undefined),
        );
        if (candidate) targetSlug = candidate;
      });
    }
    if (!targetSlug) return;

    const record = fontBySlug.get(targetSlug);
    if (!record) return;

    // Apply note font onto `.markdown-embed-content` child (or the transclude container itself).
    let targetContainer: HastElement = el;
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
      "data-langscape-font": record.displayName,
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

const HAST_SKIP_TAGS = new Set(["code", "pre", "script", "style", "svg", "textarea"]);
const HAST_SKIP_CLASSES = new Set([
  "langscape-font",
  "langscape-ps-root",
  "langscape-lash-root",
  "langscape-lsc-root",
]);

/**
 * Transform `{nick: text}`, `{font:Name|text}`, and `'''nick text'''` spans inside plain HAST
 * text nodes (for example, Obsidian Base dictionary cells rendered by `@quartz-community/bases-page`).
 */
export function applyFontsToHast(root: HastRoot, catalog: FontCatalog): void {
  if (catalog.records.length === 0) return;

  const walk = (parent: HastRoot | HastElement) => {
    if (!Array.isArray(parent.children)) return;
    const next: ElementContent[] = [];
    let changed = false;

    for (const child of parent.children) {
      if (child.type === "element") {
        const classes = classListOf(child);
        if (
          !HAST_SKIP_TAGS.has(child.tagName.toLowerCase()) &&
          !classes.some((c) => HAST_SKIP_CLASSES.has(c))
        ) {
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
              const record = seg.name ? catalog.find(seg.name) : undefined;
              if (!record) {
                next.push({ type: "text", value: seg.text });
                continue;
              }
              const props: Properties = fontElementProperties(
                record,
                false,
                seg.text.includes("\n"),
              );
              next.push({
                type: "element",
                tagName: "span",
                properties: props,
                children: [{ type: "text", value: seg.text }],
              });
            }
          }
          continue;
        }
      }
      next.push(child as ElementContent);
    }

    if (changed) {
      parent.children = next;
    }
  };

  walk(root);
}
