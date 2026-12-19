# @langscape/quartz

Quartz v5 transformer & page-type plugin for **[Langscape](https://github.com/KeylimeVI/Langscape)** (the conlanger's toolkit for Obsidian). Publish Obsidian notes and Langscape views—custom writing-system fonts, writing directions, syntax trees, merged Markdown tables, WebM audio recordings, phoneme statistics (`.phonstats`), Lash automation pipelines (`.lash`), and Lexurgy sound changes (`.lsc`)—directly to a Quartz v5 static site with 1:1 visual fidelity.

## Features

- **Custom writing-system fonts & directions**
  - Auto-discovers `.ttf`, `.otf`, `.woff`, `.woff2`, and `.ttc` font files in your Quartz `content/` folder (and any configured `fontDirs`), reading OpenType/TrueType `name` tables automatically just like Langscape.
  - Supports all Langscape span syntaxes: `{nickname: text}`, legacy `{font:Name|text}`, earlier `'''nickname text'''`, multi-line spans, multi-paragraph blocks, and escaped openers (`\{nick:`, `\{font:`, `\'''`).
  - Supports note-level `langscape-font` / `langscape_font` frontmatter (including transcluded notes).
  - Supports all five Langscape writing directions (`ltr`, `rtl` mirrored, `rtl-native` Unicode BiDi, `vertical-rl`, `vertical-lr`) and per-font `disableHeaderBold`.
  - Preserves ASCII characters (`'`, `"`, `--`, `...`) inside custom font spans even when Quartz's GFM SmartyPants is enabled, so ASCII-mapped conlang fonts (such as Tengwar) never get corrupted by curly quotes or em-dashes.
  - Ships font files via Quartz 5.1+'s `externalResources().assets` (`static/plugins/langscape/fonts/...`) with relative `@font-face` URLs that work on root domains, GitHub Pages subpaths, `quartz build --serve`, and `quartz build --offline`.
- **Syntax trees (`{tree: ...}`)**
  - Parses balanced `{tree: VP(NP[+nom]({tengwar: elen}), V("see"), NP(Det(the), N(sky)))}` lines with `[subtext]` feature brackets, quoted labels, empty `""` (`○`) nodes, and nested custom font spans in both main labels and subtext.
  - Draws crisp diagonal SVG connectors client-side with full Quartz SPA (`nav` / `render`), `document.fonts`, and `ResizeObserver` support.
- **Merged Markdown tables (`<`, `^`, `>`)**
  - Converts Langscape's merge markers (`<` left, `^` up, `>` right) into valid HTML5 `colspan`/`rowspan` cells.
  - Preserves escaped markers (`\<`, `\^`, `\>`) as literal text.
  - Unifies header-crossing vertical merges into `<tbody>` so `rowspan` works cleanly across the header/body boundary.
- **Audio-only `.webm` recordings**
  - Inspects EBML/WebM track headers and upgrades audio-only `.webm` embeds (such as clips recorded by Langscape's Quick Audio Recorder) from `<video>` to `<audio>`, while keeping real `.webm` videos as `<video>`.
- **Custom fonts inside Obsidian Bases (`.base`)**
  - Transforms `{nickname: text}` / `{font:Name|text}` / `'''nickname text'''` spans inside Obsidian Base dictionary tables, cards, and lists rendered by `@quartz-community/bases-page`.
- **Phoneme Statistics Viewer (`.phonstats`)**
  - Renders standalone `.phonstats` pages (listed in Explorer & Search), `![[Stats.phonstats]]` embeds, and fenced ```` ```phonstats ```` blocks with an interactive bar chart, hover tooltips, custom group & Lexurgy feature-tensor coloring and filtering, Phonemes / Bigrams / Word-lengths views, positional/word-coverage metrics, optional table toggle, and sideways wheel scrolling.
- **Lash Automation Viewer (`.lash`)**
  - Renders standalone `.lash` pages, `![[Script.lash]]` embeds, and fenced ```` ```lash ```` blocks with read-only **Visual** pipeline cards and a syntax-highlighted **Code** tab + Copy button, linking referenced `.lsc` and `.lash` files when published.
- **Lexurgy Sound Changes Viewer (`.lsc`)**
  - Renders `.lsc` files, `![[Changes.lsc]]` embeds, and fenced ```` ```lsc ```` / ```` ```lexurgy ```` blocks with rule outline pills, Lexurgy syntax highlighting, and a Copy button.

## Installation

Requires **Quartz `>=5.1.0`** and **Node.js `>=22`**.

```bash
# From npm (once published)
npx quartz plugin add @langscape/quartz

# Or from GitHub
npx quartz plugin add github:KeylimeVI/langscape-quartz

# Or from a local checkout
npx quartz plugin add ../langscape-quartz
```

This adds `@langscape/quartz` to `quartz.config.yaml` with `order: 25` (before `github-flavored-markdown` at `30` and `obsidian-flavored-markdown` at `40`).

## Syncing Font Nicknames & Directions from Obsidian

In Obsidian, Langscape stores font nicknames, aliases, writing directions, and `disableHeaderBold` toggles in `.obsidian/plugins/langscape/data.json`.

You have **three** ways to make those settings available to Quartz (ordered from lowest to highest precedence):

1. **Zero config (auto-discovery):** Drop `.ttf`/`.otf`/`.woff2` files anywhere inside `content/`. Their OpenType family names (e.g. `{Noto Sans Gothic: ...}` / `{Noto-Sans-Gothic: ...}`) work immediately.
2. **Reuse Langscape's Obsidian settings automatically:** `@langscape/quartz` automatically checks for:
   - `content/langscape.json`
   - `./langscape.json`
   - `content/.obsidian/plugins/langscape/data.json`
   - `./.obsidian/plugins/langscape/data.json`

   If `.obsidian/` isn't synced into `content/`, copy `.obsidian/plugins/langscape/data.json` to `content/langscape.json` (or point `settingsPath` at it).
3. **Configure directly in `quartz.config.yaml`:**

```yaml
plugins:
  - source: "@langscape/quartz"
    enabled: true
    order: 25
    options:
      enableFonts: true
      enableTrees: true
      enableTables: true
      enableAudioWebmFix: true
      enablePhonstats: true
      enableLash: true
      enableLexurgy: true
      treeAlignment: center # "center" | "left"
      settingsPath: ""      # optional path to langscape.json or data.json
      fontDirs: []          # optional extra folders to scan for font files
      assetPrefix: langscape/fonts
      fonts:
        - path: Fonts/TengwarAnnatar.ttf
          nickname: tengwar
          alias: Tengwar Annatar
          direction: ltr # ltr | rtl | rtl-native | vertical-rl | vertical-lr
          disableHeaderBold: true
        - name: Remote Script
          url: https://example.com/fonts/script.woff2
          nickname: script
          direction: vertical-rl
```

## Options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `enableFonts` | `boolean` | `true` | Transform font spans, font blocks, and `langscape-font` frontmatter; emit `@font-face` CSS and font assets. |
| `enableTrees` | `boolean` | `true` | Transform `{tree: ...}` lines into syntax tree diagrams with SVG connectors. |
| `enableTables` | `boolean` | `true` | Transform `<`, `^`, `>` table merge markers into semantic `colspan`/`rowspan` tables. |
| `enableAudioWebmFix` | `boolean` | `true` | Render audio-only `.webm` embeds as `<audio>` instead of `<video>`. |
| `enablePhonstats` | `boolean` | `true` | Render `.phonstats` pages, embeds, and fenced blocks as interactive phoneme statistics viewers. |
| `enableLash` | `boolean` | `true` | Render `.lash` pages, embeds, and fenced blocks with Visual pipeline cards and highlighted Code tabs. |
| `enableLexurgy` | `boolean` | `true` | Render `.lsc` pages, embeds, and fenced blocks with Lexurgy syntax highlighting. |
| `treeAlignment` | `"center" \| "left"` | `"center"` | Default alignment for syntax trees (falls back to `treeAlignment` in `langscape.json`/`data.json` if unset). |
| `settingsPath` | `string` | `""` | Explicit path to a Langscape `data.json` or `langscape.json` file. |
| `fontDirs` | `string[]` | `[]` | Additional directories outside `content/` to scan for font files. |
| `fonts` | `LangscapeFontOption[]` | `[]` | Explicit font entries or per-font overrides (`path`, `url`, `name`, `alias`, `nickname`, `direction`, `disableHeaderBold`, `enabled`). |
| `assetPrefix` | `string` | `"langscape/fonts"` | Subdirectory under `static/plugins/` where local font assets are copied. |

## Development

```bash
npm install
npm run check      # typecheck + vitest + tsup build
npm run test:watch # watch tests
npm run dev        # watch build
```

Pre-built `dist/` output is tracked in Git so Quartz v5 can install directly from the repository without running a build step.

## License

[MIT](LICENSE)
