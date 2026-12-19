import type { Element as HastElement, ElementContent, Properties } from "hast";
import { initialLexurgyState, tokenizeLexurgyLine } from "./highlight";

export interface LexurgyRenderOptions {
  title?: string;
  embedded?: boolean;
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

/**
 * Build syntax-highlighted line-numbered HAST for a Lexurgy `.lsc` sound-change file
 * (or fenced `lsc` / `lexurgy` code block). Zero inline styles, 100% CSP compliant.
 */
export function buildLexurgyHast(source: string, opts: LexurgyRenderOptions = {}): HastElement {
  const normalized = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const lines = normalized.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();

  const state = initialLexurgyState();
  const rules: string[] = [];

  const lineNodes = lines.map((line, idx) => {
    const tokens = tokenizeLexurgyLine(line, state);
    const spans: ElementContent[] = [];
    let cursor = 0;
    for (const tok of tokens) {
      if (tok.tag === "ruleName") {
        rules.push(line.slice(tok.from, tok.to));
      }
      if (tok.from > cursor) spans.push(txt(line.slice(cursor, tok.from)));
      if (tok.tag === "text") {
        spans.push(txt(line.slice(tok.from, tok.to)));
      } else {
        spans.push(
          el("span", { className: [`langscape-syntax-${tok.tag}`] }, [
            txt(line.slice(tok.from, tok.to)),
          ]),
        );
      }
      cursor = tok.to;
    }
    if (cursor < line.length) spans.push(txt(line.slice(cursor)));
    if (spans.length === 0) spans.push(txt(" "));

    return el("div", { className: ["langscape-code-line"] }, [
      el("span", { className: ["langscape-code-ln"], ariaHidden: "true" }, [txt(String(idx + 1))]),
      el("span", { className: ["langscape-code-text"] }, spans),
    ]);
  });

  const children: ElementContent[] = [
    el("div", { className: ["langscape-view-header"] }, [
      el("div", { className: ["langscape-view-ident"] }, [
        el("span", { className: ["langscape-view-badge"] }, [txt("Lexurgy sound changes")]),
        ...(opts.embedded && opts.title
          ? [el("span", { className: ["langscape-view-title"] }, [txt(opts.title)])]
          : []),
      ]),
      el("div", { className: ["langscape-view-controls"] }, [
        el(
          "button",
          { type: "button", className: ["langscape-copy-btn"], dataLangscapeCopy: "true" },
          [txt("Copy")],
        ),
      ]),
    ]),
  ];

  if (rules.length > 0) {
    children.push(
      el("div", { className: ["langscape-lsc-rules"] }, [
        el("span", { className: ["langscape-lsc-rules-label"] }, [
          txt(`${rules.length} ${rules.length === 1 ? "rule" : "rules"}`),
        ]),
        ...rules.slice(0, 18).map((r) => el("span", { className: ["langscape-lsc-rule-pill"] }, [txt(r)])),
        ...(rules.length > 18
          ? [el("span", { className: ["langscape-lsc-rule-pill"] }, [txt(`+${rules.length - 18}`)])]
          : []),
      ]),
    );
  }

  children.push(
    el("pre", { className: ["langscape-code-pre", "langscape-lsc-code"] }, [
      el("code", {}, lineNodes),
    ]),
  );

  children.push(
    el("code", { className: ["langscape-copy-source"], hidden: true }, [
      txt(source.replace(/^\uFEFF/, "")),
    ]),
  );

  return el(
    "div",
    {
      className: ["langscape-lsc-root", ...(opts.embedded ? ["is-embedded"] : [])],
      dataLangscapeLscRoot: "true",
    },
    children,
  );
}
