/**
 * Merged cells for ordinary Markdown tables (exact parity with Langscape `src/tables/model.ts`).
 *
 * `<` joins a cell to its left, `^` joins it to the cell above, and `>` joins it to its right.
 * Escaped markers (`\<`, `\^`, `\>`) remain literal cell text.
 */

export type TableAlign = "default" | "left" | "center" | "right";

export interface TableCell {
  /** Unescaped cell text. */
  text: string;
  /** Raw marker string (`<`, `^`, `>`, `<^`, ...) when the cell is a merge marker. */
  marker: string | null;
}

export interface CellSpan {
  raw: string;
  start: number;
  end: number;
}

export interface MarkdownTable {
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

export interface MergeGroup {
  r: number;
  c: number;
  rowSpan: number;
  colSpan: number;
  text: string;
  /** Cell that holds the content (differs from `(r, c)` when `>` markers are used). */
  contentR: number;
  contentC: number;
}

export interface TableLayout {
  rows: number;
  columns: number;
  groups: MergeGroup[];
  byCell: Array<Array<MergeGroup | null>>;
  warnings: string[];
}

export interface DomTableRow {
  cells: string[];
}

function isEscaped(line: string, index: number): boolean {
  let backslashes = 0;
  for (let i = index - 1; i >= 0 && line[i] === "\\"; i--) backslashes++;
  return backslashes % 2 === 1;
}

export function hasUnescapedPipe(line: string): boolean {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "|" && !isEscaped(line, i)) return true;
  }
  return false;
}

export function splitRowSpans(line: string): CellSpan[] {
  let first = 0;
  while (first < line.length && /\s/.test(line[first] ?? "")) first++;
  let last = line.length - 1;
  while (last >= 0 && /\s/.test(line[last] ?? "")) last--;

  let start = 0;
  let end = line.length;
  if (first <= last && line[first] === "|" && !isEscaped(line, first)) {
    start = first + 1;
  }
  if (last >= first && line[last] === "|" && !isEscaped(line, last)) {
    end = last;
  }
  if (end < start) return [{ raw: "", start, end: start }];

  const spans: CellSpan[] = [];
  let cellStart = start;
  for (let i = start; i < end; i++) {
    if (line[i] !== "|" || isEscaped(line, i)) continue;
    spans.push({ raw: line.slice(cellStart, i), start: cellStart, end: i });
    cellStart = i + 1;
  }
  spans.push({ raw: line.slice(cellStart, end), start: cellStart, end });
  return spans;
}

export function unescapeCell(raw: string): string {
  return raw.trim().replace(/\\([|<>^])/g, "$1");
}

export function cellMarker(raw: string): string | null {
  const value = raw.trim();
  return /^[<>^]+$/.test(value) ? value : null;
}

export function parseRow(line: string): { cells: TableCell[]; spans: CellSpan[] } {
  const spans = splitRowSpans(line);
  return {
    spans,
    cells: spans.map((span) => ({
      text: unescapeCell(span.raw),
      marker: cellMarker(span.raw),
    })),
  };
}

function isSeparatorCell(raw: string): boolean {
  return /^:?-+:?$/.test(raw.trim());
}

export function isSeparatorLine(line: string): boolean {
  if (!hasUnescapedPipe(line)) return false;
  const spans = splitRowSpans(line);
  return spans.length > 0 && spans.every((span) => isSeparatorCell(span.raw));
}

export function separatorToAlign(raw: string): TableAlign {
  const value = raw.trim();
  const left = value.startsWith(":");
  const right = value.endsWith(":");
  if (left && right) return "center";
  if (left) return "left";
  if (right) return "right";
  return "default";
}

export function cellIsMarker(cell: TableCell): boolean {
  return cell.marker !== null && /[<>^]/.test(cell.marker);
}

export function markerDirections(cell: TableCell): {
  left: boolean;
  up: boolean;
  right: boolean;
} {
  const marker = cell.marker ?? "";
  return {
    left: marker.includes("<"),
    up: marker.includes("^"),
    right: marker.includes(">"),
  };
}

