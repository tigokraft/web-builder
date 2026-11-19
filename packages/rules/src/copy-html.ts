export interface HtmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}

export interface HtmlText {
  text: string;
}

export type HtmlNode = HtmlElement | HtmlText;

export function isElement(node: HtmlNode): node is HtmlElement {
  return "tag" in node;
}

export function isText(node: HtmlNode): node is HtmlText {
  return "text" in node;
}

export const VOID_ELEMENTS: ReadonlySet<string> = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

export const BLOCK_ELEMENTS: ReadonlySet<string> = new Set([
  "p",
  "div",
  "section",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "br",
  "td",
  "th",
  "article",
  "header",
  "footer",
  "blockquote",
  "figcaption",
  "dt",
  "dd",
  "main",
  "nav",
  "aside",
  "ul",
  "ol",
  "table",
  "tr",
  "figure",
]);

interface ParsedStartTag {
  tagName: string;
  attrs: Record<string, string>;
  isSelfClosing: boolean;
  endIndex: number;
}

function parseStartTag(html: string, startIndex: number): ParsedStartTag | null {
  if (html[startIndex] !== "<") return null;

  // 1. A start tag requires LT immediately followed by an ASCII letter.
  const tagMatch = html.slice(startIndex).match(/^<([a-zA-Z][a-zA-Z0-9:-]*)/);
  if (!tagMatch || !tagMatch[1]) return null;

  const tagName = tagMatch[1].toLowerCase();
  let pos = startIndex + tagMatch[0].length;
  const len = html.length;
  const attrs: Record<string, string> = {};
  let isSelfClosing = false;

  while (pos < len) {
    // Skip whitespace
    while (pos < len && /\s/.test(html[pos]!)) {
      pos++;
    }
    if (pos >= len) break;

    const ch = html[pos]!;
    // 2. An LT inside a start tag ends the attribute list
    if (ch === "<") {
      break;
    }
    // 3. Self-closing is only a slash right before GT that is not part of an unquoted attribute value
    if (ch === "/") {
      if (html[pos + 1] === ">") {
        isSelfClosing = true;
        pos += 2;
        break;
      }
      pos++;
      continue;
    }
    if (ch === ">") {
      pos++;
      break;
    }

    // Attribute name
    const nameStart = pos;
    while (pos < len) {
      const c = html[pos]!;
      if (/[\s=/!><]/.test(c)) break;
      pos++;
    }
    const attrName = html.slice(nameStart, pos).toLowerCase();
    if (attrName.length === 0) {
      pos++;
      continue;
    }

    // Skip whitespace
    while (pos < len && /\s/.test(html[pos]!)) {
      pos++;
    }

    if (pos < len && html[pos] === "=") {
      pos++; // skip '='
      while (pos < len && /\s/.test(html[pos]!)) {
        pos++;
      }
      if (pos < len) {
        const quote = html[pos]!;
        if (quote === '"' || quote === "'") {
          pos++; // skip open quote
          const valStart = pos;
          while (pos < len && html[pos] !== quote) {
            pos++;
          }
          attrs[attrName] = html.slice(valStart, pos);
          if (pos < len && html[pos] === quote) {
            pos++; // skip close quote
          }
        } else if (quote === ">" || quote === "<") {
          attrs[attrName] = "";
        } else {
          // Unquoted value: stops at whitespace, >, or <. Keeps slash (e.g. href=https://example.com/api/)
          const valStart = pos;
          while (pos < len) {
            const c = html[pos]!;
            if (/[\s><]/.test(c)) break;
            pos++;
          }
          attrs[attrName] = html.slice(valStart, pos);
        }
      } else {
        attrs[attrName] = "";
      }
    } else {
      // Boolean attribute
      attrs[attrName] = "";
    }
  }

  return { tagName, attrs, isSelfClosing, endIndex: pos };
}

