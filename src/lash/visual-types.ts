export type FlowType = "none" | "note" | "text" | "any";

export type VisualMiniSource =
  | { kind: "base-property"; property: string }
  | { kind: "text"; value: string }
  | { kind: "arg"; index: number }
  | { kind: "file-property"; targetKind: "file" | "binding"; target: string; property: string }
  | { kind: "lash-call"; script: string }
  | { kind: "raw"; code: string };

export type VisualMiniStage =
  | { id: string; kind: "lsc"; file: string }
  | {
      id: string;
      kind: "lexer";
      folder: string;
      keyProperty: string;
      valueFolder?: string;
      valueProperty: string;
    }
  | { id: string; kind: "lash"; script: string }
  | { id: string; kind: "print" }
  | { id: string; kind: "raw"; code: string };

export interface VisualMiniExpr {
  source: VisualMiniSource;
  stages: VisualMiniStage[];
}

export type VisualPropertyDestination =
  | { kind: "property"; property: string }
  | { kind: "same" };

/** Recursive inner pipeline inside a note C-block: source -> stages -> destinations. */
export interface VisualPropertyFlow {
  id: string;
  source: VisualMiniSource | null;
  stages: VisualMiniStage[];
  destinations: VisualPropertyDestination[];
}

export type VisualSource =
  | { kind: "folder-notes"; folder: string; binding: string }
  | { kind: "file"; path: string }
  | {
      kind: "property";
      targetKind: "folder" | "file" | "binding";
      target: string;
      binding: string;
      property: string;
    }
  | { kind: "binding"; name: string }
  | { kind: "new-note"; flows: VisualPropertyFlow[] }
  | { kind: "text"; value: string }
  | { kind: "arg"; index: number }
  | { kind: "lash-call"; script: string; args: VisualMiniExpr[] }
  | { kind: "raw"; code: string };

export type VisualStep =
  | { id: string; kind: "select-property"; property: string }
  | {
      id: string;
      kind: "update-properties";
      mode: "pipe" | "merge";
      owner?: string;
      flows: VisualPropertyFlow[];
    }
  | {
      id: string;
      kind: "merge-note";
      targetKind: "file" | "folder" | "binding" | "raw";
      target: string;
      binding: string;
    }
  | { id: string; kind: "lsc"; file: string }
  | {
      id: string;
      kind: "lexer";
      folder: string;
      keyProperty: string;
      valueFolder?: string;
      valueProperty: string;
    }
  | { id: string; kind: "lash"; script: string; args: VisualMiniExpr[] }
  | { id: string; kind: "print" }
  | { id: string; kind: "raw-stage"; op: ">" | "+"; code: string };

export type VisualDestination =
  | { kind: "in-place" }
  | { kind: "print" }
  | { kind: "folder-notes"; folder: string; binding: string }
  | { kind: "file"; path: string }
  | {
      kind: "property";
      targetKind: "folder" | "file" | "binding";
      target: string;
      binding: string;
      property: string;
    }
  | { kind: "raw"; code: string };

export interface VisualPipeline {
  id: string;
  sources: VisualSource[];
  steps: VisualStep[];
  destinations: VisualDestination[];
}

export interface VisualScript {
  pipelines: VisualPipeline[];
}

export type NextStepCategory = "transform" | "save";

export type NextStepActionId =
  | "select-property"
  | "update-properties"
  | "lsc"
  | "lexer"
  | "lash"
  | "dest-in-place"
  | "dest-folder"
  | "dest-file"
  | "dest-property"
  | "dest-print";

export type NextPropertyActionId =
  | "lsc"
  | "lexer"
  | "lash"
  | "dest-property"
  | "dest-same";

export interface NextStepOption {
  id: NextStepActionId;
  category: NextStepCategory;
  icon: string;
  labelKey:
    | "lash.visual.step.selectProperty"
    | "lash.visual.step.updateProperties"
    | "lash.visual.step.lsc"
    | "lash.visual.step.lexer"
    | "lash.visual.step.lash"
    | "lash.visual.dest.inPlace"
    | "lash.visual.dest.folder"
    | "lash.visual.dest.file"
    | "lash.visual.dest.property"
    | "lash.visual.dest.print";
}

export interface NextPropertyOption {
  id: NextPropertyActionId;
  category: NextStepCategory;
  icon: string;
  labelKey:
    | "lash.visual.step.lsc"
    | "lash.visual.step.lexer"
    | "lash.visual.step.lash"
    | "lash.visual.dest.property"
    | "lash.visual.dest.sameProperty";
}

export interface VisualCompileResult {
  source: string;
  incomplete: string[];
  pipelineSources: Array<{ code: string; incomplete: string | null }>;
}

const FOLDER_NOTE_PATTERN = /^(?:(.+)\/)?(\*|\$[a-zA-Z_][a-zA-Z_0-9]*)\.md$/i;
export const NAMED_VAR_EXACT = /^\$[a-zA-Z_][a-zA-Z_0-9]*$/;
export const POSITIONAL_ARG_EXACT = /^\$(\d+)$/;

let idCounter = 0;

export function nextVisualId(prefix = "v"): string {
  return `${prefix}${++idCounter}`;
}

export function createEmptyPipeline(): VisualPipeline {
  return {
    id: nextVisualId("p"),
    sources: [],
    steps: [],
    destinations: [],
  };
}

export function createEmptyPropertyFlow(): VisualPropertyFlow {
  return {
    id: nextVisualId("pf"),
    source: null,
    stages: [],
    destinations: [],
  };
}

export function normalizeBindingName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "*") return "*";
  const withoutDollar = trimmed.startsWith("$") ? trimmed.slice(1) : trimmed;
  const cleaned = withoutDollar.replace(/[^a-zA-Z0-9_]/g, "");
  if (!cleaned || !/^[a-zA-Z_]/.test(cleaned)) return "*";
  return `$${cleaned}`;
}

export function parseFolderNotePattern(path: string): { folder: string; binding: string } | null {
  const match = FOLDER_NOTE_PATTERN.exec(path);
  if (!match) return null;
  const folder = match[1] ?? "/";
  if (/[$*]/.test(folder)) return null;
  return { folder, binding: match[2]! };
}

export function buildFolderNotePattern(folder: string, binding: string): string {
  const cleanBinding = normalizeBindingName(binding);
  if (folder.trim() === "/") return `${cleanBinding}.md`;
  const cleanFolder = folder.replace(/^\/+|\/+$/g, "");
  return cleanFolder ? `${cleanFolder}/${cleanBinding}.md` : `${cleanBinding}.md`;
}

export function sourceOwnerHint(source: VisualSource): string | undefined {
  if (source.kind === "folder-notes") return normalizeBindingName(source.binding);
  if (source.kind === "binding") return source.name;
  if (source.kind === "file") return source.path;
  return undefined;
}