function padCells(cells: TableCell[], columns: number): TableCell[] {
  const out = cells.slice(0, columns);
  while (out.length < columns) out.push({ text: "", marker: null });
  return out;
}

function linePrefix(line: string): string {
  return /^\s*(?:>\s?)+/.exec(line)?.[0] ?? "";
}

function stripPrefix(line: string, prefix: string): string {
  return prefix && line.startsWith(prefix) ? line.slice(prefix.length) : line;
}

function fencedLines(lines: string[]): boolean[] {
  const fenced = new Array<boolean>(lines.length).fill(false);
  let fence: { char: string; length: number } | null = null;
  for (let i = 0; i < lines.length; i++) {
    const match = /^\s{0,3}(`{3,}|~{3,})/.exec(lines[i] ?? "");
    if (!fence) {
      if (match && match[1]) {
        fence = { char: match[1][0] ?? "`", length: match[1].length };
        fenced[i] = true;
      }
      continue;
    }
    fenced[i] = true;
    if (match && match[1] && match[1][0] === fence.char && match[1].length >= fence.length) {
      fence = null;
    }
  }
  return fenced;
}

export function parseTableAt(lines: string[], startLine: number): MarkdownTable | null {
  if (startLine < 0 || startLine + 1 >= lines.length) return null;
  const rawHeader = lines[startLine] ?? "";
  const rawSep = lines[startLine + 1] ?? "";
  const prefix = linePrefix(rawHeader);
  const headerLine = stripPrefix(rawHeader, prefix);
  if (!headerLine.trim() || !hasUnescapedPipe(headerLine)) return null;
  if (!isSeparatorLine(stripPrefix(rawSep, prefix))) return null;

  const header = parseRow(headerLine);
  const separator = parseRow(stripPrefix(rawSep, prefix));
  if (separator.cells.length === 0) return null;

  let endLine = startLine + 1;
  while (endLine + 1 < lines.length) {
    const next = stripPrefix(lines[endLine + 1] ?? "", prefix);
    if (!next.trim()) break;
    if (!hasUnescapedPipe(next)) break;
    if (isSeparatorLine(next)) break;
    endLine++;
  }

  const body: Array<{ cells: TableCell[]; lineNumber: number }> = [];
  for (let line = startLine + 2; line <= endLine; line++) {
    body.push({
      cells: parseRow(stripPrefix(lines[line] ?? "", prefix)).cells,
      lineNumber: line,
    });
  }

  const columns = Math.max(
    1,
    header.cells.length,
    separator.cells.length,
    ...body.map((row) => row.cells.length),
  );
  const aligns: TableAlign[] = [];
  for (let i = 0; i < columns; i++) {
    aligns.push(separator.cells[i] ? separatorToAlign(separator.spans[i]?.raw ?? "") : "default");
  }

  return {
    startLine,
    endLine,
    lineNumbers: [startLine, ...body.map((row) => row.lineNumber)],
    rows: [padCells(header.cells, columns), ...body.map((row) => padCells(row.cells, columns))],
    aligns,
    columns,
    prefix,
  };
}

export function findTables(
  lines: string[],
  fromLine = 0,
  toLine = lines.length - 1,
): MarkdownTable[] {
  const fenced = fencedLines(lines);
  const tables: MarkdownTable[] = [];
  const start = Math.max(0, fromLine);
  const end = Math.min(lines.length - 1, toLine);
  for (let line = start; line <= end; line++) {
    if (fenced[line] || fenced[line + 1]) continue;
    const table = parseTableAt(lines, line);
    if (!table) continue;
    tables.push(table);
    line = table.endLine;
  }
  return tables;
}

export function hasMarkers(table: MarkdownTable): boolean {
  return table.rows.some((row) => row.some(cellIsMarker));
}

