import fs from "node:fs";
import path from "node:path";
import type { ProcessedContent } from "@quartz-community/types";
import { extractLexurgyPhonology, type LexurgyPhonology } from "./lexurgy";
import { collectCustomPhonemes, type PhonemeStatsDoc } from "./model";

export interface ResolvedQuartzCorpus {
  words: string[];
  sourceNoteCount: number;
  warnings: string[];
  lexurgyPhonology: LexurgyPhonology | null;
}

const EDGE_PUNCT = new Set([
  ".",
  ",",
  "!",
  "?",
  ";",
  ":",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  '"',
  "'",
  "“",
  "”",
  "‘",
  "’",
  "/",
  "\\",
  "…",
  "—",
  "–",
  "|",
  "*",
  "_",
  "~",
  "`",
]);

function trimEdgePunctuation(token: string, preservedChars: ReadonlySet<string>): string {
  let start = 0;
  let end = token.length;
  while (start < end && EDGE_PUNCT.has(token[start]!) && !preservedChars.has(token[start]!)) {
    start++;
  }
  while (end > start && EDGE_PUNCT.has(token[end - 1]!) && !preservedChars.has(token[end - 1]!)) {
    end--;
  }
  return token.slice(start, end);
}

/** Split text into words while preserving any punctuation characters that appear in the phonology. */
export function extractWordsFromText(
  text: string,
  preservedChars: ReadonlySet<string> = new Set(),
): string[] {
  const words: string[] = [];
  const splitComma = !preservedChars.has(",");
  const splitSemi = !preservedChars.has(";");
  const pattern =
    splitComma && splitSemi
      ? /[\s,;]+/
      : splitComma
        ? /[\s,]+/
        : splitSemi
          ? /[\s;]+/
          : /\s+/;

  for (const raw of text.split(pattern)) {
    const clean = trimEdgePunctuation(raw.trim(), preservedChars);
    if (clean) words.push(clean);
  }
  return words;
}

