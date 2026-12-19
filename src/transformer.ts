import type { PluggableList } from "unified";
import type {
  BuildCtx,
  CSSResource,
  JSResource,
  QuartzTransformerPlugin,
  QuartzPageTypePluginInstance,
  QuartzTransformerPluginInstance,
  StaticAsset,
} from "@quartz-community/types";
import type { Root as HastRoot } from "hast";
import {
  DEFAULT_LANGSCAPE_OPTIONS,
  type LangscapeOptions,
  type TreeAlignment,
} from "./types";
import { loadFontCatalog, type FontCatalog } from "./fonts/catalog";
import {
  applyFontsToHast,
  applyTranscludedNoteFonts,
  rehypeUnwrapLangscapeRaw,
  remarkLangscapeFonts,
} from "./fonts/plugin";
import { remarkLangscapeTrees } from "./trees/plugin";
import { rehypeLangscapeTables, remarkLangscapeTables } from "./tables/plugin";
import { upgradeAudioOnlyWebmVideos } from "./audio/webm";
import { createLangscapePageTypeHooks, remarkLangscapeViews } from "./pages/plugin";
import langscapeCss from "./styles/langscape.scss";
import treeEdgesScript from "./scripts/tree-edges.inline";
import langscapeViewsScript from "./scripts/langscape-views.inline";

interface ResolvedOptions extends LangscapeOptions {
  /** Whether the user explicitly specified `treeAlignment` in plugin options. */
  hasExplicitTreeAlignment: boolean;
}

function resolveOptions(userOpts?: Partial<LangscapeOptions>): ResolvedOptions {
  return {
    ...DEFAULT_LANGSCAPE_OPTIONS,
    ...userOpts,
    fontDirs: Array.isArray(userOpts?.fontDirs) ? userOpts.fontDirs : [],
    fonts: Array.isArray(userOpts?.fonts) ? userOpts.fonts : [],
    hasExplicitTreeAlignment: userOpts?.treeAlignment !== undefined,
  };
}

/**
 * Quartz v5 transformer plugin for Langscape.
 *
 * Supports:
 * - Custom writing-system fonts (`{nick: text}`, `{font:Name|text}`, `'''nick text'''`,
 *   multi-line and multi-paragraph font blocks, and `langscape-font` frontmatter) with all
 *   five writing directions (`ltr`, `rtl`, `rtl-native`, `vertical-rl`, `vertical-lr`) and
 *   per-font `disableHeaderBold`
 * - Syntax tree diagrams (`{tree: S(NP, VP)}`) with `[subtext]`, nested custom fonts, and
 *   SPA-aware diagonal SVG connectors
 * - Merged Markdown table cells (`<`, `^`, `>`), preserving escaped markers (`\<`, `\^`, `\>`)
 *   and unifying header-crossing rowspans
 * - Audio-only `.webm` embed detection (upgrades Langscape Quick Audio Recorder clips from
 *   `<video>` to `<audio>`)
 */
export type LangscapePluginInstance = QuartzTransformerPluginInstance &
  QuartzPageTypePluginInstance;

