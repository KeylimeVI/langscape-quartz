/**
 * Client-side hydration for Langscape Quartz views:
 * - Interactive `.phonstats` frequency bar chart, hover/focus tooltips, group & feature-tensor
 *   filtering, Phonemes/Bigrams/Word-lengths views, positional/word-coverage metrics, stats
 *   table toggle, and sideways wheel scrolling.
 * - `.lash` Visual / Code tab switcher and Copy button.
 * - `.lsc` Copy button.
 *
 * Strictly CSP-safe (`script-src 'self'; style-src 'self'`): creates DOM nodes and applies
 * dynamic geometry/colors via CSSOM (`el.style.*`), never inline HTML `style="..."` or `eval`.
 */
(() => {
  type ChartView = "phonemes" | "bigrams" | "lengths";
  type ChartMetric = "all" | "words" | "initial" | "medial" | "final";

  interface GroupLegendEntry {
    key: string;
    label: string;
    color: string;
    phonemeCount: number;
  }

  interface PhonemeRow {
    phoneme: string;
    count: number;
    share: number;
    wordCount: number;
    wordShare: number;
    initial: number;
    medial: number;
    final: number;
    groupKey?: string;
    groupLabel?: string;
    color?: string;
  }

  interface BigramRow {
    pair: string;
    count: number;
    share: number;
  }

  interface LengthBucket {
    length: number;
    words: number;
    share: number;
  }

  interface PhonemeStatsReport {
    totalWords: number;
    totalTokens: number;
    uniquePhonemes: number;
    averageWordLength: number;
    phonemes: PhonemeRow[];
    bigrams: BigramRow[];
    lengths: LengthBucket[];
    legend: GroupLegendEntry[];
  }

  interface PhonstatsPayload {
    report: PhonemeStatsReport;
  }

  interface ChartBarDatum {
    label: string;
    count: number;
    pct: number;
    color: string;
    groupLabel?: string;
    tooltipLines: string[];
  }

  const GROUP_ALL = "__all__";
  const NEUTRAL = "#7c8ea6";

  function computeYAxisScale(maxPct: number): { max: number; ticks: number[] } {
    const safeMax = Math.max(maxPct, 1);
    const steps = [1, 2, 5, 10, 20, 25];
    let step = steps[steps.length - 1]!;
    for (const candidate of steps) {
      const count = Math.ceil(safeMax / candidate);
      if (count <= 8) {
        step = candidate;
        break;
      }
    }
    const max = Math.max(step, Math.ceil(safeMax / step) * step);
    const ticks: number[] = [];
    for (let v = 0; v <= max; v += step) ticks.push(v);
    return { max, ticks };
  }

  function pctText(frac: number): string {
    return `${(frac * 100).toFixed(1)}%`;
  }

  function buildBars(
    report: PhonemeStatsReport,
    view: ChartView,
    metric: ChartMetric,
    groupFilter: string,
  ): ChartBarDatum[] {
    if (view === "bigrams") {
      return report.bigrams.slice(0, 60).map((row) => ({
        label: row.pair,
        count: row.count,
        pct: row.share * 100,
        color: NEUTRAL,
        tooltipLines: [`${row.count.toLocaleString()} (${pctText(row.share)})`],
      }));
    }

    if (view === "lengths") {
      return report.lengths.map((bucket) => ({
        label: String(bucket.length),
        count: bucket.words,
        pct: bucket.share * 100,
        color: NEUTRAL,
        tooltipLines: [
          `${bucket.length} phonemes`,
          `${bucket.words.toLocaleString()} words (${pctText(bucket.share)})`,
        ],
      }));
    }

    let rows = report.phonemes;
    if (groupFilter !== GROUP_ALL) {
      rows = rows.filter((r) => r.groupKey === groupFilter);
    }

    const totalInitial = rows.reduce((s, r) => s + r.initial, 0) || 1;
    const totalMedial = rows.reduce((s, r) => s + r.medial, 0) || 1;
    const totalFinal = rows.reduce((s, r) => s + r.final, 0) || 1;
    const totalCount = rows.reduce((s, r) => s + r.count, 0) || 1;

    const mapped = rows.map((row) => {
      let count = row.count;
      let share = groupFilter === GROUP_ALL ? row.share : row.count / totalCount;
      if (metric === "words") {
        count = row.wordCount;
        share = row.wordShare;
      } else if (metric === "initial") {
        count = row.initial;
        share = row.initial / totalInitial;
      } else if (metric === "medial") {
        count = row.medial;
        share = row.medial / totalMedial;
      } else if (metric === "final") {
        count = row.final;
        share = row.final / totalFinal;
      }

      const rawColor = row.color && !row.color.startsWith("var(") ? row.color : NEUTRAL;
      return {
        label: row.phoneme,
        count,
        pct: share * 100,
        color: rawColor,
        groupLabel: row.groupLabel,
        tooltipLines: [
          `${row.count.toLocaleString()} (${pctText(row.share)})`,
          `Words: ${row.wordCount.toLocaleString()} (${Math.round(row.wordShare * 100)}%)`,
          `Initial ${row.initial} · Medial ${row.medial} · Final ${row.final}`,
        ],
      };
    });

    if (metric !== "all") {
      mapped.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    }
    return mapped.filter((b) => b.count > 0 || metric === "all");
  }

  function hydratePhonstats(root: HTMLElement): void {
    if (root.dataset.langscapeInit === "1") return;
    const dataEl = root.querySelector<HTMLElement>(".langscape-ps-data");
    const chartCard = root.querySelector<HTMLElement>("[data-langscape-ps-chart]");
    if (!dataEl || !chartCard) return;

    let payload: PhonstatsPayload;
    try {
      payload = JSON.parse(dataEl.textContent ?? "") as PhonstatsPayload;
    } catch {
      return;
    }
    const report = payload.report;
    if (!report) return;

    root.dataset.langscapeInit = "1";

    const tableWrap = root.querySelector<HTMLElement>("[data-langscape-ps-table]");
    let showTable = false;
    if (tableWrap) tableWrap.hidden = true;

    let view: ChartView = "phonemes";
    let metric: ChartMetric = "all";
    let groupFilter = GROUP_ALL;

    const renderChart = () => {
      chartCard.replaceChildren();

      // Top controls row
      const bar = document.createElement("div");
      bar.className = "langscape-ps-chart-bar";

      if (view === "phonemes" && report.legend.length > 0) {
        const filterSel = document.createElement("select");
        filterSel.className = "langscape-ps-select";
        filterSel.setAttribute("aria-label", "Filter phoneme group");
        const allOpt = document.createElement("option");
        allOpt.value = GROUP_ALL;
        allOpt.textContent = "All phonemes";
        filterSel.appendChild(allOpt);
        for (const entry of report.legend) {
          const opt = document.createElement("option");
          opt.value = entry.key;
          opt.textContent = entry.label;
          filterSel.appendChild(opt);
        }
        filterSel.value = groupFilter;
        filterSel.addEventListener("change", () => {
          groupFilter = filterSel.value;
          renderChart();
        });
        bar.appendChild(filterSel);

        const legendEl = document.createElement("div");
        legendEl.className = "langscape-ps-legend";
        for (const entry of report.legend) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = `langscape-ps-legend-item${groupFilter === entry.key ? " is-selected" : ""}`;
          btn.dataset.psLegend = entry.key;
          const dot = document.createElement("span");
          dot.className = "langscape-ps-legend-dot";
          dot.style.background = entry.color;
          btn.appendChild(dot);
          const lbl = document.createElement("span");
          lbl.textContent = entry.label;
          btn.appendChild(lbl);
          btn.addEventListener("click", () => {
            groupFilter = groupFilter === entry.key ? GROUP_ALL : entry.key;
            renderChart();
          });
          legendEl.appendChild(btn);
        }
        bar.appendChild(legendEl);
      }

      const controlsRight = document.createElement("div");
      controlsRight.className = "langscape-ps-controls-right";

      const viewSel = document.createElement("select");
      viewSel.className = "langscape-ps-select";
      viewSel.setAttribute("aria-label", "Chart view");
      for (const [val, label] of [
        ["phonemes", "Phonemes"],
        ["bigrams", "Bigrams"],
        ["lengths", "Word lengths"],
      ] as const) {
        const opt = document.createElement("option");
        opt.value = val;
        opt.textContent = label;
        viewSel.appendChild(opt);
      }
      viewSel.value = view;
      viewSel.addEventListener("change", () => {
        view = viewSel.value as ChartView;
        renderChart();
      });
      controlsRight.appendChild(viewSel);

      if (view === "phonemes") {
        const metricSel = document.createElement("select");
        metricSel.className = "langscape-ps-select";
        metricSel.setAttribute("aria-label", "Chart metric");
        for (const [val, label] of [
          ["all", "All tokens"],
          ["words", "Word coverage"],
          ["initial", "Initial"],
          ["medial", "Medial"],
          ["final", "Final"],
        ] as const) {
          const opt = document.createElement("option");
          opt.value = val;
          opt.textContent = label;
          metricSel.appendChild(opt);
        }
        metricSel.value = metric;
        metricSel.addEventListener("change", () => {
          metric = metricSel.value as ChartMetric;
          renderChart();
        });
        controlsRight.appendChild(metricSel);
      }

      if (tableWrap) {
        const tblBtn = document.createElement("button");
        tblBtn.type = "button";
        tblBtn.className = `langscape-ps-toggle-btn${showTable ? " is-active" : ""}`;
        tblBtn.textContent = showTable ? "Hide table" : "Table";
        tblBtn.addEventListener("click", () => {
          showTable = !showTable;
          tableWrap.hidden = !showTable;
          tblBtn.classList.toggle("is-active", showTable);
          tblBtn.textContent = showTable ? "Hide table" : "Table";
        });
        controlsRight.appendChild(tblBtn);
      }

      bar.appendChild(controlsRight);
      chartCard.appendChild(bar);

      const bars = buildBars(report, view, metric, groupFilter);
      if (bars.length === 0) {
        const empty = document.createElement("div");
        empty.className = "langscape-ps-empty";
        empty.textContent = "No matching entries.";
        chartCard.appendChild(empty);
        return;
      }

      const maxPct = Math.max(...bars.map((b) => b.pct), 1);
      const { max: yMax, ticks } = computeYAxisScale(maxPct);

      const chartWrap = document.createElement("div");
      chartWrap.className = "langscape-ps-chart";

      const yAxis = document.createElement("div");
      yAxis.className = "langscape-ps-yaxis";
      for (const tick of ticks) {
        const lbl = document.createElement("span");
        lbl.className = "langscape-ps-ytick";
        lbl.textContent = `${tick}%`;
        lbl.style.bottom = `${(tick / yMax) * 100}%`;
        yAxis.appendChild(lbl);
      }
      chartWrap.appendChild(yAxis);

      const plotScroll = document.createElement("div");
      plotScroll.className = "langscape-ps-plot-scroll";
      plotScroll.addEventListener(
        "wheel",
        (ev) => {
          const maxScroll = plotScroll.scrollWidth - plotScroll.clientWidth;
          if (maxScroll <= 1 || Math.abs(ev.deltaY) <= Math.abs(ev.deltaX)) return;
          const next = plotScroll.scrollLeft + ev.deltaY;
          if (
            (ev.deltaY < 0 && plotScroll.scrollLeft > 0) ||
            (ev.deltaY > 0 && plotScroll.scrollLeft < maxScroll)
          ) {
            plotScroll.scrollLeft = Math.max(0, Math.min(maxScroll, next));
            ev.preventDefault();
          }
        },
        { passive: false },
      );

      const plot = document.createElement("div");
      plot.className = "langscape-ps-plot";

      const grid = document.createElement("div");
      grid.className = "langscape-ps-grid";
      grid.setAttribute("aria-hidden", "true");
      for (const tick of ticks) {
        if (tick === 0) continue;
        const line = document.createElement("div");
        line.className = "langscape-ps-gridline";
        line.style.bottom = `${(tick / yMax) * 100}%`;
        grid.appendChild(line);
      }
      plot.appendChild(grid);

      const barsRow = document.createElement("div");
      barsRow.className = "langscape-ps-bars";

      const tooltip = document.createElement("div");
      tooltip.className = "langscape-ps-tooltip is-hidden";

      const showTooltip = (colEl: HTMLElement, datum: ChartBarDatum) => {
        tooltip.replaceChildren();
        tooltip.classList.remove("is-hidden");

        const head = document.createElement("div");
        head.className = "langscape-ps-tooltip-head";
        const tok = document.createElement("span");
        tok.className = "langscape-ps-phoneme-token";
        tok.textContent = datum.label;
        head.appendChild(tok);
        if (datum.groupLabel) {
          const tag = document.createElement("span");
          tag.className = "langscape-ps-tooltip-group";
          tag.textContent = datum.groupLabel;
          tag.style.borderColor = datum.color;
          head.appendChild(tag);
        }
        tooltip.appendChild(head);

        for (const line of datum.tooltipLines) {
          const div = document.createElement("div");
          div.className = "langscape-ps-tooltip-line";
          div.textContent = line;
          tooltip.appendChild(div);
        }

        const cardRect = chartCard.getBoundingClientRect();
        const colRect = colEl.getBoundingClientRect();
        const barRect = colEl.querySelector(".langscape-ps-bar-rect")?.getBoundingClientRect() ?? colRect;
        const tipRect = tooltip.getBoundingClientRect();
        const centerX = colRect.left - cardRect.left + colRect.width / 2;
        const clampedX = Math.max(
          8,
          Math.min(centerX - tipRect.width / 2, Math.max(8, cardRect.width - tipRect.width - 8)),
        );
        const topY = Math.max(4, barRect.top - cardRect.top - tipRect.height - 8);
        tooltip.style.left = `${Math.round(clampedX)}px`;
        tooltip.style.top = `${Math.round(topY)}px`;
      };

      const hideTooltip = () => tooltip.classList.add("is-hidden");

      for (const datum of bars) {
        const col = document.createElement("button");
        col.type = "button";
        col.className = "langscape-ps-bar-col";
        col.setAttribute("aria-label", `${datum.label}: ${datum.tooltipLines.join(", ")}`);

        const track = document.createElement("span");
        track.className = "langscape-ps-bar-track";
        const rect = document.createElement("span");
        rect.className = "langscape-ps-bar-rect";
        rect.style.height = `${Math.max(1.5, Math.min(100, (datum.pct / yMax) * 100))}%`;
        rect.style.background = datum.color;
        track.appendChild(rect);
        col.appendChild(track);

        const xLbl = document.createElement("span");
        xLbl.className = "langscape-ps-xlabel";
        xLbl.textContent = datum.label;
        col.appendChild(xLbl);

        col.addEventListener("mouseenter", () => showTooltip(col, datum));
        col.addEventListener("focus", () => showTooltip(col, datum));
        col.addEventListener("mouseleave", hideTooltip);
        col.addEventListener("blur", hideTooltip);
        barsRow.appendChild(col);
      }

      plot.appendChild(barsRow);
      plotScroll.appendChild(plot);
      chartWrap.appendChild(plotScroll);
      chartCard.appendChild(chartWrap);
      chartCard.appendChild(tooltip);
    };

    renderChart();
  }

  function hydrateLash(root: HTMLElement): void {
    if (root.dataset.langscapeInit === "1") return;
    root.dataset.langscapeInit = "1";

    const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-langscape-lash-tab]"));
    const panels = Array.from(root.querySelectorAll<HTMLElement>("[data-langscape-lash-panel]"));
    for (const tab of tabs) {
      tab.addEventListener("click", () => {
        const target = tab.dataset.langscapeLashTab;
        for (const t of tabs) {
          const active = t.dataset.langscapeLashTab === target;
          t.classList.toggle("is-active", active);
          t.setAttribute("aria-selected", active ? "true" : "false");
        }
        for (const p of panels) {
          const active = p.dataset.langscapeLashPanel === target;
          p.classList.toggle("is-active", active);
          p.hidden = !active;
        }
      });
    }

    wireCopy(root);
  }

  function wireCopy(root: HTMLElement): void {
    const btn = root.querySelector<HTMLButtonElement>("[data-langscape-copy]");
    const src = root.querySelector<HTMLElement>(".langscape-copy-source");
    if (!btn || !src) return;
    btn.addEventListener("click", async () => {
      const text = src.textContent ?? "";
      try {
        await navigator.clipboard.writeText(text);
        const orig = btn.textContent ?? "Copy";
        btn.textContent = "Copied";
        window.setTimeout(() => {
          btn.textContent = orig;
        }, 1400);
      } catch {
        // Ignore clipboard denial in restricted contexts.
      }
    });
  }

  function hydrateAll(): void {
    document.querySelectorAll<HTMLElement>("[data-langscape-ps-root]").forEach(hydratePhonstats);
    document.querySelectorAll<HTMLElement>("[data-langscape-lash-root]").forEach(hydrateLash);
    document.querySelectorAll<HTMLElement>("[data-langscape-lsc-root]").forEach((root) => {
      if (root.dataset.langscapeInit === "1") return;
      root.dataset.langscapeInit = "1";
      wireCopy(root);
    });
  }

  document.addEventListener("nav", hydrateAll);
  document.addEventListener("render", hydrateAll);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", hydrateAll, { once: true });
  } else {
    hydrateAll();
  }
})();

export default "" as string;
