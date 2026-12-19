import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { pathToFileURL } from "node:url";

describe("Quartz v5 manifest & compiled dist/ bundle", () => {
  it("declares a valid Quartz v5 transformer manifest in package.json", () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve("package.json"), "utf8")) as {
      name: string;
      version: string;
      main: string;
      types: string;
      exports: Record<string, unknown>;
      quartz: {
        name: string;
        displayName: string;
        category: string | string[];
        quartzVersion: string;
        defaultOrder: number;
        defaultEnabled: boolean;
        defaultOptions: Record<string, unknown>;
        configSchema: { properties: Record<string, unknown> };
      };
    };

    expect(pkg.name).toBe("@langscape/quartz");
    expect(pkg.quartz.name).toBe("langscape");
    expect(pkg.quartz.category).toEqual(["transformer", "pageType"]);
    expect(pkg.quartz.quartzVersion).toBe(">=5.1.0");
    expect(pkg.quartz.defaultOrder).toBe(25);
    expect(pkg.quartz.defaultEnabled).toBe(true);

    // Every default option must be declared in configSchema so `quartz plugin doctor` passes cleanly.
    for (const key of Object.keys(pkg.quartz.defaultOptions)) {
      expect(pkg.quartz.configSchema.properties).toHaveProperty(key);
    }
  });

  it("imports cleanly from the pre-built dist/index.js bundle", async () => {
    const distPath = path.resolve("dist/index.js");
    expect(fs.existsSync(distPath)).toBe(true);

    const mod = (await import(pathToFileURL(distPath).href)) as {
      default?: (opts?: Record<string, unknown>) => {
        name: string;
        markdownPlugins?: unknown;
        htmlPlugins?: unknown;
        externalResources?: unknown;
        match?: unknown;
        generate?: unknown;
        body?: unknown;
        layout?: unknown;
      };
      Langscape?: unknown;
    };

    expect(typeof mod.default).toBe("function");
    expect(mod.default).toBe(mod.Langscape);

    const instance = mod.default!();
    expect(instance.name).toBe("Langscape");
    expect(typeof instance.markdownPlugins).toBe("function");
    expect(typeof instance.htmlPlugins).toBe("function");
    expect(typeof instance.externalResources).toBe("function");
    expect(typeof instance.match).toBe("function");
    expect(typeof instance.generate).toBe("function");
    expect(typeof instance.body).toBe("function");
    expect(instance.layout).toBe("content");
  });
});
