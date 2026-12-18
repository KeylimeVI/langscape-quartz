/**
 * Client-side SVG diagonal connector layout for Langscape syntax trees.
 *
 * Mirrors `drawEdges()` and `centerWideTree()` from Langscape's `src/trees/render.ts`,
 * adapted for Quartz v5's SPA router (`nav` / `render` events and `window.addCleanup`),
 * custom web font loading (`document.fonts`), and responsive resizing (`ResizeObserver`).
 */
(() => {
  const SVG_NS = "http://www.w3.org/2000/svg";

  function drawTreeEdges(tree: HTMLElement): void {
    const svg = tree.querySelector<SVGSVGElement>(":scope > .langscape-tree-edges");
    if (!svg) return;

    const width = Math.max(tree.scrollWidth, tree.clientWidth);
    const height = Math.max(tree.scrollHeight, tree.clientHeight);
    if (!width || !height) return;

    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.style.width = `${width}px`;
    svg.style.height = `${height}px`;
    svg.replaceChildren();

    const treeRect = tree.getBoundingClientRect();
    if (!treeRect.width || !treeRect.height) return;

    const nodes = tree.querySelectorAll<HTMLElement>(".langscape-tree-node");
    for (const parent of nodes) {
      const parentLabel = parent.querySelector<HTMLElement>(
        ":scope > .langscape-tree-label-row > .langscape-tree-label",
      );
      const children = parent.querySelector<HTMLElement>(":scope > .langscape-tree-children");
      if (!parentLabel || !children) continue;

      const parentRect = parentLabel.getBoundingClientRect();
      if (!parentRect.width || !parentRect.height) continue;

      const childNodes = children.querySelectorAll<HTMLElement>(":scope > .langscape-tree-node");
      for (const child of childNodes) {
        const childLabel = child.querySelector<HTMLElement>(
          ":scope > .langscape-tree-label-row > .langscape-tree-label",
        );
        if (!childLabel) continue;

        const childRect = childLabel.getBoundingClientRect();
        if (!childRect.width || !childRect.height) continue;

        const line = document.createElementNS(SVG_NS, "line");
        line.setAttribute("x1", String(parentRect.left - treeRect.left + parentRect.width / 2));
        line.setAttribute("y1", String(parentRect.bottom - treeRect.top));
        line.setAttribute("x2", String(childRect.left - treeRect.left + childRect.width / 2));
        line.setAttribute("y2", String(childRect.top - treeRect.top));
        line.setAttribute("stroke-width", "1");
        line.setAttribute("stroke", "currentColor");
        svg.appendChild(line);
      }
    }
  }

  function centerWideTree(block: HTMLElement, tree: HTMLElement): void {
    if (tree.classList.contains("is-align-left")) return;
    const overflow = block.scrollWidth - block.clientWidth;
    if (overflow > 0) {
      block.scrollLeft = Math.round(overflow / 2);
    }
  }

  function layoutAllTrees(): void {
    const blocks = document.querySelectorAll<HTMLElement>(".langscape-tree-block");
    for (const block of blocks) {
      const tree = block.querySelector<HTMLElement>(".langscape-tree");
      if (!tree) continue;
      drawTreeEdges(tree);
      centerWideTree(block, tree);
    }
  }

  let resizeObserver: ResizeObserver | null = null;

  function setupPageTrees(): void {
    resizeObserver?.disconnect();
    resizeObserver = null;

    const trees = document.querySelectorAll<HTMLElement>(".langscape-tree");
    if (trees.length === 0) return;

    const scheduleLayout = (): void => {
      if (typeof window.requestAnimationFrame === "function") {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(layoutAllTrees);
        });
      } else {
        window.setTimeout(layoutAllTrees, 0);
      }
    };

    scheduleLayout();

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver((entries) => {
        for (const entry of entries) {
          const target = entry.target as HTMLElement;
          if (!target.isConnected) continue;
          drawTreeEdges(target);
        }
      });
      for (const tree of trees) {
        resizeObserver.observe(tree);
      }
    }

    const onResize = (): void => layoutAllTrees();
    window.addEventListener("resize", onResize);

    const fontSet = document.fonts;
    const onFontsDone = (): void => scheduleLayout();
    if (fontSet) {
      void fontSet.ready.then(onFontsDone);
      if (typeof fontSet.addEventListener === "function") {
        fontSet.addEventListener("loadingdone", onFontsDone);
      }
    }

    const cleanup = (): void => {
      resizeObserver?.disconnect();
      resizeObserver = null;
      window.removeEventListener("resize", onResize);
      if (fontSet && typeof fontSet.removeEventListener === "function") {
        fontSet.removeEventListener("loadingdone", onFontsDone);
      }
    };

    const win = window as Window & { addCleanup?: (fn: () => void) => void };
    if (typeof win.addCleanup === "function") {
      win.addCleanup(cleanup);
    }
  }

  document.addEventListener("nav", setupPageTrees);
  document.addEventListener("render", setupPageTrees);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", setupPageTrees, { once: true });
  } else {
    setupPageTrees();
  }
})();

// TypeScript module marker (stripped by the `.inline.ts` loader when bundling for the browser).
export default "" as string;
