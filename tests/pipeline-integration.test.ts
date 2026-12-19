import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, expect, afterEach } from "vitest";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import rehypeStringify from "rehype-stringify";
import { VFile } from "vfile";
import type { BuildCtx, FilePath, FullSlug, QuartzComponentProps } from "@quartz-community/types";
import type { Root as HastRoot } from "hast";
import type { Root as MdastRoot } from "mdast";
import { GitHubFlavoredMarkdown } from "@quartz-community/github-flavored-markdown";
import { ObsidianFlavoredMarkdown } from "@quartz-community/obsidian-flavored-markdown";
import { TableOfContentsTransformer } from "@quartz-community/table-of-contents";
import { Langscape } from "../src/index";

const FIXTURE_FONT = path.resolve("tests/fixtures/fonts/NotoSansGothic-Regular.ttf");

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "langscape-quartz-int-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    fs.rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

function ebmlEl(idBytes: number[], payload: number[]): number[] {
  return [...idBytes, 0x80 | payload.length, ...payload];
}

function makeAudioWebm(): Uint8Array {
  const header = ebmlEl([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x86, 0x81, 0x01]);
  const tracks = ebmlEl([0x16, 0x54, 0xae, 0x6b], ebmlEl([0xae], ebmlEl([0x83], [2])));
  const segment = ebmlEl([0x18, 0x53, 0x80, 0x67], tracks);
  return new Uint8Array([...header, ...segment]);
}

describe("Full Quartz v5 plugin pipeline integration (Langscape 25 -> GFM 30 -> OFM 40 -> TOC 50)", () => {
  it("processes fonts, trees, merged tables, wikilinks, TOC, SmartyPants, and WebM audio seamlessly together", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "Fonts"), { recursive: true });
    fs.mkdirSync(path.join(dir, "Audio"), { recursive: true });
    fs.copyFileSync(FIXTURE_FONT, path.join(dir, "Fonts/NotoSansGothic-Regular.ttf"));
    fs.writeFileSync(path.join(dir, "Audio/pronunciation.webm"), makeAudioWebm());
    fs.writeFileSync(
      path.join(dir, "langscape.json"),
      JSON.stringify({
        fontNicknames: { "Fonts/NotoSansGothic-Regular.ttf": "got" },
        fontDirections: { "Fonts/NotoSansGothic-Regular.ttf": "ltr" },
        fontDisableHeaderBold: { "Fonts/NotoSansGothic-Regular.ttf": true },
      }),
    );

    const ctx: BuildCtx = {
      buildId: "int-1",
      argv: {
        directory: dir,
        verbose: false,
        output: path.join(dir, "public"),
        serve: false,
        watch: false,
        port: 8080,
        wsPort: 3001,
      },
      cfg: { configuration: {} },
      allSlugs: ["grammar", "lexicon", "audio/pronunciation.webm"] as FullSlug[],
      allFiles: ["grammar.md", "lexicon.md", "Fonts/NotoSansGothic-Regular.ttf", "Audio/pronunciation.webm"] as FilePath[],
      incremental: false,
    };

    // Instantiate in Quartz v5 order: Langscape (25), GFM (30), OFM (40), TOC (50)
    const transformers = [
      Langscape(),
      GitHubFlavoredMarkdown({ enableSmartyPants: true }),
      ObsidianFlavoredMarkdown({ blockWrappers: true }),
      TableOfContentsTransformer({ minEntries: 0 }),
    ];

    const md = [
      "## {got: 𐌰𐍆𐌰} Phonology",
      "",
      `See {got: [[lexicon|𐌰𐍆𐌰's]] -- form} and "normal quotes".`,
      "",
      '{tree: VP(NP[+nom]({got: 𐌰𐍆𐌰}), V("see"), NP(N(sky)))}',
      "",
      "| Case | < | Form |",
      "| --- | --- | --- |",
      "| ^ | < | {got: 𐌰𐍆𐌰} |",
      "| Escaped | \\< | literal |",
      "",
      "![[Audio/pronunciation.webm]]",
    ].join("\n");

    const file = new VFile({ value: md, path: path.join(dir, "grammar.md") });
    file.data.frontmatter = { title: "Grammar" };
    file.data.slug = "grammar" as FullSlug;
    file.data.relativePath = "grammar.md" as FilePath;

    const mdProc = unified()
      .use(remarkParse)
      .use(transformers.flatMap((t) => t.markdownPlugins?.(ctx) ?? []));
    const mdAst = mdProc.parse(file);
    const transformedMd = await mdProc.run(mdAst, file);

    const htmlProc = unified()
      .use(remarkRehype, { allowDangerousHtml: true })
      .use(transformers.flatMap((t) => t.htmlPlugins?.(ctx) ?? []));
    const hast = (await htmlProc.run(transformedMd as MdastRoot, file)) as HastRoot;

    // Run renderTransforms.after (just like Quartz's renderPage.tsx)
    for (const t of transformers) {
      const after = t.renderTransforms?.(ctx)?.after ?? [];
      for (const fn of after) {
        fn(hast, "grammar" as FullSlug, { allFiles: [file.data] } as unknown as QuartzComponentProps);
      }
    }

    const html = String(
      unified().use(rehypeStringify, { allowDangerousHtml: true }).stringify(hast),
    );

    // 1. TOC extracted clean heading text (no `{got: ...}` syntax leaked)
    const toc = file.data.toc as Array<{ text: string; slug: string }> | undefined;
    expect(toc?.[0]?.text).toBe("𐌰𐍆𐌰 Phonology");

    // 2. Heading font span has disableHeaderBold attribute
    expect(html).toContain('data-langscape-no-header-bold="true"');

    // 3. Wikilink inside font span converted to <a> AND ASCII `--` / `'` preserved!
    expect(html).toContain('<a href="lexicon">𐌰𐍆𐌰\'s</a>');
    expect(html).toContain(" -- form");
    expect(html).toContain("“normal quotes”");

    // 4. Tree rendered with nested font, subtext, and quoted label
    expect(html).toContain('class="langscape-tree-block"');
    expect(html).toContain('<span class="langscape-tree-subtext">+nom</span>');
    expect(html).toContain(">see</span>");

    // 5. Merged table unified header crossing AND preserved escaped `\<`
    expect(html).toContain("langscape-table-unified");
    expect(html).toContain('colspan="2"');
    expect(html).toContain('rowspan="2"');
    expect(html).toMatch(/<td>(&lt;|&#x3C;)<\/td>/);

    // 6. Audio-only WebM upgraded from <video> to <audio>
    expect(html).toContain("<audio");
    expect(html).toContain("langscape-audio");
    expect(html).not.toContain("<video");

    // 7. Zero internal placeholders leaked
    expect(html).not.toContain("langscape-raw");
    expect(html).not.toContain("data-langscape-table-idx");

    // 8. externalResources emits @font-face CSS, tree JS, and font StaticAsset
    const res = transformers[0]!.externalResources!(ctx)!;
    expect(res.assets).toHaveLength(1);
    expect(res.assets![0]!.to).toMatch(/^langscape\/fonts\/noto-sans-gothic-.*\.ttf$/);
    expect(res.css![0]!.content).toContain("@font-face");
    expect(res.css![0]!.content).toContain(".langscape-tree-block");
    expect(res.js).toHaveLength(2);
  });
});
