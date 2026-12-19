import type { LexurgyPhonology } from "./lexurgy";
import type { PhonemeGroup } from "./model";

export const PHONSTATS_PALETTE = [
  "#4f8ff7",
  "#e06c55",
  "#34b38a",
  "#d99b26",
  "#9b72f2",
  "#df6297",
  "#2fa6c4",
  "#7eb842",
  "#6675e8",
  "#e6833c",
  "#c461cf",
  "#5aa173",
] as const;

export const UNGROUPED_COLOR = "var(--langscape-ps-bar-neutral, #7c8ea6)";
export const UNGROUPED_KEY = "__other__";

export function getGroupPaletteColor(index: number): string {
  if (index >= 0 && index < PHONSTATS_PALETTE.length) {
    return PHONSTATS_PALETTE[index]!;
  }
  const hue = Math.round((Math.abs(index) * 137.508) % 360);
  return `hsl(${hue}, 62%, 54%)`;
}

export interface GroupLegendEntry {
  key: string;
  label: string;
  color: string;
  /** Number of distinct phoneme types in this group. */
  phonemeCount: number;
}

export interface PhonemeRow {
  phoneme: string;
  count: number;
  /** Fraction of all phoneme tokens (0..1). */
  share: number;
  /** Number of words containing this phoneme at least once. */
  wordCount: number;
  /** Fraction of analyzed words containing this phoneme (0..1). */
  wordShare: number;
  initial: number;
  medial: number;
  final: number;
  groupKey?: string;
  groupLabel?: string;
  color?: string;
}

export interface BigramRow {
  pair: string;
  first: string;
  second: string;
  count: number;
  share: number;
}

export interface LengthBucket {
  length: number;
  words: number;
  share: number;
}

export interface UnmatchedEntry {
  text: string;
  count: number;
}

export interface PhonemeStatsReport {
  inventoryMode: "custom" | "lexurgy" | "auto";
  totalWords: number;
  uniqueWords: number;
  totalTokens: number;
  uniquePhonemes: number;
  inventorySize: number;
  averageWordLength: number;
  phonemes: PhonemeRow[];
  bigrams: BigramRow[];
  lengths: LengthBucket[];
  legend: GroupLegendEntry[];
  unusedPhonemes: string[];
  unmatched: UnmatchedEntry[];
}

export interface AnalyzeWordsOptions {
  inventoryMode: "custom" | "lexurgy";
  /** Explicit phonemes/digraphs/trigraphs (empty in custom mode enables automatic grapheme mode). */
  phonemes: readonly string[];
  /** Custom user-defined phoneme groups (used for coloring/filtering in custom mode). */
  customGroups?: readonly PhonemeGroup[];
  /** Extracted Lexurgy phonology (supplies diacritics, features, and classes in Lexurgy mode). */
  lexurgy?: LexurgyPhonology | null;
  /** Active Lexurgy selectors affecting chart grouping/colors (`feature:<name>` or `class:<name>`). */
  lexurgySelectors?: readonly string[];
  caseSensitive?: boolean;
}

type SegmenterLike = {
  segment(input: string): Iterable<{ segment: string }>;
};

let cachedSegmenter: SegmenterLike | null | undefined;

function getGraphemeSegmenter(): SegmenterLike | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;
  const intlAny = Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: "grapheme" }
    ) => SegmenterLike;
  };
  cachedSegmenter =
    typeof intlAny?.Segmenter === "function"
      ? new intlAny.Segmenter(undefined, { granularity: "grapheme" })
      : null;
  return cachedSegmenter;
}

function splitGraphemes(text: string): string[] {
  const seg = getGraphemeSegmenter();
  if (seg) {
    return [...seg.segment(text)].map((entry) => entry.segment);
  }
  const out: string[] = [];
  for (const ch of text) {
    if (out.length > 0 && /\p{M}/u.test(ch)) {
      out[out.length - 1] += ch;
    } else {
      out.push(ch);
    }
  }
  return out;
}

