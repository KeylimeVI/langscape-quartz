import type { Element as HastElement, ElementContent, Properties } from "hast";
import type { ProcessedContent } from "@quartz-community/types";
import { analyzeWords, type PhonemeStatsReport } from "./analyze";
import { resolveQuartzCorpus } from "./corpus";
import { collectCustomPhonemes, readPhonemeStatsDoc, type PhonemeStatsDoc } from "./model";

export interface PhonstatsRenderPayload {
  title?: string;
  mode: PhonemeStatsReport["inventoryMode"];
  caseSensitive: boolean;
  lexurgyFile?: string;
  sourceNoteCount: number;
  warnings: string[];
  report: PhonemeStatsReport;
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

function formatPct(share: number): string {
  return `${(share * 100).toFixed(1)}%`;
}

function summarizeInputs(doc: PhonemeStatsDoc): string[] {
  const labels: string[] = [];
  for (const input of doc.inputs) {
    switch (input.kind) {
      case "text":
        if (input.value.trim()) labels.push("Word list");
        break;
      case "folder-property":
        labels.push(`${input.folder || "/"}:${input.property || "?"}`);
        break;
      case "folder-titles":
        labels.push(`${input.folder || "/"} (titles)`);
        break;
      case "note-property":
        labels.push(`${input.file}:${input.property || "?"}`);
        break;
      case "note-body":
        labels.push(input.file);
        break;
    }
  }
  return labels;
}

/**
 * Evaluate a `.phonstats` JSON document against Quartz's published notes and optional
 * `contentDir` (for `.lsc` files and note bodies), returning the serializable report payload.
 */
export function evaluatePhonstatsSource(
  source: string,
  content: readonly ProcessedContent[],
  contentDir?: string,
  title?: string,
): { payload?: PhonstatsRenderPayload; error?: string } {
  let doc: PhonemeStatsDoc;
  try {
    doc = readPhonemeStatsDoc(source);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }

  const corpus = resolveQuartzCorpus(doc, content, contentDir);
  const customPhonemes = collectCustomPhonemes(doc.phonology.groups);

  // Auto-select first Lexurgy feature if Lexurgy mode is active and selectors weren't customized
  let lexurgySelectors = doc.phonology.lexurgySelectors;
  if (
    doc.phonology.mode === "lexurgy" &&
    !doc.phonology.lexurgySelectorsCustomized &&
    lexurgySelectors.length === 0 &&
    corpus.lexurgyPhonology
  ) {
    const firstFeature = corpus.lexurgyPhonology.features.find((f) => !f.isSyllable);
    if (firstFeature) {
      lexurgySelectors = [`feature:${firstFeature.name}`];
    } else if (corpus.lexurgyPhonology.classes.size > 0) {
      const firstClass = corpus.lexurgyPhonology.classes.keys().next().value;
      if (firstClass) lexurgySelectors = [`class:${firstClass}`];
    }
  }

  const phonemes =
    doc.phonology.mode === "lexurgy"
      ? (corpus.lexurgyPhonology?.symbols ?? [])
      : customPhonemes;

  const report = analyzeWords(corpus.words, {
    inventoryMode: doc.phonology.mode,
    phonemes,
    customGroups: doc.phonology.mode === "custom" ? doc.phonology.groups : undefined,
    lexurgy: doc.phonology.mode === "lexurgy" ? corpus.lexurgyPhonology : null,
    lexurgySelectors,
    caseSensitive: doc.phonology.caseSensitive,
  });

  return {
    payload: {
      title,
      mode: report.inventoryMode,
      caseSensitive: doc.phonology.caseSensitive,
      lexurgyFile: doc.phonology.mode === "lexurgy" ? doc.phonology.lexurgyFile : undefined,
      sourceNoteCount: corpus.sourceNoteCount,
      warnings: corpus.warnings,
      report,
    },
  };
}

/**
 * Build CSP-safe HAST (zero inline `style` attributes) for a `.phonstats` viewer.
 * Hydrated interactively by `langscape-views.inline.ts` with bar chart, hover tooltips,
 * group/feature-tensor filters, view/metric switchers, and sideways wheel scroll.
 */
export function buildPhonstatsHast(
  source: string,
  content: readonly ProcessedContent[],
  contentDir?: string,
  opts: { title?: string; embedded?: boolean } = {},
): HastElement {
  const { payload, error } = evaluatePhonstatsSource(source, content, contentDir, opts.title);

  if (error || !payload) {
    return el("div", { className: ["langscape-ps-root", "langscape-ps-error"] }, [
      el("p", { className: ["langscape-ps-error-msg"] }, [
        txt(`Could not render phoneme statistics: ${error ?? "Unknown error"}`),
      ]),
    ]);
  }

  const { report } = payload;
  const doc = readPhonemeStatsDoc(source);
  const inputLabels = summarizeInputs(doc);

  const summaryItems: Array<[string, string]> = [
    ["Words", report.totalWords.toLocaleString("en-US")],
    ["Tokens", report.totalTokens.toLocaleString("en-US")],
    ["Phonemes", report.uniquePhonemes.toLocaleString("en-US")],
    ["Avg. length", report.averageWordLength.toFixed(2)],
  ];

  const children: ElementContent[] = [];

  if (opts.embedded && opts.title) {
    children.push(
      el("div", { className: ["langscape-view-header"] }, [
        el("span", { className: ["langscape-view-badge"] }, [txt("Phoneme statistics")]),
        el("span", { className: ["langscape-view-title"] }, [txt(opts.title)]),
      ]),
    );
  }

  // Compact horizontal summary strip + source metadata pills
  const metaPills: ElementContent[] = [];
  for (const label of inputLabels.slice(0, 4)) {
    metaPills.push(el("span", { className: ["langscape-ps-pill"] }, [txt(label)]));
  }
  if (payload.lexurgyFile) {
    metaPills.push(
      el("span", { className: ["langscape-ps-pill", "is-accent"] }, [
        txt(`Lexurgy: ${payload.lexurgyFile}`),
      ]),
    );
  }

  children.push(
    el("div", { className: ["langscape-ps-summary"] }, [
      el(
        "div",
        { className: ["langscape-ps-summary-metrics"] },
        summaryItems.map(([label, value]) =>
          el("div", { className: ["langscape-ps-summary-item"] }, [
            el("span", { className: ["langscape-ps-summary-value"] }, [txt(value)]),
            el("span", { className: ["langscape-ps-summary-label"] }, [txt(label)]),
          ]),
        ),
      ),
      ...(metaPills.length > 0
        ? [el("div", { className: ["langscape-ps-meta-pills"] }, metaPills)]
        : []),
    ]),
  );

  if (payload.warnings.length > 0) {
    children.push(
      el(
        "div",
        { className: ["langscape-ps-warnings"] },
        payload.warnings.map((w) => el("div", { className: ["langscape-ps-warning"] }, [txt(w)])),
      ),
    );
  }

  // Chart card hydrated by langscape-views.inline.ts
  children.push(
    el("section", {
      className: ["langscape-ps-chart-card"],
      dataLangscapePsChart: "true",
    }),
  );

  // Static accessible stats table (shown by default without JS, toggled by JS)
  if (report.phonemes.length > 0) {
    const headerRow = el("tr", {}, [
      el("th", {}, [txt("Phoneme")]),
      ...(report.legend.length > 0 ? [el("th", {}, [txt("Group")])] : []),
      el("th", {}, [txt("Count")]),
      el("th", {}, [txt("Share")]),
      el("th", {}, [txt("Words")]),
      el("th", {}, [txt("Initial")]),
      el("th", {}, [txt("Medial")]),
      el("th", {}, [txt("Final")]),
    ]);

    const bodyRows = report.phonemes.map((row) =>
      el("tr", {}, [
        el("td", { className: ["langscape-ps-cell-phoneme"] }, [txt(row.phoneme)]),
        ...(report.legend.length > 0
          ? [el("td", {}, [txt(row.groupLabel ?? "")])]
          : []),
        el("td", {}, [txt(String(row.count))]),
        el("td", {}, [txt(formatPct(row.share))]),
        el("td", {}, [txt(`${row.wordCount} (${formatPct(row.wordShare)})`)]),
        el("td", {}, [txt(String(row.initial))]),
        el("td", {}, [txt(String(row.medial))]),
        el("td", {}, [txt(String(row.final))]),
      ]),
    );

    children.push(
      el(
        "div",
        { className: ["langscape-ps-table-wrap"], dataLangscapePsTable: "true" },
        [
          el("table", { className: ["langscape-ps-table"] }, [
            el("thead", {}, [headerRow]),
            el("tbody", {}, bodyRows),
          ]),
        ],
      ),
    );
  } else {
    children.push(
      el("p", { className: ["langscape-ps-empty"] }, [
        txt("No matching phonemes found in the published inputs."),
      ]),
    );
  }

  // JSON dataset stored safely as plain text in a hidden <code> element (never executed)
  children.push(
    el("code", { className: ["langscape-ps-data"], hidden: true }, [
      txt(JSON.stringify(payload)),
    ]),
  );

  return el(
    "div",
    {
      className: [
        "langscape-ps-root",
        ...(opts.embedded ? ["is-embedded"] : []),
      ],
      dataLangscapePsRoot: "true",
    },
    children,
  );
}
