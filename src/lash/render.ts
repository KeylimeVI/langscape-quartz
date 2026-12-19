import type { Element as HastElement, ElementContent, Properties } from "hast";
import { parseLash } from "./parser";
import { LASH_TOKEN_CLASS, tokenizeLashLine } from "./highlight";
import { lashToVisual } from "./visual-parse";
import type {
  VisualDestination,
  VisualMiniExpr,
  VisualMiniSource,
  VisualMiniStage,
  VisualPipeline,
  VisualPropertyDestination,
  VisualPropertyFlow,
  VisualSource,
  VisualStep,
} from "./visual-types";

export interface LashRenderOptions {
  title?: string;
  embedded?: boolean;
  /** Optional resolver converting a vault file path (e.g. `Changes/Demo.lsc`) to an href if published. */
  resolveFileHref?: (vaultPath: string) => string | null;
}

function el(
  tagName: string,
  properties: Properties,
  children: ElementContent[] = [],
): HastElement {
  return { type: "element", tagName, properties, children };
}

function txt(value: string): ElementContent {
  return { type: "text", value };
}

function fileChip(
  vaultPath: string,
  kindClass: string,
  resolveFileHref?: (vaultPath: string) => string | null,
): HastElement {
  const href = resolveFileHref?.(vaultPath);
  if (href) {
    return el(
      "a",
      {
        href,
        className: ["langscape-lash-chip", kindClass, "internal", "internal-link"],
      },
      [txt(vaultPath)],
    );
  }
  return el("code", { className: ["langscape-lash-chip", kindClass] }, [txt(vaultPath)]);
}

function renderMiniSource(source: VisualMiniSource | null, opts: LashRenderOptions): ElementContent {
  if (!source) return el("span", { className: ["langscape-lash-muted"] }, [txt("(input)")]);
  switch (source.kind) {
    case "base-property":
      return el("span", { className: ["langscape-lash-inline"] }, [
        el("span", { className: ["langscape-lash-tag"] }, [txt("property")]),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(source.property)]),
      ]);
    case "text":
      return el("code", { className: ["langscape-lash-chip", "is-string"] }, [
        txt(JSON.stringify(source.value)),
      ]);
    case "arg":
      return el("code", { className: ["langscape-lash-chip", "is-var"] }, [txt(`$${source.index}`)]);
    case "file-property":
      return el("span", { className: ["langscape-lash-inline"] }, [
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [txt(source.target)]),
        txt(":"),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(source.property)]),
      ]);
    case "lash-call":
      return fileChip(source.script, "is-stage", opts.resolveFileHref);
    case "raw":
      return el("code", { className: ["langscape-lash-chip"] }, [txt(source.code)]);
  }
}

function renderMiniStage(stage: VisualMiniStage, opts: LashRenderOptions): HastElement {
  switch (stage.kind) {
    case "lsc":
      return el("span", { className: ["langscape-lash-inline"] }, [
        el("span", { className: ["langscape-lash-tag", "is-stage"] }, [txt("Lexurgy")]),
        fileChip(stage.file, "is-stage", opts.resolveFileHref),
      ]);
    case "lexer":
      return el("span", { className: ["langscape-lash-inline"] }, [
        el("span", { className: ["langscape-lash-tag", "is-keyword"] }, [txt("Lexer")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt(`${stage.folder}:${stage.keyProperty} → ${stage.valueFolder ?? stage.folder}:${stage.valueProperty}`),
        ]),
      ]);
    case "lash":
      return el("span", { className: ["langscape-lash-inline"] }, [
        el("span", { className: ["langscape-lash-tag", "is-stage"] }, [txt("Lash")]),
        fileChip(stage.script, "is-stage", opts.resolveFileHref),
      ]);
    case "print":
      return el("span", { className: ["langscape-lash-tag", "is-keyword"] }, [txt("print")]);
    case "raw":
      return el("code", { className: ["langscape-lash-chip"] }, [txt(stage.code)]);
  }
}

function renderMiniExpr(expr: VisualMiniExpr, opts: LashRenderOptions): HastElement {
  const parts: ElementContent[] = [renderMiniSource(expr.source, opts)];
  for (const st of expr.stages) {
    parts.push(el("span", { className: ["langscape-lash-arrow-inline"] }, [txt("›")]));
    parts.push(renderMiniStage(st, opts));
  }
  return el("span", { className: ["langscape-lash-mini-expr"] }, parts);
}