export function resolveLayout(table: MarkdownTable): TableLayout {
  const rowCount = table.rows.length;
  const columns = table.columns;
  const warnings: string[] = [];
  const parent: number[] = Array.from({ length: rowCount * columns }, (_, index) => index);

  const find = (value: number): number => {
    let root = value;
    while (parent[root] !== root) {
      parent[root] = parent[parent[root] ?? root] ?? root;
      root = parent[root] ?? root;
    }
    return root;
  };

  const union = (a: number, b: number): void => {
    const rootA = find(a);
    const rootB = find(b);
    if (rootA !== rootB) parent[rootB] = rootA;
  };

  const indexOf = (r: number, c: number): number => r * columns + c;
  const active: boolean[][] = Array.from({ length: rowCount }, () =>
    new Array<boolean>(columns).fill(false),
  );

  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < columns; c++) {
      const cell = table.rows[r]?.[c];
      if (!cell || !cellIsMarker(cell)) continue;
      const directions = markerDirections(cell);
      let valid = false;
      if (directions.left) {
        if (c > 0) {
          union(indexOf(r, c), indexOf(r, c - 1));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge left.`);
        }
      }
      if (directions.up) {
        if (r > 0) {
          union(indexOf(r, c), indexOf(r - 1, c));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge up.`);
        }
      }
      if (directions.right) {
        if (c < columns - 1) {
          union(indexOf(r, c), indexOf(r, c + 1));
          valid = true;
        } else {
          warnings.push(`Cell ${r + 1}:${c + 1} cannot merge right.`);
        }
      }
      const rowActive = active[r];
      if (rowActive) rowActive[c] = valid;
    }
  }

  const components = new Map<number, Array<{ r: number; c: number }>>();
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < columns; c++) {
      const root = find(indexOf(r, c));
      const list = components.get(root) ?? [];
      list.push({ r, c });
      components.set(root, list);
    }
  }

  const byCell: Array<Array<MergeGroup | null>> = Array.from({ length: rowCount }, () =>
    new Array<MergeGroup | null>(columns).fill(null),
  );
  const groups: MergeGroup[] = [];

  for (const cells of components.values()) {
    if (cells.length <= 1) continue;
    const content = cells.filter(({ r, c }) => !active[r]?.[c]);
    if (content.length !== 1) {
      const first = cells[0];
      if (first) {
        warnings.push(
          `Merge group at ${first.r + 1}:${first.c + 1} must contain exactly one content cell.`,
        );
      }
      continue;
    }
    let r1 = Infinity;
    let c1 = Infinity;
    let r2 = -Infinity;
    let c2 = -Infinity;
    for (const { r, c } of cells) {
      r1 = Math.min(r1, r);
      c1 = Math.min(c1, c);
      r2 = Math.max(r2, r);
      c2 = Math.max(c2, c);
    }
    const area = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (area !== cells.length) {
      warnings.push(
        `Merge group at ${r1 + 1}:${c1 + 1} is not a rectangle; leaving its markers visible.`,
      );
      continue;
    }
    const anchor = content[0]!;
    const group: MergeGroup = {
      r: r1,
      c: c1,
      rowSpan: r2 - r1 + 1,
      colSpan: c2 - c1 + 1,
      text: table.rows[anchor.r]?.[anchor.c]?.text ?? "",
      contentR: anchor.r,
      contentC: anchor.c,
    };
    groups.push(group);
    for (const { r, c } of cells) {
      const row = byCell[r];
      if (row) row[c] = group;
    }
  }

  groups.sort((a, b) => a.r - b.r || a.c - b.c);
  return { rows: rowCount, columns, groups, byCell, warnings };
}

export function hasMerges(layout: TableLayout): boolean {
  return layout.groups.length > 0;
}

export function tableFromDomRows(domRows: DomTableRow[]): MarkdownTable | null {
  if (domRows.length === 0) return null;
  const columns = Math.max(1, ...domRows.map((row) => row.cells.length));
  const rows = domRows.map((row) => {
    const cells: TableCell[] = row.cells.map((text) => {
      const value = text.trim();
      return {
        text: value,
        marker: /^[<>^]+$/.test(value) ? value : null,
      };
    });
    while (cells.length < columns) cells.push({ text: "", marker: null });
    return cells.slice(0, columns);
  });
  return {
    startLine: 0,
    endLine: rows.length - 1,
    lineNumbers: rows.map((_, index) => index),
    rows,
    aligns: new Array<TableAlign>(columns).fill("default"),
    columns,
    prefix: "",
  };
}
