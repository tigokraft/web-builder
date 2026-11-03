/** Axis-aligned box in user units. */
export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface SvgElement {
  tag: string;
  attrs: Record<string, string>;
  /** Presentation attributes after inheritance from ancestors (fill, stroke, stroke-*). */
  inherited: Record<string, string>;
  /** Inside <defs>, <mask>, <clipPath> or other non-rendered containers. */
  hidden: boolean;
  /** Accumulated translate() from ancestors and the element itself. */
  translate: [number, number];
}

export interface ParsedSvg {
  root: Record<string, string>;
  elements: SvgElement[];
  /** Text outside tags, which an icon must not have. */
  strayText: string[];
  /** Tags that never closed or closed out of order. */
  unbalanced: boolean;
}

const INHERITED = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "fill-rule", "opacity"];
const NON_RENDERED = new Set(["defs", "mask", "clipPath", "symbol", "pattern", "linearGradient", "radialGradient", "filter", "title", "desc", "metadata", "style", "script"]);

export function parseAttributes(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/([:\w-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    out[m[1] ?? ""] = m[3] ?? m[4] ?? "";
  }
  return out;
}

function parseTranslate(transform: string | undefined): [number, number] | null {
  if (!transform) return [0, 0];
  const m = transform.trim().match(/^translate\(\s*(-?[\d.]+)(?:[\s,]+(-?[\d.]+))?\s*\)$/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2] ?? 0)];
}

/** A small tag parser for icon-sized SVG. */
export function parseSvg(svg: string): ParsedSvg {
  const source = svg.replace(/<\?xml[\s\S]*?\?>/g, "").replace(/<!--[\s\S]*?-->/g, "");
  const elements: SvgElement[] = [];
  const strayText: string[] = [];
  let root: Record<string, string> = {};
  const stack: Array<{ tag: string; inherited: Record<string, string>; hidden: boolean; translate: [number, number] }> = [];
  let unbalanced = false;
  let last = 0;

  for (const m of source.matchAll(/<(\/?)([a-zA-Z][\w:-]*)([^>]*?)(\/?)>/g)) {
    const between = source.slice(last, m.index).trim();
    if (between && stack.length > 0) strayText.push(between);
    last = (m.index ?? 0) + m[0].length;
    const closing = m[1] === "/";
    const tag = m[2] ?? "";
    const selfClosing = m[4] === "/";
    if (closing) {
      const top = stack.pop();
      if (!top || top.tag !== tag) unbalanced = true;
      continue;
    }
    const attrs = parseAttributes(m[3] ?? "");
    const parent = stack[stack.length - 1];
    if (tag === "svg" && !parent) {
      root = attrs;
      const inherited: Record<string, string> = {};
      for (const k of INHERITED) if (attrs[k] !== undefined) inherited[k] = attrs[k];
      stack.push({ tag, inherited, hidden: false, translate: [0, 0] });
      continue;
    }
    const inherited: Record<string, string> = { ...(parent?.inherited ?? {}) };
    for (const k of INHERITED) if (attrs[k] !== undefined) inherited[k] = attrs[k];
    const own = parseTranslate(attrs["transform"]) ?? [0, 0];
    const translate: [number, number] = [(parent?.translate[0] ?? 0) + own[0], (parent?.translate[1] ?? 0) + own[1]];
    const hidden = (parent?.hidden ?? false) || NON_RENDERED.has(tag);
    elements.push({ tag, attrs, inherited, hidden, translate });
    if (!selfClosing) stack.push({ tag, inherited, hidden, translate });
  }
  if (stack.length > 0) unbalanced = true;
  return { root, elements, strayText, unbalanced };
}

function num(v: string | undefined, fallback = 0): number {
  const n = Number(v);
  return v === undefined || Number.isNaN(n) ? fallback : n;
}

function extend(box: Box | null, x: number, y: number): Box {
  if (!box) return { minX: x, minY: y, maxX: x, maxY: y };
  return { minX: Math.min(box.minX, x), minY: Math.min(box.minY, y), maxX: Math.max(box.maxX, x), maxY: Math.max(box.maxY, y) };
}

function union(a: Box | null, b: Box | null): Box | null {
  if (!a) return b;
  if (!b) return a;
  return { minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) };
}

/** Roots in [0, 1] of the derivative of a cubic Bezier on one axis. */
function cubicExtrema(p0: number, p1: number, p2: number, p3: number): number[] {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  const out: number[] = [];
  if (Math.abs(a) < 1e-12) {
    if (Math.abs(b) > 1e-12) out.push(-c / b);
  } else {
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      out.push((-b + s) / (2 * a), (-b - s) / (2 * a));
    }
  }
  return out.filter((t) => t > 0 && t < 1);
}