function renderPropDest(dest: VisualPropertyDestination): HastElement {
  if (dest.kind === "same") {
    return el("span", { className: ["langscape-lash-tag", "is-dest"] }, [txt("in-place")]);
  }
  return el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(dest.property)]);
}

function renderPropertyFlow(flow: VisualPropertyFlow, opts: LashRenderOptions): HastElement {
  const parts: ElementContent[] = [];
  if (flow.source) {
    parts.push(renderMiniSource(flow.source, opts));
  }
  for (const st of flow.stages) {
    if (parts.length > 0) {
      parts.push(el("span", { className: ["langscape-lash-arrow-inline"] }, [txt("→")]));
    }
    parts.push(renderMiniStage(st, opts));
  }
  if (flow.destinations.length > 0) {
    if (parts.length > 0) {
      parts.push(el("span", { className: ["langscape-lash-arrow-inline"] }, [txt("⇒")]));
    }
    for (let i = 0; i < flow.destinations.length; i++) {
      if (i > 0) parts.push(txt(", "));
      parts.push(renderPropDest(flow.destinations[i]!));
    }
  }
  return el("div", { className: ["langscape-lash-subflow"] }, parts);
}

function renderSourceBlock(source: VisualSource, opts: LashRenderOptions): HastElement {
  switch (source.kind) {
    case "folder-notes": {
      const folderLabel = source.folder ? `${source.folder}/` : "";
      const bind = source.binding && source.binding !== "*" ? `$${source.binding}` : "*";
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Folder notes")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt(`${folderLabel}${bind}.md`),
        ]),
      ]);
    }
    case "file":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Note")]),
        fileChip(source.path, "is-path", opts.resolveFileHref),
      ]);
    case "property": {
      const target =
        source.targetKind === "folder"
          ? `${source.target ? `${source.target}/` : ""}${source.binding && source.binding !== "*" ? `$${source.binding}` : "*"}.md`
          : source.target;
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Property")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [txt(target)]),
        txt(":"),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(source.property)]),
      ]);
    }
    case "binding":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Binding")]),
        el("code", { className: ["langscape-lash-chip", "is-var"] }, [txt(`$${source.name}`)]),
      ]);
    case "new-note":
      return el("div", { className: ["langscape-lash-block", "is-source", "is-nested"] }, [
        el("div", { className: ["langscape-lash-block-head"] }, [
          el("span", { className: ["langscape-lash-block-kind"] }, [txt("New note")]),
        ]),
        el(
          "div",
          { className: ["langscape-lash-subflows"] },
          source.flows.map((f) => renderPropertyFlow(f, opts)),
        ),
      ]);
    case "text":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Text")]),
        el("code", { className: ["langscape-lash-chip", "is-string"] }, [
          txt(JSON.stringify(source.value)),
        ]),
      ]);
    case "arg":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Argument")]),
        el("code", { className: ["langscape-lash-chip", "is-var"] }, [txt(`$${source.index}`)]),
      ]);
    case "lash-call":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Run Lash")]),
        fileChip(source.script, "is-stage", opts.resolveFileHref),
        ...source.args.map((arg) => renderMiniExpr(arg, opts)),
      ]);
    case "raw":
      return el("div", { className: ["langscape-lash-block", "is-source"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Expression")]),
        el("code", { className: ["langscape-lash-chip"] }, [txt(source.code)]),
      ]);
  }
}

