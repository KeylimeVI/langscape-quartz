import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { VFile } from "vfile";
import type { BuildCtx, FilePath, FullSlug, QuartzComponentProps } from "@quartz-community/types";
import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { GitHubFlavoredMarkdown } from "@quartz-community/github-flavored-markdown";
import {
  Langscape,
  inspectFontData,
  loadFontCatalog,
  findFontSpans,
  parseFontSpanSegments,
} from "../src/index";

const FIXTURE_FONT = path.resolve("tests/fixtures/fonts/NotoSansGothic-Regular.ttf");

const tempDirs: string[] = [];

function makeTempDir(prefix = "langscape-quartz-test-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function makeCtx(contentDir: string, allFiles: string[] = []): BuildCtx {
  return {
    buildId: `test-${Math.random().toString(36).slice(2)}`,
    argv: {
      directory: contentDir,
      verbose: false,
      output: path.join(contentDir, "public"),
      serve: false,
      watch: false,
      port: 8080,
      wsPort: 3001,
    },
    cfg: { configuration: {} },
    allSlugs: [] as FullSlug[],
    allFiles: allFiles as FilePath[],
    incremental: false,
  };
}

async function renderMarkdown(
  markdown: string,
  ctx: BuildCtx,
  options: Parameters<typeof Langscape>[0] = {},
  frontmatter: Record<string, unknown> = {},
  includeGfmSmartyPants = false,
): Promise<{ html: string; file: VFile; hast: HastRoot }> {
  const plugin = Langscape(options);
  const gfm = includeGfmSmartyPants ? GitHubFlavoredMarkdown({ enableSmartyPants: true }) : null;

  const mdProcessor = unified().use(remarkParse);
  if (!gfm) mdProcessor.use(remarkGfm);
  mdProcessor.use(plugin.markdownPlugins!(ctx));
  if (gfm) mdProcessor.use(gfm.markdownPlugins!(ctx));

  const file = new VFile({ value: markdown, path: path.join(ctx.argv.directory, "note.md") });
  file.data.frontmatter = { title: "Test Note", ...frontmatter };
  file.data.slug = "note" as FullSlug;

  const mdAst = mdProcessor.parse(file);
  const transformedMd = await mdProcessor.run(mdAst, file);

  const htmlProcessor = unified()
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(plugin.htmlPlugins!(ctx));
  if (gfm) htmlProcessor.use(gfm.htmlPlugins!(ctx));

  const hast = (await htmlProcessor.run(transformedMd as MdastRoot, file)) as HastRoot;
  const html = unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast);

  return { html: String(html), file, hast };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("OpenType inspection & FontCatalog discovery", () => {
  it("inspects real NotoSansGothic-Regular.ttf binary metadata", () => {
    const bytes = new Uint8Array(fs.readFileSync(FIXTURE_FONT));
    const inspection = inspectFontData(bytes);
    expect(inspection.names.family).toBe("Noto Sans Gothic");
    expect(inspection.detectedFormat).toBe("truetype");
  });

  it("auto-discovers vault fonts and merges Obsidian data.json + YAML overrides", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Fonts"), { recursive: true });
    fs.copyFileSync(FIXTURE_FONT, path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));

    // Create Obsidian plugin settings file inside content dir.
    const obsidianDir = path.join(dir, ".obsidian/plugins/langscape");
    fs.mkdirSync(obsidianDir, { recursive: true });
    fs.writeFileSync(
      path.join(obsidianDir, "data.json"),
      JSON.stringify({
        fontNicknames: { "Fonts/NotoSansGothic-Regular.ttf": "got" },
        fontDirections: { "Fonts/NotoSansGothic-Regular.ttf": "rtl" },
        fontDisableHeaderBold: { "Fonts/NotoSansGothic-Regular.ttf": true },
        customFonts: [
          {
            id: "remote-1",
            name: "Tengwar Web",
            url: "https://example.com/tengwar.woff2",
            enabled: true,
          },
        ],
        treeAlignment: "left",
      }),
    );

    const catalog = loadFontCatalog(dir, {
      settingsPath: "",
      fontDirs: [],
      fonts: [
        {
          path: "Fonts/NotoSansGothic-Regular.ttf",
          alias: "Gothic Script",
        },
      ],
    });

    expect(catalog.treeAlignment).toBe("left");
    expect(catalog.records).toHaveLength(2);

    const gothic = catalog.find("got");
    expect(gothic).toBeDefined();
    expect(gothic?.family).toBe("Gothic Script");
    expect(gothic?.direction).toBe("rtl");
    expect(gothic?.disableHeaderBold).toBe(true);
    expect(gothic?.format).toBe("truetype");

    // 5-tier lookup checks
    expect(catalog.find("Gothic Script")?.id).toBe(gothic?.id);
    expect(catalog.find("gothic-script")?.id).toBe(gothic?.id);
    expect(catalog.find(gothic!.id)?.id).toBe(gothic?.id);

    const remote = catalog.find("tengwar-web");
    expect(remote?.source).toBe("url");
    expect(remote?.url).toBe("https://example.com/tengwar.woff2");
    expect(remote?.format).toBe("woff2");

    // Assets & @font-face CSS emission
    const assets = catalog.toAssets("langscape/fonts");
    expect(assets).toHaveLength(1);
    expect(assets[0]?.from).toBe(path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));
    expect(assets[0]?.to).toBe(`langscape/fonts/${gothic!.assetFile}`);

    const css = catalog.toCss("langscape/fonts");
    expect(css).toContain(`url("./plugins/langscape/fonts/${gothic!.assetFile}") format("truetype")`);
    expect(css).toContain(`url("https://example.com/tengwar.woff2") format("woff2")`);
    expect(css).toContain(`.${gothic!.className}`);
  });

  it("ignores symlink cycles during font directory scan", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Fonts"), { recursive: true });
    fs.copyFileSync(FIXTURE_FONT, path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));
    fs.symlinkSync(dir, path.join(dir, "Fonts/loop"));

    const catalog = loadFontCatalog(dir, { settingsPath: "", fontDirs: [], fonts: [] });
    expect(catalog.records).toHaveLength(1);
  });
});

