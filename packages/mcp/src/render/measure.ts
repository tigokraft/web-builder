import type { MeasuredElement, MeasuredLayout } from "@design-agent/rules";

export function measureDocument(): MeasuredLayout {
  const root =
    document.querySelector<HTMLElement>("[data-design-agent-root]") ||
    document.body;

  const docEl = document.documentElement;
  const body = document.body;

  const documentHeight = Math.max(
    body ? body.scrollHeight : 0,
    docEl ? docEl.scrollHeight : 0
  );

  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
  };

  if (!root) {
    return {
      viewport,
      documentHeight,
      elements: [],
    };
  }

  const scrollX =
    window.scrollX !== undefined
      ? window.scrollX
      : window.pageXOffset !== undefined
        ? window.pageXOffset
        : (docEl?.scrollLeft || body?.scrollLeft || 0);

  const scrollY =
    window.scrollY !== undefined
      ? window.scrollY
      : window.pageYOffset !== undefined
        ? window.pageYOffset
        : (docEl?.scrollTop || body?.scrollTop || 0);

  function toHex(n: number): string {
    const hex = Math.round(n).toString(16);
    return hex.length === 1 ? "0" + hex : hex;
  }

  function rgbOrRgbaToHex(colorStr: string): string {
    const str = colorStr.trim().toLowerCase();
    if (str.startsWith("#")) {
      return str;
    }
    const match = str.match(
      /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)\s*[, ]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*(\d+(?:\.\d+)?))?\s*\)$/
    );
    if (match) {
      const r = toHex(parseFloat(match[1] || "0"));
      const g = toHex(parseFloat(match[2] || "0"));
      const b = toHex(parseFloat(match[3] || "0"));
      return `#${r}${g}${b}`;
    }
    return str;
  }

  function isTransparentColor(c: string): boolean {
    if (!c || c === "transparent") return true;
    if (c === "rgba(0, 0, 0, 0)") return true;
    if (/rgba?\s*\([^)]*?,\s*0(?:\.0+)?\s*\)/i.test(c)) return true;
    if (/rgba?\s*\([^/)]+\/\s*0(?:\.0+)?\s*\)/i.test(c)) return true;
    return false;
  }

  const SKIP_TAGS = new Set(["script", "style", "template", "noscript"]);
  const MEDIA_TAGS = new Set([
    "img",
    "svg",
    "video",
    "canvas",
    "picture",
    "input",
    "textarea",
    "select",
  ]);

  const elements: MeasuredElement[] = [];

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      const el = node as Element;
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) {
        return NodeFilter.FILTER_REJECT;
      }
      if (tag !== "svg" && el.closest("svg") !== null) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let currentNode: Node | null = walker.nextNode();
  while (currentNode) {
    const el = currentNode as HTMLElement;
    const style = window.getComputedStyle(el);

    if (style.display === "none" || style.visibility !== "visible") {
      currentNode = walker.nextNode();
      continue;
    }

    const parsedOpacity = parseFloat(style.opacity);
    if (!isNaN(parsedOpacity) && parsedOpacity <= 0) {
      currentNode = walker.nextNode();
      continue;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      currentNode = walker.nextNode();
      continue;
    }

    const tag = el.tagName.toLowerCase();
    const x = rect.left + scrollX;
    const y = rect.top + scrollY;
    const width = rect.width;
    const height = rect.height;

    if (MEDIA_TAGS.has(tag)) {
      elements.push({
        x,
        y,
        width,
        height,
        kind: "media",
      });
      currentNode = walker.nextNode();
      continue;
    }

    let hasDirectText = false;
    let textStr = "";
    for (let child = el.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType === 3 /* Node.TEXT_NODE */) {
        const val = child.nodeValue ?? "";
        if (val.trim().length > 0) {
          hasDirectText = true;
          textStr += (textStr ? " " : "") + val.trim();
        }
      }
    }

    if (hasDirectText) {
      const fontSize = parseFloat(style.fontSize) || 0;
      const color = rgbOrRgbaToHex(style.color);
      elements.push({
        x,
        y,
        width,
        height,
        kind: "text",
        fontSize,
        color,
        text: textStr,
      });
      currentNode = walker.nextNode();
      continue;
    }

    const hasNonTransparentBg = !isTransparentColor(style.backgroundColor);
    const topW = parseFloat(style.borderTopWidth) || 0;
    const rightW = parseFloat(style.borderRightWidth) || 0;
    const bottomW = parseFloat(style.borderBottomWidth) || 0;
    const leftW = parseFloat(style.borderLeftWidth) || 0;
    const hasBorderWidth = topW > 0 || rightW > 0 || bottomW > 0 || leftW > 0;
    const hasBorderStyle =
      (topW > 0 && style.borderTopStyle !== "none" && style.borderTopStyle !== "hidden") ||
      (rightW > 0 && style.borderRightStyle !== "none" && style.borderRightStyle !== "hidden") ||
      (bottomW > 0 && style.borderBottomStyle !== "none" && style.borderBottomStyle !== "hidden") ||
      (leftW > 0 && style.borderLeftStyle !== "none" && style.borderLeftStyle !== "hidden");
    const hasVisibleBorder =
      hasBorderWidth &&
      hasBorderStyle &&
      (!isTransparentColor(style.borderTopColor) ||
        !isTransparentColor(style.borderRightColor) ||
        !isTransparentColor(style.borderBottomColor) ||
        !isTransparentColor(style.borderLeftColor));

    if (hasNonTransparentBg || hasVisibleBorder) {
      elements.push({
        x,
        y,
        width,
        height,
        kind: "box",
      });
    }

    currentNode = walker.nextNode();
  }

  return {
    viewport,
    documentHeight,
    elements,
  };
}
