import type { Content as MdastContent, Paragraph as MdastParagraph, Parent as MdastParent, Root as MdastRoot } from "mdast";
import type { Plugin } from "unified";
import type { VFile } from "vfile";
import { visit } from "unist-util-visit";
import type { FontCatalog } from "../fonts/catalog";
import type { TreeAlignment } from "../types";
import { parseSyntaxTreeLine } from "./model";
import { buildSyntaxTreeHast } from "./render";

const CODE_OR_SPECIAL_TYPES = new Set(["code", "inlineCode", "math", "inlineMath"]);

function hasCodeDescendant(node: MdastContent | MdastParagraph): boolean {
  if (CODE_OR_SPECIAL_TYPES.has(node.type)) return true;
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.some((child) => hasCodeDescendant(child as MdastContent));
  }
  return false;
}

/**
 * Reconstruct raw paragraph text for `{tree: ...}` parsing.
 * Prefers slicing `file.value` via `paragraph.position` so Markdown escapes (`\[`, `\]`, `\"`)
 * and literal quotes/underscores inside tree labels are preserved verbatim.
 */
function rawParagraphLines(node: MdastParagraph, source: string | null): string[] {
  if (
    source !== null &&
    node.position?.start.offset !== undefined &&
    node.position?.end.offset !== undefined
  ) {
    const slice = source.slice(node.position.start.offset, node.position.end.offset);
    return slice.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/^\s*(?:>\s?)+/, ""));
  }

  let acc = "";
  const walk = (item: MdastContent | MdastParagraph): void => {
    if (item.type === "text") {
      acc += item.value;
    } else if (item.type === "break") {
      acc += "\n";
    } else if ("children" in item && Array.isArray(item.children)) {
      for (const child of item.children) walk(child as MdastContent);
    }
  };
  walk(node);
  return acc.replace(/\r\n?/g, "\n").split("\n");
}

function makeTreeMdastNode(
  rawLine: string,
  catalog: FontCatalog | null,
  alignment: TreeAlignment,
): MdastContent | null {
  const parsed = parseSyntaxTreeLine(rawLine);
  if (!parsed) return null;

  const hast = buildSyntaxTreeHast(parsed, catalog, alignment);
  return {
    type: "langscapeTree",
    data: {
      hName: hast.tagName,
      hProperties: hast.properties,
      hChildren: hast.children,
    },
  } as unknown as MdastContent;
}

/**
 * Remark plugin: converts `{tree: ...}` paragraphs into Langscape syntax tree diagrams.
 * Must run BEFORE font-span transformation so `{nick: text}` inside tree labels stays
 * intact for the balanced brace parser and is rendered inside each node label by the tree renderer.
 */
export function remarkLangscapeTrees(
  getCatalog: () => FontCatalog | null,
  getAlignment: () => TreeAlignment,
): Plugin<[], MdastRoot> {
  return () => (tree: MdastRoot, file: VFile) => {
    const source =
      typeof file.value === "string" || Buffer.isBuffer(file.value)
        ? String(file.value)
        : null;
    const catalog = getCatalog();
    const alignment = getAlignment();

    visit(tree, "paragraph", (node: MdastParagraph, index, parent: MdastParent | undefined) => {
      if (index === undefined || !parent) return;
      if (hasCodeDescendant(node)) return;

      const lines = rawParagraphLines(node, source);
      const fullText = lines.join("\n").trim();
      if (!fullText.includes("{tree:")) return;

      // Case 1: The entire paragraph is a single `{tree: ...}` expression.
      if (fullText.startsWith("{tree:")) {
        const single = makeTreeMdastNode(fullText, catalog, alignment);
        if (single) {
          parent.children.splice(index, 1, single);
          return index + 1;
        }
      }

      // Case 2: Every non-empty line in the paragraph is its own `{tree: ...}` expression
      // (e.g. two trees separated by a single newline without a blank line between them).
      const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
      if (nonEmpty.length > 1 && nonEmpty.every((line) => line.startsWith("{tree:"))) {
        const nodes: MdastContent[] = [];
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
