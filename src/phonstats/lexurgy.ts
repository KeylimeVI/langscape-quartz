export interface LexurgyFeatureDef {
  name: string;
  kind: "binary" | "multivalued";
  values: string[];
  /** Default value marked with `*` in Lexurgy, if any. */
  defaultValue?: string;
  isSyllable: boolean;
}

export interface LexurgyDiacritic {
  symbol: string;
  position: "after" | "before";
  isSyllable: boolean;
  /** Feature assignments applied when this diacritic attaches to a symbol. */
  features: Record<string, string>;
}

export interface LexurgyPhonology {
  /** Base phoneme symbols declared via `Symbol` (and literal `Class` members). */
  symbols: string[];
  /** Declared `Diacritic` entries (segmental and syllable-level). */
  diacritics: LexurgyDiacritic[];
  /** Declared non-syllable `Feature` definitions (binary and multivalued). */
  features: LexurgyFeatureDef[];
  /** Resolved per-symbol feature assignments: symbol -> { featureName: value }. */
  symbolFeatures: Map<string, Record<string, string>>;
  /** Resolved `Class` definitions mapping class name -> member symbols. */
  classes: Map<string, string[]>;
  /** Feature names set by at least one segmental `Diacritic` (e.g. aspirated, long, nasal). */
  diacriticFeatures: Set<string>;
}

/** Strip unescaped `#` comments from a single Lexurgy line. */
function stripComment(line: string): string {
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "\\" && i + 1 < line.length) {
      i++;
      continue;
    }
    if (line[i] === "#") return line.slice(0, i);
  }
  return line;
}

/** Unescape Lexurgy backslash-escaped symbol literals (e.g. `k\'` -> `k'`). */
function unescapeLexurgyToken(raw: string): string {
  return raw
    .trim()
    .replace(/\\(.)/g, "$1")
    .normalize("NFC");
}

