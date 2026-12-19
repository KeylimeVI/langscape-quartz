export type PhonStatsInput =
  | { id: string; kind: "text"; value: string }
  | { id: string; kind: "folder-property"; folder: string; property: string }
  | { id: string; kind: "folder-titles"; folder: string }
  | { id: string; kind: "note-property"; file: string; property: string }
  | { id: string; kind: "note-body"; file: string };

export type PhonStatsInputKind = PhonStatsInput["kind"];

export interface PhonemeGroup {
  id: string;
  name: string;
  phonemes: string[];
  /** Whether this group affects chart coloring and grouping. */
  active: boolean;
}

export interface PhonologyConfig {
  mode: "custom" | "lexurgy";
  groups: PhonemeGroup[];
  lexurgyFile: string;
  /** Lexurgy selector keys affecting chart colors, e.g. `feature:place`, `class:stop`. */
  lexurgySelectors: string[];
  /** True once the user has explicitly toggled selectors (prevents re-auto-selecting when cleared). */
  lexurgySelectorsCustomized?: boolean;
  caseSensitive: boolean;
}

export interface PhonemeStatsDoc {
  inputs: PhonStatsInput[];
  phonology: PhonologyConfig;
}

let inputCounter = 0;
let groupCounter = 0;

export function nextPhonInputId(): string {
  return `ps${++inputCounter}`;
}

export function nextPhonGroupId(): string {
  return `pg${++groupCounter}`;
}

export function createDefaultPhonemeGroups(): PhonemeGroup[] {
  return [
    { id: nextPhonGroupId(), name: "Consonants", phonemes: [], active: true },
    { id: nextPhonGroupId(), name: "Vowels", phonemes: [], active: true },
  ];
}

export function createEmptyPhonemeStatsDoc(): PhonemeStatsDoc {
  return {
    inputs: [{ id: nextPhonInputId(), kind: "text", value: "" }],
    phonology: {
      mode: "custom",
      groups: createDefaultPhonemeGroups(),
      lexurgyFile: "",
      lexurgySelectors: [],
      caseSensitive: true,
    },
  };
}

/** Parse a user-entered phoneme/digraph/trigraph list separated by whitespace, commas, or newlines. */
export function parsePhonemeList(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\s,]+/)) {
    const token = part.normalize("NFC").trim();
    if (!token || seen.has(token)) continue;
    seen.add(token);
    out.push(token);
  }
  return out;
}

export function formatPhonemeList(phonemes: readonly string[]): string {
  return phonemes.join(", ");
}

