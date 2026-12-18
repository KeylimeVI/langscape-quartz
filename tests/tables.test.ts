import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { VFile } from "vfile";
import type { BuildCtx, FilePath, FullSlug } from "@quartz-community/types";
import type { Root as MdastRoot } from "mdast";
import type { Root as HastRoot } from "hast";
import { Langscape } from "../src/index";

function makeCtx(): BuildCtx {
  return {
    buildId: "tables-test",
    argv: {
      directory: process.cwd(),
      verbose: false,
      output: "/tmp/out",
      serve: false,
      watch: false,
      port: 8080,
      wsPort: 3001,
    },
    cfg: { configuration: {} },
    allSlugs: [] as FullSlug[],
    allFiles: [] as FilePath[],
    incremental: false,
  };
}

async function renderTable(
  md: string,
  options: Parameters<typeof Langscape>[0] = {},
): Promise<Document> {
  const ctx = makeCtx();
  const plugin = Langscape(options);

  const mdProc = unified().use(remarkParse).use(remarkGfm).use(plugin.markdownPlugins!(ctx));
  const file = new VFile({ value: md, path: "table.md" });
  const mdAst = mdProc.parse(file);
  const transformed = await mdProc.run(mdAst, file);

  const htmlProc = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(plugin.htmlPlugins!(ctx));
  const hast = (await htmlProc.run(transformed as MdastRoot, file)) as HastRoot;
  const html = String(unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast));
  return new JSDOM(html).window.document;
}

describe("Merged Markdown tables", () => {
  it("merges horizontal (<), vertical (^), and 2x2 blocks and removes covered cells", async () => {
    const md = [
      "| Group | < | Notes |",
      "| --- | --- | --- |",
      "| **Labial** | p | stop |",
      "| ^ | b | < |",
    ].join("\n");

    const doc = await renderTable(md);
    const table = doc.querySelector("table")!;
    expect(table.classList.contains("langscape-merged-table")).toBe(true);
    expect(table.getAttribute("data-langscape-table")).toBe("true");
    // No temporary index attribute leaked
    expect(table.hasAttribute("data-langscape-table-idx")).toBe(false);

    // Header stays in <thead> when no merge crosses row 0 -> row 1
    const theadRows = table.querySelectorAll("thead tr");
    expect(theadRows).toHaveLength(1);
    const headerCells = theadRows[0]!.querySelectorAll("th");
    expect(headerCells).toHaveLength(2);
    expect(headerCells[0]!.getAttribute("colspan")).toBe("2");
    expect(headerCells[0]!.textContent?.trim()).toBe("Group");

    // Body rows have clean HTML5 geometry (covered cells removed!)
    const bodyRows = table.querySelectorAll("tbody tr");
    expect(bodyRows).toHaveLength(2);
    expect(bodyRows[0]!.querySelectorAll("td")).toHaveLength(3);
    expect(bodyRows[0]!.querySelectorAll("td")[0]!.getAttribute("rowspan")).toBe("2");
    expect(bodyRows[0]!.querySelectorAll("td")[0]!.innerHTML).toContain("<strong>Labial</strong>");

    // Row 2 has only 1 cell (`b` with colspan=2; col 0 covered by rowspan above, col 2 covered by `<`)
    const row2Cells = bodyRows[1]!.querySelectorAll("td");
    expect(row2Cells).toHaveLength(1);
    expect(row2Cells[0]!.getAttribute("colspan")).toBe("2");
    expect(row2Cells[0]!.textContent?.trim()).toBe("b");
  });

  it("moves content for right-merge (>) markers while preserving rich inline markup & fonts", async () => {
    const md = [
      "| Col 1 | Col 2 |",
      "| --- | --- |",
      "| > | **Moved** {got: 𐌰𐍆𐌰} |",
    ].join("\n");

    const doc = await renderTable(md, {
      fonts: [{ name: "Noto Sans Gothic", url: "https://example.com/g.ttf", nickname: "got" }],
    });

    const bodyCells = doc.querySelectorAll("tbody tr td");
    expect(bodyCells).toHaveLength(1);
    expect(bodyCells[0]!.getAttribute("colspan")).toBe("2");
    expect(bodyCells[0]!.innerHTML).toContain("<strong>Moved</strong>");
    expect(bodyCells[0]!.querySelector(".langscape-font")?.textContent).toBe("𐌰𐍆𐌰");
  });

  it("unifies header row into <tbody> when a vertical merge crosses the header/body boundary", async () => {
    const md = [
      "| Case | Sg | Pl |",
      "| --- | --- | --- |",
      "| ^ | -a | -i |",
      "| Gen | -os | -on |",
    ].join("\n");

    const doc = await renderTable(md);
    const table = doc.querySelector("table")!;
    expect(table.classList.contains("langscape-table-unified")).toBe(true);
    expect(table.querySelector("thead")).toBeNull();

    const tbodyRows = table.querySelectorAll("tbody tr");
    expect(tbodyRows).toHaveLength(3);
    expect(tbodyRows[0]!.classList.contains("langscape-table-header-row")).toBe(true);

    const caseHeader = tbodyRows[0]!.querySelectorAll("th")[0]!;
    expect(caseHeader.getAttribute("rowspan")).toBe("2");
    expect(caseHeader.textContent?.trim()).toBe("Case");

    // Second row (`^` removed) has 2 cells: `-a` and `-i`
    expect(tbodyRows[1]!.querySelectorAll("td")).toHaveLength(2);
  });

  it("preserves escaped markers (\\<, \\^, \\>) as literal text without merging", async () => {
    const md = [
      "| Symbol | Meaning |",
      "| --- | --- |",
      "| \\< | derives from |",
      "| \\> | becomes |",
      "| \\^ | caret |",
    ].join("\n");

    const doc = await renderTable(md);
    const table = doc.querySelector("table")!;
    expect(table.classList.contains("langscape-merged-table")).toBe(false);
    const cells = [...table.querySelectorAll("tbody td")].map((td) => td.textContent?.trim());
    expect(cells).toEqual(["<", "derives from", ">", "becomes", "^", "caret"]);
  });

  it("leaves non-rectangular L-shaped merges unmerged", async () => {
    const md = [
      "| A | B |",
      "| --- | --- |",
      "| x | < |",
      "| ^ | y |",
    ].join("\n");

    const doc = await renderTable(md);
    const table = doc.querySelector("table")!;
    expect(table.classList.contains("langscape-merged-table")).toBe(false);
    expect(table.querySelectorAll("tbody td")).toHaveLength(4);
  });

  it("handles merged tables inside blockquotes", async () => {
    const md = [
      "> | Form | < |",
      "> | --- | --- |",
      "> | apa | water |",
    ].join("\n");

    const doc = await renderTable(md);
    const th = doc.querySelector("blockquote table thead th")!;
    expect(th.getAttribute("colspan")).toBe("2");
    expect(th.textContent?.trim()).toBe("Form");
  });
});
