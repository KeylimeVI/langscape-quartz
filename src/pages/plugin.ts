import fs from "node:fs";
import path from "node:path";
import type { Root as MdastRoot, Content as MdastContent, Parent as MdastParent } from "mdast";
import type { Element as HastElement, ElementContent, Root as HastRoot } from "hast";
import type { Plugin } from "unified";
import type { VFile } from "vfile";
import { visit } from "unist-util-visit";
import { toHtml } from "hast-util-to-html";
import { h } from "preact";
import type {
  BuildCtx,
  FilePath,
  FullSlug,
  ProcessedContent,
  QuartzComponent,
  QuartzComponentProps,
  QuartzPageTypePluginInstance,
  TreeTransform,
  VirtualPage,
} from "@quartz-community/types";
import { joinSegments, resolveRelative, slugifyFilePath } from "@quartz-community/utils";
import { buildPhonstatsHast } from "../phonstats/render";
import { buildLashHast } from "../lash/render";
import { buildLexurgyHast } from "../lexurgy/render";

export type LangscapePageKind = "phonstats" | "lash" | "lexurgy";

export interface LangscapePagesOptions {
  enablePhonstats: boolean;
  enableLash: boolean;
  enableLexurgy: boolean;
}

interface EmbedPlaceholder {
  kind: LangscapePageKind;
  target: string;
}