function cubicAt(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function cubicBox(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number): Box {
  let box = extend(extend(null, x0, y0), x3, y3);
  for (const t of cubicExtrema(x0, x1, x2, x3)) box = extend(box, cubicAt(x0, x1, x2, x3, t), y0);
  for (const t of cubicExtrema(y0, y1, y2, y3)) box = extend(box, x0, cubicAt(y0, y1, y2, y3, t));
  // The extend calls above pin the other axis to an endpoint, which is always inside the box.
  return box;
}

function arcBox(x1: number, y1: number, rxIn: number, ryIn: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): Box {
  let box = extend(extend(null, x1, y1), x2, y2);
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return box;
  const phi = (phiDeg * Math.PI) / 180;
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) {
    rx *= Math.sqrt(lambda);
    ry *= Math.sqrt(lambda);
  }
  const num2 = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  let coef = Math.sqrt(Math.max(0, num2 / den));
  if (large === sweep) coef = -coef;
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const a = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    return a;
  };
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const steps = 64;
  for (let i = 1; i < steps; i++) {
    const t = theta1 + (delta * i) / steps;
    const px = cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin;
    const py = cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos;
    box = extend(box, px, py);
  }
  return box;
}

export interface PathStats {
  box: Box | null;
  segments: number;
  numbers: string[];
}

/** Measures path data: exact Bezier and arc bounds, segment count, and the raw numbers. */
export function measurePath(d: string): PathStats {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? [];
  const numbers = tokens.filter((t) => !/^[A-Za-z]$/.test(t));
  let box: Box | null = null;
  let i = 0;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrl: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  let segments = 0;
  const next = () => Number(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i] ?? "");

  while (i < tokens.length) {
    if (/^[A-Za-z]$/.test(tokens[i] ?? "")) cmd = tokens[i++] ?? "";
    else if (!cmd) break;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === "Z") {
      x = sx;
      y = sy;
      lastCtrl = lastQ = null;
      segments++;
      continue;
    }
    if (!isNum()) break;
    if (C === "M") {
      x = (rel ? x : 0) + next();
      y = (rel ? y : 0) + next();
      sx = x;
      sy = y;
      box = extend(box, x, y);
      cmd = rel ? "l" : "L";
      lastCtrl = lastQ = null;
      continue;
    }
    segments++;
    if (C === "L") {
      x = (rel ? x : 0) + next();
      y = (rel ? y : 0) + next();
      box = extend(box, x, y);
      lastCtrl = lastQ = null;
    } else if (C === "H") {
      x = (rel ? x : 0) + next();
      box = extend(box, x, y);
      lastCtrl = lastQ = null;
    } else if (C === "V") {
      y = (rel ? y : 0) + next();
      box = extend(box, x, y);
      lastCtrl = lastQ = null;
    } else if (C === "C" || C === "S") {
      let x1: number;
      let y1: number;
      if (C === "C") {
        x1 = (rel ? x : 0) + next();
        y1 = (rel ? y : 0) + next();
      } else {
        x1 = lastCtrl ? 2 * x - lastCtrl[0] : x;
        y1 = lastCtrl ? 2 * y - lastCtrl[1] : y;
      }
      const x2 = (rel ? x : 0) + next();
      const y2 = (rel ? y : 0) + next();
      const ex = (rel ? x : 0) + next();
      const ey = (rel ? y : 0) + next();
      box = union(box, cubicBox(x, y, x1, y1, x2, y2, ex, ey));
      lastCtrl = [x2, y2];
      lastQ = null;
      x = ex;
      y = ey;
    } else if (C === "Q" || C === "T") {
      let qx: number;
      let qy: number;
      if (C === "Q") {
        qx = (rel ? x : 0) + next();
        qy = (rel ? y : 0) + next();
      } else {
        qx = lastQ ? 2 * x - lastQ[0] : x;
        qy = lastQ ? 2 * y - lastQ[1] : y;
      }
      const ex = (rel ? x : 0) + next();
      const ey = (rel ? y : 0) + next();
      // Elevate to cubic for one bounds routine.
      box = union(box, cubicBox(x, y, x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey));
      lastQ = [qx, qy];
      lastCtrl = null;
      x = ex;
      y = ey;
    } else if (C === "A") {
      const rx = next();
      const ry = next();
      const rot = next();
      const large = next() !== 0;
      const sweep = next() !== 0;
      const ex = (rel ? x : 0) + next();
      const ey = (rel ? y : 0) + next();
      box = union(box, arcBox(x, y, rx, ry, rot, large, sweep, ex, ey));
      lastCtrl = lastQ = null;
      x = ex;
      y = ey;
    } else {
      break;
    }
  }
  return { box, segments, numbers };
}