function renderStepBlock(step: VisualStep, opts: LashRenderOptions): HastElement {
  switch (step.kind) {
    case "select-property":
      return el("div", { className: ["langscape-lash-block", "is-step"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Select property")]),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(step.property)]),
      ]);
    case "update-properties":
      return el("div", { className: ["langscape-lash-block", "is-step", "is-nested"] }, [
        el("div", { className: ["langscape-lash-block-head"] }, [
          el("span", { className: ["langscape-lash-block-kind"] }, [
            txt(step.mode === "merge" ? "Merge properties" : "Update properties"),
          ]),
          ...(step.owner
            ? [el("code", { className: ["langscape-lash-chip", "is-var"] }, [txt(step.owner)])]
            : []),
        ]),
        el(
          "div",
          { className: ["langscape-lash-subflows"] },
          step.flows.map((f) => renderPropertyFlow(f, opts)),
        ),
      ]);
    case "merge-note": {
      const label =
        step.targetKind === "folder"
          ? `${step.target ? `${step.target}/` : ""}${step.binding && step.binding !== "*" ? `$${step.binding}` : "*"}.md`
          : step.target;
      return el("div", { className: ["langscape-lash-block", "is-step"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Merge note")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [txt(label)]),
      ]);
    }
    case "lsc":
      return el("div", { className: ["langscape-lash-block", "is-step", "is-stage"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Sound changes")]),
        fileChip(step.file, "is-stage", opts.resolveFileHref),
      ]);
    case "lexer":
      return el("div", { className: ["langscape-lash-block", "is-step"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Dictionary lexer")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt(`${step.folder}:${step.keyProperty}`),
        ]),
        el("span", { className: ["langscape-lash-arrow-inline"] }, [txt("→")]),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [
          txt(`${step.valueFolder ?? step.folder}:${step.valueProperty}`),
        ]),
      ]);
    case "lash":
      return el("div", { className: ["langscape-lash-block", "is-step", "is-stage"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Lash script")]),
        fileChip(step.script, "is-stage", opts.resolveFileHref),
        ...step.args.map((arg) => renderMiniExpr(arg, opts)),
      ]);
    case "print":
      return el("div", { className: ["langscape-lash-block", "is-step"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Print")]),
      ]);
    case "raw-stage":
      return el("div", { className: ["langscape-lash-block", "is-step"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [
          txt(step.op === "+" ? "Merge" : "Stage"),
        ]),
        el("code", { className: ["langscape-lash-chip"] }, [txt(step.code)]),
      ]);
  }
}

function renderDestinationBlock(dest: VisualDestination, opts: LashRenderOptions): HastElement {
  switch (dest.kind) {
    case "in-place":
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Save in place")]),
        el("code", { className: ["langscape-lash-chip", "is-op"] }, [txt("><<")]),
      ]);
    case "print":
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Output")]),
        el("code", { className: ["langscape-lash-chip", "is-keyword"] }, [txt("print")]),
      ]);
    case "folder-notes": {
      const folderLabel = dest.folder ? `${dest.folder}/` : "";
      const bind = dest.binding && dest.binding !== "*" ? `$${dest.binding}` : "*";
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Save to folder")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [
          txt(`${folderLabel}${bind}.md`),
        ]),
      ]);
    }
    case "file":
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Save to note")]),
        fileChip(dest.path, "is-path", opts.resolveFileHref),
      ]);
    case "property": {
      const target =
        dest.targetKind === "folder"
          ? `${dest.target ? `${dest.target}/` : ""}${dest.binding && dest.binding !== "*" ? `$${dest.binding}` : "*"}.md`
          : dest.target;
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Save to property")]),
        el("code", { className: ["langscape-lash-chip", "is-path"] }, [txt(target)]),
        txt(":"),
        el("code", { className: ["langscape-lash-chip", "is-prop"] }, [txt(dest.property)]),
      ]);
    }
    case "raw":
      return el("div", { className: ["langscape-lash-block", "is-dest"] }, [
        el("span", { className: ["langscape-lash-block-kind"] }, [txt("Save to")]),
        el("code", { className: ["langscape-lash-chip"] }, [txt(dest.code)]),
      ]);
  }
}

function renderPipelineCard(
  pipeline: VisualPipeline,
  index: number,
  total: number,
  opts: LashRenderOptions,
): HastElement {
  const nodes: ElementContent[] = [];

  if (total > 1) {
    nodes.push(
      el("div", { className: ["langscape-lash-pipeline-title"] }, [txt(`Pipeline ${index + 1}`)]),
    );
  }

  const flowChildren: ElementContent[] = [];
  const pushArrow = () => {
    if (flowChildren.length > 0) {
      flowChildren.push(
        el("div", { className: ["langscape-lash-connector"], ariaHidden: "true" }, [txt("↓")]),
      );
    }
  };

  if (pipeline.sources.length > 0) {
    flowChildren.push(
      el(
        "div",
        { className: ["langscape-lash-row"] },
        pipeline.sources.map((s) => renderSourceBlock(s, opts)),
      ),
    );
  }

  for (const step of pipeline.steps) {
    pushArrow();
    flowChildren.push(renderStepBlock(step, opts));
  }

  if (pipeline.destinations.length > 0) {
    pushArrow();
    flowChildren.push(
      el(
        "div",
        { className: ["langscape-lash-row"] },
        pipeline.destinations.map((d) => renderDestinationBlock(d, opts)),
      ),
    );
  }

  nodes.push(el("div", { className: ["langscape-lash-flow"] }, flowChildren));
  return el("section", { className: ["langscape-lash-pipeline"] }, nodes);
}

