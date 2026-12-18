import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { JSDOM } from "jsdom";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { VFile } from "vfile";
import type { BuildCtx, FilePath, FullSlug } from "@quartz-community/types";
import type { Root as MdastRoot } from "mdast";
import type { Root as HastRoot } from "hast";
import { GitHubFlavoredMarkdown } from "@quartz-community/github-flavored-markdown";
import {
  Langscape,
  parseSyntaxTreeLine,
  parseSyntaxTreeLabel,
  serializeSyntaxTree,
} from "../src/index";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function makeCtx(): BuildCtx {
  const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), "langscape-tree-test-"));
  tempDirs.push(emptyDir);
  return {
    buildId: `tree-test-${Math.random().toString(36).slice(2)}`,
    argv: {
      directory: emptyDir,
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

async function renderTreeMarkdown(
  md: string,
  options: Parameters<typeof Langscape>[0] = {},
  withGfmSmartyPants = true,
): Promise<string> {
  const ctx = makeCtx();
  const plugin = Langscape(options);
  const gfm = withGfmSmartyPants ? GitHubFlavoredMarkdown({ enableSmartyPants: true }) : null;

  const mdProc = unified().use(remarkParse).use(plugin.markdownPlugins!(ctx));
  if (gfm) mdProc.use(gfm.markdownPlugins!(ctx));

  const file = new VFile({ value: md, path: "tree.md" });
  const mdAst = mdProc.parse(file);
  const transformed = await mdProc.run(mdAst, file);

  const htmlProc = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(plugin.htmlPlugins!(ctx));
  if (gfm) htmlProc.use(gfm.htmlPlugins!(ctx));

  const hast = (await htmlProc.run(transformed as MdastRoot, file)) as HastRoot;
  return String(unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast));
}

describe("Syntax tree parser", () => {
  it("parses nested trees, quoted labels, balanced font braces, and subtext features", () => {
    const tree = parseSyntaxTreeLine(
      '{tree: VP(NP[+nom]({got: 𐌰𐍆𐌰}), V("see (now)"), NP(Det(the), N[+pl](sky)))}',
    );
    expect(tree).not.toBeNull();
    expect(tree?.label).toBe("VP");
    expect(tree?.children).toHaveLength(3);
    expect(tree?.children[0]?.label).toBe("NP[+nom]");
    expect(tree?.children[0]?.children[0]?.label).toBe("{got: 𐌰𐍆𐌰}");
    expect(tree?.children[1]?.children[0]?.label).toBe("see (now)");
    expect(serializeSyntaxTree(tree!)).toContain("NP[+nom]({got: 𐌰𐍆𐌰})");

    const segments = parseSyntaxTreeLabel("N[+pl, -def]\\[lit\\]");
    expect(segments.map((s) => [s.type, s.text])).toEqual([
      ["text", "N"],
      ["subtext", "+pl, -def"],
      ["text", "[lit]"],
    ]);
  });

  it("rejects malformed tree lines", () => {
    expect(parseSyntaxTreeLine("{tree: A(B}")).toBeNull();
    expect(parseSyntaxTreeLine("prefix {tree: A(B)}")).toBeNull();
    expect(parseSyntaxTreeLine("{tree: }")).toBeNull();
  });
});

describe("Syntax tree Markdown -> HTML rendering", () => {
  it("renders trees with subtext, nested custom fonts, empty labels, and quoted labels intact despite SmartyPants", async () => {
    const md = [
      '{tree: S(NP[+nom]({got: 𐌰𐍆𐌰}), VP(V("see"), NP("")))}',
      "",
      "```",
      "{tree: Code(ShouldNotRender)}",
      "```",
    ].join("\n");

    const html = await renderTreeMarkdown(md, {
      treeAlignment: "left",
      fonts: [{ name: "Noto Sans Gothic", url: "https://example.com/g.ttf", nickname: "got" }],
    });

    expect(html).toContain('class="langscape-tree-block"');
    expect(html).toContain('class="langscape-tree is-align-left"');
    expect(html).toContain('class="langscape-tree-edges"');
    expect(html).toContain('<span class="langscape-tree-label has-subtext">');
    expect(html).toContain('<span class="langscape-tree-label-main">NP</span>');
    expect(html).toContain('<span class="langscape-tree-subtext">+nom</span>');
    expect(html).toContain('data-langscape-font="Noto Sans Gothic"');
    expect(html).toContain(">𐌰𐍆𐌰</span>");
    expect(html).toContain(">see</span>");
    expect(html).toContain('<span class="langscape-tree-empty">○</span>');
    // Code block untouched
    expect(html).toContain("{tree: Code(ShouldNotRender)}");
  });

  it("renders consecutive {tree: ...} lines in the same paragraph", async () => {
    const md = "{tree: A(B)}\n{tree: C(D)}";
    const html = await renderTreeMarkdown(md);
    const matches = html.match(/class="langscape-tree-block"/g) ?? [];
    expect(matches).toHaveLength(2);
  });
});

describe("Client-side tree-edges.inline.ts runtime", () => {
  it("draws exact diagonal SVG lines and hooks Quartz nav + addCleanup", async () => {
    const ctx = makeCtx();
    const plugin = Langscape();
    const resources = plugin.externalResources!(ctx);
    const scriptResource = resources?.js?.find((j) => j.contentType === "inline");
    expect(scriptResource && scriptResource.contentType === "inline").toBe(true);

    const html = await renderTreeMarkdown("{tree: S(NP, VP)}");
    const dom = new JSDOM(`<!doctype html><html><body>${html}</body></html>`, {
      runScripts: "dangerously",
    });

    const { window } = dom;
    const { document } = window;
    const cleanups: Array<() => void> = [];
    (window as unknown as { addCleanup: (fn: () => void) => void }).addCleanup = (fn) => {
      cleanups.push(fn);
    };
    window.requestAnimationFrame = (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    };

    const tree = document.querySelector<HTMLElement>(".langscape-tree")!;
    Object.defineProperty(tree, "scrollWidth", { value: 200, configurable: true });
    Object.defineProperty(tree, "scrollHeight", { value: 120, configurable: true });
    Object.defineProperty(tree, "clientWidth", { value: 200, configurable: true });
    Object.defineProperty(tree, "clientHeight", { value: 120, configurable: true });
    tree.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 200, bottom: 120, width: 200, height: 120 }) as DOMRect;

    const labels = [...document.querySelectorAll<HTMLElement>(".langscape-tree-label")];
    expect(labels).toHaveLength(3);
    // Parent S at top-center (x=100, bottom=24)
    labels[0]!.getBoundingClientRect = () =>
      ({ left: 80, top: 0, right: 120, bottom: 24, width: 40, height: 24 }) as DOMRect;
    // Child NP at bottom-left (x=40, top=56)
    labels[1]!.getBoundingClientRect = () =>
      ({ left: 20, top: 56, right: 60, bottom: 80, width: 40, height: 24 }) as DOMRect;
    // Child VP at bottom-right (x=160, top=56)
    labels[2]!.getBoundingClientRect = () =>
      ({ left: 140, top: 56, right: 180, bottom: 80, width: 40, height: 24 }) as DOMRect;

    window.eval((scriptResource as { script: string }).script);
    document.dispatchEvent(new window.Event("DOMContentLoaded"));

    const lines = [...document.querySelectorAll("svg.langscape-tree-edges line")];
    expect(lines).toHaveLength(2);
    expect(lines[0]?.getAttribute("x1")).toBe("100");
    expect(lines[0]?.getAttribute("y1")).toBe("24");
    expect(lines[0]?.getAttribute("x2")).toBe("40");
    expect(lines[0]?.getAttribute("y2")).toBe("56");
    expect(lines[1]?.getAttribute("x2")).toBe("160");
    expect(cleanups.length).toBeGreaterThanOrEqual(1);

    // Triggering Quartz SPA `nav` event cleanly re-runs layout and registers cleanup
    document.dispatchEvent(new window.CustomEvent("nav"));
    expect(document.querySelectorAll("svg.langscape-tree-edges line")).toHaveLength(2);
    for (const fn of cleanups) fn();
  });
});