/** Collect deduplicated union of phonemes across all custom groups. */
export function collectCustomPhonemes(groups: readonly PhonemeGroup[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const group of groups) {
    for (const raw of group.phonemes) {
      const token = raw.normalize("NFC").trim();
      if (!token || seen.has(token)) continue;
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function parseInput(entry: unknown): PhonStatsInput | null {
  if (!isObject(entry)) return null;
  const id = typeof entry.id === "string" && entry.id.trim() ? entry.id : nextPhonInputId();
  switch (entry.kind) {
    case "folder-property":
      return {
        id,
        kind: "folder-property",
        folder: asString(entry.folder),
        property: asString(entry.property),
      };
    case "folder-titles":
      return {
        id,
        kind: "folder-titles",
        folder: asString(entry.folder),
      };
    case "note-property":
      return {
        id,
        kind: "note-property",
        file: asString(entry.file),
        property: asString(entry.property),
      };
    case "note-body":
      return {
        id,
        kind: "note-body",
        file: asString(entry.file),
      };
    case "text":
      return {
        id,
        kind: "text",
        value: asString(entry.value),
      };
    default:
      return null;
  }
}

function parseGroup(entry: unknown, fallbackIndex: number): PhonemeGroup | null {
  if (!isObject(entry)) return null;
  const id = typeof entry.id === "string" && entry.id.trim() ? entry.id : nextPhonGroupId();
  const name = asString(entry.name).trim() || `Group ${fallbackIndex + 1}`;
  const phonemes = Array.isArray(entry.phonemes)
    ? parsePhonemeList(
        entry.phonemes.filter((item): item is string => typeof item === "string").join(" ")
      )
    : typeof entry.phonemes === "string"
      ? parsePhonemeList(entry.phonemes)
      : [];
  return {
    id,
    name,
    phonemes,
    active: entry.active !== false,
  };
}

export function readPhonemeStatsDoc(source: string): PhonemeStatsDoc {
  const json = source.replace(/^\uFEFF/, "");
  if (!json.trim()) return createEmptyPhonemeStatsDoc();

  let raw: unknown;
  try {
    raw = JSON.parse(json) as unknown;
  } catch (error) {
    throw new Error(
      `Invalid phoneme statistics JSON: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  if (!isObject(raw)) {
    throw new Error("Expected a JSON object in the phoneme statistics file.");
  }

  let inputs: PhonStatsInput[] = [];
  if (Array.isArray(raw.inputs)) {
    for (const item of raw.inputs) {
      const parsed = parseInput(item);
      if (parsed) inputs.push(parsed);
    }
  } else {
    inputs = [{ id: nextPhonInputId(), kind: "text", value: "" }];
  }

  const rawPhon = isObject(raw.phonology) ? raw.phonology : {};
  const mode = rawPhon.mode === "lexurgy" ? "lexurgy" : "custom";

  let groups: PhonemeGroup[];
  if (Array.isArray(rawPhon.groups)) {
    groups = [];
    rawPhon.groups.forEach((item, idx) => {
      const parsed = parseGroup(item, idx);
      if (parsed) groups.push(parsed);
    });
  } else if (rawPhon.customPhonemes !== undefined) {
    // Migrate v1 files that stored a flat `customPhonemes` list.
    const legacy = Array.isArray(rawPhon.customPhonemes)
      ? parsePhonemeList(
          rawPhon.customPhonemes
            .filter((item): item is string => typeof item === "string")
            .join(" ")
        )
      : typeof rawPhon.customPhonemes === "string"
        ? parsePhonemeList(rawPhon.customPhonemes)
        : [];
    groups =
      legacy.length > 0
        ? [{ id: nextPhonGroupId(), name: "Phonemes", phonemes: legacy, active: true }]
        : createDefaultPhonemeGroups();
  } else {
    groups = createDefaultPhonemeGroups();
  }

  const lexurgySelectors = Array.isArray(rawPhon.lexurgySelectors)
    ? [
        ...new Set(
          rawPhon.lexurgySelectors
            .filter((item): item is string => typeof item === "string")
            .map((item) => item.trim())
            .filter(Boolean)
        ),
      ]
    : [];

  const lexurgySelectorsCustomized =
    typeof rawPhon.lexurgySelectorsCustomized === "boolean"
      ? rawPhon.lexurgySelectorsCustomized
      : lexurgySelectors.length > 0;

  return {
    inputs,
    phonology: {
      mode,
      groups,
      lexurgyFile: asString(rawPhon.lexurgyFile).trim(),
      lexurgySelectors,
      ...(lexurgySelectorsCustomized ? { lexurgySelectorsCustomized: true } : {}),
      caseSensitive: rawPhon.caseSensitive !== false,
    },
  };
}

export function serializePhonemeStatsDoc(doc: PhonemeStatsDoc): string {
  const serializedInputs = doc.inputs.map((input) => {
    switch (input.kind) {
      case "folder-property":
        return { kind: input.kind, folder: input.folder, property: input.property };
      case "folder-titles":
        return { kind: input.kind, folder: input.folder };
      case "note-property":
        return { kind: input.kind, file: input.file, property: input.property };
      case "note-body":
        return { kind: input.kind, file: input.file };
      case "text":
        return { kind: input.kind, value: input.value };
    }
  });

  const serializedGroups = doc.phonology.groups.map((group) => ({
    name: group.name,
    phonemes: group.phonemes,
    active: group.active,
  }));

  return (
    JSON.stringify(
      {
        inputs: serializedInputs,
        phonology: {
          mode: doc.phonology.mode,
          groups: serializedGroups,
          lexurgyFile: doc.phonology.lexurgyFile,
          lexurgySelectors: doc.phonology.lexurgySelectors,
          ...(doc.phonology.lexurgySelectorsCustomized
            ? { lexurgySelectorsCustomized: true }
            : {}),
          caseSensitive: doc.phonology.caseSensitive,
        },
      },
      null,
      2
    ) + "\n"
  );
}
