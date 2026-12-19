import { formatLashToken } from "./highlight";
import { parseLash, type Destination, type Expression, type Field, type Pipeline } from "./parser";
import {
  NAMED_VAR_EXACT,
  POSITIONAL_ARG_EXACT,
  buildFolderNotePattern,
  nextVisualId,
  parseFolderNotePattern,
  sourceOwnerHint,
  type VisualDestination,
  type VisualMiniExpr,
  type VisualMiniSource,
  type VisualMiniStage,
  type VisualPipeline,
  type VisualPropertyDestination,
  type VisualPropertyFlow,
  type VisualScript,
  type VisualSource,
  type VisualStep,
} from "./visual-types";

function formatField(field: Field): string {
  const key = formatLashToken(field.key);
  return field.owner ? `${formatLashToken(field.owner)}:${key}` : `:${key}`;
}

export function astExprToLash(expr: Expression): string {
  switch (expr.kind) {
    case "text":
      return JSON.stringify(expr.value);
    case "ref":
      return formatLashToken(expr.name);
    case "property":
      return formatField(expr.field);
    case "lexer":
      return `lexer(${formatField(expr.keys)}, ${formatField(expr.values)})`;
    case "call":
      return `${formatLashToken(expr.callee)}(${expr.args.map(astExprToLash).join(", ")})`;
    case "note": {
      if (!expr.assignments.length) return "{}";
      const lines = expr.assignments.map((a) => {
        const targets = (a.fields ?? [a.field]).map(formatField).join(", ");
        return `  ${astExprToLash(a.value)} >> ${targets}`;
      });
      return `{\n${lines.join("\n")}\n}`;
    }
    case "merge": {
      const left = expr.left.kind === "pipe" ? `(${astExprToLash(expr.left)})` : astExprToLash(expr.left);
      const right = expr.right.kind === "pipe" ? `(${astExprToLash(expr.right)})` : astExprToLash(expr.right);
      return `${left} + ${right}`;
    }
    case "pipe": {
      const input = astExprToLash(expr.input);
      const stage = expr.stage.kind === "pipe" ? `(${astExprToLash(expr.stage)})` : astExprToLash(expr.stage);
      return `${input} > ${stage}`;
    }
  }
}

function parseMiniExpr(expr: Expression, baseOwner?: string): VisualMiniExpr {
  const stages: VisualMiniStage[] = [];
  let cur: Expression = expr;
  while (cur.kind === "pipe") {
    const st = cur.stage;
    if (st.kind === "ref" && st.name === "print") {
      stages.unshift({ id: nextVisualId("ms"), kind: "print" });
    } else if (st.kind === "ref" && /\.lsc$/i.test(st.name)) {
      stages.unshift({ id: nextVisualId("ms"), kind: "lsc", file: st.name });
    } else if (st.kind === "ref" && /\.lash$/i.test(st.name)) {
      stages.unshift({ id: nextVisualId("ms"), kind: "lash", script: st.name });
    } else if (st.kind === "lexer") {
      stages.unshift({
        id: nextVisualId("ms"),
        kind: "lexer",
        folder: st.keys.owner,
        keyProperty: st.keys.key,
        valueFolder: st.values.owner,
        valueProperty: st.values.key,
      });
    } else {
      stages.unshift({ id: nextVisualId("ms"), kind: "raw", code: astExprToLash(st) });
    }
    cur = cur.input;
  }

  let source: VisualMiniSource;
  if (cur.kind === "text") {
    source = { kind: "text", value: cur.value };
  } else if (cur.kind === "ref" && POSITIONAL_ARG_EXACT.test(cur.name)) {
    source = { kind: "arg", index: Number(cur.name.slice(1)) };
  } else if (cur.kind === "property") {
    const owner = cur.field.owner;
    if (!owner || (baseOwner && owner === baseOwner)) {
      source = { kind: "base-property", property: cur.field.key };
    } else if (owner === "*" || NAMED_VAR_EXACT.test(owner)) {
      source = {
        kind: "file-property",
        targetKind: "binding",
        target: owner,
        property: cur.field.key,
      };
    } else {
      source = {
        kind: "file-property",
        targetKind: "file",
        target: owner,
        property: cur.field.key,
      };
    }
  } else if (cur.kind === "call" && cur.args.length === 0 && /\.lash$/i.test(cur.callee)) {
    source = { kind: "lash-call", script: cur.callee };
  } else if (cur.kind === "ref" && /\.lash$/i.test(cur.name)) {
    source = { kind: "lash-call", script: cur.name };
  } else {
    source = { kind: "raw", code: astExprToLash(cur) };
  }

  return { source, stages };
}