function nextGraphemeLength(text: string, offset: number): number {
  const slice = text.slice(offset);
  const seg = getGraphemeSegmenter();
  if (seg) {
    for (const entry of seg.segment(slice)) {
      return entry.segment.length;
    }
  }
  const first = slice.codePointAt(0);
  let len = first !== undefined && first > 0xffff ? 2 : 1;
  while (offset + len < text.length) {
    const cp = text.codePointAt(offset + len);
    const chLen = cp !== undefined && cp > 0xffff ? 2 : 1;
    const ch = text.slice(offset + len, offset + len + chLen);
    if (!/\p{M}/u.test(ch)) break;
    len += chLen;
  }
  return len;
}

function startsWithCombiningMark(text: string, offset: number): boolean {
  if (offset >= text.length) return false;
  const cp = text.codePointAt(offset);
  if (cp === undefined) return false;
  return /\p{M}/u.test(String.fromCodePoint(cp));
}

interface TokenizeWordResult {
  tokens: Array<string | null>; // null marks an unmatched gap (breaks bigram adjacency)
  unmatched: string[];
}

export function analyzeWords(
  words: readonly string[],
  options: AnalyzeWordsOptions
): PhonemeStatsReport {
  const caseSensitive = options.caseSensitive !== false;
  const lexurgy = options.inventoryMode === "lexurgy" ? (options.lexurgy ?? null) : null;
  const diacritics = lexurgy?.diacritics ?? [];
  const hasCombiningDiacritic = diacritics.some((d) => /\p{M}/u.test(d.symbol));
  const matchForm: "NFC" | "NFD" = hasCombiningDiacritic ? "NFD" : "NFC";

  const normalize = (s: string) => {
    const nfc = s.normalize("NFC");
    return caseSensitive ? nfc : nfc.toLocaleLowerCase();
  };
  const normalizeMatch = (s: string) => {
    const norm = s.normalize(matchForm);
    return caseSensitive ? norm : norm.toLocaleLowerCase();
  };

  const useAuto = options.inventoryMode === "custom" && options.phonemes.length === 0;
  const effectiveMode: PhonemeStatsReport["inventoryMode"] = useAuto
    ? "auto"
    : options.inventoryMode;

  // Deduplicate inventory preserving first canonical spelling.
  const canonicalByKey = new Map<string, string>();
  const inventoryKeys: string[] = [];
  const matchEntries: Array<{ matchKey: string; display: string; displayKey: string }> = [];
  for (const raw of options.phonemes) {
    const nfc = raw.normalize("NFC").trim();
    if (!nfc) continue;
    const key = normalize(nfc);
    if (!canonicalByKey.has(key)) {
      canonicalByKey.set(key, nfc);
      inventoryKeys.push(key);
      matchEntries.push({
        matchKey: normalizeMatch(nfc),
        display: nfc,
        displayKey: key,
      });
    }
  }

  // Sort longest first for greedy digraph/trigraph matching.
  matchEntries.sort(
    (a, b) => b.matchKey.length - a.matchKey.length || a.matchKey.localeCompare(b.matchKey)
  );

  const beforeDiacritics: Array<{
    key: string;
    display: string;
    features: Record<string, string>;
  }> = [];
  const afterDiacritics: Array<{
    key: string;
    display: string;
    features: Record<string, string>;
  }> = [];
  const syllableDiacritics: string[] = [];
  for (const d of diacritics) {
    const display = d.symbol.normalize("NFC");
    const key = normalizeMatch(display);
    if (!key) continue;
    if (d.isSyllable) {
      syllableDiacritics.push(key);
    } else if (d.position === "before") {
      beforeDiacritics.push({ key, display, features: d.features });
    } else {
      afterDiacritics.push({ key, display, features: d.features });
    }
  }
  beforeDiacritics.sort((a, b) => b.key.length - a.key.length);
  afterDiacritics.sort((a, b) => b.key.length - a.key.length);
  syllableDiacritics.sort((a, b) => b.length - a.length);

  // Skip `.` (syllable separator) and `-` (morpheme separator) only when not part of any symbol/diacritic.
  const inventoryHasDot =
    matchEntries.some((e) => e.matchKey.includes(".")) ||
    beforeDiacritics.some((d) => d.key.includes(".")) ||
    afterDiacritics.some((d) => d.key.includes("."));
  const inventoryHasHyphen =
    matchEntries.some((e) => e.matchKey.includes("-")) ||
    beforeDiacritics.some((d) => d.key.includes("-")) ||
    afterDiacritics.some((d) => d.key.includes("-"));

  // Normalized symbol -> feature map for Lexurgy mode.
  const symbolFeaturesByKey = new Map<string, Record<string, string>>();
  if (lexurgy) {
    for (const [sym, feats] of lexurgy.symbolFeatures) {
      symbolFeaturesByKey.set(normalize(sym), feats);
    }
  }

  const tokenFeatures = new Map<string, Record<string, string>>();
  const tokenBaseKey = new Map<string, string>();

  const tryMatchEntry = (
    norm: string,
    startPos: number,
    leadDisplay: string,
    leadFeatures: Record<string, string>
  ): { display: string; nextPos: number } | null => {
    for (const entry of matchEntries) {
      if (!norm.startsWith(entry.matchKey, startPos)) continue;
      let endPos = startPos + entry.matchKey.length;
      let display = leadDisplay + entry.display;
      const trailingFeatures: Record<string, string> = {};

      // Greedily bind trailing segmental diacritics and skip trailing syllable diacritics.
      if (afterDiacritics.length > 0 || syllableDiacritics.length > 0) {
        let attached = true;
        while (attached && endPos < norm.length) {
          attached = false;
          for (const d of afterDiacritics) {
            if (norm.startsWith(d.key, endPos)) {
              display += d.display;
              endPos += d.key.length;
              if (Object.keys(d.features).length > 0) {
                Object.assign(trailingFeatures, d.features);
              }
              attached = true;
              break;
            }
          }
          if (attached) continue;
          for (const syl of syllableDiacritics) {
            if (norm.startsWith(syl, endPos)) {
              endPos += syl.length;
              attached = true;
              break;
            }
          }
        }
      }

      // Never split a grapheme cluster before an undeclared combining mark.
      if (
        startsWithCombiningMark(norm, endPos) &&
        !matchEntries.some((candidate) => norm.startsWith(candidate.matchKey, endPos))
      ) {
        continue;
      }

      const finalDisplay = display.normalize("NFC");
      if (!tokenBaseKey.has(finalDisplay)) {
        tokenBaseKey.set(finalDisplay, entry.displayKey);
      }
      if (lexurgy && !tokenFeatures.has(finalDisplay)) {
        const directFeats = symbolFeaturesByKey.get(normalize(finalDisplay));
        tokenFeatures.set(finalDisplay, {
          ...(symbolFeaturesByKey.get(entry.displayKey) ?? {}),
          ...(directFeats ?? {}),
          ...leadFeatures,
          ...trailingFeatures,
        });
      }
      return { display: finalDisplay, nextPos: endPos };
    }
    return null;
  };

  const tokenizeExplicit = (word: string): TokenizeWordResult => {
    const norm = normalizeMatch(word);
    const tokens: Array<string | null> = [];
    const unmatched: string[] = [];
    let pos = 0;

    while (pos < norm.length) {
      let skipped = false;
      for (const syl of syllableDiacritics) {
        if (norm.startsWith(syl, pos)) {
          pos += syl.length;
          skipped = true;
          break;
        }
      }
      if (skipped) continue;

      const ch = norm[pos];
      if ((ch === "." && !inventoryHasDot) || (ch === "-" && !inventoryHasHyphen)) {
        pos++;
        continue;
      }

      let leadDisplay = "";
      const leadFeatures: Record<string, string> = {};
      let afterLead = pos;
      if (beforeDiacritics.length > 0) {
        let matchedLead = true;
        while (matchedLead && afterLead < norm.length) {
          matchedLead = false;
          for (const d of beforeDiacritics) {
            if (norm.startsWith(d.key, afterLead)) {
              leadDisplay += d.display;
              Object.assign(leadFeatures, d.features);
              afterLead += d.key.length;
              matchedLead = true;
              break;
            }
          }
        }
      }

      const matched =
        tryMatchEntry(norm, pos, "", {}) ??
        (afterLead > pos ? tryMatchEntry(norm, afterLead, leadDisplay, leadFeatures) : null);

      if (matched) {
        tokens.push(matched.display);
        pos = matched.nextPos;
        continue;
      }

      const step = nextGraphemeLength(norm, pos);
      const piece = norm.slice(pos, pos + step).normalize("NFC");
      if (piece.trim() && !/^\p{P}$/u.test(piece)) {
        unmatched.push(piece);
      }
      tokens.push(null);
      pos += step;
    }

    return { tokens, unmatched };
  };

  const tokenizeAuto = (word: string): TokenizeWordResult => {
    const norm = normalize(word);
    const tokens: Array<string | null> = [];
    for (const grapheme of splitGraphemes(norm)) {
      if (!grapheme.trim() || /^[\p{P}\p{Z}]+$/u.test(grapheme)) {
        if (tokens.length > 0 && tokens[tokens.length - 1] !== null) {
          tokens.push(null);
        }
        continue;
      }
      tokens.push(grapheme);
    }
    return { tokens, unmatched: [] };
  };

  const counts = new Map<
    string,
    { count: number; words: number; initial: number; medial: number; final: number }
  >();
  const bigramCounts = new Map<string, { first: string; second: string; count: number }>();
  const lengthCounts = new Map<number, number>();
  const unmatchedCounts = new Map<string, number>();
  const uniqueWordSet = new Set<string>();

  let analyzedWords = 0;
  let totalTokens = 0;
  let totalBigrams = 0;

  for (const rawWord of words) {
    const trimmed = rawWord.trim();
    if (!trimmed) continue;

    const { tokens, unmatched } = useAuto ? tokenizeAuto(trimmed) : tokenizeExplicit(trimmed);
    for (const piece of unmatched) {
      unmatchedCounts.set(piece, (unmatchedCounts.get(piece) ?? 0) + 1);
    }

    const matchedOnly = tokens.filter((tok): tok is string => tok !== null);
    if (matchedOnly.length === 0) continue;

    analyzedWords++;
    uniqueWordSet.add(normalize(trimmed));
    totalTokens += matchedOnly.length;
    lengthCounts.set(matchedOnly.length, (lengthCounts.get(matchedOnly.length) ?? 0) + 1);

    const seenInWord = new Set<string>();
    for (let i = 0; i < matchedOnly.length; i++) {
      const phoneme = matchedOnly[i]!;
      let bucket = counts.get(phoneme);
      if (!bucket) {
        bucket = { count: 0, words: 0, initial: 0, medial: 0, final: 0 };
        counts.set(phoneme, bucket);
      }
      bucket.count++;
      if (!seenInWord.has(phoneme)) {
        seenInWord.add(phoneme);
        bucket.words++;
      }
      if (i === 0) bucket.initial++;
      else if (i === matchedOnly.length - 1) bucket.final++;
      else bucket.medial++;
    }

    for (let i = 0; i + 1 < tokens.length; i++) {
      const a = tokens[i];
      const b = tokens[i + 1];
      if (!a || !b) continue;
      const key = `${a}\u0000${b}`;
      let entry = bigramCounts.get(key);
      if (!entry) {
        entry = { first: a, second: b, count: 0 };
        bigramCounts.set(key, entry);
      }
      entry.count++;
      totalBigrams++;
    }
  }

  const phonemes: PhonemeRow[] = [...counts.entries()]
    .map(([phoneme, stat]) => ({
      phoneme,
      count: stat.count,
      share: totalTokens > 0 ? stat.count / totalTokens : 0,
      wordCount: stat.words,
      wordShare: analyzedWords > 0 ? stat.words / analyzedWords : 0,
      initial: stat.initial,
      medial: stat.medial,
      final: stat.final,
    }))
    .sort((a, b) => b.count - a.count || a.phoneme.localeCompare(b.phoneme));

  const legend = assignGroupColors(phonemes, {
    inventoryMode: effectiveMode,
    customGroups: options.customGroups,
    lexurgy,
    lexurgySelectors: options.lexurgySelectors,
    normalize,
    tokenFeatures,
    tokenBaseKey,
  });

  const usedNormalized = new Set(phonemes.map((row) => normalize(row.phoneme)));
  const unusedPhonemes = useAuto
    ? []
    : inventoryKeys
        .filter((key) => !usedNormalized.has(key))
        .map((key) => canonicalByKey.get(key) ?? key);

  const bigrams: BigramRow[] = [...bigramCounts.values()]
    .map((entry) => ({
      pair: `${entry.first} → ${entry.second}`,
      first: entry.first,
      second: entry.second,
      count: entry.count,
      share: totalBigrams > 0 ? entry.count / totalBigrams : 0,
    }))
    .sort((a, b) => b.count - a.count || a.pair.localeCompare(b.pair));

  const lengths: LengthBucket[] = [...lengthCounts.entries()]
    .map(([length, wordCount]) => ({
      length,
      words: wordCount,
      share: analyzedWords > 0 ? wordCount / analyzedWords : 0,
    }))
    .sort((a, b) => a.length - b.length);

  const unmatched: UnmatchedEntry[] = [...unmatchedCounts.entries()]
    .map(([text, count]) => ({ text, count }))
    .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text));

  return {
    inventoryMode: effectiveMode,
    totalWords: analyzedWords,
    uniqueWords: uniqueWordSet.size,
    totalTokens,
    uniquePhonemes: phonemes.length,
    inventorySize: useAuto ? phonemes.length : inventoryKeys.length,
    averageWordLength: analyzedWords > 0 ? totalTokens / analyzedWords : 0,
    phonemes,
    bigrams,
    lengths,
    legend,
    unusedPhonemes,
    unmatched,
  };
}