export function parseHtml(html: string): HtmlElement {
  const root: HtmlElement = { tag: "root", attrs: {}, children: [] };
  const stack: HtmlElement[] = [root];

  let i = 0;
  const len = html.length;

  while (i < len) {
    // 1. Comments: <!-- ... -->
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      i = end === -1 ? len : end + 3;
      continue;
    }

    // 2. Doctype or CDATA: <!...>
    if (html.startsWith("<!", i)) {
      if (html.startsWith("<![CDATA[", i)) {
        const end = html.indexOf("]]>", i + 9);
        i = end === -1 ? len : end + 3;
        continue;
      }
      const end = html.indexOf(">", i + 2);
      i = end === -1 ? len : end + 1;
      continue;
    }

    // 3. Script and Style tags and contents skipped: <script...>...</script>
    if (html.startsWith("<", i)) {
      const startTag = parseStartTag(html, i);
      if (startTag) {
        if (startTag.tagName === "script" || startTag.tagName === "style") {
          if (startTag.isSelfClosing) {
            i = startTag.endIndex;
            continue;
          }
          const closeRegex = new RegExp(`</\\s*${startTag.tagName}\\s*>`, "i");
          const sub = html.slice(startTag.endIndex);
          const closeMatch = sub.match(closeRegex);
          if (closeMatch && closeMatch.index !== undefined) {
            i = startTag.endIndex + closeMatch.index + closeMatch[0].length;
          } else {
            i = len;
          }
          continue;
        }

        // 4. Start tag
        i = startTag.endIndex;
        const element: HtmlElement = {
          tag: startTag.tagName,
          attrs: startTag.attrs,
          children: [],
        };
        const currentParent = stack[stack.length - 1] ?? root;
        currentParent.children.push(element);

        if (!VOID_ELEMENTS.has(startTag.tagName) && !startTag.isSelfClosing) {
          stack.push(element);
        }
        continue;
      }
    }

    // 5. End tag: </tag>
    const endTagMatch = html.slice(i).match(/^<\/\s*([a-zA-Z0-9:-]+)[^>]*>/);
    if (endTagMatch && endTagMatch[1]) {
      const closingTag = endTagMatch[1].toLowerCase();
      i += endTagMatch[0].length;

      let foundIndex = -1;
      for (let s = stack.length - 1; s >= 1; s--) {
        const el = stack[s];
        if (el && el.tag === closingTag) {
          foundIndex = s;
          break;
        }
      }

      if (foundIndex !== -1) {
        stack.length = foundIndex;
      }
      continue;
    }

    // 6. Text node
    let nextLt = html.indexOf("<", i);
    if (nextLt === -1) {
      nextLt = len;
    } else if (nextLt === i) {
      nextLt = html.indexOf("<", i + 1);
      if (nextLt === -1) nextLt = len;
    }
    const textChunk = html.slice(i, nextLt);
    i = nextLt;
    if (textChunk.length > 0) {
      const currentParent = stack[stack.length - 1] ?? root;
      const lastChild =
        currentParent.children[currentParent.children.length - 1];
      if (lastChild && "text" in lastChild) {
        lastChild.text += textChunk;
      } else {
        currentParent.children.push({ text: textChunk });
      }
    }
  }

  return root;
}

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  mdash: "—",
  ndash: "–",
  hellip: "…",
  euro: "€",
  pound: "£",
  copy: "©",
  middot: "·",
  rsquo: "’",
  lsquo: "‘",
  rdquo: "”",
  ldquo: "“",
};

export function decodeHtmlEntities(text: string): string {
  return text.replace(
    /&(?:#x([0-9a-fA-F]+)|#([0-9]+)|([a-zA-Z0-9]+));?/g,
    (match, hex: string | undefined, dec: string | undefined, named: string | undefined) => {
      if (hex !== undefined) {
        const code = parseInt(hex, 16);
        if (!Number.isNaN(code) && code >= 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return match;
          }
        }
        return match;
      }
      if (dec !== undefined) {
        const code = parseInt(dec, 10);
        if (!Number.isNaN(code) && code >= 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return match;
          }
        }
        return match;
      }
      if (named !== undefined) {
        const replacement = NAMED_ENTITIES[named.toLowerCase()];
        if (replacement !== undefined) {
          return replacement;
        }
      }
      return match;
    }
  );
}

function collectText(node: HtmlNode): string {
  if ("text" in node) {
    return node.text;
  }
  if (node.tag === "br") {
    return " ";
  }
  let inner = "";
  for (const child of node.children) {
    inner += collectText(child);
  }
  if (BLOCK_ELEMENTS.has(node.tag)) {
    return ` ${inner} `;
  }
  return inner;
}

export function textOf(node: HtmlNode): string {
  const raw = collectText(node);
  const decoded = decodeHtmlEntities(raw);
  return decoded.replace(/\s+/g, " ").trim();
}

export function walk(node: HtmlNode, visit: (node: HtmlNode) => void): void {
  visit(node);
  if ("children" in node) {
    for (const child of node.children) {
      walk(child, visit);
    }
  }
}

export function findAll(
  node: HtmlNode,
  predicate: (element: HtmlElement) => boolean
): HtmlElement[] {
  const matches: HtmlElement[] = [];
  walk(node, (current) => {
    if ("tag" in current && predicate(current)) {
      matches.push(current);
    }
  });
  return matches;
}
