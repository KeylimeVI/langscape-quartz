/**
 * Syntax tree parser & label subtext parser (exact parity with Langscape `src/trees/model.ts`).
 *
 * A syntax tree is a complete Markdown line/paragraph:
 *
 *   {tree: VP(NP({Noto-Sans-Gothic: 𐌰𐍆𐌰}), V(see), NP(Det(the), Adj[+def](blue), N(sky)))}
 */

export interface SyntaxTreeNode {
  label: string;
  children: SyntaxTreeNode[];
}

export interface SyntaxTreeLabelSegment {
  type: "text" | "subtext";
  text: string;
  /** Raw start offset in the node label string (including `[` for subtext). */
  start: number;
  /** Raw end offset (exclusive) in the node label string (including `]` for subtext). */
  end: number;
}

export function parseSyntaxTreeLine(line: string): SyntaxTreeNode | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith("{tree:")) return null;

  let depth = 0;
  let close = -1;
  for (let i = 0; i < trimmed.length; i++) {
    const char = trimmed[i];
    if (char === "{") depth++;
    else if (char === "}") {
      depth--;
      if (depth === 0) {
        close = i;
        break;
      }
      if (depth < 0) return null;
    }
  }
  if (close !== trimmed.length - 1) return null;

  const body = trimmed.slice(6, close);
  const parser = new TreeParser(body);
  const root = parser.parseNode();
  parser.skipWhitespace();
  if (!root || parser.position !== body.length) return null;
  return root;
}

class TreeParser {
  position = 0;

  constructor(private readonly text: string) {}

  parseNode(): SyntaxTreeNode | null {
    this.skipWhitespace();
    const label = this.readLabel();
    if (label === null) return null;

    const children: SyntaxTreeNode[] = [];
    this.skipWhitespace();
    if (this.peek() !== "(") return { label, children };

    this.position++;
    this.skipWhitespace();
    if (this.peek() === ")") {
      this.position++;
      return { label, children };
    }

    while (this.position < this.text.length) {
      const child = this.parseNode();
      if (!child) return null;
      children.push(child);
      this.skipWhitespace();
      const separator = this.peek();
      if (separator === ",") {
        this.position++;
        this.skipWhitespace();
        continue;
      }
      if (separator === ")") {
        this.position++;
        return { label, children };
      }
      return null;
    }
    return null;
  }

  skipWhitespace(): void {
    while (this.position < this.text.length && /\s/.test(this.text[this.position] ?? "")) {
      this.position++;
    }
  }

  private peek(): string | undefined {
    return this.text[this.position];
  }

  private readLabel(): string | null {
    if (this.peek() === '"') {
      this.position++;
      let value = "";
      while (this.position < this.text.length) {
        const char = this.text[this.position];
        if (char === "\\") {
          const next = this.text[this.position + 1];
          if (next === undefined) return null;
          value += next;
          this.position += 2;
          continue;
        }
        if (char === '"') {
          this.position++;
          return value;
        }
        value += char;
        this.position++;
      }
      return null;
    }

    const start = this.position;
    let braces = 0;
    let brackets = 0;
    while (this.position < this.text.length) {
      const char = this.text[this.position];
      if (braces === 0 && char === "\\" && this.position + 1 < this.text.length) {
        const next = this.text[this.position + 1];
        if (next === "[" || next === "]" || next === "\\") {
          this.position += 2;
          continue;
        }
      }
      if (char === "{") {
        braces++;
        this.position++;
        continue;
      }
      if (char === "}") {
        if (braces === 0) break;
        braces--;
        this.position++;
        continue;
      }
      if (braces === 0) {
        if (char === "[") {
          brackets++;
          this.position++;
          continue;
        }
        if (char === "]") {
          if (brackets > 0) brackets--;
          this.position++;
          continue;
        }
        if (brackets === 0 && (char === "(" || char === "," || char === ")")) break;
      }
      this.position++;
    }
    if (this.position === start || braces !== 0 || brackets !== 0) return null;
    const value = this.text.slice(start, this.position).trim();
    return value || null;
  }
}

/**
 * Split a node label into plain text and `[...]` subtext (feature) segments.
 * Brackets inside `{font: ...}` spans are left untouched; `\[` / `\]` escape
 * literal brackets in node text.
 */
export function parseSyntaxTreeLabel(label: string): SyntaxTreeLabelSegment[] {
  const segments: SyntaxTreeLabelSegment[] = [];
  let textBuffer = "";
  let textStart = 0;
  let i = 0;
  let braces = 0;

  const flushText = (end: number) => {
    if (textBuffer.length > 0) {
      segments.push({ type: "text", text: textBuffer, start: textStart, end });
      textBuffer = "";
    }
  };

  while (i < label.length) {
    const char = label[i]!;
    if (braces === 0 && char === "\\" && i + 1 < label.length) {
      const next = label[i + 1]!;
      if (next === "[" || next === "]" || next === "\\") {
        if (textBuffer.length === 0) textStart = i;
        textBuffer += next;
        i += 2;
        continue;
      }
    }
    if (char === "{") {
      if (textBuffer.length === 0) textStart = i;
      braces++;
      textBuffer += char;
      i++;
      continue;
    }
    if (char === "}") {
      if (textBuffer.length === 0) textStart = i;
      if (braces > 0) braces--;
      textBuffer += char;
      i++;
      continue;
    }
    if (braces === 0 && char === "[") {
      const subStart = i;
      let j = i + 1;
      let depth = 1;
      let subBraces = 0;
      let subContent = "";
      while (j < label.length && depth > 0) {
        const c = label[j]!;
        if (subBraces === 0 && c === "\\" && j + 1 < label.length) {
          const next = label[j + 1]!;
          if (next === "[" || next === "]" || next === "\\") {
            subContent += next;
            j += 2;
            continue;
          }
        }
        if (c === "{") {
          subBraces++;
          subContent += c;
          j++;
          continue;
        }
        if (c === "}") {
          if (subBraces > 0) subBraces--;
          subContent += c;
          j++;
          continue;
        }
        if (subBraces === 0 && c === "[") {
          depth++;
          subContent += c;
          j++;
          continue;
        }
        if (subBraces === 0 && c === "]") {
          depth--;
          if (depth === 0) {
            j++;
            break;
          }
          subContent += c;
          j++;
          continue;
        }
        subContent += c;
        j++;
      }

      if (depth === 0) {
        flushText(subStart);
        segments.push({
          type: "subtext",
          text: subContent.trim(),
          start: subStart,
          end: j,
        });
        i = j;
        textStart = i;
        continue;
      }
    }

    if (textBuffer.length === 0) textStart = i;
    textBuffer += char;
    i++;
  }

  flushText(label.length);
  return segments;
}

export function serializeSyntaxTree(root: SyntaxTreeNode): string {
  return `{tree: ${serializeNode(root)}}`;
}

function serializeNode(node: SyntaxTreeNode): string {
  const label = node.label.trim() ? node.label.trim() : '""';
  if (node.children.length === 0) return label;
  return `${label}(${node.children.map(serializeNode).join(", ")})`;
}