describe("Custom font spans, blocks, directions, and frontmatter", () => {
  it("parses primary, legacy brace, and triple-quote font span syntaxes", () => {
    const resolve = (name: string) => name === "got" || name === "Noto Sans Gothic";
    const spans = findFontSpans(
      "A {got: 𐌰𐍆𐌰} B {font:Noto Sans Gothic|𐌱𐌲} C '''got 𐌳𐌴''' D {unknown: nope}",
      { resolve },
    );
    expect(spans.map((s) => [s.name, s.content])).toEqual([
      ["got", "𐌰𐍆𐌰"],
      ["Noto Sans Gothic", "𐌱𐌲"],
      ["got", "𐌳𐌴"],
    ]);

    const segs = parseFontSpanSegments("Escaped \\{got: literal} and {got: real}", resolve);
    expect(segs).toEqual([
      { type: "text", text: "Escaped {got: literal} and " },
      { type: "span", name: "got", text: "real" },
    ]);
  });

  it("renders inline, nested-markdown, multiline, and multi-paragraph font spans", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Fonts"), { recursive: true });
    fs.copyFileSync(FIXTURE_FONT, path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));

    const ctx = makeCtx(dir);
    const md = [
      "Inline {got: 𐌰𐍆𐌰} and {got: **bold** *italic*} text.",
      "",
      "{vert:",
      "line one",
      "line two",
      "}",
      "",
      "{got:",
      "First paragraph with **emphasis**.",
      "",
      "Second paragraph.",
      "}",
      "",
      "Escaped \\{got: literal} and code `{got: literal}`.",
    ].join("\n");

    const { html } = await renderMarkdown(md, ctx, {
      fonts: [
        {
          path: "Fonts/NotoSansGothic-Regular.ttf",
          nickname: "got",
          direction: "rtl",
          disableHeaderBold: true,
        },
        {
          name: "Vert Script",
          url: "https://example.com/vert.woff2",
          nickname: "vert",
          direction: "vertical-rl",
        },
      ],
    });

    // No temporary wrapper tags leak
    expect(html).not.toContain("langscape-raw");

    // Inline span with RTL + disableHeaderBold
    expect(html).toContain('data-langscape-font="Noto Sans Gothic"');
    expect(html).toContain('data-langscape-dir="rtl"');
    expect(html).toContain('data-langscape-no-header-bold="true"');
    expect(html).toContain(">𐌰𐍆𐌰</span>");

    // Nested Markdown inside inline font span
    expect(html).toContain("<strong>bold</strong> <em>italic</em></span>");

    // Standalone vertical multiline block
    expect(html).toContain("langscape-font-block");
    expect(html).toContain("langscape-font-multiline");
    expect(html).toContain('data-langscape-dir="vertical-rl"');
    expect(html).toContain("line one\nline two");

    // Multi-paragraph wrapper div
    expect(html).toMatch(/<div class="langscape-font [^"]*langscape-font-block"[^>]*>[\s\S]*<p>First paragraph with <strong>emphasis<\/strong>\.<\/p>[\s\S]*<p>Second paragraph\.<\/p>[\s\S]*<\/div>/);

    // Escaped opener unescaped without wrapping; code untouched
    expect(html).toContain("Escaped {got: literal}");
    expect(html).toContain("<code>{got: literal}</code>");
  });

  it("handles legacy {font:Name|text}, '''nick text''', escaped \\''', and double-backslash \\\\{nick:}", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Fonts"), { recursive: true });
    fs.copyFileSync(FIXTURE_FONT, path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));

    const ctx = makeCtx(dir);
    const md = [
      "Legacy {font:Noto Sans Gothic|𐌰𐍆𐌰} and '''got 𐌱𐌲'''.",
      "",
      "Escaped \\'''got nope''' and double \\\\{got: 𐌳𐌴}.",
    ].join("\n");

    const { html } = await renderMarkdown(
      md,
      ctx,
      {
        fonts: [{ path: "Fonts/NotoSansGothic-Regular.ttf", nickname: "got" }],
      },
      {},
      true,
    );

    expect(html).toContain(">𐌰𐍆𐌰</span>");
    expect(html).toContain(">𐌱𐌲</span>");
    expect(html).toContain("Escaped");
    expect(html).not.toContain(">nope</span>");
    expect(html).toContain("\\<span");
    expect(html).toContain(">𐌳𐌴</span>");
  });

  it("respects feature toggles (enableFonts/enableTrees/enableTables/enableAudioWebmFix)", async () => {
    const dir = makeTempDir();
    const ctx = makeCtx(dir);
    const plugin = Langscape({
      enableFonts: false,
      enableTrees: false,
      enableTables: false,
      enableAudioWebmFix: false,
      enablePhonstats: false,
      enableLash: false,
      enableLexurgy: false,
    });

    expect(plugin.markdownPlugins!(ctx)).toHaveLength(0);
    expect(plugin.htmlPlugins!(ctx)).toHaveLength(0);
    const resources = plugin.externalResources!(ctx)!;
    expect(resources.js).toHaveLength(0);
    expect(resources.assets).toHaveLength(0);
  });

  it("supports external fontDirs and explicit settingsPath", () => {
    const contentDir = makeTempDir("langscape-content-");
    const externalFontsDir = makeTempDir("langscape-extfonts-");
    fs.copyFileSync(FIXTURE_FONT, path.join(externalFontsDir, "NotoSansGothic-Regular.ttf"));
    const manifestPath = path.join(contentDir, "custom-manifest.json");
    fs.writeFileSync(
      manifestPath,
      JSON.stringify({
        fonts: [
          {
            path: "NotoSansGothic-Regular.ttf",
            nickname: "extgot",
            direction: "rtl-native",
          },
        ],
      }),
    );

    const catalog = loadFontCatalog(contentDir, {
      settingsPath: "custom-manifest.json",
      fontDirs: [externalFontsDir],
      fonts: [],
    });

    const rec = catalog.find("extgot");
    expect(rec).toBeDefined();
    expect(rec?.direction).toBe("rtl-native");
    expect(rec?.absPath).toBe(path.join(externalFontsDir, "NotoSansGothic-Regular.ttf"));
  });

  it("protects ASCII characters in conlang font spans from GFM SmartyPants", async () => {
    const dir = makeTempDir();
    const ctx = makeCtx(dir);
    const md = `Normal "quotes" -- dash and {teng: lúmenn' "a" -- b...} end.`;

    const { html } = await renderMarkdown(
      md,
      ctx,
      {
        fonts: [{ name: "Tengwar", url: "https://example.com/t.woff2", nickname: "teng" }],
      },
      {},
      true,
    );

    // Outside font span: SmartyPants converts quotes and dashes
    expect(html).toContain("Normal “quotes” — dash");
    // Inside font span: ASCII characters remain untouched for glyph mapping!
    expect(html).toContain(`lúmenn' "a" -- b...</span>`);
  });

  it("applies note-level langscape-font frontmatter via cssclasses and propagates to transcludes", async () => {
    const dir = makeTempDir();
    const ctx = makeCtx(dir);
    const opts = {
      fonts: [
        {
          name: "Vertical Conlang",
          url: "https://example.com/v.woff2",
          nickname: "vcon",
          direction: "vertical-lr" as const,
          disableHeaderBold: true,
        },
      ],
    };

    const { file } = await renderMarkdown("# Heading\n\nBody", ctx, opts, {
      "langscape-font": "vcon",
      cssclasses: ["custom-note"],
    });

    const fm = file.data.frontmatter as { cssclasses?: string[] };
    expect(file.data.langscapeFont?.family).toBe("Vertical Conlang");
    expect(fm.cssclasses).toContain("custom-note");
    expect(fm.cssclasses).toContain("langscape-note-font");
    expect(fm.cssclasses).toContain(file.data.langscapeFont!.className);
    expect(fm.cssclasses).toContain("langscape-dir-vertical-lr");
    expect(fm.cssclasses).toContain("langscape-no-header-bold");

    // Verify renderTransforms.after propagates font to transcluded embeds
    const plugin = Langscape(opts);
    const afterTransform = plugin.renderTransforms!(ctx).after![0]!;
    const embedRoot: HastRoot = {
      type: "root",
      children: [
        {
          type: "element",
          tagName: "div",
          properties: { className: ["transclude", "internal-embed"], "data-url": "note" },
          children: [
            {
              type: "element",
              tagName: "div",
              properties: { className: ["markdown-embed-content"] },
              children: [{ type: "element", tagName: "p", properties: {}, children: [] }],
            },
          ],
        },
      ],
    };

    afterTransform(embedRoot, "host" as FullSlug, {
      allFiles: [file.data],
    } as unknown as QuartzComponentProps);

    const embedContent = (embedRoot.children[0] as { children: Array<{ properties: Record<string, unknown> }> }).children[0]!;
    expect(embedContent.properties.className).toContain("langscape-note-font");
    expect(embedContent.properties["data-langscape-dir"]).toBe("vertical-lr");
    expect(embedContent.properties["data-langscape-no-header-bold"]).toBe("true");
  });
});
