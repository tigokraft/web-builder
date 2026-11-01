export interface TextDefectFindings {
  overlaps: Array<{ a: string; b: string }>;
  clipped: Array<{ text: string; axis: "width" | "height" }>;
  overflow: { scrollWidth: number; viewportWidth: number } | null;
}

/**
 * In-page detector for text that collides, text that an overflow rule cuts off
 * and pages that scroll sideways. Serialized into the page by page.evaluate, so
 * every helper lives inside the function. Elements marked
 * data-design-agent-chrome are harness chrome and never reported.
 */
export function detectTextDefects(): TextDefectFindings {
  const MAX_FINDINGS = 50;
  const MIN_OVERLAP_WIDTH = 2;
  const MIN_OVERLAP_HEIGHT_SHARE = 0.25;
  const SAMPLE_LENGTH = 40;

  const findings: TextDefectFindings = {
    overlaps: [],
    clipped: [],
    overflow: null,
  };

  // clientWidth, not innerWidth: with mobile emulation the layout viewport
  // grows to fit wide content, so innerWidth would hide the overflow.
  const docEl = document.documentElement;
  if (docEl.scrollWidth - docEl.clientWidth > 1) {
    findings.overflow = {
      scrollWidth: docEl.scrollWidth,
      viewportWidth: docEl.clientWidth,
    };
  }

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

  const SKIP_TAGS = new Set(["script", "style", "template", "noscript", "svg"]);

  function sample(text: string): string {
    const clean = text.replace(/\s+/g, " ").trim();
    return clean.length > SAMPLE_LENGTH
      ? clean.slice(0, SAMPLE_LENGTH - 3) + "..."
      : clean;
  }

  interface Flags {
    hidden: boolean;
    allowOverlap: boolean;
  }

  const flagsCache = new Map<Element, Flags>();

  // Not visibility: it is inherited and a child may turn it back on, so it is
  // checked on the owning element only.
  function flagsOf(el: Element): Flags {
    const cached = flagsCache.get(el);
    if (cached) return cached;
    const parent = el.parentElement;
    const inherited: Flags = parent
      ? flagsOf(parent)
      : { hidden: false, allowOverlap: false };
    const opacity = parseFloat(window.getComputedStyle(el).opacity);
    const flags: Flags = {
      hidden:
        inherited.hidden ||
        SKIP_TAGS.has(el.tagName.toLowerCase()) ||
        el.hasAttribute("data-design-agent-chrome") ||
        el.getAttribute("aria-hidden") === "true" ||
        (!isNaN(opacity) && opacity <= 0),
      allowOverlap:
        inherited.allowOverlap || el.hasAttribute("data-allow-overlap"),
    };
    flagsCache.set(el, flags);
    return flags;
  }

  interface ClipBox {
    left: number;
    top: number;
    right: number;
    bottom: number;
    clipX: boolean;
    clipY: boolean;
  }

  const clipCache = new Map<Element, ClipBox[]>();

  // Padding boxes of the element and its ancestors that cut off overflowing
  // content. Text beyond them is not painted, so it cannot collide with
  // neighbours (an ellipsized label would otherwise "overlap" its sibling).
  function clipBoxesOf(el: Element): ClipBox[] {
    const cached = clipCache.get(el);
    if (cached) return cached;
    const parent = el.parentElement;
    const inherited: ClipBox[] =
      parent && parent !== document.body && parent !== docEl
        ? clipBoxesOf(parent)
        : [];
    let boxes = inherited;
    if (el !== document.body && el !== docEl) {
      const style = window.getComputedStyle(el);
      const clipX = style.overflowX !== "visible";
      const clipY = style.overflowY !== "visible";
      const isInline = style.display === "inline" || style.display === "contents";
      if ((clipX || clipY) && !isInline) {
        const r = el.getBoundingClientRect();
        boxes = [
          ...inherited,
          {
            left: r.left + (parseFloat(style.borderLeftWidth) || 0),
            top: r.top + (parseFloat(style.borderTopWidth) || 0),
            right: r.right - (parseFloat(style.borderRightWidth) || 0),
            bottom: r.bottom - (parseFloat(style.borderBottomWidth) || 0),
            clipX,
            clipY,
          },
        ];
      }
    }
    clipCache.set(el, boxes);
    return boxes;
  }

  interface Run {
    el: Element;
    text: string;
    left: number;
    top: number;
    right: number;
    bottom: number;
  }

  const runs: Run[] = [];
  const textWalker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (
    let node = textWalker.nextNode();
    node !== null;
    node = textWalker.nextNode()
  ) {
    const value = node.nodeValue ?? "";
    const owner = node.parentElement;
    if (!owner || value.trim().length === 0) continue;
    const flags = flagsOf(owner);
    if (flags.hidden || flags.allowOverlap) continue;
    const style = window.getComputedStyle(owner);
    if (style.display === "none" || style.visibility !== "visible") continue;

    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = range.getClientRects();
    const boxes = clipBoxesOf(owner);
    for (let i = 0; i < rects.length; i++) {
      const rect = rects[i];
      if (!rect) continue;
      let left = rect.left;
      let top = rect.top;
      let right = rect.right;
      let bottom = rect.bottom;
      for (const box of boxes) {
        if (box.clipX) {
          left = Math.max(left, box.left);
          right = Math.min(right, box.right);
        }
        if (box.clipY) {
          top = Math.max(top, box.top);
          bottom = Math.min(bottom, box.bottom);
        }
      }
      if (right - left <= 0 || bottom - top <= 0) continue;
      runs.push({ el: owner, text: value, left, top, right, bottom });
    }
  }

  runs.sort((x, y) => x.top - y.top);
  const seenOverlaps = new Set<string>();
  for (let i = 0; i < runs.length; i++) {
    const a = runs[i];
    if (!a) continue;
    for (let j = i + 1; j < runs.length; j++) {
      const b = runs[j];
      if (!b || b.top >= a.bottom) break;
      if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const smaller = Math.min(a.bottom - a.top, b.bottom - b.top);
      if (width < MIN_OVERLAP_WIDTH) continue;
      if (height < smaller * MIN_OVERLAP_HEIGHT_SHARE) continue;
      const pair = [sample(a.text), sample(b.text)].sort();
      const key = pair.join("\u0000");
      if (seenOverlaps.has(key)) continue;
      seenOverlaps.add(key);
      findings.overlaps.push({ a: sample(a.text), b: sample(b.text) });
      if (findings.overlaps.length >= MAX_FINDINGS) break;
    }
    if (findings.overlaps.length >= MAX_FINDINGS) break;
  }

  const seenClipped = new Set<string>();
  const elementWalker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
  for (
    let node = elementWalker.nextNode();
    node !== null && findings.clipped.length < MAX_FINDINGS;
    node = elementWalker.nextNode()
  ) {
    const el = node as HTMLElement;
    if (flagsOf(el).hidden) continue;
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility !== "visible") continue;
    if (style.display === "inline" || style.display === "contents") continue;
    const clipsX = style.overflowX === "hidden" || style.overflowX === "clip";
    const clipsY = style.overflowY === "hidden" || style.overflowY === "clip";
    if (!clipsX && !clipsY) continue;
    if (el.clientWidth <= 1 || el.clientHeight <= 1) continue;
    if (style.textOverflow.includes("ellipsis")) continue;
    const lineClamp = style.getPropertyValue("-webkit-line-clamp");
    if (lineClamp !== "" && lineClamp !== "none") continue;

    let direct = "";
    for (let c = el.firstChild; c !== null; c = c.nextSibling) {
      if (c.nodeType === 3) direct += c.nodeValue ?? "";
    }
    if (direct.trim().length === 0) continue;

    const axis =
      clipsX && el.scrollWidth - el.clientWidth > 1
        ? "width"
        : clipsY && el.scrollHeight - el.clientHeight > 1
          ? "height"
          : null;
    if (axis === null) continue;
    const text = sample(direct);
    const key = `${axis}\u0000${text}`;
    if (seenClipped.has(key)) continue;
    seenClipped.add(key);
    findings.clipped.push({ text, axis });
  }

  return findings;
}
