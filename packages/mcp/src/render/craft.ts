import type {
  CraftBox,
  CraftDivider,
  CraftFindings,
  CraftFont,
  CraftIcon,
  CraftShadow,
  CraftShadowLayer,
  CraftText,
  Sides,
} from "@design-agent/rules";

/**
 * In-page collector for rendered spatial, typographic, surface, and control
 * craft measurements. Serialized into the page by page.evaluate, so every
 * helper and constant lives inside the function. Elements inside
 * data-design-agent-chrome are harness chrome and never reported.
 */
export function collectCraftFindings(): CraftFindings {
  const MAX_BOXES = 1500;
  const MAX_TEXTS = 1000;
  const MAX_DIVIDERS = 500;
  const MAX_CLIPPED_OVERLAYS = 50;
  const SAMPLE_LENGTH = 40;
  const MAX_RADIUS = 9999;
  const LINE_TOP_TOLERANCE_PX = 2;
  const SKIP_TAGS = new Set(["script", "style", "template", "noscript", "br"]);
  const CONTROL_CLASS_RE =
    /(?:^|[^a-zA-Z])(?:badge|tag|chip|pill)(?:[^a-zA-Z]|$)|(?:Badge|Tag|Chip|Pill)(?:[^a-z]|$)/;
  const OVERLAY_CLASS_RE = /(?:popover|dropdown|tooltip)/i;
  const OVERLAY_ROLES = new Set(["menu", "listbox", "tooltip", "dialog"]);
  const NUMERIC_CHAR_RE = /[\d\p{Sc}%+\-\u2212,.:]/u;

  let viewportWidth = 0;
  let viewportHeight = 0;
  try {
    viewportWidth = window.innerWidth || 0;
    viewportHeight = window.innerHeight || 0;
  } catch {
    // ignore
  }

  const findings: CraftFindings = {
    viewport: { width: viewportWidth, height: viewportHeight },
    boxes: [],
    texts: [],
    dividers: [],
    clippedOverlays: [],
  };

  let root: HTMLElement | null = null;
  try {
    root =
      document.querySelector<HTMLElement>("[data-design-agent-root]") ||
      document.body;
    if (
      !root ||
      root.hasAttribute("data-design-agent-chrome") ||
      root.closest("[data-design-agent-chrome]") !== null
    ) {
      return findings;
    }
  } catch {
    return findings;
  }

  const safeRoot = root;
  const docEl = document.documentElement;
  const body = document.body;
  let scrollX = 0;
  let scrollY = 0;
  try {
    scrollX =
      window.scrollX !== undefined
        ? window.scrollX
        : window.pageXOffset !== undefined
          ? window.pageXOffset
          : (docEl?.scrollLeft || body?.scrollLeft || 0);
    scrollY =
      window.scrollY !== undefined
        ? window.scrollY
        : window.pageYOffset !== undefined
          ? window.pageYOffset
          : (docEl?.scrollTop || body?.scrollTop || 0);
  } catch {
    // ignore
  }

  function roundHalf(n: number): number {
    return Number.isFinite(n) ? Math.round(n * 2) / 2 : 0;
  }

  function collapseText(raw: string): string {
    return raw.replace(/\s+/g, " ").trim();
  }

  function textSample(raw: string): string {
    return collapseText(raw).slice(0, SAMPLE_LENGTH);
  }

  function parsePx(raw: string): number {
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : 0;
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

  function splitTopLevelWhitespace(str: string): string[] {
    const parts: string[] = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charAt(i);
      if (ch === "(") {
        if (start === -1) start = i;
        depth++;
      } else if (ch === ")") {
        if (depth > 0) depth--;
      } else if (/\s/.test(ch) && depth === 0) {
        if (start !== -1) {
          parts.push(str.slice(start, i));
          start = -1;
        }
      } else if (start === -1) {
        start = i;
      }
    }
    if (start !== -1) {
      parts.push(str.slice(start));
    }
    return parts;
  }

  interface ParsedColor {
    L: number;
    chroma: number;
    alpha: number;
  }

  function srgbToLinear(c255: number): number {
    const c = c255 / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function oklabFromLinearSrgb(
    r: number,
    g: number,
    b: number,
    alpha: number
  ): ParsedColor {
    const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
    const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
    const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

    const l_ = Math.cbrt(l);
    const m_ = Math.cbrt(m);
    const s_ = Math.cbrt(s);

    const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
    const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
    const bOk = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;

    return {
      L,
      chroma: Math.sqrt(a * a + bOk * bOk),
      alpha,
    };
  }

  function parseAlphaToken(
    numStr: string | undefined,
    pctStr: string | undefined
  ): number {
    if (numStr === undefined) {
      return 1;
    }
    let a = parseFloat(numStr);
    if (!Number.isFinite(a)) {
      return 1;
    }
    if (pctStr === "%") {
      a /= 100;
    }
    return Math.max(0, Math.min(1, a));
  }

  function parseColor(colorStr: string): ParsedColor | null {
    const s = colorStr.trim().toLowerCase();
    if (!s || s === "transparent" || s === "none") {
      return null;
    }

    const rgbMatch = s.match(
      /^rgba?\(\s*([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)\s*[, ]\s*([+-]?\d+(?:\.\d+)?)(?:\s*[,/]\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (rgbMatch) {
      const r = parseFloat(rgbMatch[1] ?? "0");
      const g = parseFloat(rgbMatch[2] ?? "0");
      const b = parseFloat(rgbMatch[3] ?? "0");
      const alpha = parseAlphaToken(rgbMatch[4], rgbMatch[5]);
      if (
        !Number.isFinite(r) ||
        !Number.isFinite(g) ||
        !Number.isFinite(b) ||
        !Number.isFinite(alpha)
      ) {
        return null;
      }
      return oklabFromLinearSrgb(
        srgbToLinear(r),
        srgbToLinear(g),
        srgbToLinear(b),
        alpha
      );
    }

    const srgbMatch = s.match(
      /^color\(\s*srgb\s+([+-]?\d*(?:\.\d+)?)\s+([+-]?\d*(?:\.\d+)?)\s+([+-]?\d*(?:\.\d+)?)(?:\s*\/\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (srgbMatch) {
      const r = parseFloat(srgbMatch[1] ?? "0") * 255;
      const g = parseFloat(srgbMatch[2] ?? "0") * 255;
      const b = parseFloat(srgbMatch[3] ?? "0") * 255;
      const alpha = parseAlphaToken(srgbMatch[4], srgbMatch[5]);
      if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
        return null;
      }
      return oklabFromLinearSrgb(
        srgbToLinear(r),
        srgbToLinear(g),
        srgbToLinear(b),
        alpha
      );
    }

    const oklchMatch = s.match(
      /^oklch\(\s*([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)\s+[^\s/)]+(?:\s*\/\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (oklchMatch) {
      let L = parseFloat(oklchMatch[1] ?? "0");
      if (oklchMatch[2] === "%") L /= 100;
      let C = parseFloat(oklchMatch[3] ?? "0");
      if (oklchMatch[4] === "%") C = (C / 100) * 0.4;
      const alpha = parseAlphaToken(oklchMatch[5], oklchMatch[6]);
      if (!Number.isFinite(L) || !Number.isFinite(C)) {
        return null;
      }
      return { L, chroma: Math.max(0, C), alpha };
    }

    const oklabMatch = s.match(
      /^oklab\(\s*([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)(?:\s*\/\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (oklabMatch) {
      let L = parseFloat(oklabMatch[1] ?? "0");
      if (oklabMatch[2] === "%") L /= 100;
      let a = parseFloat(oklabMatch[3] ?? "0");
      if (oklabMatch[4] === "%") a = (a / 100) * 0.4;
      let b = parseFloat(oklabMatch[5] ?? "0");
      if (oklabMatch[6] === "%") b = (b / 100) * 0.4;
      const alpha = parseAlphaToken(oklabMatch[7], oklabMatch[8]);
      if (!Number.isFinite(L) || !Number.isFinite(a) || !Number.isFinite(b)) {
        return null;
      }
      return { L, chroma: Math.sqrt(a * a + b * b), alpha };
    }

    return null;
  }

  const styleCache = new Map<Element, CSSStyleDeclaration | null>();
  function styleOf(el: Element): CSSStyleDeclaration | null {
    if (styleCache.has(el)) {
      return styleCache.get(el) ?? null;
    }
    let cs: CSSStyleDeclaration | null = null;
    try {
      cs = window.getComputedStyle(el);
    } catch {
      cs = null;
    }
    styleCache.set(el, cs);
    return cs;
  }

  const rectCache = new Map<Element, DOMRect | null>();
  function rectOf(el: Element): DOMRect | null {
    if (rectCache.has(el)) {
      return rectCache.get(el) ?? null;
    }
    let rect: DOMRect | null = null;
    try {
      rect = el.getBoundingClientRect();
    } catch {
      rect = null;
    }
    rectCache.set(el, rect);
    return rect;
  }

  function isChromeOrSkipped(el: Element): boolean {
    try {
      if (
        el.hasAttribute("data-design-agent-chrome") ||
        el.closest("[data-design-agent-chrome]") !== null
      ) {
        return true;
      }
      const tag = el.tagName.toLowerCase();
      if (SKIP_TAGS.has(tag)) {
        return true;
      }
      if (el.parentElement !== null && el.parentElement.closest("svg") !== null) {
        return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  const visibleCache = new Map<Element, boolean>();
  function isVisibleElement(el: Element): boolean {
    const cached = visibleCache.get(el);
    if (cached !== undefined) {
      return cached;
    }
    if (isChromeOrSkipped(el)) {
      visibleCache.set(el, false);
      return false;
    }
    const style = styleOf(el);
    if (!style || style.display === "none" || style.visibility !== "visible") {
      visibleCache.set(el, false);
      return false;
    }
    const rect = rectOf(el);
    const vis = rect !== null && rect.width > 0 && rect.height > 0;
    visibleCache.set(el, vis);
    return vis;
  }

  function visibleChildrenOf(el: Element): Element[] {
    const out: Element[] = [];
    for (let i = 0; i < el.children.length; i++) {
      const child = el.children[i];
      if (child && isVisibleElement(child)) {
        out.push(child);
      }
    }
    return out;
  }

  function parseRadiusCorner(raw: string, smallerSide: number): number {
    const first = raw.trim().split(/\s+/)[0] ?? "";
    if (!first) {
      return 0;
    }
    let val = parseFloat(first);
    if (!Number.isFinite(val) || val <= 0) {
      return 0;
    }
    if (first.endsWith("%")) {
      val = (val / 100) * smallerSide;
    }
    return Math.min(MAX_RADIUS, val);
  }

  interface BorderSummary {
    widths: Sides;
    borderL: number | null;
    borderChroma: number;
    borderAlpha: number;
    hasVisibleBorder: boolean;
    hasAtLeast1PxVisibleBorder: boolean;
    hasTopOrBottomVisibleBorder: boolean;
    visibleSideCount: number;
  }

  function inspectBorders(style: CSSStyleDeclaration): BorderSummary {
    const rawSides: Array<[string, string, string]> = [
      [style.borderTopWidth, style.borderTopStyle, style.borderTopColor],
      [style.borderRightWidth, style.borderRightStyle, style.borderRightColor],
      [
        style.borderBottomWidth,
        style.borderBottomStyle,
        style.borderBottomColor,
      ],
      [style.borderLeftWidth, style.borderLeftStyle, style.borderLeftColor],
    ];

    const widths: Sides = [0, 0, 0, 0];
    let widestWidth = 0;
    let widestColor: ParsedColor | null = null;
    let hasVisibleBorder = false;
    let hasAtLeast1PxVisibleBorder = false;
    let hasTopOrBottomVisibleBorder = false;
    let visibleSideCount = 0;

    for (let i = 0; i < 4; i++) {
      const entry = rawSides[i];
      if (!entry) continue;
      const [wStr, bStyle, bColorStr] = entry;
      const w = bStyle === "none" || bStyle === "hidden" ? 0 : parsePx(wStr);
      widths[i] = w;
      if (w > 0) {
        const parsed = parseColor(bColorStr);
        if (parsed !== null && parsed.alpha > 0) {
          hasVisibleBorder = true;
          visibleSideCount++;
          if (w >= 1) {
            hasAtLeast1PxVisibleBorder = true;
          }
          if (i === 0 || i === 2) {
            hasTopOrBottomVisibleBorder = true;
          }
          if (w > widestWidth) {
            widestWidth = w;
            widestColor = parsed;
          }
        }
      }
    }

    return {
      widths,
      borderL: widestColor !== null ? widestColor.L : null,
      borderChroma: widestColor !== null ? widestColor.chroma : 0,
      borderAlpha: widestColor !== null ? widestColor.alpha : 0,
      hasVisibleBorder,
      hasAtLeast1PxVisibleBorder,
      hasTopOrBottomVisibleBorder,
      visibleSideCount,
    };
  }

  function parseShadow(boxShadow: string): CraftShadow | null {
    if (!boxShadow || boxShadow === "none") {
      return null;
    }
    const layers: CraftShadowLayer[] = [];
    for (const shadow of splitTopLevelCommas(boxShadow)) {
      const tokens = splitTopLevelWhitespace(shadow);
      if (tokens.some((tok) => tok.toLowerCase() === "inset")) {
        continue;
      }
      let color: ParsedColor | null = null;
      const lengths: number[] = [];
      for (const tok of tokens) {
        const parsed = parseColor(tok);
        if (parsed !== null) {
          color = parsed;
          continue;
        }
        const lower = tok.toLowerCase();
        if (lower === "transparent" || lower === "none") {
          color = { L: 0, chroma: 0, alpha: 0 };
          continue;
        }
        if (/^[+-]?\d/.test(tok) || /^[+-]?\.\d/.test(tok)) {
          const n = parseFloat(tok);
          if (Number.isFinite(n)) {
            lengths.push(n);
          }
        }
      }
      if (lengths.length < 2) {
        continue;
      }
      layers.push({
        x: lengths[0] ?? 0,
        y: lengths[1] ?? 0,
        blur: lengths[2] ?? 0,
        spread: lengths[3] ?? 0,
        alpha: color ? color.alpha : 0,
        chroma: color ? color.chroma : 0,
      });
    }
    const first = layers[0];
    if (!first) {
      return null;
    }
    // A layer with no blur or offset is a ring drawn like a border.
    const isRing = (l: CraftShadowLayer): boolean =>
      l.blur === 0 && l.x === 0 && l.y === 0;
    let dominant: CraftShadowLayer | null = null;
    for (const layer of layers) {
      if (layer.alpha <= 0 || isRing(layer)) continue;
      if (dominant === null || layer.blur > dominant.blur) dominant = layer;
    }
    const lead = dominant ?? first;
    return {
      blur: lead.blur,
      spread: lead.spread,
      alpha: lead.alpha,
      chroma: lead.chroma,
      layers,
    };
  }

  const fillLCache = new Map<Element, number | null>();
  function ownFillL(el: Element): number | null {
    if (fillLCache.has(el)) {
      return fillLCache.get(el) ?? null;
    }
    const style = styleOf(el);
    let result: number | null = null;
    if (style && style.display !== "none" && style.display !== "contents") {
      const bg = parseColor(style.backgroundColor);
      if (bg !== null && bg.alpha >= 0.9) {
        result = bg.L;
      }
    }
    fillLCache.set(el, result);
    return result;
  }

  function nearestParentFillL(el: Element): number {
    for (let anc = el.parentElement; anc !== null; anc = anc.parentElement) {
      try {
        if (anc.hasAttribute("data-design-agent-chrome")) {
          break;
        }
      } catch {
        break;
      }
      const l = ownFillL(anc);
      if (l !== null) {
        return l;
      }
    }
    return 1;
  }

  interface SurfaceData {
    fillL: number | null;
    parentFillL: number;
    borders: BorderSummary;
    shadow: CraftShadow | null;
    isSurface: boolean;
  }

  const surfaceDataCache = new Map<Element, SurfaceData>();
  function getSurfaceData(el: Element): SurfaceData {
    const cached = surfaceDataCache.get(el);
    if (cached) {
      return cached;
    }
    const style = styleOf(el);
    const fillL = ownFillL(el);
    const parentFillL = nearestParentFillL(el);
    const borders = style
      ? inspectBorders(style)
      : {
          widths: [0, 0, 0, 0] as Sides,
          borderL: null,
          borderChroma: 0,
          borderAlpha: 0,
          hasVisibleBorder: false,
          hasAtLeast1PxVisibleBorder: false,
          hasTopOrBottomVisibleBorder: false,
          visibleSideCount: 0,
        };
    const shadow = style ? parseShadow(style.boxShadow) : null;
    const isSurface =
      (fillL !== null && Math.abs(fillL - parentFillL) >= 0.02) ||
      (borders.hasAtLeast1PxVisibleBorder && borders.visibleSideCount >= 3) ||
      (shadow !== null && shadow.blur >= 4 && shadow.alpha > 0);
    const data: SurfaceData = {
      fillL,
      parentFillL,
      borders,
      shadow,
      isSurface,
    };
    surfaceDataCache.set(el, data);
    return data;
  }

  function isVerticalStack(style: CSSStyleDeclaration): boolean {
    const d = style.display;
    if (d === "block" || d === "flow-root" || d === "list-item") {
      return true;
    }
    if (d === "flex" || d === "inline-flex") {
      return (
        style.flexDirection === "column" ||
        style.flexDirection === "column-reverse"
      );
    }
    if (d === "grid" || d === "inline-grid") {
      const gtc = (style.gridTemplateColumns || "").trim();
      if (!gtc || gtc === "none") {
        return !(style.gridAutoFlow || "").includes("column");
      }
      const cols = splitTopLevelWhitespace(gtc);
      return cols.length <= 1;
    }
    return false;
  }

  function computeChildSpacing(
    style: CSSStyleDeclaration,
    children: Element[],
    vertical: boolean
  ): number | null {
    if (children.length < 2) {
      return null;
    }
    const d = style.display;
    const isFlex = d === "flex" || d === "inline-flex";
    const isGrid = d === "grid" || d === "inline-grid";
    const isDistributed = (val: string): boolean => {
      const norm = val.trim().toLowerCase();
      return (
        norm === "space-between" ||
        norm === "space-around" ||
        norm === "space-evenly"
      );
    };
    if (
      (isFlex && isDistributed(style.justifyContent)) ||
      (isGrid && !vertical && isDistributed(style.justifyContent)) ||
      (isGrid && vertical && isDistributed(style.alignContent))
    ) {
      const declaredGap = vertical
        ? parsePx(style.rowGap)
        : parsePx(style.columnGap);
      return declaredGap > 0 ? roundHalf(declaredGap) : null;
    }
    const rects: DOMRect[] = [];
    for (const child of children) {
      const r = rectOf(child);
      if (r) rects.push(r);
    }
    if (rects.length < 2) {
      return null;
    }
    rects.sort((a, b) => (vertical ? a.top - b.top : a.left - b.left));
    const gaps: number[] = [];
    for (let i = 1; i < rects.length; i++) {
      const prev = rects[i - 1];
      const curr = rects[i];
      if (!prev || !curr) continue;
      const gap = vertical ? curr.top - prev.bottom : curr.left - prev.right;
      if (gap > 0) {
        gaps.push(gap);
      }
    }
    if (gaps.length === 0) {
      return null;
    }
    gaps.sort((a, b) => a - b);
    const mid = Math.floor(gaps.length / 2);
    const median =
      gaps.length % 2 === 1
        ? (gaps[mid] ?? 0)
        : ((gaps[mid - 1] ?? 0) + (gaps[mid] ?? 0)) / 2;
    return roundHalf(median);
  }

  function directTextNodesOf(el: Element): Text[] {
    const nodes: Text[] = [];
    for (let c = el.firstChild; c !== null; c = c.nextSibling) {
      if (c.nodeType === 3 && (c.nodeValue ?? "").trim().length > 0) {
        nodes.push(c as Text);
      }
    }
    return nodes;
  }

  interface DirectTextMetrics {
    text: string;
    fullText: string;
    chars: number;
    lines: number;
    x: number;
    y: number;
    width: number;
  }

  const reusableRange = document.createRange();

  function measureDirectText(el: Element): DirectTextMetrics | null {
    const nodes = directTextNodesOf(el);
    if (nodes.length === 0) {
      return null;
    }
    let rawJoined = "";
    for (let c = el.firstChild; c !== null; c = c.nextSibling) {
      if (c.nodeType === 3) {
        rawJoined += c.nodeValue ?? "";
      }
    }
    let minLeft = Infinity;
    let minTop = Infinity;
    let maxRight = -Infinity;
    const lineTops: number[] = [];

    for (const node of nodes) {
      try {
        reusableRange.selectNodeContents(node);
        const rects = reusableRange.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (!r || r.width <= 0 || r.height <= 0) continue;
          if (r.left < minLeft) minLeft = r.left;
          if (r.top < minTop) minTop = r.top;
          if (r.right > maxRight) maxRight = r.right;
          const top = r.top;
          if (
            !lineTops.some((t) => Math.abs(t - top) <= LINE_TOP_TOLERANCE_PX)
          ) {
            lineTops.push(top);
          }
        }
      } catch {
        // ignore
      }
    }

    const collapsed = collapseText(rawJoined);
    if (!collapsed || !Number.isFinite(minLeft) || !Number.isFinite(minTop)) {
      return null;
    }

    return {
      text: collapsed.slice(0, SAMPLE_LENGTH),
      fullText: collapsed,
      chars: collapsed.length,
      lines: lineTops.length,
      x: roundHalf(minLeft + scrollX),
      y: roundHalf(minTop + scrollY),
      width: roundHalf(Math.max(0, maxRight - minLeft)),
    };
  }

  function extractFont(style: CSSStyleDeclaration): CraftFont {
    const firstFamily = (splitTopLevelCommas(style.fontFamily)[0] ?? "")
      .replace(/['"]/g, "")
      .trim();
    const size = parsePx(style.fontSize);
    const lhRaw = style.lineHeight.trim().toLowerCase();
    const lineHeight =
      lhRaw === "normal" || lhRaw === ""
        ? 1.2 * size
        : parsePx(lhRaw) || 1.2 * size;

    const fwRaw = style.fontWeight.trim().toLowerCase();
    let weight = 400;
    if (fwRaw === "bold") {
      weight = 700;
    } else if (fwRaw !== "normal" && fwRaw !== "") {
      const parsedW = parseFloat(fwRaw);
      if (Number.isFinite(parsedW)) {
        weight = parsedW;
      }
    }

    const lsRaw = style.letterSpacing.trim().toLowerCase();
    const letterSpacingPx =
      lsRaw === "normal" || lsRaw === "" ? 0 : parsePx(lsRaw);
    const letterSpacingEm = size > 0 ? letterSpacingPx / size : 0;

    return {
      family: firstFamily,
      size,
      lineHeight,
      weight,
      letterSpacingEm,
      transform: style.textTransform || "none",
      numeric: style.fontVariantNumeric || "normal",
      opticalSizing: style.getPropertyValue("font-optical-sizing") || "",
      textBoxTrim: style.getPropertyValue("text-box-trim") || "",
    };
  }

  function findFirstFont(el: Element): CraftFont | null {
    if (directTextNodesOf(el).length > 0) {
      const cs = styleOf(el);
      return cs ? extractFont(cs) : null;
    }
    try {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT, {
        acceptNode(node: Node): number {
          const child = node as Element;
          if (isChromeOrSkipped(child)) {
            return NodeFilter.FILTER_REJECT;
          }
          return NodeFilter.FILTER_ACCEPT;
        },
      });
      for (let n = w.nextNode(); n !== null; n = w.nextNode()) {
        const desc = n as Element;
        if (!isVisibleElement(desc)) {
          continue;
        }
        if (directTextNodesOf(desc).length > 0) {
          const cs = styleOf(desc);
          return cs ? extractFont(cs) : null;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  function firstTextRectIn(el: Element): DOMRect | null {
    try {
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = tw.nextNode(); n !== null; n = tw.nextNode()) {
        const val = n.nodeValue ?? "";
        if (val.trim().length === 0) continue;
        const owner = n.parentElement;
        if (!owner || !isVisibleElement(owner)) continue;
        reusableRange.selectNodeContents(n);
        const rects = reusableRange.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (r && r.width > 0 && r.height > 0) {
            return r;
          }
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  function findControlIconEl(control: Element): Element | null {
    for (let i = 0; i < control.children.length; i++) {
      const child = control.children[i];
      if (!child || !isVisibleElement(child)) continue;
      const cTag = child.tagName.toLowerCase();
      if (cTag === "svg" || cTag === "img") {
        const r = rectOf(child);
        if (r && r.width <= 32 && r.height <= 32) {
          return child;
        }
      }
      for (let j = 0; j < child.children.length; j++) {
        const grand = child.children[j];
        if (!grand || !isVisibleElement(grand)) continue;
        const gTag = grand.tagName.toLowerCase();
        if (gTag === "svg" || gTag === "img") {
          const r = rectOf(grand);
          if (r && r.width <= 32 && r.height <= 32) {
            return grand;
          }
        }
      }
    }
    return null;
  }

  function measureControlIcon(
    control: Element
  ): { icon: CraftIcon; iconGap: number | null } | null {
    const iconEl = findControlIconEl(control);
    if (!iconEl) {
      return null;
    }
    const iconRect = rectOf(iconEl);
    if (!iconRect) {
      return null;
    }

    let insetRatio: number | null = null;
    if (iconEl.tagName.toLowerCase() === "svg") {
      try {
        const svgEl = iconEl as SVGSVGElement;
        if (
          typeof svgEl.getBBox === "function" &&
          svgEl.viewBox &&
          svgEl.viewBox.baseVal
        ) {
          const vb = svgEl.viewBox.baseVal;
          const vbArea = vb.width * vb.height;
          if (vbArea > 0) {
            const bbox = svgEl.getBBox();
            const bboxArea = bbox.width * bbox.height;
            if (Number.isFinite(bboxArea) && bboxArea >= 0) {
              insetRatio = Math.max(0, Math.min(1, 1 - bboxArea / vbArea));
            }
          }
        }
      } catch {
        insetRatio = null;
      }
    }

    const textRect = firstTextRectIn(control);
    let side: "leading" | "trailing" = "leading";
    let iconGap: number | null = null;

    if (textRect) {
      const iconCenter = iconRect.left + iconRect.width / 2;
      const textCenter = textRect.left + textRect.width / 2;
      side = iconCenter <= textCenter ? "leading" : "trailing";
      const hasVerticalOverlap =
        Math.min(iconRect.bottom, textRect.bottom) >
        Math.max(iconRect.top, textRect.top);
      if (hasVerticalOverlap) {
        const rawGap =
          side === "leading"
            ? textRect.left - iconRect.right
            : iconRect.left - textRect.right;
        iconGap = roundHalf(rawGap);
      }
    }

    return {
      icon: {
        width: roundHalf(iconRect.width),
        height: roundHalf(iconRect.height),
        insetRatio,
        side,
      },
      iconGap,
    };
  }

  function isNumericText(collapsed: string): boolean {
    const noSpace = collapsed.replace(/\s+/g, "");
    if (noSpace.length === 0 || !/\d/.test(noSpace)) {
      return false;
    }
    let count = 0;
    for (const ch of noSpace) {
      if (NUMERIC_CHAR_RE.test(ch)) {
        count++;
      }
    }
    return count / noSpace.length >= 0.6;
  }

  function isDividerElement(
    el: Element,
    tag: string,
    role: string,
    rect: DOMRect,
    style: CSSStyleDeclaration,
    surface: SurfaceData
  ): boolean {
    if (tag === "hr" || role === "separator") {
      return true;
    }
    if (rect.height <= 2 && rect.width >= 40) {
      const bg = parseColor(style.backgroundColor);
      const hasBg = bg !== null && bg.alpha > 0;
      return hasBg || surface.borders.hasTopOrBottomVisibleBorder;
    }
    return false;
  }

  function findDividerContainerRect(
    el: Element,
    dividerRect: DOMRect
  ): DOMRect {
    for (let anc = el.parentElement; anc !== null; anc = anc.parentElement) {
      if (isChromeOrSkipped(anc)) break;
      const r = rectOf(anc);
      if (r && r.width > dividerRect.width) {
        return r;
      }
      if (anc === safeRoot) break;
    }
    const parentRect = el.parentElement ? rectOf(el.parentElement) : null;
    if (parentRect && parentRect.width > 0) {
      return parentRect;
    }
    const rootRect = rectOf(safeRoot);
    return rootRect ?? dividerRect;
  }

  function hasThreeSameTagChildren(container: Element | null): boolean {
    if (!container) {
      return false;
    }
    const counts = new Map<string, number>();
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i];
      if (!child || !isVisibleElement(child)) continue;
      const t = child.tagName.toLowerCase();
      if (t === "hr") continue;
      const next = (counts.get(t) ?? 0) + 1;
      if (next >= 3) {
        return true;
      }
      counts.set(t, next);
    }
    return false;
  }

  function findDividerTextStartX(el: Element): number | null {
    let prev = el.previousElementSibling;
    if (!prev) {
      try {
        const listItem = el.closest('li, [role="listitem"], [role="row"]');
        if (listItem) {
          prev = listItem.previousElementSibling;
        }
      } catch {
        prev = null;
      }
    }
    if (!prev || !isVisibleElement(prev)) {
      return null;
    }
    const r = firstTextRectIn(prev);
    return r ? roundHalf(r.left + scrollX) : null;
  }

  function isOverlayClipped(
    el: Element,
    rect: DOMRect,
    style: CSSStyleDeclaration
  ): boolean {
    if (style.position !== "absolute") {
      return false;
    }
    let offsetParent: Element | null = null;
    try {
      offsetParent = el instanceof HTMLElement ? el.offsetParent : null;
    } catch {
      offsetParent = null;
    }

    for (let anc = el.parentElement; anc !== null; anc = anc.parentElement) {
      if (anc === body || anc === docEl) break;
      try {
        if (anc.hasAttribute("data-design-agent-chrome")) break;
      } catch {
        break;
      }
      const ancStyle = styleOf(anc);
      if (!ancStyle) continue;
      const clipsX =
        ancStyle.overflowX === "hidden" || ancStyle.overflowX === "clip";
      const clipsY =
        ancStyle.overflowY === "hidden" || ancStyle.overflowY === "clip";
      if (!clipsX && !clipsY) continue;

      if (offsetParent !== null) {
        if (anc !== offsetParent && !anc.contains(offsetParent)) {
          continue;
        }
      } else if (ancStyle.position === "static") {
        continue;
      }

      const ancRect = rectOf(anc);
      if (!ancRect) continue;
      const ancLeft = ancRect.left + parsePx(ancStyle.borderLeftWidth);
      const ancTop = ancRect.top + parsePx(ancStyle.borderTopWidth);
      const ancRight = ancRect.right - parsePx(ancStyle.borderRightWidth);
      const ancBottom = ancRect.bottom - parsePx(ancStyle.borderBottomWidth);

      if (
        (clipsX && (rect.left < ancLeft - 1 || rect.right > ancRight + 1)) ||
        (clipsY && (rect.top < ancTop - 1 || rect.bottom > ancBottom + 1))
      ) {
        return true;
      }
    }
    return false;
  }

  const boxElements: Element[] = [];
  const elToBoxId = new Map<Element, number>();

  const walker = document.createTreeWalker(safeRoot, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      const el = node as Element;
      return isChromeOrSkipped(el)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });

  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const el = node as Element;
    if (!isVisibleElement(el)) {
      continue;
    }

    const style = styleOf(el);
    const rect = rectOf(el);
    if (!style || !rect) {
      continue;
    }

    const tag = el.tagName.toLowerCase();
    const roleAttr = (el.getAttribute("role") ?? "").trim();
    const roleLower = roleAttr.toLowerCase();
    const classAttr = el.getAttribute("class") ?? "";

    let boxId: number | null = null;
    if (boxElements.length < MAX_BOXES) {
      boxId = boxElements.length;
      boxElements.push(el);
      elToBoxId.set(el, boxId);
    }

    const directMetrics = measureDirectText(el);
    if (directMetrics !== null && findings.texts.length < MAX_TEXTS) {
      const font = extractFont(style);
      let isData = false;
      try {
        isData =
          el.closest(
            'td, th, [role="cell"], [role="gridcell"], [data-kpi], time'
          ) !== null;
      } catch {
        isData = false;
      }
      const textEntry: CraftText = {
        ...font,
        boxId,
        text: directMetrics.text,
        x: directMetrics.x,
        y: directMetrics.y,
        width: directMetrics.width,
        chars: directMetrics.chars,
        lines: directMetrics.lines,
        align: style.textAlign || "start",
        isData,
        isNumeric: isNumericText(directMetrics.fullText),
      };
      findings.texts.push(textEntry);
    }

    const surface = getSurfaceData(el);

    if (
      findings.dividers.length < MAX_DIVIDERS &&
      isDividerElement(el, tag, roleLower, rect, style, surface)
    ) {
      const containerRect = findDividerContainerRect(el, rect);
      let listItemParent: Element | null = null;
      try {
        const listItem = el.closest('li, [role="listitem"], [role="row"]');
        listItemParent = listItem ? listItem.parentElement : null;
      } catch {
        listItemParent = null;
      }
      const inHomogeneousList =
        hasThreeSameTagChildren(el.parentElement) ||
        hasThreeSameTagChildren(listItemParent);
      const divider: CraftDivider = {
        x: roundHalf(rect.left + scrollX),
        y: roundHalf(rect.top + scrollY),
        width: roundHalf(rect.width),
        containerX: roundHalf(containerRect.left + scrollX),
        containerWidth: roundHalf(containerRect.width),
        textStartX: findDividerTextStartX(el),
        inHomogeneousList,
      };
      findings.dividers.push(divider);
    }

    if (
      findings.clippedOverlays.length < MAX_CLIPPED_OVERLAYS &&
      (OVERLAY_ROLES.has(roleLower) || OVERLAY_CLASS_RE.test(classAttr)) &&
      isOverlayClipped(el, rect, style)
    ) {
      findings.clippedOverlays.push({
        text: textSample(el.textContent ?? ""),
      });
    }
  }

  for (let id = 0; id < boxElements.length; id++) {
    const el = boxElements[id];
    if (!el) continue;

    const style = styleOf(el);
    const rect = rectOf(el);
    if (!style || !rect) continue;

    let parent: number | null = null;
    for (let anc = el.parentElement; anc !== null; anc = anc.parentElement) {
      const ancId = elToBoxId.get(anc);
      if (ancId !== undefined) {
        parent = ancId;
        break;
      }
      if (anc === safeRoot) break;
    }

    const parentBox = parent !== null ? findings.boxes[parent] : undefined;
    const surfaceDepth = parentBox
      ? parentBox.surfaceDepth + (parentBox.isSurface ? 1 : 0)
      : 0;

    const tag = el.tagName.toLowerCase();
    const roleAttr = (el.getAttribute("role") ?? "").trim();
    const roleLower = roleAttr.toLowerCase();
    const classAttr = el.getAttribute("class") ?? "";

    const surface = getSurfaceData(el);
    const visChildren = visibleChildrenOf(el);
    const childCount = visChildren.length;
    const childrenAreSurfaces =
      childCount > 0 && visChildren.every((c) => getSurfaceData(c).isSurface);

    const smallerSide = Math.min(rect.width, rect.height);
    const radius: Sides = [
      parseRadiusCorner(style.borderTopLeftRadius, smallerSide),
      parseRadiusCorner(style.borderTopRightRadius, smallerSide),
      parseRadiusCorner(style.borderBottomRightRadius, smallerSide),
      parseRadiusCorner(style.borderBottomLeftRadius, smallerSide),
    ];

    const padding: Sides = [
      parsePx(style.paddingTop),
      parsePx(style.paddingRight),
      parsePx(style.paddingBottom),
      parsePx(style.paddingLeft),
    ];

    const zRaw = style.zIndex.trim();
    let zIndex: number | null = null;
    if (zRaw !== "" && zRaw !== "auto") {
      const parsedZ = parseInt(zRaw, 10);
      if (Number.isFinite(parsedZ)) {
        zIndex = parsedZ;
      }
    }

    const clipsOverflow =
      style.overflowX === "hidden" ||
      style.overflowX === "clip" ||
      style.overflowY === "hidden" ||
      style.overflowY === "clip";

    const inputType =
      tag === "input" ? (el.getAttribute("type") ?? "").trim().toLowerCase() : "";
    const isAnchorControl =
      tag === "a" &&
      ((parseColor(style.backgroundColor)?.alpha ?? 0) > 0 ||
        surface.borders.hasVisibleBorder);
    const isControl =
      tag === "button" ||
      tag === "select" ||
      tag === "textarea" ||
      (tag === "input" &&
        inputType !== "checkbox" &&
        inputType !== "radio" &&
        inputType !== "hidden") ||
      roleLower === "button" ||
      roleLower === "tab" ||
      isAnchorControl ||
      CONTROL_CLASS_RE.test(classAttr);

    const isCheckbox =
      (tag === "input" && inputType === "checkbox") ||
      roleLower === "checkbox";
    const isListItem =
      tag === "li" || roleLower === "listitem" || roleLower === "row";

    const directMetrics = measureDirectText(el);
    const lineCount = directMetrics ? directMetrics.lines : 0;
    const font = findFirstFont(el);
    const iconResult = isControl ? measureControlIcon(el) : null;

    const box: CraftBox = {
      id,
      parent,
      surfaceDepth,
      tag,
      role: roleAttr,
      text: textSample(el.textContent ?? ""),
      x: roundHalf(rect.left + scrollX),
      y: roundHalf(rect.top + scrollY),
      width: roundHalf(rect.width),
      height: roundHalf(rect.height),
      padding,
      rowGap: parsePx(style.rowGap),
      columnGap: parsePx(style.columnGap),
      display: style.display,
      flexDirection: style.flexDirection,
      childCount,
      childSpacing: computeChildSpacing(
        style,
        visChildren,
        isVerticalStack(style)
      ),
      childrenAreSurfaces,
      radius,
      border: surface.borders.widths,
      borderL: surface.borders.borderL,
      borderChroma: surface.borders.borderChroma,
      borderAlpha: surface.borders.borderAlpha,
      fillL: surface.fillL,
      parentFillL: surface.parentFillL,
      shadow: surface.shadow,
      isSurface: surface.isSurface,
      position: style.position,
      zIndex,
      clipsOverflow,
      isControl,
      isCheckbox,
      isListItem,
      lineCount,
      font,
      icon: iconResult ? iconResult.icon : null,
      iconGap: iconResult ? iconResult.iconGap : null,
    };

    findings.boxes.push(box);
  }

  return findings;
}