/** Split a string on commas outside `[...]` / `(...)` / `{...}` brackets, respecting `\` escapes. */
function splitTopLevelCommas(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length) {
      i++;
      continue;
    }
    if (ch === "[" || ch === "(" || ch === "{") depth++;
    else if ((ch === "]" || ch === ")" || ch === "}") && depth > 0) depth--;
    else if (ch === "," && depth === 0) {
      parts.push(text.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

function parseFeatureTokens(matrixContent: string): string[] {
  return matrixContent
    .trim()
    .split(/[\s,]+/)
    .map((tok) => tok.trim())
    .filter(Boolean);
}

/**
 * Extract phoneme symbols, diacritics, features (binary & multivalued),
 * per-symbol feature assignments, and classes from a Lexurgy `.lsc` file.
 */
export function extractLexurgyPhonology(source: string): LexurgyPhonology {
  const rawLines = source.split(/\r?\n/);
  const symbols: string[] = [];
  const seenSymbols = new Set<string>();
  const diacritics: LexurgyDiacritic[] = [];
  const seenDiacritics = new Set<string>();
  const rawClasses = new Map<string, string[]>();
  const features: LexurgyFeatureDef[] = [];
  const featureByLowerName = new Map<string, LexurgyFeatureDef>();
  const valueToFeature = new Map<string, { featureName: string; value: string }>();
  const syllableFeatureTokens = new Set<string>();
  const symbolFeatures = new Map<string, Record<string, string>>();
  const diacriticFeatures = new Set<string>();

  const registerFeature = (def: LexurgyFeatureDef) => {
    const lower = def.name.toLowerCase();
    if (featureByLowerName.has(lower)) return;
    featureByLowerName.set(lower, def);
    if (!def.isSyllable) {
      features.push(def);
    }
    for (const v of def.values) {
      const vl = v.toLowerCase();
      if (def.isSyllable) {
        syllableFeatureTokens.add(vl);
      } else {
        valueToFeature.set(vl, { featureName: def.name, value: v });
      }
    }
    if (def.isSyllable) {
      syllableFeatureTokens.add(lower);
    }
  };

  const resolveFeatureTokens = (tokens: readonly string[]): Record<string, string> => {
    const resolved: Record<string, string> = {};
    for (const rawTok of tokens) {
      const tok = rawTok.trim();
      if (!tok || tok === "!" || tok === "*") continue;
      const lower = tok.toLowerCase();

      // Exact value match (e.g. `labial`, `+voice`, `-voice`, `vowel`).
      const mapped = valueToFeature.get(lower);
      if (mapped) {
        resolved[mapped.featureName] = mapped.value;
        continue;
      }

      if (tok.startsWith("+") || tok.startsWith("-")) {
        const sign = tok[0];
        const base = tok.slice(1).trim();
        if (!base) continue;
        if (syllableFeatureTokens.has(lower) || syllableFeatureTokens.has(base.toLowerCase())) {
          continue;
        }
        const existing = featureByLowerName.get(base.toLowerCase());
        const featName = existing ? existing.name : base;
        if (!existing) {
          registerFeature({
            name: featName,
            kind: "binary",
            values: [`+${featName}`, `-${featName}`],
            isSyllable: false,
          });
        }
        resolved[featName] = `${sign}${featName}`;
        continue;
      }

      if (syllableFeatureTokens.has(lower)) continue;

      // Bare undeclared feature token (treat as privative/binary feature).
      const existing = featureByLowerName.get(lower);
      const featName = existing ? existing.name : tok;
      if (!existing) {
        registerFeature({
          name: featName,
          kind: "binary",
          values: [`+${featName}`, `-${featName}`],
          isSyllable: false,
        });
      }
      resolved[featName] = `+${featName}`;
    }
    return resolved;
  };

  const defaultMultivaluedFeatures = (): Record<string, string> => {
    const defaults: Record<string, string> = {};
    for (const def of features) {
      if (def.defaultValue) {
        defaults[def.name] = def.defaultValue;
      }
    }
    return defaults;
  };

  const addSymbol = (sym: string, featTokens?: readonly string[]) => {
    const clean = unescapeLexurgyToken(sym);
    if (!clean) return;
    if (!seenSymbols.has(clean)) {
      seenSymbols.add(clean);
      symbols.push(clean);
    }
    if (featTokens && featTokens.length > 0) {
      const merged: Record<string, string> = {
        ...defaultMultivaluedFeatures(),
        ...(symbolFeatures.get(clean) ?? {}),
        ...resolveFeatureTokens(featTokens),
      };
      symbolFeatures.set(clean, merged);
    } else if (!symbolFeatures.has(clean)) {
      const defaults = defaultMultivaluedFeatures();
      if (Object.keys(defaults).length > 0) {
        symbolFeatures.set(clean, defaults);
      }
    }
  };

  let i = 0;
  while (i < rawLines.length) {
    const rawLine = rawLines[i]!;
    i++;
    const uncommented = stripComment(rawLine);
    const stripped = uncommented.trim();
    if (!stripped) continue;
    // Lexurgy declarations are top-level statements and never contain rule arrows (`=>`).
    if (/^[ \t]/.test(uncommented) || /=>/.test(stripped)) continue;

    // Feature [(syllable)] ...
    const featureMatch = /^Feature\s*(?:\(\s*([^)]+)\s*\))?\s+(.+)$/i.exec(stripped);
    if (featureMatch) {
      const mod = (featureMatch[1] ?? "").trim().toLowerCase();
      const isSyllable = mod === "syllable";
      for (const part of splitTopLevelCommas(featureMatch[2]!)) {
        const clean = part.trim();
        if (!clean) continue;
        const multi = /^([A-Za-z0-9_-]+)\s*\(([^)]+)\)/.exec(clean);
        if (multi) {
          const name = multi[1]!.trim();
          const values: string[] = [];
          let defaultValue: string | undefined;
          for (const rawVal of multi[2]!.split(/[\s,]+/)) {
            const trimmed = rawVal.trim();
            if (!trimmed) continue;
            const isDef = trimmed.startsWith("*");
            const val = isDef ? trimmed.slice(1).trim() : trimmed;
            if (!val) continue;
            if (isDef && val.toLowerCase() !== "null") {
              defaultValue = val;
            }
            if (val.toLowerCase() !== "null" && !values.includes(val)) {
              values.push(val);
            }
          }
          if (name && values.length > 0) {
            registerFeature({
              name,
              kind: "multivalued",
              values,
              defaultValue,
              isSyllable,
            });
          }
        } else {
          // Binary feature: `+voice`, `-voice`, `*+voice`, `*-voice`, or `voice`.
          const isDef = clean.startsWith("*");
          const withoutStar = isDef ? clean.slice(1).trim() : clean;
          const sign = withoutStar.startsWith("+") || withoutStar.startsWith("-") ? withoutStar[0] : "";
          const base = withoutStar.replace(/^[+-]/, "").trim();
          if (!base) continue;
          const defaultValue = isDef && sign ? `${sign}${base}` : undefined;
          registerFeature({
            name: base,
            kind: "binary",
            values: [`+${base}`, `-${base}`],
            defaultValue,
            isSyllable,
          });
        }
      }
      continue;
    }

    // Symbol a [+vowel +low], e [+vowel +mid]  OR  Symbol ts, tʃ, dz, dʒ
    const symbolMatch = /^Symbol\s+(.+)$/i.exec(stripped);
    if (symbolMatch) {
      for (const item of splitTopLevelCommas(symbolMatch[1]!)) {
        const trimmed = item.trim();
        if (!trimmed) continue;
        const bracketIdx = trimmed.indexOf("[");
        if (bracketIdx > 0) {
          const sym = trimmed.slice(0, bracketIdx).trim();
          const closeIdx = trimmed.indexOf("]", bracketIdx);
          const feats =
            closeIdx > bracketIdx
              ? parseFeatureTokens(trimmed.slice(bracketIdx + 1, closeIdx))
              : [];
          addSymbol(sym, feats);
        } else if (bracketIdx < 0) {
          addSymbol(trimmed);
        }
      }
      continue;
    }

    // Diacritic ʰ (first) [+aspirated]  /  Diacritic ˈ (before) [+stress]
    const diacriticMatch = /^Diacritic\s+(.+)$/i.exec(stripped);
    if (diacriticMatch) {
      const rest = diacriticMatch[1]!.trim();
      const bracketIdx = rest.indexOf("[");
      const head = (bracketIdx >= 0 ? rest.slice(0, bracketIdx) : rest).trim();
      const closeIdx = bracketIdx >= 0 ? rest.indexOf("]", bracketIdx) : -1;
      const featTokens =
        bracketIdx >= 0 && closeIdx > bracketIdx
          ? parseFeatureTokens(rest.slice(bracketIdx + 1, closeIdx))
          : [];

      const modifiers: string[] = [];
      const headWithoutMods = head
        .replace(/\(([^)]+)\)/g, (_m, mod: string) => {
          modifiers.push(mod.trim().toLowerCase());
          return "";
        })
        .trim();
      const sym = unescapeLexurgyToken(headWithoutMods);
      if (sym && !seenDiacritics.has(sym)) {
        seenDiacritics.add(sym);
        const position: "after" | "before" = modifiers.includes("before") ? "before" : "after";
        const isSyllable =
          featTokens.length > 0 &&
          featTokens.every((f) => {
            const lower = f.toLowerCase();
            return (
              syllableFeatureTokens.has(lower) ||
              syllableFeatureTokens.has(lower.replace(/^[+-]/, ""))
            );
          });
        const resolved = isSyllable ? {} : resolveFeatureTokens(featTokens);
        if (!isSyllable) {
          for (const key of Object.keys(resolved)) {
            diacriticFeatures.add(key);
          }
        }
        diacritics.push({ symbol: sym, position, isSyllable, features: resolved });
      }
      continue;
    }

    // Class name { a, e, i, o, u }  (may span multiple lines)
    const classStart = /^Class\s+([A-Za-z0-9_-]+)\s*\{(.*)$/i.exec(stripped);
    if (classStart) {
      const className = classStart[1]!;
      let body = classStart[2]!;
      while (!body.includes("}") && i < rawLines.length) {
        body += " " + stripComment(rawLines[i]!).trim();
        i++;
      }
      const closeBrace = body.indexOf("}");
      const inner = closeBrace >= 0 ? body.slice(0, closeBrace) : body;
      const members = splitTopLevelCommas(inner)
        .map((m) => m.trim())
        .filter(Boolean);
      rawClasses.set(className, members);
      continue;
    }
  }

  // Resolve classes (expanding @ClassRef recursively without cycles) and add literal class members
  // so Class-only .lsc files also supply a full phoneme inventory.
  const classes = new Map<string, string[]>();
  const resolveClass = (name: string, stack = new Set<string>()): string[] => {
    const cached = classes.get(name);
    if (cached) return cached;
    if (stack.has(name)) return [];
    const members = rawClasses.get(name);
    if (!members) return [];
    stack.add(name);
    const resolved: string[] = [];
    const seen = new Set<string>();
    for (const member of members) {
      if (member.startsWith("@")) {
        for (const sub of resolveClass(member.slice(1), stack)) {
          if (!seen.has(sub)) {
            seen.add(sub);
            resolved.push(sub);
          }
        }
      } else {
        const clean = unescapeLexurgyToken(member);
        if (clean && !seen.has(clean)) {
          seen.add(clean);
          resolved.push(clean);
        }
      }
    }
    stack.delete(name);
    classes.set(name, resolved);
    return resolved;
  };

  for (const name of rawClasses.keys()) {
    const members = resolveClass(name);
    for (const member of members) {
      addSymbol(member);
    }
  }

  return { symbols, diacritics, features, symbolFeatures, classes, diacriticFeatures };
}

/** Pick sensible default Lexurgy selectors (e.g. vowel/consonant split) when the user hasn't customized them yet. */
export function suggestDefaultLexurgySelectors(phon: LexurgyPhonology): string[] {
  const typeFeat = phon.features.find((f) => f.name.toLowerCase() === "type");
  if (typeFeat) return [`feature:${typeFeat.name}`];

  const classNames = [...phon.classes.keys()];
  const vowelClass = classNames.find((c) => /^(?:v|vowels?)$/i.test(c));
  const consClass = classNames.find((c) => /^(?:c|cons|consonants?)$/i.test(c));
  if (vowelClass && consClass) {
    return [`class:${consClass}`, `class:${vowelClass}`];
  }

  const vowelFeat = phon.features.find((f) => /^(?:vowel|syl|syllabic)$/i.test(f.name));
  const consFeat = phon.features.find((f) => /^(?:consonant|cons)$/i.test(f.name));
  if (vowelFeat && consFeat) {
    return [`feature:${consFeat.name}`, `feature:${vowelFeat.name}`];
  }
  if (vowelFeat) return [`feature:${vowelFeat.name}`];

  return [];
}
