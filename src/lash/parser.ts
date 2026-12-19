type Token = { text: string; line: number };
export type Field = { owner: string; key: string };
export type Expression = { line: number } & (
  | { kind: "text"; value: string }
  | { kind: "ref"; name: string }
  | { kind: "call"; callee: string; args: Expression[] }
  | { kind: "property"; field: Field }
  | { kind: "note"; assignments: Assignment[] }
  | { kind: "lexer"; keys: Field; values: Field }
  | { kind: "merge"; left: Expression; right: Expression }
  | { kind: "pipe"; input: Expression; stage: Expression }
);
export type Assignment = { field: Field; fields?: Field[]; value: Expression };
export type Destination =
  | { kind: "file"; path: string; line: number }
  | { kind: "property"; field: Field; line: number };
export interface PipelineBranch {
  value: Expression;
  destinations: Destination[];
}
export interface MultiInputPipeline {
  sources: Expression[];
  merges: Expression[];
  stages: Expression[];
  inPlace: boolean;
  extraDestinations: Destination[];
}
export type Pipeline = {
  value: Expression;
  destination?: Destination;
  destinations?: Destination[];
  branches?: PipelineBranch[];
  multiInputs?: MultiInputPipeline;
};

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /[ \t]+|#[^\n]*|\n|><<|<<|>>|[{}(),:;<>+]|"(?:\\[^\n]|[^"\\\n])*"|`[^`\n]+`|[^\s#{}(),:;<>+"`]+/gy;
  let line = 1;
  source = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  while (pattern.lastIndex < source.length) {
    const text = pattern.exec(source)?.[0];
    if (!text) throw new Error(`Line ${line}: unexpected character or unterminated quote.`);
    if (!/^[ \t#]/.test(text)) tokens.push({ text, line });
    if (text === "\n") line++;
  }
  tokens.push({ text: "", line });
  return tokens;
}

/** Parse the entire script before evaluating anything. Lower both arrow directions to one AST. */
export function parseLash(source: string): Pipeline[] {
  const tokens = tokenize(source);
  let cursor = 0;
  const peek = () => tokens[cursor]!.text;
  function accept(text: string): boolean {
    if (peek() !== text) return false;
    cursor++;
    return true;
  }
  const fail = (message: string): never => {
    throw new Error(`Line ${tokens[cursor]!.line}: ${message} Found ${peek() ? JSON.stringify(peek()) : "end of script"}.`);
  };
  function expect(text: string) {
    if (!accept(text)) fail(`Expected '${text}'.`);
  }
  function skipLines() { while (accept("\n")) { /* continuation */ } }
  function name(): string {
    const text = peek();
    if (!text || /^[\n{}(),:;<>+"]/.test(text)) fail("Expected a name or path.");
    cursor++;
    return text.startsWith("`") ? text.slice(1, -1) : text;
  }
  function field(): Field {
    const owner = peek() === ":" ? "" : name();
    expect(":");
    return { owner, key: name() };
  }
  function atom(): Expression {
    const { line, text } = tokens[cursor]!;
    if (accept("(")) {
      skipLines();
      const inner = expression();
      skipLines();
      expect(")");
      return inner;
    }
    if (accept("{")) {
      const assignments: Assignment[] = [];
      skipLines();
      while (!accept("}")) {
        const parsed = constructorStatement();
        const fields: Field[] = [];
        for (const target of parsed.targets) {
          if (target.kind !== "property") return fail("A constructor must write to a property.");
          fields.push(target.field);
        }
        if (!fields.length) return fail("A constructor must write to a property.");
        assignments.push(
          fields.length === 1
            ? { field: fields[0]!, value: parsed.value }
            : { field: fields[0]!, fields, value: parsed.value }
        );
        separator("}");
      }
      return { kind: "note", assignments, line };
    }
    if (text.startsWith('"')) {
      let value: string;
      try { value = JSON.parse(text); } catch { return fail("Invalid string escape."); }
      cursor++;
      return { kind: "text", value, line };
    }
    if (text === ":" || tokens[cursor + 1]?.text === ":") return { kind: "property", field: field(), line };
    const ref = name();
    if (ref === "lexer" && accept("(")) {
      skipLines();
      const keys = field();
      skipLines();
      expect(",");
      skipLines();
      const values = field();
      skipLines();
      expect(")");
      return { kind: "lexer", keys, values, line };
    }
    if (accept("(")) {
      const args: Expression[] = [];
      skipLines();
      if (!accept(")")) {
        for (;;) {
          args.push(expression());
          skipLines();
          if (accept(")")) break;
          expect(",");
          skipLines();
        }
      }
      return { kind: "call", callee: ref, args, line };
    }
    return { kind: "ref", name: ref, line };
  }
  function mergeFrom(first: Expression): Expression {
    let expr = first;
    while (accept("+")) {
      skipLines();
      expr = { kind: "merge", left: expr, right: atom(), line: expr.line };
    }
    return expr;
  }
  function merge(): Expression {
    return mergeFrom(atom());
  }
  function expressionFrom(first: Expression): Expression {
    let expr = mergeFrom(first);
    const direction = peek();
    if (direction === "<") {
      const stages = [expr];
      while (accept("<")) { skipLines(); stages.push(merge()); }
      expr = stages.pop()!;
      for (const stage of stages.reverse()) expr = { kind: "pipe", input: expr, stage, line: stage.line };
    } else {
      while (accept(">")) {
        skipLines();
        const stage = merge();
        expr = { kind: "pipe", input: expr, stage, line: stage.line };
      }
    }
    if (peek() === "<" || peek() === ">") fail("Parenthesize mixed pipe directions.");
    return expr;
  }
  function expression(): Expression {
    return expressionFrom(atom());
  }
  function pipeThrough(input: Expression, action: Expression): Expression {
    if (action.kind === "pipe") {
      return {
        kind: "pipe",
        input: pipeThrough(input, action.input),
        stage: action.stage,
        line: action.line,
      };
    }
    return { kind: "pipe", input, stage: action, line: action.line };
  }
  function flattenPipeStages(expr: Expression): Expression[] {
    const out: Expression[] = [];
    const walk = (node: Expression) => {
      if (node.kind === "pipe") {
        walk(node.input);
        out.push(node.stage);
      } else {
        out.push(node);
      }
    };
    walk(expr);
    return out;
  }
  function parseTargetList(): Expression[] {
    const targets = [atom()];
    while (accept(",")) {
      skipLines();
      targets.push(atom());
    }
    return targets;
  }
  function toDestination(target: Expression): Destination {
    if (target.kind === "ref") {
      return { kind: "file", path: target.name, line: target.line };
    }
    if (target.kind === "property") {
      if (!target.field.owner) {
        throw new Error(`Line ${target.line}: Expected a file before ':' in destination property.`);
      }
      return { kind: "property", field: target.field, line: target.line };
    }
    throw new Error(`Line ${target.line}: Expected a Markdown destination path or property.`);
  }
  function constructorStatement(): { value: Expression; targets: Expression[] } {
    const first = atom();
    if (accept(",")) {
      const targets = [first];
      do {
        skipLines();
        targets.push(atom());
      } while (accept(","));
      if (!accept("<<")) fail("Expected '<<'.");
      skipLines();
      return { value: expression(), targets };
    }
    const left = expressionFrom(first);
    if (accept("><<")) {
      if (left.kind !== "ref" && left.kind !== "property") {
        throw new Error(`Line ${left.line}: Expected a file or property before '><<'.`);
      }
      skipLines();
      const action = expression();
      const targets: Expression[] = [left];
      if (accept(">>")) {
        skipLines();
        targets.push(...parseTargetList());
      }
      return { value: pipeThrough(left, action), targets };
    }
    if (accept("<<")) { skipLines(); return { value: expression(), targets: [left] }; }
    if (accept(">>")) { skipLines(); return { value: left, targets: parseTargetList() }; }
    return { value: left, targets: [] };
  }
  function pipelineStatement(): Pipeline {
    const first = atom();
    if (!accept(",")) {
      const left = expressionFrom(first);
      if (accept("><<")) {
        if (left.kind !== "ref" && left.kind !== "property") {
          throw new Error(`Line ${left.line}: Expected a file or property before '><<'.`);
        }
        skipLines();
        const action = expression();
        const targets: Expression[] = [left];
        if (accept(">>")) {
          skipLines();
          targets.push(...parseTargetList());
        }
        const destinations = targets.map(toDestination);
        return {
          value: pipeThrough(left, action),
          destination: destinations[0],
          destinations,
        };
      }
      if (accept("<<")) {
        skipLines();
        const destinations = [toDestination(left)];
        return { value: expression(), destination: destinations[0], destinations };
      }
      if (accept(">>")) {
        skipLines();
        const destinations = parseTargetList().map(toDestination);
        return { value: left, destination: destinations[0], destinations };
      }
      return { value: left };
    }

    const items = [first];
    do {
      skipLines();
      items.push(atom());
    } while (accept(","));

    if (accept("<<")) {
      skipLines();
      const destinations = items.map(toDestination);
      return { value: expression(), destination: destinations[0], destinations };
    }

    if (accept("><<")) {
      for (const src of items) {
        if (src.kind !== "ref" && src.kind !== "property") {
          throw new Error(`Line ${src.line}: Expected a file or property before '><<'.`);
        }
      }
      skipLines();
      const action = expression();
      const extraDestinations: Destination[] = [];
      if (accept(">>")) {
        skipLines();
        extraDestinations.push(...parseTargetList().map(toDestination));
      }
      const branches: PipelineBranch[] = items.map((src) => ({
        value: pipeThrough(src, action),
        destinations: [toDestination(src), ...extraDestinations],
      }));
      return {
        value: branches[0]!.value,
        destination: branches[0]!.destinations[0],
        destinations: branches[0]!.destinations,
        branches,
        multiInputs: {
          sources: items,
          merges: [],
          stages: flattenPipeStages(action),
          inPlace: true,
          extraDestinations,
        },
      };
    }

    const merges: Expression[] = [];
    while (accept("+")) {
      skipLines();
      merges.push(atom());
    }
    const stages: Expression[] = [];
    while (accept(">")) {
      skipLines();
      stages.push(merge());
    }
    if (peek() === "<") fail("Parenthesize mixed pipe directions.");
    const destinations: Destination[] = [];
    if (accept(">>")) {
      skipLines();
      destinations.push(...parseTargetList().map(toDestination));
    }
    const branches: PipelineBranch[] = items.map((src) => {
      let expr = src;
      for (const m of merges) expr = { kind: "merge", left: expr, right: m, line: expr.line };
      for (const s of stages) expr = { kind: "pipe", input: expr, stage: s, line: s.line };
      return { value: expr, destinations };
    });
    return {
      value: branches[0]!.value,
      destination: destinations[0],
      destinations: destinations.length ? destinations : undefined,
      branches,
      multiInputs: {
        sources: items,
        merges,
        stages,
        inPlace: false,
        extraDestinations: destinations,
      },
    };
  }
  function separator(end: string) {
    if (peek() !== end && !accept(";") && !accept("\n")) fail("Expected a newline or ';'.");
    skipLines();
  }
  const script: Pipeline[] = [];
  skipLines();
  while (peek()) {
    script.push(pipelineStatement());
    separator("");
  }
  if (!script.length) fail("Enter a Lash pipeline.");
  return script;
}
