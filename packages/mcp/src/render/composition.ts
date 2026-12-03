import type {
  CompositionBlock,
  CompositionBorder,
  CompositionCta,
  CompositionElement,
  CompositionFindings,
  CompositionSection,
} from "@design-agent/rules";

/**
 * In-page collector for composition measurements (VME balance, alignment
 * rails, primary CTAs, double borders, focal dominance, coverage, and section
 * ink density). Serialized into the page by page.evaluate, so every helper and
 * constant lives inside the function. Elements inside data-design-agent-chrome
 * are harness chrome and never reported.
 */
export function collectCompositionFindings(): CompositionFindings {
  const MAX_ELEMENTS = 2000;
  const MAX_BLOCKS = 500;
  const MAX_CTAS = 200;
  const MAX_BORDERS = 2000;
  const MAX_SECTIONS = 100;
  const MIN_BORDER_WIDTH_PX = 0.5;
  const MIN_CTA_CHROMA = 0.06;
  const MIN_CTA_ALPHA = 0.9;
  const MIN_SECTION_FALLBACK_HEIGHT_PX = 40;
  const MEDIA_FALLBACK_LC = 60;
  const SKIP_TAGS = new Set([
    "script",
    "style",
    "template",
    "noscript",
    "br",
    "meta",
    "link",
    "title",
    "head",
  ]);
  const MEDIA_TAGS = new Set(["img", "svg", "video", "canvas"]);

  let viewportWidth = 0;
  let viewportHeight = 0;
  try {
    viewportWidth = window.innerWidth || 0;
    viewportHeight = window.innerHeight || 0;
  } catch {
    // ignore
  }

  const docEl = document.documentElement;
  const body = document.body;

  let documentHeight = 0;
  try {
    documentHeight = docEl
      ? docEl.scrollHeight || (body ? body.scrollHeight : 0)
      : body
        ? body.scrollHeight
        : 0;
  } catch {
    documentHeight = 0;
  }

  const findings: CompositionFindings = {
    viewport: { width: viewportWidth, height: viewportHeight },
    documentHeight,
    elements: [],
    blocks: [],
    ctas: [],
    borders: [],
    sections: [],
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

  function parsePx(raw: string): number {
    const n = parseFloat(raw);
    return Number.isFinite(n) ? n : 0;
  }

  interface Rgb {
    r: number;
    g: number;
    b: number;
  }

  interface ParsedColor extends Rgb {
    L: number;
    chroma: number;
    alpha: number;
  }

  function srgbToLinear(c255: number): number {
    const c = Math.max(0, Math.min(255, c255)) / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }

  function linearToSrgb255(cLin: number): number {
    const clamped = Math.max(0, Math.min(1, cLin));
    const srgb =
      clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, srgb)) * 255);
  }

  function oklabFromLinearSrgb(
    r: number,
    g: number,
    b: number,
    alpha: number,
    r255: number,
    g255: number,
    b255: number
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
      r: r255,
      g: g255,
      b: b255,
      L,
      chroma: Math.sqrt(a * a + bOk * bOk),
      alpha,
    };
  }

  function srgbFromOklab(L: number, a: number, bOk: number): Rgb {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * bOk;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * bOk;
    const s_ = L - 0.0894841775 * a - 1.291485548 * bOk;

    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;

    const rLin = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

    return {
      r: linearToSrgb255(rLin),
      g: linearToSrgb255(gLin),
      b: linearToSrgb255(bLin),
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

  function parseHueRad(raw: string): number {
    const s = raw.trim().toLowerCase();
    if (!s || s === "none") {
      return 0;
    }
    const val = parseFloat(s);
    if (!Number.isFinite(val)) {
      return 0;
    }
    if (s.endsWith("rad")) {
      return val;
    }
    if (s.endsWith("grad")) {
      return (val * Math.PI) / 200;
    }
    if (s.endsWith("turn")) {
      return val * 2 * Math.PI;
    }
    return (val * Math.PI) / 180;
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
        alpha,
        r,
        g,
        b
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
        alpha,
        r,
        g,
        b
      );
    }

    const oklchMatch = s.match(
      /^oklch\(\s*([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)\s+([^\s/)]+)(?:\s*\/\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (oklchMatch) {
      let L = parseFloat(oklchMatch[1] ?? "0");
      if (oklchMatch[2] === "%") L /= 100;
      let C = parseFloat(oklchMatch[3] ?? "0");
      if (oklchMatch[4] === "%") C = (C / 100) * 0.4;
      const hRad = parseHueRad(oklchMatch[5] ?? "0");
      const alpha = parseAlphaToken(oklchMatch[6], oklchMatch[7]);
      if (!Number.isFinite(L) || !Number.isFinite(C)) {
        return null;
      }
      const clampedC = Math.max(0, C);
      const a = clampedC * Math.cos(hRad);
      const bOk = clampedC * Math.sin(hRad);
      const rgb = srgbFromOklab(L, a, bOk);
      return { r: rgb.r, g: rgb.g, b: rgb.b, L, chroma: clampedC, alpha };
    }

    const oklabMatch = s.match(
      /^oklab\(\s*([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)\s+([+-]?\d*(?:\.\d+)?)(%?)(?:\s*\/\s*([+-]?\d*(?:\.\d+)?)(%?))?\s*\)$/
    );
    if (oklabMatch) {
      let L = parseFloat(oklabMatch[1] ?? "0");
      if (oklabMatch[2] === "%") L /= 100;
      let a = parseFloat(oklabMatch[3] ?? "0");
      if (oklabMatch[4] === "%") a = (a / 100) * 0.4;
      let bOk = parseFloat(oklabMatch[5] ?? "0");
      if (oklabMatch[6] === "%") bOk = (bOk / 100) * 0.4;
      const alpha = parseAlphaToken(oklabMatch[7], oklabMatch[8]);
      if (!Number.isFinite(L) || !Number.isFinite(a) || !Number.isFinite(bOk)) {
        return null;
      }
      const rgb = srgbFromOklab(L, a, bOk);
      return {
        r: rgb.r,
        g: rgb.g,
        b: rgb.b,
        L,
        chroma: Math.sqrt(a * a + bOk * bOk),
        alpha,
      };
    }

    return null;
  }

  function compositeOver(fg: Rgb, alpha: number, bg: Rgb): Rgb {
    const a = Math.max(0, Math.min(1, alpha));
    if (a >= 1) {
      return { r: fg.r, g: fg.g, b: fg.b };
    }
    if (a <= 0) {
      return bg;
    }
    return {
      r: fg.r * a + bg.r * (1 - a),
      g: fg.g * a + bg.g * (1 - a),
      b: fg.b * a + bg.b * (1 - a),
    };
  }

  function chromaOfRgb(rgb: Rgb): number {
    return oklabFromLinearSrgb(
      srgbToLinear(rgb.r),
      srgbToLinear(rgb.g),
      srgbToLinear(rgb.b),
      1,
      rgb.r,
      rgb.g,
      rgb.b
    ).chroma;
  }

  function colorsDiffer(a: Rgb, b: Rgb): boolean {
    return (
      Math.abs(a.r - b.r) > 1 ||
      Math.abs(a.g - b.g) > 1 ||
      Math.abs(a.b - b.b) > 1
    );
  }

  function apcaChannelToLinear(channel: number): number {
    const clamped = Math.min(255, Math.max(0, channel));
    return Math.pow(clamped / 255, 2.4);
  }

  function apcaSrgbToY(rgb: Rgb): number {
    const y =
      0.2126729 * apcaChannelToLinear(rgb.r) +
      0.7151522 * apcaChannelToLinear(rgb.g) +
      0.072175 * apcaChannelToLinear(rgb.b);
    return y < 0.022 ? y + Math.pow(0.022 - y, 1.414) : y;
  }

  function apcaAbsLc(fg: Rgb, bg: Rgb): number {
    const txtY = apcaSrgbToY(fg);
    const bgY = apcaSrgbToY(bg);
    if (Math.abs(bgY - txtY) < 0.0005) {
      return 0;
    }
    if (bgY > txtY) {
      const sapc = (Math.pow(bgY, 0.56) - Math.pow(txtY, 0.57)) * 1.14;
      return sapc < 0.1 ? 0 : (sapc - 0.027) * 100;
    }
    const sapc = (Math.pow(bgY, 0.65) - Math.pow(txtY, 0.62)) * 1.14;
    return sapc > -0.1 ? 0 : Math.abs((sapc + 0.027) * 100);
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

  const opacityZeroCache = new Map<Element, boolean>();
  function hasZeroOpacityAncestor(el: Element): boolean {
    const cached = opacityZeroCache.get(el);
    if (cached !== undefined) {
      return cached;
    }
    const style = styleOf(el);
    const ownOpacity = style ? parseFloat(style.opacity) : 1;
    const ownZero = Number.isFinite(ownOpacity) && ownOpacity <= 0;
    const parentZero =
      !ownZero && el.parentElement !== null
        ? hasZeroOpacityAncestor(el.parentElement)
        : false;
    const res = ownZero || parentZero;
    opacityZeroCache.set(el, res);
    return res;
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
    if (hasZeroOpacityAncestor(el)) {
      visibleCache.set(el, false);
      return false;
    }
    const rect = rectOf(el);
    const vis = rect !== null && rect.width > 0 && rect.height > 0;
    visibleCache.set(el, vis);
    return vis;
  }

  const DEFAULT_CANVAS_BG: Rgb = { r: 255, g: 255, b: 255 };
  const selfBgCache = new Map<Element, Rgb>();
  function effectiveSelfBg(el: Element): Rgb {
    const cached = selfBgCache.get(el);
    if (cached) {
      return cached;
    }
    try {
      if (el.hasAttribute("data-design-agent-chrome")) {
        selfBgCache.set(el, DEFAULT_CANVAS_BG);
        return DEFAULT_CANVAS_BG;
      }
    } catch {
      selfBgCache.set(el, DEFAULT_CANVAS_BG);
      return DEFAULT_CANVAS_BG;
    }
    const parentBg = el.parentElement
      ? effectiveSelfBg(el.parentElement)
      : DEFAULT_CANVAS_BG;
    const style = styleOf(el);
    let result = parentBg;
    if (style && style.display !== "none" && style.display !== "contents") {
      const bg = parseColor(style.backgroundColor);
      if (bg !== null && bg.alpha > 0) {
        result = compositeOver(bg, bg.alpha, parentBg);
      }
    }
    selfBgCache.set(el, result);
    return result;
  }

  function effectiveParentBg(el: Element): Rgb {
    return el.parentElement
      ? effectiveSelfBg(el.parentElement)
      : DEFAULT_CANVAS_BG;
  }

  function domPath(el: Element): string {
    const parts: number[] = [];
    let curr: Element | null = el;
    while (curr !== null && curr !== safeRoot) {
      const parent: Element | null = curr.parentElement;
      if (!parent) {
        break;
      }
      let idx = 0;
      for (let i = 0; i < parent.children.length; i++) {
        if (parent.children[i] === curr) {
          idx = i;
          break;
        }
      }
      parts.push(idx);
      curr = parent;
    }
    parts.reverse();
    return parts.join(".");
  }

  function elementId(el: Element): string {
    const rawId = el.id.trim();
    if (rawId.length > 0) {
      return rawId;
    }
    const sectionAttr = (el.getAttribute("data-section") ?? "").trim();
    if (sectionAttr.length > 0) {
      return sectionAttr;
    }
    const tag = el.tagName.toLowerCase();
    const path = domPath(el);
    return path.length > 0 ? `${tag}:${path}` : tag;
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

  let bodyFontSize = 16;
  try {
    const bodyStyle = body ? styleOf(body) : null;
    const parsedBodySize = bodyStyle ? parseFloat(bodyStyle.fontSize) : NaN;
    if (Number.isFinite(parsedBodySize) && parsedBodySize > 0) {
      bodyFontSize = parsedBodySize;
    }
  } catch {
    bodyFontSize = 16;
  }

  const reusableRange = document.createRange();

  function textLineBoxArea(nodes: Text[]): number {
    let area = 0;
    for (const node of nodes) {
      try {
        reusableRange.selectNodeContents(node);
        const rects = reusableRange.getClientRects();
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          if (!r || r.width <= 0 || r.height <= 0) {
            continue;
          }
          area += r.width * r.height;
        }
      } catch {
        // ignore
      }
    }
    return area;
  }

  function borderSideWidth(
    wStr: string,
    bStyle: string,
    bColorStr: string
  ): number {
    if (bStyle === "none" || bStyle === "hidden") {
      return 0;
    }
    const w = parsePx(wStr);
    if (w < MIN_BORDER_WIDTH_PX) {
      return 0;
    }
    const parsed = parseColor(bColorStr);
    if (parsed === null || parsed.alpha <= 0) {
      return 0;
    }
    return w;
  }

  const collectedElements: Array<{ domEl: Element; el: CompositionElement }> =
    [];
  const seenBorderIds = new Set<string>();
  let borderContainerIndex = 0;

  const walker = document.createTreeWalker(safeRoot, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node: Node): number {
      const el = node as Element;
      return isChromeOrSkipped(el)
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT;
    },
  });

  for (
    let node = walker.nextNode();
    node !== null;
    node = walker.nextNode()
  ) {
    const domEl = node as Element;
    if (!isVisibleElement(domEl)) {
      continue;
    }

    const style = styleOf(domEl);
    const rect = rectOf(domEl);
    if (!style || !rect) {
      continue;
    }

    const tag = domEl.tagName.toLowerCase();
    const roleLower = (domEl.getAttribute("role") ?? "").trim().toLowerCase();
    const x = roundHalf(rect.left + scrollX);
    const y = roundHalf(rect.top + scrollY);
    const width = roundHalf(rect.width);
    const height = roundHalf(rect.height);
    const elId = elementId(domEl);

    const parentBg = effectiveParentBg(domEl);
    const selfBg = effectiveSelfBg(domEl);
    const hasDistinctBg = colorsDiffer(selfBg, parentBg);
    const bgImage = (style.backgroundImage || "").trim().toLowerCase();
    const hasVisibleBgImage = bgImage !== "" && bgImage !== "none";
    const isMedia = MEDIA_TAGS.has(tag);
    const textNodes = directTextNodesOf(domEl);
    const hasOwnText = textNodes.length > 0;

    if (
      findings.elements.length < MAX_ELEMENTS &&
      (hasOwnText || isMedia || hasVisibleBgImage || hasDistinctBg)
    ) {
      let compEl: CompositionElement;
      if (hasOwnText) {
        const textColor = parseColor(style.color);
        const fgRgb: Rgb = textColor
          ? compositeOver(textColor, textColor.alpha, selfBg)
          : { r: 0, g: 0, b: 0 };
        const lc = apcaAbsLc(fgRgb, selfBg);
        const chroma =
          textColor && textColor.alpha >= 1
            ? textColor.chroma
            : chromaOfRgb(fgRgb);
        const fontSize = parseFloat(style.fontSize);
        const fontScale =
          Number.isFinite(fontSize) && fontSize > 0 && bodyFontSize > 0
            ? fontSize / bodyFontSize
            : 1;
        const boxArea = rect.width * rect.height;
        const lineArea = textLineBoxArea(textNodes);
        const sparsity =
          boxArea > 0 ? Math.max(0, Math.min(1, lineArea / boxArea)) : 0;

        compEl = {
          id: elId,
          x,
          y,
          width,
          height,
          lc,
          chroma,
          fontScale,
          isText: true,
          sparsity,
        };
      } else {
        let lc = 0;
        let chroma = 0;
        if (hasDistinctBg) {
          lc = apcaAbsLc(selfBg, parentBg);
          chroma = chromaOfRgb(selfBg);
        } else if (tag === "svg") {
          const rawFill = style.getPropertyValue("fill").trim();
          const rawStroke = style.getPropertyValue("stroke").trim();
          const fillColor =
            rawFill && rawFill !== "none" ? parseColor(rawFill) : null;
          const strokeColor =
            rawStroke && rawStroke !== "none" ? parseColor(rawStroke) : null;
          const textFallback = parseColor(style.color);
          const svgColor =
            fillColor && fillColor.alpha > 0
              ? fillColor
              : strokeColor && strokeColor.alpha > 0
                ? strokeColor
                : textFallback && textFallback.alpha > 0
                  ? textFallback
                  : null;
          if (svgColor) {
            const fgRgb = compositeOver(svgColor, svgColor.alpha, parentBg);
            lc = apcaAbsLc(fgRgb, parentBg);
            chroma =
              svgColor.alpha >= 1 ? svgColor.chroma : chromaOfRgb(fgRgb);
          }
          if (lc === 0) {
            lc = MEDIA_FALLBACK_LC;
          }
        } else {
          lc = MEDIA_FALLBACK_LC;
          chroma = 0;
        }

        compEl = {
          id: elId,
          x,
          y,
          width,
          height,
          lc,
          chroma,
          fontScale: 1,
          isText: false,
          sparsity: 1,
        };
      }

      findings.elements.push(compEl);
      collectedElements.push({ domEl, el: compEl });
    }

    if (
      findings.ctas.length < MAX_CTAS &&
      (tag === "a" || tag === "button" || roleLower === "button")
    ) {
      const ownBg = parseColor(style.backgroundColor);
      if (
        ownBg !== null &&
        ownBg.alpha >= MIN_CTA_ALPHA &&
        ownBg.chroma >= MIN_CTA_CHROMA &&
        colorsDiffer(selfBg, parentBg)
      ) {
        const cta: CompositionCta = {
          id: elId,
          x,
          y,
          width,
          height,
        };
        findings.ctas.push(cta);
      }
    }

    if (findings.borders.length < MAX_BORDERS) {
      const topW = borderSideWidth(
        style.borderTopWidth,
        style.borderTopStyle,
        style.borderTopColor
      );
      const rightW = borderSideWidth(
        style.borderRightWidth,
        style.borderRightStyle,
        style.borderRightColor
      );
      const bottomW = borderSideWidth(
        style.borderBottomWidth,
        style.borderBottomStyle,
        style.borderBottomColor
      );
      const leftW = borderSideWidth(
        style.borderLeftWidth,
        style.borderLeftStyle,
        style.borderLeftColor
      );

      if (topW > 0 || rightW > 0 || bottomW > 0 || leftW > 0) {
        const rawElId = domEl.id.trim();
        let containerId: string;
        if (rawElId.length > 0 && !seenBorderIds.has(rawElId)) {
          seenBorderIds.add(rawElId);
          containerId = rawElId;
        } else {
          containerId = `b-${borderContainerIndex}`;
        }
        borderContainerIndex++;

        const leftEdge = roundHalf(rect.left + scrollX);
        const rightEdge = roundHalf(rect.right + scrollX);
        const topEdge = roundHalf(rect.top + scrollY);
        const bottomEdge = roundHalf(rect.bottom + scrollY);

        if (topW > 0 && findings.borders.length < MAX_BORDERS) {
          findings.borders.push({
            containerId,
            orientation: "h",
            position: topEdge,
            start: leftEdge,
            end: rightEdge,
            width: topW,
          });
        }
        if (bottomW > 0 && findings.borders.length < MAX_BORDERS) {
          findings.borders.push({
            containerId,
            orientation: "h",
            position: bottomEdge,
            start: leftEdge,
            end: rightEdge,
            width: bottomW,
          });
        }
        if (leftW > 0 && findings.borders.length < MAX_BORDERS) {
          findings.borders.push({
            containerId,
            orientation: "v",
            position: leftEdge,
            start: topEdge,
            end: bottomEdge,
            width: leftW,
          });
        }
        if (rightW > 0 && findings.borders.length < MAX_BORDERS) {
          findings.borders.push({
            containerId,
            orientation: "v",
            position: rightEdge,
            start: topEdge,
            end: bottomEdge,
            width: rightW,
          });
        }
      }
    }
  }

  function exceptionOf(el: Element): string | null {
    try {
      const excEl = el.closest("[data-art-exception]");
      if (!excEl) {
        return null;
      }
      const val = excEl.getAttribute("data-art-exception");
      return val !== null ? val.trim() : null;
    } catch {
      return null;
    }
  }

  function pushBlock(el: Element, sectionName: string | null): void {
    if (findings.blocks.length >= MAX_BLOCKS || !isVisibleElement(el)) {
      return;
    }
    const rect = rectOf(el);
    if (!rect) {
      return;
    }
    const block: CompositionBlock = {
      id: elementId(el),
      section: sectionName,
      x: roundHalf(rect.left + scrollX),
      y: roundHalf(rect.top + scrollY),
      width: roundHalf(rect.width),
      height: roundHalf(rect.height),
      exception: exceptionOf(el),
    };
    findings.blocks.push(block);
  }

  function pushSection(secEl: Element, secId: string): void {
    if (findings.sections.length >= MAX_SECTIONS) {
      return;
    }
    const secRect = rectOf(secEl);
    if (!secRect || secRect.width <= 0 || secRect.height <= 0) {
      return;
    }
    const secLeft = secRect.left + scrollX;
    const secTop = secRect.top + scrollY;
    const secRight = secRect.right + scrollX;
    const secBottom = secRect.bottom + scrollY;
    const secArea = secRect.width * secRect.height;

    let coveredArea = 0;
    if (secArea > 0) {
      for (const item of collectedElements) {
        if (item.domEl === secEl || !secEl.contains(item.domEl)) {
          continue;
        }
        const el = item.el;
        const ox = Math.max(
          0,
          Math.min(secRight, el.x + el.width) - Math.max(secLeft, el.x)
        );
        const oy = Math.max(
          0,
          Math.min(secBottom, el.y + el.height) - Math.max(secTop, el.y)
        );
        coveredArea += ox * oy;
      }
    }

    const section: CompositionSection = {
      id: secId,
      top: roundHalf(secTop),
      height: roundHalf(secRect.height),
      inkCoverage: secArea > 0 ? Math.min(1, coveredArea / secArea) : 0,
    };
    findings.sections.push(section);
  }

  const rawSectionEls: Element[] = [];
  if (safeRoot.hasAttribute("data-section")) {
    rawSectionEls.push(safeRoot);
  }
  rawSectionEls.push(...Array.from(safeRoot.querySelectorAll("[data-section]")));

  const sectionEls = rawSectionEls.filter((el) => {
    if (!isVisibleElement(el)) {
      return false;
    }
    if (el.parentElement && el.parentElement.closest("[data-section]") !== null) {
      return false;
    }
    return true;
  });

  if (sectionEls.length > 0) {
    for (const secEl of sectionEls) {
      const secName = (secEl.getAttribute("data-section") ?? "").trim();
      const secValue = secName.length > 0 ? secName : null;
      for (let i = 0; i < secEl.children.length; i++) {
        const child = secEl.children[i];
        if (child) {
          pushBlock(child, secValue);
        }
      }
      pushSection(secEl, secName.length > 0 ? secName : elementId(secEl));
    }
  } else {
    let mainEl: Element | null = null;
    if (safeRoot.tagName.toLowerCase() === "main" && isVisibleElement(safeRoot)) {
      mainEl = safeRoot;
    } else {
      const mains = Array.from(safeRoot.querySelectorAll("main"));
      for (const candidate of mains) {
        if (isVisibleElement(candidate)) {
          mainEl = candidate;
          break;
        }
      }
    }
    const container = mainEl ?? safeRoot;
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i];
      if (!child || !isVisibleElement(child)) {
        continue;
      }
      pushBlock(child, null);
      const childRect = rectOf(child);
      if (childRect && childRect.height > MIN_SECTION_FALLBACK_HEIGHT_PX) {
        pushSection(child, elementId(child));
      }
    }
  }

  return findings;
}