function parsePropertyFlows(
  expr: Extract<Expression, { kind: "note" }>,
  baseOwner?: string
): { owner?: string; flows: VisualPropertyFlow[] } {
  const allFields = expr.assignments.flatMap((a) => a.fields ?? [a.field]);
  const owners = new Set(allFields.map((f) => f.owner).filter(Boolean));
  const commonOwner = owners.size === 1 ? [...owners][0] : baseOwner;
  const flows: VisualPropertyFlow[] = expr.assignments.map((a) => {
    const mini = parseMiniExpr(a.value, commonOwner);
    const targets = a.fields ?? [a.field];
    const destinations: VisualPropertyDestination[] = targets.map((field) => {
      const isSameInPlace =
        mini.source.kind === "base-property" &&
        mini.source.property === field.key &&
        mini.stages.length > 0;
      return isSameInPlace ? { kind: "same" } : { kind: "property", property: field.key };
    });
    return {
      id: nextVisualId("pf"),
      source: mini.source,
      stages: mini.stages,
      destinations,
    };
  });
  return { owner: owners.size === 1 ? [...owners][0] : undefined, flows };
}

function parseVisualSource(expr: Expression): VisualSource {
  if (expr.kind === "text") return { kind: "text", value: expr.value };
  if (expr.kind === "ref") {
    if (POSITIONAL_ARG_EXACT.test(expr.name)) {
      return { kind: "arg", index: Number(expr.name.slice(1)) };
    }
    if (NAMED_VAR_EXACT.test(expr.name)) {
      return { kind: "binding", name: expr.name };
    }
    if (/\.lash$/i.test(expr.name)) {
      return { kind: "lash-call", script: expr.name, args: [] };
    }
    const folderMatch = parseFolderNotePattern(expr.name);
    if (folderMatch) {
      return { kind: "folder-notes", folder: folderMatch.folder, binding: folderMatch.binding };
    }
    if (!/[$*]/.test(expr.name) && /\.md$/i.test(expr.name)) {
      return { kind: "file", path: expr.name };
    }
    return { kind: "raw", code: astExprToLash(expr) };
  }
  if (expr.kind === "call" && /\.lash$/i.test(expr.callee)) {
    return {
      kind: "lash-call",
      script: expr.callee,
      args: expr.args.map((arg) => parseMiniExpr(arg)),
    };
  }
  if (expr.kind === "property") {
    const { owner, key } = expr.field;
    if (NAMED_VAR_EXACT.test(owner)) {
      return { kind: "property", targetKind: "binding", target: owner, binding: owner, property: key };
    }
    const folderMatch = parseFolderNotePattern(owner);
    if (folderMatch) {
      return {
        kind: "property",
        targetKind: "folder",
        target: folderMatch.folder,
        binding: folderMatch.binding,
        property: key,
      };
    }
    if (owner && !/[$*]/.test(owner)) {
      return { kind: "property", targetKind: "file", target: owner, binding: "*", property: key };
    }
    return { kind: "raw", code: astExprToLash(expr) };
  }
  if (expr.kind === "note") {
    const { flows } = parsePropertyFlows(expr);
    return { kind: "new-note", flows };
  }
  return { kind: "raw", code: astExprToLash(expr) };
}

function sourceTargetSpec(
  source: VisualSource,
  steps: readonly VisualStep[]
): { kind: "file"; path: string } | { kind: "property"; owner: string; key: string } | null {
  const firstProp = steps[0]?.kind === "select-property" ? steps[0].property : null;
  if (source.kind === "folder-notes") {
    const path = buildFolderNotePattern(source.folder, source.binding);
    return firstProp ? { kind: "property", owner: path, key: firstProp } : { kind: "file", path };
  }
  if (source.kind === "file") {
    return firstProp
      ? { kind: "property", owner: source.path, key: firstProp }
      : { kind: "file", path: source.path };
  }
  if (source.kind === "binding") {
    return firstProp
      ? { kind: "property", owner: source.name, key: firstProp }
      : { kind: "file", path: source.name };
  }
  if (source.kind === "property") {
    const owner =
      source.targetKind === "folder"
        ? buildFolderNotePattern(source.target, source.binding)
        : source.target;
    return { kind: "property", owner, key: source.property };
  }
  return null;
}

