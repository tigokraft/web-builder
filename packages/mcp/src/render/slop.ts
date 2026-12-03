import type { SlopFindings } from "@design-agent/rules";

/**
 * In-page detector for Layer 2 AI-slop patterns and art-direction exception
 * tags. Serialized into the page by page.evaluate, so every helper and constant
 * lives inside the function. Elements inside data-design-agent-chrome are
 * harness chrome and never reported.
 */
export function collectSlopFindings(): SlopFindings {
  const MAX_FINDINGS = 20;
  const SAMPLE_LENGTH = 40;
  const SKIP_TAGS = new Set(["script", "style", "template", "noscript"]);
  const EYEBROW_NUMBER_RE =
    /^(?:\(0\d\)|0\d(?!:\d{2}))(?:$|\s*[\u2014\u2013\-/.\u00B7|:])/;

  const findings: SlopFindings = {
    sideTabStripes: [],
    glowShadows: [],
    gradientText: [],
    eyebrowNumbers: [],
    trailingArrows: [],
    spacingValues: [],
    spacedElementCount: 0,
    threeColumnRows: [],
    exceptions: [],
  };

  const root =
    document.querySelector<HTMLElement>("[data-design-agent-root]") ||
    document.body;
  if (
    !root ||
    root.hasAttribute("data-design-agent-chrome") ||
    root.closest("[data-design-agent-chrome]") !== null
  ) {
    return findings;
  }

  function textSample(el: Element): string {
    return (el.textContent ?? "").trim().slice(0, SAMPLE_LENGTH);
  }

  interface Rgba {
    r: number;
    g: number;
    b: number;
    a: number;
  }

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

  function parseRgbAlpha(colorStr: string): Rgba | null {
    const s = colorStr.trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") {
      return null;
    }
    const match = s.match(
      /^rgba?\(\s*([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)(?:\s*[,/]\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (!match) {
      return canvasRgba(s);
    }
    const r = parseFloat(match[1] ?? "0");
    const g = parseFloat(match[2] ?? "0");
    const b = parseFloat(match[3] ?? "0");
    let a = 1;
    if (match[4] !== undefined) {
      a = parseFloat(match[4]);
      if (match[5] === "%") {
        a /= 100;
      }
    }
    if (
      !Number.isFinite(r) ||
      !Number.isFinite(g) ||
      !Number.isFinite(b) ||
      !Number.isFinite(a)
    ) {
      return null;
    }
    return { r, g, b, a };
  }

  function srgbToLinear(c255: number): number {
    const c = c255 / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function oklchChromaFromRgba(rgba: Rgba): number {
    if (rgba.a <= 0) {
      return 0;
    }
    const r = srgbToLinear(rgba.r);
    const g = srgbToLinear(rgba.g);
    const b = srgbToLinear(rgba.b);

    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);

    const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
    const bOk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

    return Math.sqrt(a * a + bOk * bOk);
  }

  function oklchChroma(colorStr: string): number {
    const rgba = parseRgbAlpha(colorStr);
    if (!rgba) {
      return 0;
    }
    return oklchChromaFromRgba(rgba);
  }

  function splitTopLevelCommas(str: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charAt(i);
      if (ch === "(") {
        depth++;
      } else if (ch === ")" && depth > 0) {
        depth--;
      } else if (ch === "," && depth === 0) {
        const piece = str.slice(start, i).trim();
        if (piece.length > 0) {
          parts.push(piece);
        }
        start = i + 1;
      }
    }
    const tail = str.slice(start).trim();
    if (tail.length > 0) {
      parts.push(tail);
    }
    return parts;
  }

  function isVisibleElement(el: Element): boolean {
    if (
      el.hasAttribute("data-design-agent-chrome") ||
      el.closest("[data-design-agent-chrome]") !== null
    ) {
      return false;
    }
    if (SKIP_TAGS.has(el.tagName.toLowerCase())) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility !== "visible") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  const spacingSet = new Set<number>();

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      const el = node as Element;
      if (
        el.hasAttribute("data-design-agent-chrome") ||
        el.closest("[data-design-agent-chrome]") !== null
      ) {
        return NodeFilter.FILTER_REJECT;
      }
      if (SKIP_TAGS.has(el.tagName.toLowerCase())) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  for (
    let node = walker.nextNode();
    node !== null;
    node = walker.nextNode()
  ) {
    const el = node as Element;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility !== "visible") {
      continue;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      continue;
    }

    if (findings.sideTabStripes.length < MAX_FINDINGS) {
      const topW = parseFloat(style.borderTopWidth) || 0;
      const rightW = parseFloat(style.borderRightWidth) || 0;
      const bottomW = parseFloat(style.borderBottomWidth) || 0;
      const leftW = parseFloat(style.borderLeftWidth) || 0;

      let stripeWidth = 0;
      let stripeColor = "";
      if (
        leftW >= 3 &&
        style.borderLeftStyle !== "none" &&
        style.borderLeftStyle !== "hidden" &&
        topW < 1 &&
        rightW < 1 &&
        bottomW < 1
      ) {
        stripeWidth = leftW;
        stripeColor = style.borderLeftColor;
      } else if (
        rightW >= 3 &&
        style.borderRightStyle !== "none" &&
        style.borderRightStyle !== "hidden" &&
        topW < 1 &&
        leftW < 1 &&
        bottomW < 1
      ) {
        stripeWidth = rightW;
        stripeColor = style.borderRightColor;
      }

      if (stripeWidth > 0) {
        const radii = [
          style.borderTopLeftRadius,
          style.borderTopRightRadius,
          style.borderBottomRightRadius,
          style.borderBottomLeftRadius,
        ];
        const hasRadius = radii.some((val) =>
          val.split(/\s+/).some((part) => (parseFloat(part) || 0) > 0)
        );
        if (hasRadius) {
          const chroma = oklchChroma(stripeColor);
          if (chroma >= 0.08) {
            findings.sideTabStripes.push({
              text: textSample(el),
              widthPx: stripeWidth,
              chroma,
            });
          }
        }
      }
    }

    if (
      findings.glowShadows.length < MAX_FINDINGS &&
      style.boxShadow &&
      style.boxShadow !== "none"
    ) {
      const shadows = splitTopLevelCommas(style.boxShadow);
      for (const shadow of shadows) {
        const colorMatch = shadow.match(
          /\b(?:rgba?|oklch|oklab|lab|lch|hsla?|color)\([^)]*\)/i
        );
        if (!colorMatch) {
          continue;
        }
        const rgba = parseRgbAlpha(colorMatch[0]);
        if (!rgba || rgba.a < 0.15) {
          continue;
        }
        const chroma = oklchChromaFromRgba(rgba);
        if (chroma <= 0.04) {
          continue;
        }
        const rest = shadow.replace(colorMatch[0], " ").trim();
        const lengthTokens = rest
          .split(/\s+/)
          .filter((tok) => tok.length > 0 && tok.toLowerCase() !== "inset");
        const blurToken = lengthTokens[2];
        if (blurToken === undefined) {
          continue;
        }
        const blurPx = parseFloat(blurToken) || 0;
        if (blurPx >= 8) {
          findings.glowShadows.push({
            text: textSample(el),
            chroma,
          });
          break;
        }
      }
    }

    if (findings.gradientText.length < MAX_FINDINGS) {
      const bgClip = style.backgroundClip.toLowerCase();
      const webkitBgClip = style
        .getPropertyValue("-webkit-background-clip")
        .toLowerCase();
      const bgImage = style.backgroundImage.toLowerCase();
      if (
        (bgClip === "text" || webkitBgClip === "text") &&
        bgImage.includes("gradient")
      ) {
        findings.gradientText.push({ text: textSample(el) });
      }
    }

    if (
      findings.eyebrowNumbers.length < MAX_FINDINGS &&
      el.closest("time") === null
    ) {
      let hasDirectText = false;
      for (let c = el.firstChild; c !== null; c = c.nextSibling) {
        if (c.nodeType === 3 && (c.nodeValue ?? "").trim().length > 0) {
          hasDirectText = true;
          break;
        }
      }
      if (hasDirectText) {
        const trimmed = (el.textContent ?? "").trim();
        if (
          trimmed.length > 0 &&
          trimmed.length <= 60 &&
          EYEBROW_NUMBER_RE.test(trimmed)
        ) {
          findings.eyebrowNumbers.push({ text: textSample(el) });
        }
      }
    }

    if (findings.trailingArrows.length < MAX_FINDINGS) {
      const tag = el.tagName.toLowerCase();
      if (
        tag === "a" ||
        tag === "button" ||
        el.getAttribute("role") === "button"
      ) {
        const trimmed = (el.textContent ?? "").trim();
        const endsWithTwoChar = trimmed.endsWith("->") && trimmed.length > 2;
        const endsWithOneChar =
          (trimmed.endsWith("\u2192") ||
            trimmed.endsWith("\u2197") ||
            trimmed.endsWith("\u203A") ||
            trimmed.endsWith("\u00BB")) &&
          trimmed.length > 1;
        if (endsWithTwoChar || endsWithOneChar) {
          findings.trailingArrows.push({ text: textSample(el) });
        }
      }
    }

    const spacingRaw = [
      style.paddingTop,
      style.paddingRight,
      style.paddingBottom,
      style.paddingLeft,
      style.rowGap,
      style.columnGap,
      style.marginTop,
      style.marginBottom,
    ];
    let hasPositiveSpacing = false;
    for (const raw of spacingRaw) {
      const parsed = parseFloat(raw);
      if (!Number.isFinite(parsed)) {
        continue;
      }
      const rounded = Math.round(parsed);
      if (rounded > 0) {
        spacingSet.add(rounded);
        hasPositiveSpacing = true;
      }
    }
    if (hasPositiveSpacing) {
      findings.spacedElementCount++;
    }

    if (
      findings.exceptions.length < MAX_FINDINGS &&
      el.hasAttribute("data-art-exception")
    ) {
      findings.exceptions.push({
        kind: (el.getAttribute("data-art-exception") ?? "").trim(),
        text: textSample(el),
      });
    }
  }

  findings.spacingValues = Array.from(spacingSet)
    .sort((a, b) => a - b)
    .slice(0, MAX_FINDINGS);

  function visibleElementChildren(parent: Element): Element[] {
    const out: Element[] = [];
    for (let i = 0; i < parent.children.length; i++) {
      const child = parent.children[i];
      if (child && isVisibleElement(child)) {
        out.push(child);
      }
    }
    return out;
  }

  function hasCardSurface(el: Element): boolean {
    const cs = window.getComputedStyle(el);
    const bg = parseRgbAlpha(cs.backgroundColor);
    if (bg !== null && bg.a > 0) {
      return true;
    }
    if (cs.boxShadow !== "none" && cs.boxShadow !== "") {
      return true;
    }
    const borders: Array<[string, string, string]> = [
      [cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
      [cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor],
      [cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor],
      [cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor],
    ];
    for (const [wStr, bStyle, bColor] of borders) {
      const w = parseFloat(wStr) || 0;
      if (w >= 1 && bStyle !== "none" && bStyle !== "hidden") {
        const bc = parseRgbAlpha(bColor);
        if (bc !== null && bc.a > 0) {
          return true;
        }
      }
    }
    return false;
  }

  function isThreeColumnCardRow(
    container: Element,
    sectionWidth: number
  ): boolean {
    const children = visibleElementChildren(container);
    if (children.length !== 3) {
      return false;
    }
    const c0 = children[0];
    const c1 = children[1];
    const c2 = children[2];
    if (!c0 || !c1 || !c2) {
      return false;
    }
    const r0 = c0.getBoundingClientRect();
    const r1 = c1.getBoundingClientRect();
    const r2 = c2.getBoundingClientRect();

    const topDiff =
      Math.max(r0.top, r1.top, r2.top) - Math.min(r0.top, r1.top, r2.top);
    if (topDiff > 4) {
      return false;
    }
    const widthDiff =
      Math.max(r0.width, r1.width, r2.width) -
      Math.min(r0.width, r1.width, r2.width);
    if (widthDiff > 4) {
      return false;
    }
    const minCardWidth = sectionWidth * 0.2;
    if (
      r0.width < minCardWidth ||
      r1.width < minCardWidth ||
      r2.width < minCardWidth
    ) {
      return false;
    }
    return hasCardSurface(c0) && hasCardSurface(c1) && hasCardSurface(c2);
  }

  let sections = visibleElementChildren(root);
  if (sections.length === 1 && sections[0]) {
    const inner = visibleElementChildren(sections[0]);
    if (inner.length > 1) {
      sections = inner;
    }
  }

  for (
    let sectionIndex = 0;
    sectionIndex < sections.length &&
    findings.threeColumnRows.length < MAX_FINDINGS;
    sectionIndex++
  ) {
    const section = sections[sectionIndex];
    if (!section) {
      continue;
    }
    const sectionWidth = section.getBoundingClientRect().width;
    if (sectionWidth <= 0) {
      continue;
    }
    if (isThreeColumnCardRow(section, sectionWidth)) {
      findings.threeColumnRows.push({ sectionIndex });
      continue;
    }
    const descWalker = document.createTreeWalker(
      section,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode(node: Node): number {
          const el = node as Element;
          if (
            el.hasAttribute("data-design-agent-chrome") ||
            el.closest("[data-design-agent-chrome]") !== null
          ) {
            return NodeFilter.FILTER_REJECT;
          }
          if (SKIP_TAGS.has(el.tagName.toLowerCase())) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      }
    );
    for (
      let desc = descWalker.nextNode();
      desc !== null;
      desc = descWalker.nextNode()
    ) {
      const descEl = desc as Element;
      if (!isVisibleElement(descEl)) {
        continue;
      }
      if (isThreeColumnCardRow(descEl, sectionWidth)) {
        findings.threeColumnRows.push({ sectionIndex });
        break;
      }
    }
  }

  return findings;
}