/** Strip YAML frontmatter, code blocks, links, and formatting from Markdown body text. */
export function stripMarkdownForWords(source: string): string {
  let text = source.replace(/^\uFEFF/, "");
  const fmOpen = /^---[ \t]*\r?\n/.exec(text);
  if (fmOpen) {
    const rest = text.slice(fmOpen[0].length);
    const fmClose = /^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m.exec(rest);
    if (fmClose) {
      text = rest.slice(fmClose.index + fmClose[0].length);
    }
  }
  text = text.replace(/^[ \t]*(?:```|~~~)[\s\S]*?^[ \t]*(?:```|~~~)[ \t]*$/gm, " ");
  text = text.replace(/`[^`\n]+`/g, " ");
  text = text.replace(/!\[\[[^\]]*\]\]/g, " ");
  text = text.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
  text = text.replace(/\[\[([^\]]+)\]\]/g, "$1");
  text = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  text = text.replace(/<[^>]+>/g, " ");
  text = text.replace(/\{font:[^|}]+\|([^}]*)\}/g, "$1");
  text = text.replace(/'''[^\s']+\s+([\s\S]*?)'''/g, "$1");
  text = text.replace(/\{\s*[^{}:\n]+\s*:\s*([^}]*)\}/g, "$1");
  text = text.replace(/^[ \t]*(?:#{1,6}\s+|>\s*|[-*+]\s+|\d+\.\s+)/gm, "");
  return text;
}

function normalizePosix(raw: string): string {
  return raw.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function normalizeFolder(folder: string): string {
  const cleaned = normalizePosix(folder.trim());
  return cleaned || "/";
}

function resolveInsideDir(rootDir: string, relPath: string): string | null {
  const cleaned = normalizePosix(relPath.trim());
  if (!cleaned || cleaned.split("/").some((p) => !p || p === "." || p === "..")) {
    return null;
  }
  const absRoot = path.resolve(rootDir);
  const absTarget = path.resolve(absRoot, cleaned);
  if (absTarget !== absRoot && !absTarget.startsWith(absRoot + path.sep)) {
    return null;
  }
  return absTarget;
}

function collectPreservedChars(
  phonemes: readonly string[],
  lexurgy: LexurgyPhonology | null,
): Set<string> {
  const set = new Set<string>();
  const addChars = (s: string) => {
    for (const ch of s) set.add(ch);
  };
  for (const p of phonemes) addChars(p);
  if (lexurgy) {
    for (const s of lexurgy.symbols) addChars(s);
    for (const d of lexurgy.diacritics) addChars(d.symbol);
  }
  return set;
}

interface PublishedNoteInfo {
  relativePath: string;
  basename: string;
  frontmatter: Record<string, unknown>;
  rawText?: string;
}

function extractPublishedNotes(content: readonly ProcessedContent[]): PublishedNoteInfo[] {
  const notes: PublishedNoteInfo[] = [];
  for (const [, vfile] of content) {
    const rel =
      typeof vfile.data.relativePath === "string"
        ? normalizePosix(vfile.data.relativePath)
        : "";
    if (!rel || !rel.toLowerCase().endsWith(".md")) continue;
    const base = rel.slice(rel.lastIndexOf("/") + 1).replace(/\.md$/i, "");
    const fm =
      vfile.data.frontmatter && typeof vfile.data.frontmatter === "object"
        ? (vfile.data.frontmatter as Record<string, unknown>)
        : {};
    const rawText =
      typeof vfile.value === "string"
        ? vfile.value
        : Buffer.isBuffer(vfile.value)
          ? vfile.value.toString("utf8")
          : typeof vfile.data.text === "string"
            ? vfile.data.text
            : undefined;
    notes.push({ relativePath: rel, basename: base, frontmatter: fm, rawText });
  }
  return notes.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function propertyStrings(fm: Record<string, unknown>, property: string): string[] {
  const val = fm[property];
  if (typeof val === "string") return [val];
  if (typeof val === "number") return [String(val)];
  if (Array.isArray(val)) {
    return val
      .filter((item): item is string | number => typeof item === "string" || typeof item === "number")
      .map((item) => String(item));
  }
  return [];
}

function directNotesInFolder(
  notes: readonly PublishedNoteInfo[],
  folder: string,
): PublishedNoteInfo[] {
  const norm = normalizeFolder(folder);
  const prefix = norm === "/" ? "" : `${norm}/`;
  return notes.filter((note) => {
    if (!note.relativePath.startsWith(prefix)) return false;
    return !note.relativePath.slice(prefix.length).includes("/");
  });
}

function findNoteByPath(
  notes: readonly PublishedNoteInfo[],
  rawPath: string,
): PublishedNoteInfo | undefined {
  const cleaned = normalizePosix(rawPath.trim());
  if (!cleaned) return undefined;
  const withExt = cleaned.toLowerCase().endsWith(".md") ? cleaned : `${cleaned}.md`;
  return notes.find(
    (note) => note.relativePath === withExt || note.relativePath.toLowerCase() === withExt.toLowerCase(),
  );
}

/**
 * Resolve a `.phonstats` document strictly against Quartz's published Markdown notes
 * and any `.lsc` file inside `contentDir`. Never reads outside `contentDir`.
 */
export function resolveQuartzCorpus(
  doc: PhonemeStatsDoc,
  content: readonly ProcessedContent[],
  contentDir?: string,
): ResolvedQuartzCorpus {
  const warnings: string[] = [];
  let lexurgyPhonology: LexurgyPhonology | null = null;

  if (doc.phonology.mode === "lexurgy" && doc.phonology.lexurgyFile.trim()) {
    const lscRel = normalizePosix(doc.phonology.lexurgyFile.trim());
    const absLsc = contentDir ? resolveInsideDir(contentDir, lscRel) : null;
    if (absLsc && fs.existsSync(absLsc)) {
      try {
        const lscText = fs.readFileSync(absLsc, "utf8");
        lexurgyPhonology = extractLexurgyPhonology(lscText);
        if (lexurgyPhonology.symbols.length === 0) {
          warnings.push(`No Symbol or Class declarations found in "${lscRel}".`);
        }
      } catch (error) {
        warnings.push(
          `Could not read "${lscRel}": ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    } else {
      warnings.push(`Lexurgy file not published: "${lscRel}".`);
    }
  }

  const customPhonemes = collectCustomPhonemes(doc.phonology.groups);
  const preservedChars = collectPreservedChars(
    doc.phonology.mode === "custom" ? customPhonemes : [],
    lexurgyPhonology,
  );

  const notes = extractPublishedNotes(content);
  const words: string[] = [];
  const touchedNotes = new Set<string>();

  for (const input of doc.inputs) {
    switch (input.kind) {
      case "text": {
        if (input.value.trim()) {
          words.push(...extractWordsFromText(input.value, preservedChars));
        }
        break;
      }
      case "folder-titles": {
        const matched = directNotesInFolder(notes, input.folder);
        if (matched.length === 0) {
          warnings.push(`No published notes found in folder "${normalizeFolder(input.folder)}".`);
        }
        for (const note of matched) {
          touchedNotes.add(note.relativePath);
          words.push(...extractWordsFromText(note.basename, preservedChars));
        }
        break;
      }
      case "folder-property": {
        const prop = input.property.trim();
        if (!prop) break;
        const matched = directNotesInFolder(notes, input.folder);
        if (matched.length === 0) {
          warnings.push(`No published notes found in folder "${normalizeFolder(input.folder)}".`);
        }
        for (const note of matched) {
          const vals = propertyStrings(note.frontmatter, prop);
          if (vals.length > 0) touchedNotes.add(note.relativePath);
          for (const val of vals) {
            words.push(...extractWordsFromText(val, preservedChars));
          }
        }
        break;
      }
      case "note-property": {
        const prop = input.property.trim();
        if (!prop || !input.file.trim()) break;
        const note = findNoteByPath(notes, input.file);
        if (!note) {
          warnings.push(`Note not published: "${normalizePosix(input.file)}".`);
          break;
        }
        touchedNotes.add(note.relativePath);
        for (const val of propertyStrings(note.frontmatter, prop)) {
          words.push(...extractWordsFromText(val, preservedChars));
        }
        break;
      }
      case "note-body": {
        if (!input.file.trim()) break;
        const note = findNoteByPath(notes, input.file);
        if (!note) {
          warnings.push(`Note not published: "${normalizePosix(input.file)}".`);
          break;
        }
        touchedNotes.add(note.relativePath);
        let raw = note.rawText ?? "";
        if (!raw && contentDir) {
          const absNote = resolveInsideDir(contentDir, note.relativePath);
          if (absNote && fs.existsSync(absNote)) {
            raw = fs.readFileSync(absNote, "utf8");
          }
        }
        words.push(...extractWordsFromText(stripMarkdownForWords(raw), preservedChars));
        break;
      }
    }
  }

  return {
    words,
    sourceNoteCount: touchedNotes.size,
    warnings,
    lexurgyPhonology,
  };
}
