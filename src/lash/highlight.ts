const NEEDS_BACKTICKS = /[\s#{}(),:;<>+"`]/;

export function formatLashToken(value: string): string {
  return NEEDS_BACKTICKS.test(value) ? `\`${value}\`` : value;
}

export type LashTokenTag =
  | "comment"
  | "string"
  | "operator"
  | "punctuation"
  | "keyword"
  | "variable"
  | "property"
  | "stage"
  | "path";

export interface LashToken {
  from: number;
  to: number;
  tag: LashTokenTag;
}

export const LASH_TOKEN_CLASS: Record<LashTokenTag, string> = {
  comment: "langscape-syntax-comment",
  string: "langscape-syntax-string",
  operator: "langscape-syntax-operator",
  punctuation: "langscape-syntax-punctuation",
  keyword: "langscape-syntax-keyword",
  variable: "langscape-syntax-capture",
  property: "langscape-syntax-featureName",
  stage: "langscape-syntax-ruleName",
  path: "langscape-syntax-elementName",
};

const EMBEDDED_VAR = /\$\d+|\$[a-zA-Z_][a-zA-Z_0-9]*|\*/g;
const STANDALONE_VAR = /^(?:\$\d+|\$[a-zA-Z_][a-zA-Z_0-9]*|\*)$/;
const KEYWORDS = new Set(["lexer", "print"]);
const DELIMITERS = /[\s#{}(),:;<>+"`]/;

/**
 * Forgiving line tokenizer for Lash syntax highlighting.
 * Never throws on incomplete input while the user is editing.
 */
export function tokenizeLashLine(line: string): LashToken[] {
  const tokens: LashToken[] = [];
  const push = (from: number, to: number, tag: LashTokenTag): void => {
    if (to > from) tokens.push({ from, to, tag });
  };
  const pushWithVars = (from: number, to: number, baseTag: LashTokenTag): void => {
    const slice = line.slice(from, to);
    let offset = 0;
    for (const match of slice.matchAll(EMBEDDED_VAR)) {
      const idx = match.index ?? 0;
      if (idx > offset) push(from + offset, from + idx, baseTag);
      push(from + idx, from + idx + match[0].length, "variable");
      offset = idx + match[0].length;
    }
    if (offset < slice.length) push(from + offset, to, baseTag);
  };

  let i = 0;
  let afterColon = false;
  while (i < line.length) {
    const ch = line[i];
    if (ch === " " || ch === "\t") {
      i++;
      continue;
    }
    if (ch === "#") {
      push(i, line.length, "comment");
      break;
    }
    if (ch === '"') {
      const start = i++;
      while (i < line.length) {
        if (line[i] === "\\") {
          i += Math.min(2, line.length - i);
          continue;
        }
        if (line[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      push(start, i, "string");
      afterColon = false;
      continue;
    }
    if (line.startsWith("><<", i)) {
      push(i, i + 3, "operator");
      i += 3;
      afterColon = false;
      continue;
    }
    if (line.startsWith("<<", i) || line.startsWith(">>", i)) {
      push(i, i + 2, "operator");
      i += 2;
      afterColon = false;
      continue;
    }
    if (ch === ">" || ch === "<" || ch === "+") {
      push(i, i + 1, "operator");
      i++;
      afterColon = false;
      continue;
    }
    if (ch && "{}(),;:".includes(ch)) {
      push(i, i + 1, "punctuation");
      afterColon = ch === ":";
      i++;
      continue;
    }
    if (ch === "`") {
      const start = i++;
      while (i < line.length && line[i] !== "`") i++;
      const closed = i < line.length && line[i] === "`";
      if (closed) i++;
      if (afterColon) {
        push(start, i, "property");
        afterColon = false;
      } else {
        const inner = line.slice(start + 1, closed ? i - 1 : i);
        const tag: LashTokenTag = /\.(?:lsc|lash)$/i.test(inner) ? "stage" : "path";
        pushWithVars(start, i, tag);
      }
      continue;
    }

    const start = i;
    while (i < line.length && !DELIMITERS.test(line[i]!)) i++;
    if (i === start) {
      i++;
      continue;
    }
    const word = line.slice(start, i);
    if (afterColon) {
      push(start, i, "property");
      afterColon = false;
    } else if (KEYWORDS.has(word)) {
      push(start, i, "keyword");
    } else if (STANDALONE_VAR.test(word)) {
      push(start, i, "variable");
    } else {
      const tag: LashTokenTag = /\.(?:lsc|lash)$/i.test(word) ? "stage" : "path";
      pushWithVars(start, i, tag);
    }
  }

  return tokens;
}
