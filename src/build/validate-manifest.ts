import fs from "node:fs";
import path from "node:path";

export function validateManifest(): void {
  const pkgPath = path.resolve("package.json");
  if (!fs.existsSync(pkgPath)) {
    throw new Error("package.json not found");
  }

  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf-8")) as {
    quartz?: Record<string, unknown>;
  };
  const quartz = pkg.quartz;

  if (!quartz) {
    throw new Error("Missing 'quartz' manifest in package.json");
  }

  const missing: string[] = [];
  if (!quartz.name) missing.push("quartz.name");
  if (!quartz.displayName) missing.push("quartz.displayName");
  if (!quartz.category) missing.push("quartz.category");
  if (!quartz.version) missing.push("quartz.version");

  if (missing.length > 0) {
    throw new Error(`Invalid Quartz manifest in package.json; missing: ${missing.join(", ")}`);
  }
}