/** Geometry box of one drawable element, before stroke. */
export function elementBox(el: SvgElement): Box | null {
  const a = el.attrs;
  let box: Box | null = null;
  switch (el.tag) {
    case "path":
      box = measurePath(a["d"] ?? "").box;
      break;
    case "circle": {
      const r = num(a["r"]);
      box = { minX: num(a["cx"]) - r, minY: num(a["cy"]) - r, maxX: num(a["cx"]) + r, maxY: num(a["cy"]) + r };
      break;
    }
    case "ellipse": {
      const rx = num(a["rx"]);
      const ry = num(a["ry"]);
      box = { minX: num(a["cx"]) - rx, minY: num(a["cy"]) - ry, maxX: num(a["cx"]) + rx, maxY: num(a["cy"]) + ry };
      break;
    }
    case "rect":
      box = { minX: num(a["x"]), minY: num(a["y"]), maxX: num(a["x"]) + num(a["width"]), maxY: num(a["y"]) + num(a["height"]) };
      break;
    case "line":
      box = extend(extend(null, num(a["x1"]), num(a["y1"])), num(a["x2"]), num(a["y2"]));
      break;
    case "polyline":
    case "polygon": {
      const pts = (a["points"] ?? "").trim().split(/[\s,]+/).map(Number);
      for (let k = 0; k + 1 < pts.length; k += 2) box = extend(box, pts[k] ?? 0, pts[k + 1] ?? 0);
      break;
    }
    default:
      return null;
  }
  if (!box) return null;
  const [tx, ty] = el.translate;
  return { minX: box.minX + tx, minY: box.minY + ty, maxX: box.maxX + tx, maxY: box.maxY + ty };
}

export const DRAWABLE = new Set(["path", "circle", "ellipse", "rect", "line", "polyline", "polygon"]);

function isStroked(el: SvgElement): boolean {
  const s = el.inherited["stroke"];
  return s !== undefined && s !== "none";
}

export interface IconMeasure {
  /** Ink box including half the stroke width, scaled to a 24 unit grid. */
  ink: Box | null;
  /** Largest side of the ink box on the 24 unit grid. */
  extent: number;
  drawables: number;
}

/** Measures the painted area of an icon, scaled to a 24 unit grid. */
export function measureIcon(svg: string): IconMeasure {
  const parsed = parseSvg(svg);
  const vb = (parsed.root["viewBox"] ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
  const vbX = vb[0] ?? 0;
  const vbY = vb[1] ?? 0;
  const vbW = vb[2] || 24;
  const vbH = vb[3] || 24;
  const scale = 24 / Math.max(vbW, vbH);
  let ink: Box | null = null;
  let drawables = 0;
  for (const el of parsed.elements) {
    if (el.hidden || !DRAWABLE.has(el.tag)) continue;
    // Invisible helpers such as Tabler's 24x24 bounding box path paint nothing.
    if ((el.inherited["fill"] ?? "black") === "none" && !isStroked(el)) continue;
    const box = elementBox(el);
    if (!box) continue;
    drawables++;
    const half = isStroked(el) ? num(el.inherited["stroke-width"], 1) / 2 : 0;
    ink = union(ink, { minX: box.minX - half, minY: box.minY - half, maxX: box.maxX + half, maxY: box.maxY + half });
  }
  if (!ink) return { ink: null, extent: 0, drawables };
  const scaled: Box = {
    minX: (ink.minX - vbX) * scale,
    minY: (ink.minY - vbY) * scale,
    maxX: (ink.maxX - vbX) * scale,
    maxY: (ink.maxY - vbY) * scale,
  };
  return { ink: scaled, extent: Math.max(scaled.maxX - scaled.minX, scaled.maxY - scaled.minY), drawables };
}

/** Median extent of a sample of a library's icons: the optical size custom icons must match. */
export function referenceExtent(svgs: string[], sample = 400): number | null {
  const step = Math.max(1, Math.floor(svgs.length / sample));
  const extents: number[] = [];
  for (let k = 0; k < svgs.length; k += step) {
    const m = measureIcon(svgs[k] ?? "");
    if (m.ink && m.extent > 4) extents.push(m.extent);
  }
  if (extents.length === 0) return null;
  extents.sort((a, b) => a - b);
  const mid = Math.floor(extents.length / 2);
  return extents.length % 2 ? (extents[mid] ?? null) : ((extents[mid - 1] ?? 0) + (extents[mid] ?? 0)) / 2;
}
