import type { Root as MdastRoot, Table as MdastTable } from "mdast";
import type { Element as HastElement, ElementContent, Root as HastRoot } from "hast";
import type { Plugin } from "unified";
import type { VFile } from "vfile";
import { visit } from "unist-util-visit";
import { toString as mdastToString } from "mdast-util-to-string";
import {
  hasMarkers,
  hasMerges,
  parseTableAt,
  resolveLayout,
  tableFromDomRows,
  type MarkdownTable,
  type TableLayout,
} from "./model";

const TABLE_IDX_PROP = "data-langscape-table-idx";

const vfileTableLayouts = new WeakMap<VFile, TableLayout[]>();

function hastText(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type === "element") return node.children.map(hastText).join("");
  return "";
}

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

function addClass(el: HastElement, ...names: string[]): void {
  const classes = new Set(classListOf(el));
  for (const name of names) classes.add(name);
  el.properties = { ...el.properties, className: [...classes] };
}

function resolveTableFromMdast(node: MdastTable, sourceLines: string[] | null): MarkdownTable | null {
  if (sourceLines && node.position) {
    const startIdx = node.position.start.line - 1;
    const parsed = parseTableAt(sourceLines, startIdx);
    if (parsed && parsed.rows.length === node.children.length) {
      return parsed;
    }
  }

  return tableFromDomRows(
    node.children.map((row) => ({
      cells: row.children.map((cell) => mdastToString(cell).trim()),
    })),
  );
}

/**
 * Remark plugin: parses raw Markdown tables (preserving backslash escapes like `\<`) and
 * attaches resolved `TableLayout` indices onto MDAST `table` nodes for the HAST pass.
 */
export const remarkLangscapeTables: Plugin<[], MdastRoot> = () => (tree: MdastRoot, file: VFile) => {
  const rawSource = typeof file.value === "string" || Buffer.isBuffer(file.value)
    ? String(file.value)
    : null;
  const sourceLines = rawSource !== null ? rawSource.replace(/\r\n?/g, "\n").split("\n") : null;
  const layouts: TableLayout[] = [];

  visit(tree, "table", (node: MdastTable) => {
    const data = (node.data ??= {}) as { hProperties?: Record<string, unknown> };
    const table = resolveTableFromMdast(node, sourceLines);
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
      [TABLE_IDX_PROP]: String(idx),
    };
  });

  if (layouts.length > 0) {
    vfileTableLayouts.set(file, layouts);
  }
};

interface ExtractedRows {
  thead: HastElement | null;
  tbody: HastElement | null;
  rows: HastElement[];
  cells: HastElement[][];
}

function extractHastTableRows(tableEl: HastElement): ExtractedRows {
  let thead: HastElement | null = null;
  let tbody: HastElement | null = null;
  const rows: HastElement[] = [];

  const collectTr = (container: HastElement): void => {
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

  const cells = rows.map((row) =>
    row.children.filter(
      (c): c is HastElement => c.type === "element" && (c.tagName === "th" || c.tagName === "td"),
    ),
  );

  return { thead, tbody, rows, cells };
}

function applyHastTableLayout(tableEl: HastElement, layout: TableLayout): boolean {
  const { thead, tbody, cells } = extractHastTableRows(tableEl);
  if (cells.length < layout.rows) return false;

  const coveredCells = new Set<HastElement>();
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

  // Remove covered cells from each row so the output HTML5 table geometry is valid.
  const removeCovered = (container: HastElement): void => {
    for (const child of container.children) {
      if (child.type === "element" && child.tagName === "tr") {
        child.children = child.children.filter(
          (cell) => !(cell.type === "element" && coveredCells.has(cell)),
        );
      }
    }
  };
  if (thead) removeCovered(thead);
  if (tbody) removeCovered(tbody);
  removeCovered(tableEl);

  // HTML clamps rowspan to its own row group (<thead> vs <tbody>). When a merge spans
  // from row 0 into body rows, move the header row(s) to the top of <tbody> and remove
  // the empty <thead> so browsers span cleanly across the header/body boundary.
  if (hasHeaderCrossing && thead) {
    const headerRows = thead.children.filter(
      (c): c is HastElement => c.type === "element" && c.tagName === "tr",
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
        children: [],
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
    "data-langscape-table": "true",
  };
  return true;
}

/**
 * Rehype plugin: applies merged-cell `colspan`/`rowspan`, right-marker content moves,
 * covered-cell removal, and header-crossing unification to HAST `<table>` elements.
 */
export const rehypeLangscapeTables: Plugin<[], HastRoot> = () => (tree: HastRoot, file: VFile) => {
  const layouts = vfileTableLayouts.get(file);

  visit(tree, "element", (node: HastElement) => {
    if (node.tagName !== "table") return;

    const props = node.properties ?? {};
    const rawIdx = props[TABLE_IDX_PROP] ?? props.dataLangscapeTableIdx;
    delete props[TABLE_IDX_PROP];
    delete props.dataLangscapeTableIdx;

    if (classListOf(node).includes("langscape-table-skip")) return;

    let layout: TableLayout | undefined;
    if (rawIdx !== undefined && layouts) {
      const idx = Number(rawIdx);
      if (Number.isInteger(idx) && idx >= 0 && idx < layouts.length) {
        layout = layouts[idx];
      }
    }

    // Fallback for tables not parsed via remarkLangscapeTables (e.g. raw HTML tables).
    if (!layout && rawIdx === undefined) {
      const extracted = extractHastTableRows(node);
      if (extracted.cells.length > 0) {
        const table = tableFromDomRows(
          extracted.cells.map((row) => ({
            cells: row.map((cell) => hastText(cell).trim()),
          })),
        );
        if (table && hasMarkers(table)) {
          const fallbackLayout = resolveLayout(table);
          if (hasMerges(fallbackLayout)) layout = fallbackLayout;
        }
      }
    }

    if (layout) {
      applyHastTableLayout(node, layout);
    }
  });
};