export const Langscape: (
  userOpts?: Partial<LangscapeOptions>,
) => LangscapePluginInstance = (userOpts) => {
  const opts = resolveOptions(userOpts);

  // Cache the resolved catalog per `(buildId, contentDir)` so worker threads, markdown/html
  // phases, and `externalResources(ctx)` share identical font IDs and stay fresh across
  // incremental watch rebuilds.
  let cachedKey: string | null = null;
  let cachedCatalog: FontCatalog | null = null;

  const getCatalog = (ctx?: BuildCtx): FontCatalog => {
    const contentDir = ctx?.argv?.directory;
    const key = `${ctx?.buildId ?? ""}\u0000${contentDir ?? ""}`;
    if (cachedCatalog && cachedKey === key) {
      return cachedCatalog;
    }
    const catalog = loadFontCatalog(contentDir, {
      settingsPath: opts.settingsPath,
      fontDirs: opts.fontDirs,
      fonts: opts.fonts,
    });
    cachedKey = key;
    cachedCatalog = catalog;
    return catalog;
  };

  const getTreeAlignment = (ctx?: BuildCtx): TreeAlignment => {
    if (opts.hasExplicitTreeAlignment) return opts.treeAlignment;
    return getCatalog(ctx).treeAlignment ?? opts.treeAlignment;
  };

  const pageHooks = createLangscapePageTypeHooks({
    enablePhonstats: opts.enablePhonstats,
    enableLash: opts.enableLash,
    enableLexurgy: opts.enableLexurgy,
  });

  return {
    name: "Langscape",
    ...pageHooks,

    markdownPlugins(ctx: BuildCtx): PluggableList {
      const plugins: PluggableList = [];

      // 0. Catch standalone ![[*.phonstats|lash|lsc]] embeds and fenced views before OFM / fonts.
      if (opts.enablePhonstats || opts.enableLash || opts.enableLexurgy) {
        plugins.push(
          remarkLangscapeViews({
            enablePhonstats: opts.enablePhonstats,
            enableLash: opts.enableLash,
            enableLexurgy: opts.enableLexurgy,
          }),
        );
      }

      // 1. Trees MUST run before fonts: tree labels can contain `{nick: text}` font spans,
      // and the tree parser needs balanced raw braces before font spans are rewritten.
      if (opts.enableTrees) {
        plugins.push(
          remarkLangscapeTrees(
            () => (opts.enableFonts ? getCatalog(ctx) : null),
            () => getTreeAlignment(ctx),
          ),
        );
      }

      // 2. Merged tables inspect raw Markdown lines (preserving `\<`/`\^`/`\>`) before
      // font spans rewrite cell nodes.
      if (opts.enableTables) {
        plugins.push(remarkLangscapeTables);
      }

      // 3. Custom font spans, multi-paragraph blocks, and `langscape-font` frontmatter.
      if (opts.enableFonts) {
        plugins.push(remarkLangscapeFonts(() => getCatalog(ctx)));
      }

      return plugins;
    },

    htmlPlugins(ctx: BuildCtx): PluggableList {
      const plugins: PluggableList = [];

      // 1. Unwrap `<langscape-raw>` placeholders back into plain HAST text nodes.
      if (opts.enableFonts) {
        plugins.push(rehypeUnwrapLangscapeRaw);
      }

      // 2. Apply merged table layout (colspan, rowspan, right-marker moves, header unification).
      if (opts.enableTables) {
        plugins.push(rehypeLangscapeTables);
      }

      // 3. Upgrade any already-present audio-only `.webm` `<video>` elements (also runs in
      // `renderTransforms.after` to catch `<video>` nodes emitted later by OFM at order 40).
      if (opts.enableAudioWebmFix) {
        plugins.push(() => (tree: HastRoot, file) => {
          upgradeAudioOnlyWebmVideos(
            tree,
            ctx?.argv?.directory,
            ctx?.allFiles ?? [],
            file.data.slug ? String(file.data.slug) : undefined,
          );
        });
      }

      return plugins;
    },

    virtualPageHtmlPlugins(ctx: BuildCtx): PluggableList {
      if (!opts.enableFonts) return [];
      return [
        () => (tree: HastRoot) => {
          applyFontsToHast(tree, getCatalog(ctx));
        },
      ];
    },

    renderTransforms(ctx: BuildCtx) {
      return {
        after: [
          (root, slug, componentData) => {
            if (opts.enableFonts) {
              applyTranscludedNoteFonts(root, componentData, String(slug));
              applyFontsToHast(root, getCatalog(ctx));
            }
            if (opts.enableAudioWebmFix) {
              upgradeAudioOnlyWebmVideos(
                root,
                ctx?.argv?.directory,
                ctx?.allFiles ?? [],
                String(slug),
              );
            }
          },
        ],
      };
    },

    externalResources(ctx: BuildCtx) {
      const css: CSSResource[] = [];
      const js: JSResource[] = [];
      const assets: StaticAsset[] = [];

      let combinedCss = langscapeCss;

      if (opts.enableFonts) {
        const catalog = getCatalog(ctx);
        const fontFaceCss = catalog.toCss(opts.assetPrefix);
        if (fontFaceCss) {
          combinedCss = `${fontFaceCss}\n\n${combinedCss}`;
        }
        assets.push(...catalog.toAssets(opts.assetPrefix));
      }

      css.push({
        content: combinedCss,
        inline: true,
      });

      if (opts.enableTrees) {
        js.push({
          script: treeEdgesScript,
          loadTime: "afterDOMReady",
          contentType: "inline",
        });
      }

      if (opts.enablePhonstats || opts.enableLash || opts.enableLexurgy) {
        js.push({
          script: langscapeViewsScript,
          loadTime: "afterDOMReady",
          contentType: "inline",
        });
      }

      return { css, js, assets, additionalHead: [] };
    },
  };
};