/** Build syntax-highlighted line-numbered HAST for Lash source code. */
export function buildLashCodeHast(source: string): HastElement {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();

  const lineNodes = lines.map((line, idx) => {
    const tokens = tokenizeLashLine(line);
    const spans: ElementContent[] = [];
    let cursor = 0;
    for (const tok of tokens) {
      if (tok.from > cursor) spans.push(txt(line.slice(cursor, tok.from)));
      spans.push(
        el("span", { className: [LASH_TOKEN_CLASS[tok.tag]] }, [txt(line.slice(tok.from, tok.to))]),
      );
      cursor = tok.to;
    }
    if (cursor < line.length) spans.push(txt(line.slice(cursor)));
    if (spans.length === 0) spans.push(txt(" "));

    return el("div", { className: ["langscape-code-line"] }, [
      el("span", { className: ["langscape-code-ln"], ariaHidden: "true" }, [txt(String(idx + 1))]),
      el("span", { className: ["langscape-code-text"] }, spans),
    ]);
  });

  return el("pre", { className: ["langscape-code-pre", "langscape-lash-code"] }, [
    el("code", {}, lineNodes),
  ]);
}

/**
 * Build read-only interactive HAST for a `.lash` automation script (Visual Builder cards +
 * syntax-highlighted Code tab + Copy button). Zero inline styles, 100% CSP compliant.
 */
export function buildLashHast(source: string, opts: LashRenderOptions = {}): HastElement {
  let visualPipelines: VisualPipeline[] = [];
  let parseError: string | null = null;
  try {
    // Validate syntax via parseLash first, then convert to visual pipelines.
    parseLash(source);
    const script = lashToVisual(source);
    visualPipelines = script.pipelines.filter(
      (p: VisualPipeline) =>
        p.sources.length > 0 || p.steps.length > 0 || p.destinations.length > 0,
    );
  } catch (error) {
    parseError = error instanceof Error ? error.message : String(error);
  }

  const hasVisual = visualPipelines.length > 0 && !parseError;
  const headerChildren: ElementContent[] = [
    el("div", { className: ["langscape-view-ident"] }, [
      el("span", { className: ["langscape-view-badge"] }, [txt("Lash automation")]),
      ...(opts.embedded && opts.title
        ? [el("span", { className: ["langscape-view-title"] }, [txt(opts.title)])]
        : []),
    ]),
    el("div", { className: ["langscape-view-controls"] }, [
      ...(hasVisual
        ? [
            el(
              "div",
              { className: ["langscape-view-tabs"], role: "tablist", ariaLabel: "Lash view mode" },
              [
                el(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    className: ["langscape-view-tab", "is-active"],
                    ariaSelected: "true",
                    dataLangscapeLashTab: "visual",
                  },
                  [txt("Visual")],
                ),
                el(
                  "button",
                  {
                    type: "button",
                    role: "tab",
                    className: ["langscape-view-tab"],
                    ariaSelected: "false",
                    dataLangscapeLashTab: "code",
                  },
                  [txt("Code")],
                ),
              ],
            ),
          ]
        : []),
      el(
        "button",
        {
          type: "button",
          className: ["langscape-copy-btn"],
          dataLangscapeCopy: "true",
        },
        [txt("Copy")],
      ),
    ]),
  ];

  const panels: ElementContent[] = [];

  if (hasVisual) {
    panels.push(
      el(
        "div",
        {
          className: ["langscape-lash-panel", "is-active"],
          dataLangscapeLashPanel: "visual",
        },
        visualPipelines.map((pipeline, idx) =>
          renderPipelineCard(pipeline, idx, visualPipelines.length, opts),
        ),
      ),
    );
  }

  panels.push(
    el(
      "div",
      {
        className: ["langscape-lash-panel", ...(hasVisual ? [] : ["is-active"])],
        dataLangscapeLashPanel: "code",
        ...(hasVisual ? { hidden: true } : {}),
      },
      [
        ...(parseError
          ? [el("div", { className: ["langscape-lash-note"] }, [txt(`Syntax note: ${parseError}`)])]
          : []),
        buildLashCodeHast(source),
      ],
    ),
  );

  // Raw source kept in a hidden <code> for reliable Copy action
  panels.push(
    el("code", { className: ["langscape-copy-source"], hidden: true }, [
      txt(source.replace(/^\uFEFF/, "")),
    ]),
  );

  return el(
    "div",
    {
      className: ["langscape-lash-root", ...(opts.embedded ? ["is-embedded"] : [])],
      dataLangscapeLashRoot: "true",
    },
    [el("div", { className: ["langscape-view-header"] }, headerChildren), ...panels],
  );
}