function parseVisualDestination(
  dest: Destination,
  sources: readonly VisualSource[],
  steps: readonly VisualStep[]
): VisualDestination {
  const srcSpec = sources.length === 1 ? sourceTargetSpec(sources[0]!, steps) : null;
  if (dest.kind === "file") {
    if (srcSpec?.kind === "file" && srcSpec.path === dest.path) {
      return { kind: "in-place" };
    }
    const folderMatch = parseFolderNotePattern(dest.path);
    if (folderMatch) {
      return { kind: "folder-notes", folder: folderMatch.folder, binding: folderMatch.binding };
    }
    if (!/[$*]/.test(dest.path)) {
      return { kind: "file", path: dest.path };
    }
    return { kind: "raw", code: formatLashToken(dest.path) };
  }

  if (
    srcSpec?.kind === "property" &&
    srcSpec.owner === dest.field.owner &&
    srcSpec.key === dest.field.key
  ) {
    return { kind: "in-place" };
  }
  const { owner, key } = dest.field;
  if (NAMED_VAR_EXACT.test(owner) || owner === "*") {
    return { kind: "property", targetKind: "binding", target: owner, binding: owner, property: key };
  }
  const folderMatch = parseFolderNotePattern(owner);
  if (folderMatch) {
    return {
      kind: "property",
      targetKind: "folder",
      target: folderMatch.folder,
      binding: folderMatch.binding,
      property: key,
    };
  }
  if (owner && !/[$*]/.test(owner)) {
    return { kind: "property", targetKind: "file", target: owner, binding: "*", property: key };
  }
  return { kind: "raw", code: formatField(dest.field) };
}

function parseStepChain(
  chain: Array<{ op: ">" | "+"; expr: Expression }>,
  ownerHint?: string
): VisualStep[] {
  const steps: VisualStep[] = [];

  for (const item of chain) {
    if (item.op === "+") {
      if (item.expr.kind === "note") {
        const { owner, flows } = parsePropertyFlows(item.expr, ownerHint);
        steps.push({
          id: nextVisualId("s"),
          kind: "update-properties",
          mode: "merge",
          owner: owner ?? ownerHint,
          flows,
        });
      } else if (item.expr.kind === "ref") {
        if (NAMED_VAR_EXACT.test(item.expr.name)) {
          steps.push({
            id: nextVisualId("s"),
            kind: "merge-note",
            targetKind: "binding",
            target: item.expr.name,
            binding: item.expr.name,
          });
        } else {
          const folderMatch = parseFolderNotePattern(item.expr.name);
          if (folderMatch) {
            steps.push({
              id: nextVisualId("s"),
              kind: "merge-note",
              targetKind: "folder",
              target: folderMatch.folder,
              binding: folderMatch.binding,
            });
          } else if (!/[$*]/.test(item.expr.name)) {
            steps.push({
              id: nextVisualId("s"),
              kind: "merge-note",
              targetKind: "file",
              target: item.expr.name,
              binding: "*",
            });
          } else {
            steps.push({
              id: nextVisualId("s"),
              kind: "raw-stage",
              op: "+",
              code: astExprToLash(item.expr),
            });
          }
        }
      } else {
        steps.push({
          id: nextVisualId("s"),
          kind: "raw-stage",
          op: "+",
          code: astExprToLash(item.expr),
        });
      }
      continue;
    }

    const stage = item.expr;
    if (stage.kind === "note") {
      const { owner, flows } = parsePropertyFlows(stage);
      steps.push({
        id: nextVisualId("s"),
        kind: "update-properties",
        mode: "pipe",
        owner,
        flows,
      });
    } else if (stage.kind === "lexer") {
      steps.push({
        id: nextVisualId("s"),
        kind: "lexer",
        folder: stage.keys.owner,
        keyProperty: stage.keys.key,
        valueFolder: stage.values.owner,
        valueProperty: stage.values.key,
      });
    } else if (stage.kind === "ref" && stage.name === "print") {
      steps.push({ id: nextVisualId("s"), kind: "print" });
    } else if (stage.kind === "ref" && /\.lsc$/i.test(stage.name)) {
      steps.push({ id: nextVisualId("s"), kind: "lsc", file: stage.name });
    } else if (stage.kind === "ref" && /\.lash$/i.test(stage.name)) {
      steps.push({ id: nextVisualId("s"), kind: "lash", script: stage.name, args: [] });
    } else if (stage.kind === "call" && /\.lash$/i.test(stage.callee)) {
      steps.push({
        id: nextVisualId("s"),
        kind: "lash",
        script: stage.callee,
        args: stage.args.map((arg) => parseMiniExpr(arg)),
      });
    } else {
      steps.push({
        id: nextVisualId("s"),
        kind: "raw-stage",
        op: ">",
        code: astExprToLash(stage),
      });
    }
  }

  return steps;
}