const EMBED_LINE_RE = /^!\[\[([^\]|#]+?\.(phonstats|lash|lsc))(?:\|[^\]]*)?\]\]$/i;

function normalizePosix(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function resolveInsideDir(rootDir: string, relPath: string): string | null {
  const cleaned = normalizePosix(relPath.trim());
  if (!cleaned || cleaned.split("/").some((p) => !p || p === "." || p === "..")) {
    return null;
  }
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(absRoot, cleaned);
  if (absTarget !== absRoot && !absTarget.startsWith(absRoot + path.sep)) {
    return null;
  }
  return absTarget;
}

function kindFromExtension(filePath: string): LangscapePageKind | null {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".phonstats")) return "phonstats";
  if (lower.endsWith(".lash")) return "lash";
  if (lower.endsWith(".lsc")) return "lexurgy";
  return null;
}

function isKindEnabled(kind: LangscapePageKind, opts: LangscapePagesOptions): boolean {
  if (kind === "phonstats") return opts.enablePhonstats;
  if (kind === "lash") return opts.enableLash;
  return opts.enableLexurgy;
}

function basenameWithoutExt(filePath: string): string {
  const name = filePath.slice(filePath.lastIndexOf("/") + 1);
  return name.replace(/\.(phonstats|lash|lsc)$/i, "") || name;
}

function makeFileLookup(allFiles: readonly string[], ext: string): Map<string, string> {
  const map = new Map<string, string>();
  const lowerExt = ext.toLowerCase();
  for (const fp of allFiles) {
    const posix = normalizePosix(fp);
    if (!posix.toLowerCase().endsWith(lowerExt)) continue;
    map.set(posix.toLowerCase(), posix);
    const slug = slugifyFilePath(posix as FilePath);
    map.set(slug.toLowerCase(), posix);
    const base = posix.slice(posix.lastIndexOf("/") + 1).toLowerCase();
    if (!map.has(base)) map.set(base, posix);
  }
  return map;
}

function resolveVaultFileHref(
  currentSlug: FullSlug,
  allSlugs: readonly FullSlug[],
  allFiles: readonly string[],
): (vaultPath: string) => string | null {
  const slugSet = new Set(allSlugs.map((s) => String(s)));
  const fileByLower = new Map<string, string>();
  for (const fp of allFiles) {
    const norm = normalizePosix(fp);
    fileByLower.set(norm.toLowerCase(), norm);
  }
  return (vaultPath: string) => {
    const norm = normalizePosix(vaultPath);
    const matched = fileByLower.get(norm.toLowerCase());
    if (!matched) return null;
    const targetSlug = slugifyFilePath(matched as FilePath);
    if (!slugSet.has(String(targetSlug))) return null;
    return resolveRelative(currentSlug, targetSlug);
  };
}

/**
 * Remark plugin (order 25, before OFM at 40) that catches:
 * - standalone `![[file.phonstats]]`, `![[file.lash]]`, `![[file.lsc]]` embeds
 * - fenced ```phonstats, ```lash, ```lsc, ```lexurgy code blocks
 */
export function remarkLangscapeViews(opts: LangscapePagesOptions): Plugin<[], MdastRoot> {
  return () => {
    return (tree: MdastRoot, file: VFile) => {
      const embeds: EmbedPlaceholder[] =
        ((file.data as Record<string, unknown>).langscapeViewEmbeds as EmbedPlaceholder[] | undefined) ??
        [];
      const inlineBlocks: Array<{ kind: LangscapePageKind; source: string }> =
        ((file.data as Record<string, unknown>).langscapeViewBlocks as
          | Array<{ kind: LangscapePageKind; source: string }>
          | undefined) ?? [];

      const walk = (parent: MdastParent) => {
        if (!Array.isArray(parent.children)) return;
        for (let i = 0; i < parent.children.length; i++) {
          const child = parent.children[i] as MdastContent;

          // 1. Fenced code blocks: ```phonstats, ```lash, ```lsc, ```lexurgy
          if (child.type === "code") {
            const lang = (child.lang ?? "").trim().toLowerCase();
            let kind: LangscapePageKind | null = null;
            if (lang === "phonstats") kind = "phonstats";
            else if (lang === "lash") kind = "lash";
            else if (lang === "lsc" || lang === "lexurgy") kind = "lexurgy";

            if (kind && isKindEnabled(kind, opts)) {
              const blockIdx = inlineBlocks.length;
              inlineBlocks.push({ kind, source: child.value });
              parent.children[i] = {
                type: "paragraph",
                data: {
                  hName: "div",
                  hProperties: {
                    "data-langscape-view-block": String(blockIdx),
                    "data-langscape-view-kind": kind,
                  },
                },
                children: [],
              } as unknown as MdastContent;
              continue;
            }
          }

          // 2. Standalone embed paragraphs: ![[Stats.phonstats]], ![[Evolve.lash]], ![[Changes.lsc]]
          if (
            child.type === "paragraph" &&
            child.children.length === 1 &&
            child.children[0]?.type === "text"
          ) {
            const trimmed = child.children[0].value.trim();
            const match = EMBED_LINE_RE.exec(trimmed);
            if (match) {
              const target = match[1]!.trim();
              const kind = kindFromExtension(target);
              if (kind && isKindEnabled(kind, opts)) {
                const embedIdx = embeds.length;
                embeds.push({ kind, target });
                parent.children[i] = {
                  type: "paragraph",
                  data: {
                    hName: "div",
                    hProperties: {
                      "data-langscape-view-embed": String(embedIdx),
                      "data-langscape-view-kind": kind,
                      "data-langscape-view-target": target,
                    },
                  },
                  children: [],
                } as unknown as MdastContent;
                continue;
              }
            }
          }

          if ("children" in child && Array.isArray(child.children)) {
            walk(child as MdastParent);
          }
        }
      };

      walk(tree);

      if (embeds.length > 0) {
        (file.data as Record<string, unknown>).langscapeViewEmbeds = embeds;
      }
      if (inlineBlocks.length > 0) {
        (file.data as Record<string, unknown>).langscapeViewBlocks = inlineBlocks;
      }
    };
  };
}

/**
 * Create the render-time `TreeTransform` that expands embedded `![[*.phonstats|lash|lsc]]`
 * and fenced ```` ```phonstats|lash|lsc ```` placeholders into full HAST widgets.
 */
export function createLangscapeViewTreeTransform(
  opts: LangscapePagesOptions,
  getContent: () => readonly ProcessedContent[],
): TreeTransform {
  return (root: HastRoot, slug: FullSlug, componentData: QuartzComponentProps) => {
    const ctx = componentData.ctx as BuildCtx | undefined;
    const contentDir = ctx?.argv?.directory;
    const allFiles = ctx?.allFiles ?? [];
    const allSlugs = (ctx?.allSlugs ?? []) as FullSlug[];
    const fileData = componentData.fileData as Record<string, unknown>;
    const embeds = (fileData.langscapeViewEmbeds as EmbedPlaceholder[] | undefined) ?? [];
    const inlineBlocks =
      (fileData.langscapeViewBlocks as Array<{ kind: LangscapePageKind; source: string }> | undefined) ??
      [];

    if (embeds.length === 0 && inlineBlocks.length === 0) return;

    const lookups: Record<LangscapePageKind, Map<string, string>> = {
      phonstats: makeFileLookup(allFiles, ".phonstats"),
      lash: makeFileLookup(allFiles, ".lash"),
      lexurgy: makeFileLookup(allFiles, ".lsc"),
    };

    const resolveHref = resolveVaultFileHref(slug, allSlugs, allFiles);
    const content = getContent();

    visit(root, "element", (node: HastElement, index, parent) => {
      if (!parent || index === undefined) return;
      const props = node.properties ?? {};

      // Inline fenced block
      const blockIdxRaw = props["dataLangscapeViewBlock"] ?? props["data-langscape-view-block"];
      if (blockIdxRaw !== undefined) {
        const block = inlineBlocks[Number(blockIdxRaw)];
        if (!block || !isKindEnabled(block.kind, opts)) return;
        let rendered: HastElement;
        if (block.kind === "phonstats") {
          rendered = buildPhonstatsHast(block.source, content, contentDir, { embedded: true });
        } else if (block.kind === "lash") {
          rendered = buildLashHast(block.source, {
            embedded: true,
            resolveFileHref: resolveHref,
          });
        } else {
          rendered = buildLexurgyHast(block.source, { embedded: true });
        }
        (parent.children as ElementContent[])[index] = rendered;
        return;
      }

      // Embedded file ![[file.phonstats|lash|lsc]]
      const embedIdxRaw = props["dataLangscapeViewEmbed"] ?? props["data-langscape-view-embed"];
      if (embedIdxRaw !== undefined) {
        const embed = embeds[Number(embedIdxRaw)];
        if (!embed || !isKindEnabled(embed.kind, opts)) return;
        const targetNorm = normalizePosix(embed.target).toLowerCase();
        const targetSlug = slugifyFilePath(normalizePosix(embed.target) as FilePath).toLowerCase();
        const filePath =
          lookups[embed.kind].get(targetNorm) ??
          lookups[embed.kind].get(targetSlug) ??
          lookups[embed.kind].get(targetNorm.slice(targetNorm.lastIndexOf("/") + 1));

        if (!filePath || !contentDir) {
          node.tagName = "div";
          node.properties = { className: ["langscape-view-missing"] };
          node.children = [{ type: "text", value: `Embedded file not published: ${embed.target}` }];
          return;
        }

        const absPath = resolveInsideDir(contentDir, filePath);
        if (!absPath || !fs.existsSync(absPath)) {
          node.tagName = "div";
          node.properties = { className: ["langscape-view-missing"] };
          node.children = [{ type: "text", value: `Embedded file not found: ${embed.target}` }];
          return;
        }

        let raw: string;
        try {
          raw = fs.readFileSync(absPath, "utf8");
        } catch {
          return;
        }

        const title = basenameWithoutExt(filePath);
        let rendered: HastElement;
        if (embed.kind === "phonstats") {
          rendered = buildPhonstatsHast(raw, content, contentDir, { title, embedded: true });
        } else if (embed.kind === "lash") {
          rendered = buildLashHast(raw, { title, embedded: true, resolveFileHref: resolveHref });
        } else {
          rendered = buildLexurgyHast(raw, { title, embedded: true });
        }
        (parent.children as ElementContent[])[index] = rendered;
      }
    });
  };
}

/**
 * Preact page body component for standalone `.phonstats`, `.lash`, and `.lsc` virtual pages.
 */
const LangscapePageBody: QuartzComponent = ({ fileData }: QuartzComponentProps) => {
  const html = (fileData as Record<string, unknown>).langscapePageHtml;
  const content = typeof html === "string" ? html : "";
  return h("article", {
    class: "popover-hint langscape-virtual-page",
    dangerouslySetInnerHTML: { __html: content },
  });
};

/**
 * Build the Quartz v5 `QuartzPageTypePluginInstance` portion of `@langscape/quartz`
 * handling standalone `.phonstats`, `.lash`, and `.lsc` files plus note embeds.
 */
export function createLangscapePageTypeHooks(
  opts: LangscapePagesOptions,
): Omit<QuartzPageTypePluginInstance, "name"> {
  const extensions: string[] = [];
  if (opts.enablePhonstats) extensions.push(".phonstats");
  if (opts.enableLash) extensions.push(".lash");
  if (opts.enableLexurgy) extensions.push(".lsc");

  let lastContent: readonly ProcessedContent[] = [];

  return {
    priority: 25,
    fileExtensions: extensions,
    layout: "content",
    body: () => LangscapePageBody,

    match({ fileData }) {
      return typeof (fileData as Record<string, unknown>).langscapePageKind === "string";
    },

    generate({ content, ctx }: { content: ProcessedContent[]; ctx: BuildCtx }): VirtualPage[] {
      lastContent = content;
      const contentDir = ctx.argv.directory;
      const allFiles = ctx.allFiles ?? [];
      const virtualPages: VirtualPage[] = [];

      // Precompute all target slugs (notes + our virtual pages) so Lash links resolve cleanly.
      const candidateFiles = allFiles.filter((fp) => {
        const kind = kindFromExtension(fp);
        return kind !== null && isKindEnabled(kind, opts);
      });
      const projectedSlugs: FullSlug[] = [
        ...(ctx.allSlugs ?? []),
        ...candidateFiles.map((fp) => slugifyFilePath(normalizePosix(fp) as FilePath)),
      ];

      for (const fp of candidateFiles) {
        const posix = normalizePosix(fp);
        const kind = kindFromExtension(posix);
        if (!kind) continue;

        const absPath = resolveInsideDir(contentDir, posix);
        if (!absPath || !fs.existsSync(absPath)) continue;

        let raw: string;
        try {
          raw = fs.readFileSync(absPath, "utf8");
        } catch {
          continue;
        }

        const slug = slugifyFilePath(posix as FilePath);
        const title = basenameWithoutExt(posix);
        const resolveHref = resolveVaultFileHref(slug, projectedSlugs, allFiles);

        let hast: HastElement;
        let description: string;
        if (kind === "phonstats") {
          hast = buildPhonstatsHast(raw, content, contentDir, { title, embedded: false });
          description = `Phoneme statistics: ${title}`;
        } else if (kind === "lash") {
          hast = buildLashHast(raw, { title, embedded: false, resolveFileHref: resolveHref });
          description = `Lash automation script: ${title}`;
        } else {
          hast = buildLexurgyHast(raw, { title, embedded: false });
          description = `Lexurgy sound changes: ${title}`;
        }

        const pageHtml = toHtml(hast);

        virtualPages.push({
          slug,
          title,
          data: {
            filePath: joinSegments(contentDir, posix) as FilePath,
            relativePath: posix as FilePath,
            frontmatter: { title, tags: [] },
            description,
            text: `${title} ${description}`,
            langscapePageKind: kind,
            langscapePageHtml: pageHtml,
          },
        });
      }

      return virtualPages;
    },

    treeTransforms(_ctx: BuildCtx): TreeTransform[] {
      return [createLangscapeViewTreeTransform(opts, () => lastContent)];
    },
  };
}
