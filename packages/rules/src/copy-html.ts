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
]);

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
    const rawTagMatch = html.slice(i).match(/^<\s*(script|style)\b([^>]*)>/i);
    if (rawTagMatch && rawTagMatch[1]) {
      const tagName = rawTagMatch[1].toLowerCase();
      const tagOpenLen = rawTagMatch[0].length;
      const tagAttrsStr = rawTagMatch[2] ?? "";
      if (tagAttrsStr.trim().endsWith("/")) {
        // Self-closing tag
        i += tagOpenLen;
        continue;
      }
      const closeRegex = new RegExp(`</\\s*${tagName}\\s*>`, "i");
      const sub = html.slice(i + tagOpenLen);
      const closeMatch = sub.match(closeRegex);
      if (closeMatch && closeMatch.index !== undefined) {
        i = i + tagOpenLen + closeMatch.index + closeMatch[0].length;
      } else {
        i = len;
      }
      continue;
    }

    // 4. End tag: </tag>
    const endTagMatch = html.slice(i).match(/^<\/\s*([a-zA-Z0-9:-]+)[^>]*>/);
    if (endTagMatch && endTagMatch[1]) {
      const closingTag = endTagMatch[1].toLowerCase();
      i += endTagMatch[0].length;

      // Find nearest open element with that tag (elements left open in between are closed)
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
      // If not found, stray end tag: ignored!
      continue;
    }

    // 5. Start tag: <tag ...>
    const startTagMatch = html.slice(i).match(/^<\s*([a-zA-Z0-9:-]+)/);
    if (startTagMatch && startTagMatch[1]) {
      const tagName = startTagMatch[1].toLowerCase();
      let pos = i + startTagMatch[0].length;
      const attrs: Record<string, string> = {};
      let isSelfClosing = false;

      while (pos < len) {
        // Skip whitespace
        while (pos < len) {
          const c = html[pos];
          if (c === undefined || !/\s/.test(c)) break;
          pos++;
        }
        if (pos >= len) break;

        const ch = html[pos];
        if (ch === "/") {
          isSelfClosing = true;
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
          const c = html[pos];
          if (c === undefined || /[\s=/!>]/.test(c)) break;
          pos++;
        }
        const attrName = html.slice(nameStart, pos).toLowerCase();
        if (attrName.length === 0) {
          pos++;
          continue;
        }

        // Skip whitespace
        while (pos < len) {
          const c = html[pos];
          if (c === undefined || !/\s/.test(c)) break;
          pos++;
        }

        if (pos < len && html[pos] === "=") {
          pos++; // skip '='
          while (pos < len) {
            const c = html[pos];
            if (c === undefined || !/\s/.test(c)) break;
            pos++;
          }
          if (pos < len) {
            const quote = html[pos];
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
            } else {
              // Unquoted value
              const valStart = pos;
              while (pos < len) {
                const c = html[pos];
                if (c === undefined || /[\s>]/.test(c)) break;
                if (c === "/" && html[pos + 1] === ">") break;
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

      i = pos;
      const element: HtmlElement = { tag: tagName, attrs, children: [] };
      const currentParent = stack[stack.length - 1] ?? root;
      currentParent.children.push(element);

      if (!VOID_ELEMENTS.has(tagName) && !isSelfClosing) {
        stack.push(element);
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
      currentParent.children.push({ text: textChunk });
    }
  }

  return root;
}

export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/&copy;/gi, "©")
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) => {
      try {
        const code = parseInt(hex, 16);
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    })
    .replace(/&#([0-9]+);?/g, (_, dec: string) => {
      try {
        const code = parseInt(dec, 10);
        return String.fromCodePoint(code);
      } catch {
        return "";
      }
    });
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
