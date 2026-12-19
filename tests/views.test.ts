import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { JSDOM } from "jsdom";
import { toHtml } from "hast-util-to-html";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import type { Root as HastRoot } from "hast";
import type { BuildCtx, ProcessedContent } from "@quartz-community/types";
import { VFile } from "vfile";
import { Langscape } from "../src/transformer";
import { buildPhonstatsHast } from "../src/phonstats/render";
import { buildLashHast } from "../src/lash/render";
import { buildLexurgyHast } from "../src/lexurgy/render";

function makeProcessedNote(relativePath: string, frontmatter: Record<string, unknown>, rawText = ""): ProcessedContent {
  const vfile = new VFile({ value: rawText });
  vfile.data = {
    slug: relativePath.replace(/\.md$/i, "").toLowerCase() as never,
    relativePath: relativePath as never,
    frontmatter: frontmatter as never,
  };
  return [{ type: "root", children: [] }, vfile];
}

describe("Langscape Quartz views (.phonstats, .lash, .lsc) & Base custom fonts", () => {
  it("evaluates .phonstats with folder-property inputs and Lexurgy feature tensors, and hydrates interactively", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lq-views-"));
    try {
      fs.mkdirSync(path.join(tmp, "Changes"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, "Changes/Velari.lsc"),
        [
          "Feature place (labial, alveolar, velar)",
          "Feature +voice",
          "Symbol p [-voice labial], b [+voice labial], t [-voice alveolar], d [+voice alveolar], k [-voice velar]",
          "Symbol a, e, i, o",
        ].join("\n"),
      );

      const phonstatsJson = JSON.stringify({
        inputs: [
          { kind: "folder-property", folder: "Lexicon", property: "word" },
          { kind: "text", value: "pata bado keta" },
        ],
        phonology: {
          mode: "lexurgy",
          groups: [],
          lexurgyFile: "Changes/Velari.lsc",
          lexurgySelectors: ["feature:place", "feature:voice"],
          lexurgySelectorsCustomized: true,
          caseSensitive: true,
        },
      });

      const content: ProcessedContent[] = [
        makeProcessedNote("Lexicon/pala.md", { publish: true, word: "pata" }),
        makeProcessedNote("Lexicon/bado.md", { publish: true, word: "bado" }),
      ];

      const hast = buildPhonstatsHast(phonstatsJson, content, tmp, { title: "Velari Stats" });
      const html = toHtml(hast);
      expect(html).not.toMatch(/\sstyle="/i);
      expect(html).toContain("langscape-ps-root");
      expect(html).toContain("Lexurgy: Changes/Velari.lsc");

      // Hydrate with the compiled client script inside JSDOM
      const plugin = Langscape();
      const ctx = { argv: { directory: tmp }, allFiles: [], allSlugs: [] } as unknown as BuildCtx;
      const res = plugin.externalResources?.(ctx);
      const viewsScript = res?.js?.find(
        (j): j is Extract<typeof j, { contentType: "inline" }> =>
          j.contentType === "inline" && j.script.includes("langscape-ps-bar-col"),
      );
      expect(viewsScript).toBeTruthy();

      const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { runScripts: "dangerously" });
      dom.window.eval(viewsScript!.script);
      dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));

      const bars = dom.window.document.querySelectorAll(".langscape-ps-bar-col");
      expect(bars.length).toBeGreaterThanOrEqual(5);

      const legends = Array.from(dom.window.document.querySelectorAll("[data-ps-legend]")).map((e) =>
        e.getAttribute("data-ps-legend"),
      );
      expect(legends).toContain("labial · -voice");
      expect(legends).toContain("labial · +voice");

      // Table starts hidden after hydration and toggles open on click
      const tableWrap = dom.window.document.querySelector<HTMLElement>("[data-langscape-ps-table]");
      expect(tableWrap?.hidden).toBe(true);
      const toggleBtn = dom.window.document.querySelector<HTMLButtonElement>(".langscape-ps-toggle-btn");
      toggleBtn?.click();
      expect(tableWrap?.hidden).toBe(false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("renders .lash files with Visual pipeline blocks, clickable .lsc links, Code highlighting, and tab toggle", () => {
    const lashSource = [
      "# Evolve Proto roots into Modern Velari",
      "Words/Proto/$w.md > $w:word > Changes/Velari.lsc > Words/Modern/$w.md:word",
    ].join("\n");

    const hast = buildLashHast(lashSource, {
      title: "Evolve",
      resolveFileHref: (p) => (p === "Changes/Velari.lsc" ? "../changes/velari.lsc" : null),
    });
    const html = toHtml(hast);
    expect(html).not.toMatch(/\sstyle="/i);
    expect(html).toContain("langscape-lash-pipeline");
    expect(html).toContain('href="../changes/velari.lsc"');
    expect(html).toContain("langscape-syntax-comment");

    const plugin = Langscape();
    const res = plugin.externalResources?.({ argv: {}, allFiles: [], allSlugs: [] } as unknown as BuildCtx);
    const viewsScript = res?.js?.find(
      (j): j is Extract<typeof j, { contentType: "inline" }> =>
        j.contentType === "inline" && j.script.includes("data-langscape-lash-tab"),
    );
    const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, { runScripts: "dangerously" });
    dom.window.eval(viewsScript!.script);
    dom.window.document.dispatchEvent(new dom.window.Event("DOMContentLoaded"));

    const visualPanel = dom.window.document.querySelector<HTMLElement>('[data-langscape-lash-panel="visual"]');
    const codePanel = dom.window.document.querySelector<HTMLElement>('[data-langscape-lash-panel="code"]');
    expect(visualPanel?.hidden).toBe(false);
    expect(codePanel?.hidden).toBe(true);

    const codeTab = dom.window.document.querySelector<HTMLButtonElement>('[data-langscape-lash-tab="code"]');
    codeTab?.click();
    expect(visualPanel?.hidden).toBe(true);
    expect(codePanel?.hidden).toBe(false);
  });

  it("renders .lsc files with rule pills and Lexurgy syntax highlighting", () => {
    const lsc = [
      "Feature +voice",
      "Symbol p [-voice], b [+voice], a",
      "lenition:",
      "  p => b / a _ a",
    ].join("\n");
    const html = toHtml(buildLexurgyHast(lsc, { title: "Velari" }));
    expect(html).toContain("langscape-lsc-rule-pill");
    expect(html).toContain("lenition");
    expect(html).toContain("langscape-syntax-keyword");
    expect(html).toContain("langscape-syntax-ruleName");
  });

  it("generates virtual pages for .phonstats, .lash, and .lsc and expands note embeds + fenced blocks", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lq-pages-"));
    try {
      fs.mkdirSync(path.join(tmp, "Scripts"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "Stats"), { recursive: true });
      fs.mkdirSync(path.join(tmp, "Changes"), { recursive: true });
      fs.writeFileSync(
        path.join(tmp, "Stats/Velari.phonstats"),
        JSON.stringify({
          inputs: [{ kind: "text", value: "elen doma afa" }],
          phonology: {
            mode: "custom",
            groups: [
              { name: "Vowels", phonemes: ["a", "e", "o"], active: true },
              { name: "Consonants", phonemes: ["d", "f", "l", "m", "n"], active: true },
            ],
            lexurgyFile: "",
            lexurgySelectors: [],
            caseSensitive: true,
          },
        }),
      );
      fs.writeFileSync(
        path.join(tmp, "Scripts/Evolve.lash"),
        "Words/Proto/$w.md:word > Changes/Lenition.lsc > Words/Modern/$w.md:word\n",
      );
      fs.writeFileSync(path.join(tmp, "Changes/Lenition.lsc"), "lenition:\n  p => b / a _ a\n");

      const plugin = Langscape();
      const allFiles = [
        "index.md",
        "Stats/Velari.phonstats",
        "Scripts/Evolve.lash",
        "Changes/Lenition.lsc",
      ];
      const ctx = {
        argv: { directory: tmp },
        allFiles,
        allSlugs: ["index"],
      } as unknown as BuildCtx;

      const pages = await plugin.generate!({ content: [], cfg: {} as never, ctx });
      expect(pages.map((p) => p.slug).sort()).toEqual([
        "changes/lenition.lsc",
        "scripts/evolve.lash",
        "stats/velari.phonstats",
      ]);

      // Verify embed + fenced codeblock expansion via remarkLangscapeViews + treeTransforms
      const md = [
        "![[Stats/Velari.phonstats]]",
        "",
        "```lash",
        "\"apa\" > Changes/Lenition.lsc > print",
        "```",
      ].join("\n");

      const processor = unified()
        .use(remarkParse)
        .use(plugin.markdownPlugins!(ctx))
        .use(remarkRehype, { allowDangerousHtml: true });

      const vfile = new VFile(md);
      const mdast = processor.parse(vfile);
      const hast = (await processor.run(mdast, vfile)) as HastRoot;

      const transforms = plugin.treeTransforms!(ctx);
      for (const fn of transforms) {
        fn(hast, "index" as never, {
          ctx: { ...ctx, allSlugs: ["index", "changes/lenition.lsc", "scripts/evolve.lash", "stats/velari.phonstats"] },
          fileData: vfile.data,
        } as never);
      }

      const out = toHtml(hast);
      expect(out).toContain("langscape-ps-root");
      expect(out).toContain("langscape-lash-root");
      expect(out).toContain('href="./changes/lenition.lsc"');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("renders custom font spans inside Obsidian Base table cells via virtualPageHtmlPlugins", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "lq-base-font-"));
    try {
      const plugin = Langscape({
        fonts: [{ name: "Test Script", nickname: "sc", url: "https://example.com/sc.woff2" }],
      });
      const ctx = { argv: { directory: tmp }, allFiles: [], allSlugs: [] } as unknown as BuildCtx;
      const baseHast: HastRoot = {
        type: "root",
        children: [
          {
            type: "element",
            tagName: "td",
            properties: { className: ["bases-cell"] },
            children: [{ type: "text", value: "{sc: elen}" }],
          },
        ],
      };

      const plugins = plugin.virtualPageHtmlPlugins!(ctx, []);
      const runner = unified().use(plugins);
      const result = runner.runSync(baseHast) as HastRoot;
      const html = toHtml(result);
      expect(html).toContain("langscape-font");
      expect(html).toContain('data-langscape-font="Test Script"');
      expect(html).toContain(">elen<");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
