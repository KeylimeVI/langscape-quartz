import { defineConfig } from "vitest/config";
import * as sass from "sass";
import esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";

export default defineConfig({
  plugins: [
    {
      name: "langscape-quartz-vitest-assets",
      enforce: "pre",
      resolveId(source, importer) {
        if (source.endsWith(".scss") && !source.startsWith("\0") && importer) {
          const resolved = path.resolve(path.dirname(importer), source);
          return `\0langscape-scss:${resolved}.mjs`;
        }
        return null;
      },
      async load(id) {
        if (id.startsWith("\0langscape-scss:") && id.endsWith(".mjs")) {
          const filePath = id.slice("\0langscape-scss:".length, -".mjs".length);
          const result = sass.compile(filePath);
          return `export default ${JSON.stringify(result.css)};`;
        }
        const cleanId = id.split("?", 1)[0] ?? id;
        if (cleanId.endsWith(".scss")) {
          const result = sass.compile(cleanId);
          return `export default ${JSON.stringify(result.css)};`;
        }
        if (cleanId.endsWith(".inline.ts")) {
          let text = await fs.promises.readFile(cleanId, "utf8");
          text = text.replace(/^export\s+default\s+""\s*(?:as\s+string)?\s*;?\s*$/gm, "");
          text = text.replace(/^export default /gm, "").replace(/^export /gm, "");
          const result = await esbuild.build({
            stdin: {
              contents: text,
              loader: "ts",
              resolveDir: path.dirname(cleanId),
              sourcefile: cleanId,
            },
            write: false,
            bundle: true,
            minify: false,
            platform: "browser",
            format: "iife",
            target: "es2020",
          });
          const js = result.outputFiles?.[0]?.text ?? "";
          return `export default ${JSON.stringify(js)};`;
        }
        return null;
      },
    },
  ],
  test: {
    globals: true,
    include: ["tests/**/*.test.ts"],
  },
});
