import type { Element as HastElement, ElementContent } from "hast";
import type { FontCatalog } from "../fonts/catalog";
import { fontElementProperties } from "../fonts/css";
import { parseFontSpanSegments } from "../fonts/spans";
import type { TreeAlignment } from "../types";
import { parseSyntaxTreeLabel, type SyntaxTreeNode } from "./model";

function renderFormattedText(text: string, catalog: FontCatalog | null): ElementContent[] {
  if (!catalog || catalog.records.length === 0) {
    return [{ type: "text", value: text }];
  }

  const segments = parseFontSpanSegments(text, (name) => Boolean(catalog.find(name)));
  const out: ElementContent[] = [];

  for (const segment of segments) {
    if (segment.type === "text") {
      if (segment.text) out.push({ type: "text", value: segment.text });
      continue;
    }
    const record = segment.name ? catalog.find(segment.name) : undefined;
    if (!record) {
      out.push({ type: "text", value: segment.text });
      continue;
    }
    out.push({
      type: "element",
      tagName: "span",
      properties: fontElementProperties(record, false, segment.text.includes("\n")),
      children: [{ type: "text", value: segment.text }],
    });
  }

  return out;
}

function buildLabelElement(text: string, catalog: FontCatalog | null): HastElement {
  const emptyMarker: HastElement = {
    type: "element",
    tagName: "span",
    properties: { className: ["langscape-tree-empty"] },
    children: [{ type: "text", value: "○" }],
  };

  if (!text.trim()) {
    return {
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label"] },
      children: [emptyMarker],
    };
  }

  const segments = parseSyntaxTreeLabel(text);
  const hasVisibleSubtext = segments.some(
    (segment) => segment.type === "subtext" && segment.text.length > 0,
  );

  if (!hasVisibleSubtext) {
    const plain = segments
      .filter((segment) => segment.type === "text")
      .map((segment) => segment.text)
      .join("")
      .trim();
    if (!plain) {
      return {
        type: "element",
        tagName: "span",
        properties: { className: ["langscape-tree-label"] },
        children: [emptyMarker],
      };
    }
    return {
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label"] },
      children: renderFormattedText(plain, catalog),
    };
  }

  const children: ElementContent[] = [];
  const hasMainText = segments.some(
    (segment) => segment.type === "text" && segment.text.trim().length > 0,
  );
  if (!hasMainText) {
    children.push({
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-label-main"] },
      children: [emptyMarker],
    });
  }

  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index]!;
    if (segment.type === "text") {
      const next = segments[index + 1];
      const value =
        next?.type === "subtext" && next.text.length > 0
          ? segment.text.replace(/\s+$/, "")
          : segment.text;
      if (!value) continue;
      children.push({
        type: "element",
        tagName: "span",
        properties: { className: ["langscape-tree-label-main"] },
        children: renderFormattedText(value, catalog),
      });
      continue;
    }

    if (!segment.text) continue;
    children.push({
      type: "element",
      tagName: "span",
      properties: { className: ["langscape-tree-subtext"] },
      children: renderFormattedText(segment.text, catalog),
    });
  }

  return {
    type: "element",
    tagName: "span",
    properties: { className: ["langscape-tree-label", "has-subtext"] },
    children,
  };
}

function buildTreeNodeElement(
  node: SyntaxTreeNode,
  catalog: FontCatalog | null,
  level: number,
): HastElement {
  const children: ElementContent[] = [
    {
      type: "element",
      tagName: "div",
      properties: { className: ["langscape-tree-label-row"] },
      children: [buildLabelElement(node.label, catalog)],
    },
  ];

  if (node.children.length > 0) {
    children.push({
      type: "element",
      tagName: "div",
      properties: { className: ["langscape-tree-children"] },
      children: node.children.map((child) => buildTreeNodeElement(child, catalog, level + 1)),
    });
  }

  return {
    type: "element",
    tagName: "div",
    properties: {
      className: ["langscape-tree-node"],
      role: "treeitem",
      ariaLevel: String(level),
    },
    children,
  };
}

function describeTreeAria(node: SyntaxTreeNode, catalog: FontCatalog | null): string {
  const cleanLabel = (raw: string): string => {
    if (!catalog) return raw.trim() || "empty";
    const segments = parseFontSpanSegments(raw, (name) => Boolean(catalog.find(name)));
    return segments.map((s) => s.text).join("").trim() || "empty";
  };

  const label = cleanLabel(node.label);
  if (node.children.length === 0) return label;
  return `${label}(${node.children.map((c) => describeTreeAria(c, catalog)).join(", ")})`;
}

/**
 * Render a parsed `SyntaxTreeNode` into Langscape's HAST DOM structure.
 * The client-side `tree-edges.inline.ts` script populates `<svg class="langscape-tree-edges">`
 * with exact diagonal lines after fonts and layout settle (and on Quartz SPA `nav` events).
 */
export function buildSyntaxTreeHast(
  root: SyntaxTreeNode,
  catalog: FontCatalog | null,
  alignment: TreeAlignment = "center",
): HastElement {
  const treeClasses = ["langscape-tree"];
  if (alignment === "left") treeClasses.push("is-align-left");

  const svg: HastElement = {
    type: "element",
    tagName: "svg",
    properties: {
      className: ["langscape-tree-edges"],
      ariaHidden: "true",
    },
    children: [],
  };

  const treeEl: HastElement = {
    type: "element",
    tagName: "div",
    properties: {
      className: treeClasses,
      role: "img",
      ariaLabel: `Syntax tree: ${describeTreeAria(root, catalog)}`,
    },
    children: [svg, buildTreeNodeElement(root, catalog, 1)],
  };

  return {
    type: "element",
    tagName: "div",
    properties: {
      className: ["langscape-tree-block"],
      "data-langscape-tree-align": alignment,
    },
    children: [treeEl],
  };
}
