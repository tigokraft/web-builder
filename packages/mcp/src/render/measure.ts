import type {
  MeasuredElement,
  MeasuredLayout,
  MeasuredSection,
} from "@design-agent/rules";

export interface MeasureDocumentOptions {
  isComponent?: boolean;
}

export function measureDocument(
  options?: MeasureDocumentOptions
): MeasuredLayout {
  try {
    window.scrollTo(0, 0);
  } catch {
    // ignore
  }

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

  if (
    !root ||
    root.hasAttribute("data-design-agent-chrome") ||
    root.closest("[data-design-agent-chrome]") !== null
  ) {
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

  let colorCtx: CanvasRenderingContext2D | null | undefined;
  /** Reads any CSS color (oklch, oklab, lab, color()) as 8-bit sRGB through a 1px canvas. */
  function canvasRgba(color: string): { r: number; g: number; b: number; a: number } | null {
    if (colorCtx === undefined) {
      const canvas = document.createElement("canvas");
      canvas.width = 1;
      canvas.height = 1;
      colorCtx = canvas.getContext("2d", { willReadFrequently: true });
    }
    if (!colorCtx) return null;
    colorCtx.fillStyle = "#010203";
    const sentinel = colorCtx.fillStyle;
    colorCtx.fillStyle = color;
    if (colorCtx.fillStyle === sentinel && !/^#010203$/i.test(color.trim())) return null;
    colorCtx.clearRect(0, 0, 1, 1);
    colorCtx.fillRect(0, 0, 1, 1);
    const d = colorCtx.getImageData(0, 0, 1, 1).data;
    return { r: d[0] ?? 0, g: d[1] ?? 0, b: d[2] ?? 0, a: (d[3] ?? 0) / 255 };
  }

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
    const rgba = canvasRgba(str);
    if (rgba) {
      return `#${toHex(rgba.r)}${toHex(rgba.g)}${toHex(rgba.b)}`;
    }
    return str;
  }

  function isTransparentColor(c: string): boolean {
    if (!c || c === "transparent") return true;
    if (/\/\s*0(?:\.0+)?%?\s*\)$/.test(c)) return true;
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
  const candidateBoxes: Array<{
    el: HTMLElement;
    x: number;
    width: number;
    kind: "text" | "media";
  }> = [];

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      const el = node as Element;
      if (
        el.hasAttribute("data-design-agent-chrome") ||
        el.closest("[data-design-agent-chrome]") !== null
      ) {
        return NodeFilter.FILTER_REJECT;
      }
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
      candidateBoxes.push({
        el,
        x: rect.left,
        width,
        kind: "media",
      });
      currentNode = walker.nextNode();
      continue;
    }

    let hasEmittedText = false;
    for (let child = el.firstChild; child !== null; child = child.nextSibling) {
      if (child.nodeType === 3 /* Node.TEXT_NODE */) {
        const val = child.nodeValue ?? "";
        if (val.trim().length === 0) {
          continue;
        }
        const range = document.createRange();
        range.selectNodeContents(child);
        const rects = range.getClientRects();
        const fontSize = parseFloat(style.fontSize) || 0;
        const color = rgbOrRgbaToHex(style.color);
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (!r || r.width <= 0 || r.height <= 0) {
            continue;
          }
          elements.push({
            x: r.left + scrollX,
            y: r.top + scrollY,
            width: r.width,
            height: r.height,
            kind: "text",
            fontSize,
            color,
            text: val.trim(),
          });
          candidateBoxes.push({
            el,
            x: r.left,
            width: r.width,
            kind: "text",
          });
          hasEmittedText = true;
        }
      }
    }

    if (hasEmittedText) {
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

  const rawSectionEls: HTMLElement[] = [];
  if (root.hasAttribute("data-section")) {
    rawSectionEls.push(root);
  }
  rawSectionEls.push(
    ...Array.from(root.querySelectorAll<HTMLElement>("[data-section]"))
  );
  const sectionEls = rawSectionEls.filter((el) => {
    if (
      el.hasAttribute("data-design-agent-chrome") ||
      el.closest("[data-design-agent-chrome]") !== null
    ) {
      return false;
    }
    if (
      el.parentElement &&
      el.parentElement.closest("[data-section]") !== null
    ) {
      return false;
    }
    const secStyle = window.getComputedStyle(el);
    if (secStyle.display === "none" || secStyle.visibility !== "visible") {
      return false;
    }
    if (secStyle.position === "fixed") {
      return false;
    }
    return true;
  });

  const layout: MeasuredLayout = {
    viewport,
    documentHeight,
    elements,
  };

  if (!options?.isComponent && sectionEls.length > 0) {
    const sections: MeasuredSection[] = [];
    for (const secEl of sectionEls) {
      const id = secEl.getAttribute("data-section") || secEl.id || "";
      const secRect = secEl.getBoundingClientRect();
      const top = secRect.top + scrollY;
      const height = secRect.height;

      let contentLeft: number | null = null;
      let contentRight: number | null = null;

      for (const box of candidateBoxes) {
        if (!secEl.contains(box.el)) {
          continue;
        }
        if (box.kind === "media" && box.width >= 0.98 * viewport.width) {
          continue;
        }
        const right = box.x + box.width;
        if (contentLeft === null || box.x < contentLeft) {
          contentLeft = box.x;
        }
        if (contentRight === null || right > contentRight) {
          contentRight = right;
        }
      }

      sections.push({
        id,
        top,
        height,
        contentLeft,
        contentRight,
      });
    }

    layout.sections = sections;
  }

  return layout;
}