interface AssignGroupColorsContext {
  inventoryMode: "custom" | "lexurgy" | "auto";
  customGroups?: readonly PhonemeGroup[];
  lexurgy: LexurgyPhonology | null;
  lexurgySelectors?: readonly string[];
  normalize: (s: string) => string;
  tokenFeatures: ReadonlyMap<string, Record<string, string>>;
  tokenBaseKey: ReadonlyMap<string, string>;
}

/**
 * Assign group labels and auto-assigned bar colors to phoneme rows.
 * - Custom mode: active user groups get stable palette colors by group index; overlapping memberships
 *   form distinct combination colors.
 * - Lexurgy mode: active features and classes form a feature tensor where each distinct combination
 *   gets its own auto-assigned color.
 */
function assignGroupColors(
  rows: PhonemeRow[],
  ctx: AssignGroupColorsContext
): GroupLegendEntry[] {
  if (rows.length === 0) return [];

  if (ctx.inventoryMode === "custom" && ctx.customGroups && ctx.customGroups.length > 0) {
    const activeGroups = ctx.customGroups
      .map((group, index) => ({
        group,
        color: getGroupPaletteColor(index),
        members: new Set(group.phonemes.map((p) => ctx.normalize(p))),
      }))
      .filter((entry) => entry.group.active && entry.members.size > 0);

    if (activeGroups.length === 0) return [];

    let nextComboColorIndex = ctx.customGroups.length;
    const comboColorMap = new Map<string, { label: string; color: string; count: number; order: number }>();

    let ungroupedCount = 0;
    for (const row of rows) {
      const key = ctx.normalize(row.phoneme);
      const hits = activeGroups.filter((entry) => entry.members.has(key));
      if (hits.length === 0) {
        ungroupedCount++;
        continue;
      }
      if (hits.length === 1) {
        const hit = hits[0]!;
        const gKey = hit.group.id;
        row.groupKey = gKey;
        row.groupLabel = hit.group.name;
        row.color = hit.color;
        const existing = comboColorMap.get(gKey);
        if (existing) {
          existing.count++;
        } else {
          comboColorMap.set(gKey, {
            label: hit.group.name,
            color: hit.color,
            count: 1,
            order: ctx.customGroups.indexOf(hit.group),
          });
        }
      } else {
        const gKey = hits.map((h) => h.group.id).join("+");
        const label = hits.map((h) => h.group.name).join(" · ");
        let existing = comboColorMap.get(gKey);
        if (!existing) {
          existing = {
            label,
            color: getGroupPaletteColor(nextComboColorIndex++),
            count: 0,
            order: 1000 + nextComboColorIndex,
          };
          comboColorMap.set(gKey, existing);
        }
        existing.count++;
        row.groupKey = gKey;
        row.groupLabel = label;
        row.color = existing.color;
      }
    }

    const legend: GroupLegendEntry[] = [...comboColorMap.entries()]
      .sort((a, b) => a[1].order - b[1].order)
      .map(([key, entry]) => ({
        key,
        label: entry.label,
        color: entry.color,
        phonemeCount: entry.count,
      }));

    if (ungroupedCount > 0 && legend.length > 0) {
      for (const row of rows) {
        if (!row.groupKey) {
          row.groupKey = UNGROUPED_KEY;
          row.groupLabel = "Other";
          row.color = UNGROUPED_COLOR;
        }
      }
      legend.push({
        key: UNGROUPED_KEY,
        label: "Other",
        color: UNGROUPED_COLOR,
        phonemeCount: ungroupedCount,
      });
    }
    return legend;
  }

  if (
    ctx.inventoryMode === "lexurgy" &&
    ctx.lexurgy &&
    ctx.lexurgySelectors &&
    ctx.lexurgySelectors.length > 0
  ) {
    const lexurgy = ctx.lexurgy;
    const featureMap = new Map(lexurgy.features.map((f) => [f.name, f]));
    const classMemberSets = new Map<string, Set<string>>();
    for (const [name, members] of lexurgy.classes) {
      classMemberSets.set(name, new Set(members.map((m) => ctx.normalize(m))));
    }

    type ActiveSelector =
      | { kind: "class"; name: string; members: Set<string> }
      | { kind: "feature"; name: string; featKind: "binary" | "multivalued"; values: string[] };

    const activeSelectors: ActiveSelector[] = [];
    for (const rawSel of ctx.lexurgySelectors) {
      if (rawSel.startsWith("class:")) {
        const name = rawSel.slice("class:".length);
        const members = classMemberSets.get(name);
        if (members) activeSelectors.push({ kind: "class", name, members });
      } else if (rawSel.startsWith("feature:")) {
        const name = rawSel.slice("feature:".length);
        const def = featureMap.get(name);
        if (def) {
          activeSelectors.push({
            kind: "feature",
            name: def.name,
            featKind: def.kind,
            values: def.values,
          });
        }
      }
    }

    if (activeSelectors.length === 0) return [];

    // Evaluate each row across the active selector dimensions (forming a feature tensor).
    const rowCombos = new Map<PhonemeRow, { key: string; sortTuple: number[] }>();
    const comboStats = new Map<string, { label: string; sortTuple: number[]; count: number }>();

    for (const row of rows) {
      const normP = ctx.normalize(row.phoneme);
      const baseKey = ctx.tokenBaseKey.get(row.phoneme) ?? normP;
      const feats = ctx.tokenFeatures.get(row.phoneme) ?? {};

      // Check whether this phoneme matched any class or multivalued feature (used for implicit binary defaults).
      const matchedNonBinary = activeSelectors.some((sel) => {
        if (sel.kind === "class") return sel.members.has(normP) || sel.members.has(baseKey);
        if (sel.featKind === "multivalued") return Boolean(feats[sel.name]);
        return false;
      });

      const parts: string[] = [];
      const sortTuple: number[] = [];

      for (const sel of activeSelectors) {
        if (sel.kind === "class") {
          const hit = sel.members.has(normP) || sel.members.has(baseKey);
          if (hit) {
            parts.push(sel.name);
            sortTuple.push(0);
          } else {
            sortTuple.push(999);
          }
        } else if (sel.featKind === "multivalued") {
          const val = feats[sel.name];
          if (val) {
            parts.push(val);
            const idx = sel.values.indexOf(val);
            sortTuple.push(idx >= 0 ? idx : 500);
          } else {
            sortTuple.push(999);
          }
        } else {
          // Binary feature
          const explicit = feats[sel.name];
          if (explicit) {
            parts.push(explicit);
            sortTuple.push(explicit.startsWith("+") ? 0 : 1);
          } else if (
            activeSelectors.length === 1 ||
            lexurgy.diacriticFeatures.has(sel.name) ||
            matchedNonBinary
          ) {
            parts.push(`-${sel.name}`);
            sortTuple.push(1);
          } else {
            sortTuple.push(999);
          }
        }
      }

      if (parts.length === 0) continue;
      const comboKey = parts.join(" · ");
      rowCombos.set(row, { key: comboKey, sortTuple });
      const existing = comboStats.get(comboKey);
      if (existing) {
        existing.count++;
      } else {
        comboStats.set(comboKey, { label: comboKey, sortTuple, count: 1 });
      }
    }

    if (comboStats.size === 0) return [];

    // Sort combinations deterministically by declaration/value order so colors stay stable.
    const sortedCombos = [...comboStats.entries()].sort((a, b) => {
      const ta = a[1].sortTuple;
      const tb = b[1].sortTuple;
      const len = Math.min(ta.length, tb.length);
      for (let i = 0; i < len; i++) {
        if (ta[i] !== tb[i]) return ta[i]! - tb[i]!;
      }
      return a[0].localeCompare(b[0]);
    });

    const colorByCombo = new Map<string, string>();
    const legend: GroupLegendEntry[] = sortedCombos.map(([key, info], idx) => {
      const color = getGroupPaletteColor(idx);
      colorByCombo.set(key, color);
      return {
        key,
        label: info.label,
        color,
        phonemeCount: info.count,
      };
    });

    let ungroupedCount = 0;
    for (const row of rows) {
      const combo = rowCombos.get(row);
      if (combo) {
        row.groupKey = combo.key;
        row.groupLabel = combo.key;
        row.color = colorByCombo.get(combo.key);
      } else {
        ungroupedCount++;
        row.groupKey = UNGROUPED_KEY;
        row.groupLabel = "Other";
        row.color = UNGROUPED_COLOR;
      }
    }

    if (ungroupedCount > 0) {
      legend.push({
        key: UNGROUPED_KEY,
        label: "Other",
        color: UNGROUPED_COLOR,
        phonemeCount: ungroupedCount,
      });
    }

    return legend;
  }

  return [];
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function formatReportMarkdown(report: PhonemeStatsReport): string {
  const lines = [
    "| Phoneme | Count | Share | Words | Word % | Initial | Medial | Final |",
    "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  for (const row of report.phonemes) {
    const safePhoneme = row.phoneme.replace(/\|/g, "\\|");
    lines.push(
      `| ${safePhoneme} | ${row.count} | ${pct(row.share)} | ${row.wordCount} | ${pct(row.wordShare)} | ${row.initial} | ${row.medial} | ${row.final} |`
    );
  }
  return lines.join("\n") + "\n";
}

function csvCell(value: string | number): string {
  const str = String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function formatReportCsv(report: PhonemeStatsReport): string {
  const lines = ["phoneme,count,share_pct,words,word_share_pct,initial,medial,final"];
  for (const row of report.phonemes) {
    lines.push(
      [
        csvCell(row.phoneme),
        row.count,
        (row.share * 100).toFixed(2),
        row.wordCount,
        (row.wordShare * 100).toFixed(2),
        row.initial,
        row.medial,
        row.final,
      ].join(",")
    );
  }
  return lines.join("\n") + "\n";
}