function stripTrailingPrint(steps: VisualStep[]): boolean {
  let hasTrailingPrint = false;
  while (steps.length > 0 && steps[steps.length - 1]!.kind === "print") {
    steps.pop();
    hasTrailingPrint = true;
  }
  return hasTrailingPrint;
}

function pipelineAstToVisual(pipeline: Pipeline): VisualPipeline {
  if (pipeline.multiInputs) {
    const { sources: rawSources, merges, stages, inPlace, extraDestinations } = pipeline.multiInputs;
    const sources = rawSources.map(parseVisualSource);
    const chain: Array<{ op: ">" | "+"; expr: Expression }> = [
      ...merges.map((expr) => ({ op: "+" as const, expr })),
      ...stages.map((expr) => ({ op: ">" as const, expr })),
    ];
    const steps = parseStepChain(chain);
    const hasTrailingPrint = stripTrailingPrint(steps);
    const destinations: VisualDestination[] = [];
    if (inPlace) destinations.push({ kind: "in-place" });
    for (const dest of extraDestinations) {
      destinations.push(parseVisualDestination(dest, sources, steps));
    }
    if (hasTrailingPrint) destinations.push({ kind: "print" });
    return {
      id: nextVisualId("p"),
      sources,
      steps,
      destinations,
    };
  }

  const chain: Array<{ op: ">" | "+"; expr: Expression }> = [];
  let cur: Expression = pipeline.value;
  while (cur.kind === "pipe" || cur.kind === "merge") {
    if (cur.kind === "pipe") {
      chain.unshift({ op: ">", expr: cur.stage });
      cur = cur.input;
    } else {
      chain.unshift({ op: "+", expr: cur.right });
      cur = cur.left;
    }
  }

  // Treat standalone .lash scripts as zero-input purple Action steps, not blue inputs.
  let sources: VisualSource[];
  let initialSteps: VisualStep[] = [];
  if (cur.kind === "ref" && /\.lash$/i.test(cur.name)) {
    sources = [];
    initialSteps = [{ id: nextVisualId("s"), kind: "lash", script: cur.name, args: [] }];
  } else if (cur.kind === "call" && /\.lash$/i.test(cur.callee)) {
    sources = [];
    initialSteps = [
      {
        id: nextVisualId("s"),
        kind: "lash",
        script: cur.callee,
        args: cur.args.map((arg) => parseMiniExpr(arg)),
      },
    ];
  } else {
    sources = [parseVisualSource(cur)];
  }
  const ownerHint = sources.length === 1 ? sourceOwnerHint(sources[0]!) : undefined;
  const steps = [...initialSteps, ...parseStepChain(chain, ownerHint)];
  const hasTrailingPrint = stripTrailingPrint(steps);

  const rawDests = pipeline.destinations ?? (pipeline.destination ? [pipeline.destination] : []);
  const destinations: VisualDestination[] = rawDests.map((d) =>
    parseVisualDestination(d, sources, steps)
  );
  if (hasTrailingPrint) destinations.push({ kind: "print" });

  return {
    id: nextVisualId("p"),
    sources,
    steps,
    destinations,
  };
}

/** Convert Lash source text into an editable VisualScript. Throws if Lash syntax is invalid. */
export function lashToVisual(source: string): VisualScript {
  if (!source.trim()) return { pipelines: [] };
  const ast = parseLash(source);
  return { pipelines: ast.map(pipelineAstToVisual) };
}
