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

/** Points along an SVG elliptical arc, excluding the start point. */
function arcPoints(x1: number, y1: number, rxIn: number, ryIn: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number, steps: number): Pt[] {
  let rx = Math.abs(rxIn);
  let ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0 || (x1 === x2 && y1 === y2)) return [[x2, y2]];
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
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const out: Pt[] = [];
  for (let i = 1; i < steps; i++) {
    const t = theta1 + (delta * i) / steps;
    out.push([cx + rx * Math.cos(t) * cos - ry * Math.sin(t) * sin, cy + rx * Math.cos(t) * sin + ry * Math.sin(t) * cos]);
  }
  out.push([x2, y2]);
  return out;
}

function arcBox(x1: number, y1: number, rx: number, ry: number, phiDeg: number, large: boolean, sweep: boolean, x2: number, y2: number): Box {
  let box = extend(null, x1, y1);
  for (const [px, py] of arcPoints(x1, y1, rx, ry, phiDeg, large, sweep, x2, y2, 64)) box = extend(box, px, py);
  return box;
}

function cubicPoints(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number, steps: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    out.push([cubicAt(x0, x1, x2, x3, t), cubicAt(y0, y1, y2, y3, t)]);
  }
  return out;
}

export type Pt = [number, number];

export interface Subpath {
  points: Pt[];
  closed: boolean;
}

export interface PathStats {
  box: Box | null;
  segments: number;
  numbers: string[];
  /** The path flattened to polylines, one per subpath. */
  subpaths: Subpath[];
  /** Start-to-end distance of each drawn segment, in path units, and whether it is a curve or arc. */
  chords: Array<{ curve: boolean; length: number; from: Pt; to: Pt }>;
}

const CURVE_STEPS = 12;
const ARC_STEPS = 24;

/** Measures path data: exact Bezier and arc bounds, segment count, and the raw numbers. */
export function measurePath(d: string): PathStats {
  const numbers: string[] = [];
  let pos = 0;
  const skip = () => {
    while (pos < d.length && /[\s,]/.test(d[pos] ?? "")) pos++;
  };
  const NUMBER = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/y;
  const isNum = () => {
    skip();
    return pos < d.length && /[-+.\d]/.test(d[pos] ?? "");
  };
  const next = () => {
    skip();
    NUMBER.lastIndex = pos;
    const m = NUMBER.exec(d);
    if (!m) {
      pos = d.length;
      return NaN;
    }
    pos = NUMBER.lastIndex;
    numbers.push(m[0]);
    return Number(m[0]);
  };
  /** Arc flags are single characters and may run into the next number ("a2 2 0 00-2-2"). */
  const flag = () => {
    skip();
    const c = d[pos];
    if (c === "0" || c === "1") {
      pos++;
      numbers.push(c);
      return Number(c);
    }
    return next();
  };
  let box: Box | null = null;
  let cmd = "";
  let x = 0;
  let y = 0;
  let sx = 0;
  let sy = 0;
  let lastCtrl: [number, number] | null = null;
  let lastQ: [number, number] | null = null;
  let segments = 0;
  const chords: PathStats["chords"] = [];
  const subpaths: Subpath[] = [];
  let current: Subpath | null = null;
  const push = (...pts: Pt[]) => {
    if (!current) {
      current = { points: [[x, y]], closed: false };
      subpaths.push(current);
    }
    current.points.push(...pts);
  };

  for (;;) {
    skip();
    if (pos >= d.length) break;
    const ch = d[pos] ?? "";
    if (/[MmLlHhVvCcSsQqTtAaZz]/.test(ch)) {
      cmd = ch;
      pos++;
    } else if (!cmd || !isNum()) break;
    const rel = cmd === cmd.toLowerCase();
    const C = cmd.toUpperCase();
    if (C === "Z") {
      chords.push({ curve: false, length: Math.hypot(sx - x, sy - y), from: [x, y], to: [sx, sy] });
      if (current) {
        (current as Subpath).closed = true;
        push([sx, sy]);
      }
      current = null;
      x = sx;
      y = sy;
      lastCtrl = lastQ = null;
      segments++;
      // Numbers cannot follow Z without a command.
      cmd = "";
      continue;
    }
    if (!isNum()) break;
    if (C === "M") {
      x = (rel ? x : 0) + next();
      y = (rel ? y : 0) + next();
      sx = x;
      sy = y;
      box = extend(box, x, y);
      current = { points: [[x, y]], closed: false };
      subpaths.push(current);
      cmd = rel ? "l" : "L";
      lastCtrl = lastQ = null;
      continue;
    }
    segments++;
    const px = x;
    const py = y;
    if (C === "L") {
      x = (rel ? x : 0) + next();
      y = (rel ? y : 0) + next();
      box = extend(box, x, y);
      push([x, y]);
      lastCtrl = lastQ = null;
    } else if (C === "H") {
      x = (rel ? x : 0) + next();
      box = extend(box, x, y);
      push([x, y]);
      lastCtrl = lastQ = null;
    } else if (C === "V") {
      y = (rel ? y : 0) + next();
      box = extend(box, x, y);
      push([x, y]);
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
      push(...cubicPoints(x, y, x1, y1, x2, y2, ex, ey, CURVE_STEPS));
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
      const c1x = x + (2 / 3) * (qx - x);
      const c1y = y + (2 / 3) * (qy - y);
      const c2x = ex + (2 / 3) * (qx - ex);
      const c2y = ey + (2 / 3) * (qy - ey);
      box = union(box, cubicBox(x, y, c1x, c1y, c2x, c2y, ex, ey));
      push(...cubicPoints(x, y, c1x, c1y, c2x, c2y, ex, ey, CURVE_STEPS));
      lastQ = [qx, qy];
      lastCtrl = null;
      x = ex;
      y = ey;
    } else if (C === "A") {
      const rx = next();
      const ry = next();
      const rot = next();
      const large = flag() !== 0;
      const sweep = flag() !== 0;
      const ex = (rel ? x : 0) + next();
      const ey = (rel ? y : 0) + next();
      box = union(box, arcBox(x, y, rx, ry, rot, large, sweep, ex, ey));
      push(...arcPoints(x, y, rx, ry, rot, large, sweep, ex, ey, ARC_STEPS));
      lastCtrl = lastQ = null;
      x = ex;
      y = ey;
    } else {
      break;
    }
    chords.push({ curve: C !== "L" && C !== "H" && C !== "V", length: Math.hypot(x - px, y - py), from: [px, py], to: [x, y] });
  }
  return { box, segments, numbers, subpaths, chords };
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

/** Straight segments of one drawable element as start and end points, translate applied. */
export function straightSegments(el: SvgElement): Array<[Pt, Pt]> {
  const a = el.attrs;
  const out: Array<[Pt, Pt]> = [];
  const [tx, ty] = el.translate;
  const at = (x: number, y: number): Pt => [x + tx, y + ty];
  const chain = (pts: Pt[], closed: boolean) => {
    for (let i = 0; i + 1 < pts.length; i++) out.push([pts[i] as Pt, pts[i + 1] as Pt]);
    const first = pts[0];
    const last = pts[pts.length - 1];
    if (closed && first && last && pts.length > 2) out.push([last, first]);
  };
  switch (el.tag) {
    case "line":
      out.push([at(num(a["x1"]), num(a["y1"])), at(num(a["x2"]), num(a["y2"]))]);
      break;
    case "polyline":
    case "polygon": {
      const n = (a["points"] ?? "").trim().split(/[\s,]+/).map(Number);
      const pts: Pt[] = [];
      for (let k = 0; k + 1 < n.length; k += 2) pts.push(at(n[k] ?? 0, n[k + 1] ?? 0));
      chain(pts, el.tag === "polygon");
      break;
    }
    case "rect": {
      const x = num(a["x"]);
      const y = num(a["y"]);
      const w = num(a["width"]);
      const h = num(a["height"]);
      const r = Math.min(num(a["rx"] ?? a["ry"]), w / 2, h / 2);
      out.push([at(x + r, y), at(x + w - r, y)], [at(x + w, y + r), at(x + w, y + h - r)]);
      out.push([at(x + w - r, y + h), at(x + r, y + h)], [at(x, y + h - r), at(x, y + r)]);
      break;
    }
    case "path":
      for (const c of measurePath(a["d"] ?? "").chords) {
        if (!c.curve && c.length > 0) out.push([at(c.from[0], c.from[1]), at(c.to[0], c.to[1])]);
      }
      break;
    default:
      break;
  }
  return out;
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

const CIRCLE_STEPS = 64;

function ellipsePoints(cx: number, cy: number, rx: number, ry: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= CIRCLE_STEPS; i++) {
    const t = (2 * Math.PI * i) / CIRCLE_STEPS;
    out.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
  }
  return out;
}

function rectPoints(x: number, y: number, w: number, h: number, rxIn: number, ryIn: number): Pt[] {
  const rx = Math.min(Math.max(0, rxIn), w / 2);
  const ry = Math.min(Math.max(0, ryIn), h / 2);
  if (rx === 0 || ry === 0) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
  const corner = (cx: number, cy: number, from: number): Pt[] => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 4; i++) {
      const t = from + (Math.PI / 2) * (i / 4);
      pts.push([cx + rx * Math.cos(t), cy + ry * Math.sin(t)]);
    }
    return pts;
  };
  const pts = [
    ...corner(x + w - rx, y + ry, -Math.PI / 2),
    ...corner(x + w - rx, y + h - ry, 0),
    ...corner(x + rx, y + h - ry, Math.PI / 2),
    ...corner(x + rx, y + ry, Math.PI),
  ];
  pts.push(pts[0] as Pt);
  return pts;
}

/** An element's outline as polylines in its own user units, translate applied. */
export function elementSubpaths(el: SvgElement): Subpath[] {
  const a = el.attrs;
  let subs: Subpath[];
  switch (el.tag) {
    case "path":
      subs = measurePath(a["d"] ?? "").subpaths;
      break;
    case "circle":
      subs = [{ points: ellipsePoints(num(a["cx"]), num(a["cy"]), num(a["r"]), num(a["r"])), closed: true }];
      break;
    case "ellipse":
      subs = [{ points: ellipsePoints(num(a["cx"]), num(a["cy"]), num(a["rx"]), num(a["ry"])), closed: true }];
      break;
    case "rect": {
      const rx = a["rx"] ?? a["ry"];
      const ry = a["ry"] ?? a["rx"];
      subs = [{ points: rectPoints(num(a["x"]), num(a["y"]), num(a["width"]), num(a["height"]), num(rx), num(ry)), closed: true }];
      break;
    }
    case "line":
      subs = [{ points: [[num(a["x1"]), num(a["y1"])], [num(a["x2"]), num(a["y2"])]], closed: false }];
      break;
    case "polyline":
    case "polygon": {
      const n = (a["points"] ?? "").trim().split(/[\s,]+/).map(Number);
      const pts: Pt[] = [];
      for (let k = 0; k + 1 < n.length; k += 2) pts.push([n[k] ?? 0, n[k + 1] ?? 0]);
      if (el.tag === "polygon" && pts.length > 0) pts.push(pts[0] as Pt);
      subs = [{ points: pts, closed: el.tag === "polygon" }];
      break;
    }
    default:
      return [];
  }
  const [tx, ty] = el.translate;
  if (tx === 0 && ty === 0) return subs;
  return subs.map((sp) => ({ closed: sp.closed, points: sp.points.map(([x, y]) => [x + tx, y + ty] as Pt) }));
}

function segDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  let t = len === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len;
  t = Math.max(0, Math.min(1, t));
  const ex = ax + t * dx - px;
  const ey = ay + t * dy - py;
  return ex * ex + ey * ey;
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Smallest distance between two polylines (0 when they touch or cross). */
export function polylineDistance(a: Pt[], b: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < a.length; i++) {
    const p = a[i] as Pt;
    const q = a[i + 1] as Pt;
    for (let j = 0; j + 1 < b.length; j++) {
      const r = b[j] as Pt;
      const s = b[j + 1] as Pt;
      if (segmentsCross(p, q, r, s)) return 0;
      best = Math.min(
        best,
        segDistSq(p[0], p[1], r[0], r[1], s[0], s[1]),
        segDistSq(q[0], q[1], r[0], r[1], s[0], s[1]),
        segDistSq(r[0], r[1], p[0], p[1], q[0], q[1]),
        segDistSq(s[0], s[1], p[0], p[1], q[0], q[1])
      );
    }
  }
  if (a.length === 1 || b.length === 1) {
    for (const p of a) for (const q of b) best = Math.min(best, (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2);
  }
  return Math.sqrt(best);
}

function inside(px: number, py: number, subs: Subpath[], evenodd: boolean): boolean {
  let winding = 0;
  let crossings = 0;
  for (const sp of subs) {
    const pts = sp.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as Pt;
      const b = (i + 1 < pts.length ? pts[i + 1] : pts[0]) as Pt;
      if (a[1] <= py) {
        if (b[1] > py && (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]) > 0) {
          winding++;
          crossings++;
        }
      } else if (b[1] <= py && (b[0] - a[0]) * (py - a[1]) - (px - a[0]) * (b[1] - a[1]) < 0) {
        winding--;
        crossings++;
      }
    }
  }
  return evenodd ? crossings % 2 === 1 : winding !== 0;
}

/** A painted shape, scaled to the 24 unit grid. */
export interface InkPart {
  element: number;
  subpaths: Subpath[];
  stroke: number;
  filled: boolean;
  evenodd: boolean;
  box: Box;
}

export interface InkAnalysis {
  /** Painted area in square units of the 24 grid. */
  area: number;
  /** Center of gravity of the painted area. */
  centroid: Pt | null;
  /** Painted area over the square of the ink extent: how dark the icon reads for its size. */
  coverage: number;
  extent: number;
  /**
   * Smallest edge-to-edge gap between separate shapes (strokes included). Parts whose
   * center lines touch or whose strokes overlap count as one shape. Null with one shape.
   */
  minGap: number | null;
  /** The two parts that are closest without touching, as element index and subpath index. */
  closest: [string, string] | null;
}

/** Parts closer than this (center line to center line) count as joined. */
const JOIN_DISTANCE = 0.1;
const RASTER_STEP = 0.5;

export function inkParts(svg: string): InkPart[] {
  const parsed = parseSvg(svg);
  const vb = (parsed.root["viewBox"] ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
  const vbX = vb[0] ?? 0;
  const vbY = vb[1] ?? 0;
  const scale = 24 / Math.max(vb[2] || 24, vb[3] || 24);
  const parts: InkPart[] = [];
  parsed.elements.forEach((el, index) => {
    if (el.hidden || !DRAWABLE.has(el.tag)) return;
    const filled = (el.inherited["fill"] ?? "black") !== "none";
    const stroke = isStroked(el) ? num(el.inherited["stroke-width"], 1) * scale : 0;
    if (!filled && stroke === 0) return;
    const subpaths = elementSubpaths(el).map((sp) => ({
      closed: sp.closed,
      points: sp.points.map(([x, y]) => [(x - vbX) * scale, (y - vbY) * scale] as Pt),
    }));
    let box: Box | null = null;
    for (const sp of subpaths) for (const [x, y] of sp.points) box = extend(box, x, y);
    if (!box) return;
    const half = stroke / 2;
    parts.push({
      element: index,
      subpaths,
      stroke,
      filled,
      evenodd: el.inherited["fill-rule"] === "evenodd",
      box: { minX: box.minX - half, minY: box.minY - half, maxX: box.maxX + half, maxY: box.maxY + half },
    });
  });
  return parts;
}

function contains(outer: Box, inner: Box): boolean {
  return outer.minX <= inner.minX && outer.minY <= inner.minY && outer.maxX >= inner.maxX && outer.maxY >= inner.maxY;
}

/**
 * Rasterizes the ink on a half-unit grid to measure area, center of gravity and
 * coverage, and measures the gaps between separate parts.
 */
export function analyzeInk(svg: string): InkAnalysis {
  const parts = inkParts(svg);
  const { extent } = measureIcon(svg);
  let count = 0;
  let sx = 0;
  let sy = 0;
  for (let y = RASTER_STEP / 2; y < 24; y += RASTER_STEP) {
    for (let x = RASTER_STEP / 2; x < 24; x += RASTER_STEP) {
      let hit = false;
      for (const part of parts) {
        const b = part.box;
        if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
        if (part.filled && inside(x, y, part.subpaths, part.evenodd)) {
          hit = true;
          break;
        }
        if (part.stroke > 0) {
          const r2 = (part.stroke / 2) ** 2;
          for (const sp of part.subpaths) {
            const pts = sp.points;
            for (let i = 0; i + 1 < pts.length && !hit; i++) {
              const p = pts[i] as Pt;
              const q = pts[i + 1] as Pt;
              if (segDistSq(x, y, p[0], p[1], q[0], q[1]) <= r2) hit = true;
            }
            if (hit) break;
          }
          if (hit) break;
        }
      }
      if (hit) {
        count++;
        sx += x;
        sy += y;
      }
    }
  }
  const area = count * RASTER_STEP * RASTER_STEP;

  // Separate parts: every subpath of a stroked shape, every filled shape.
  const pieces: Array<{ id: string; points: Pt[]; stroke: number; box: Box }> = [];
  for (const part of parts) {
    if (part.stroke > 0 && !part.filled) {
      part.subpaths.forEach((sp, k) => {
        let box: Box | null = null;
        for (const [x, y] of sp.points) box = extend(box, x, y);
        if (box) pieces.push({ id: `${part.element}.${k}`, points: sp.points, stroke: part.stroke, box });
      });
    } else {
      pieces.push({ id: `${part.element}`, points: part.subpaths.flatMap((sp) => sp.points), stroke: part.stroke, box: part.box });
    }
  }
  // Parts that touch form one connected shape; spacing applies only between separate shapes.
  const parent = pieces.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i] as number] as number;
      i = parent[i] as number;
    }
    return i;
  };
  const distances: Array<{ i: number; j: number; d: number }> = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 1; j < pieces.length; j++) {
      const a = pieces[i] as (typeof pieces)[number];
      const b = pieces[j] as (typeof pieces)[number];
      // A filled shape inside another (a hole or an inlay) is not a separate shape.
      if (a.stroke === 0 && b.stroke === 0 && (contains(a.box, b.box) || contains(b.box, a.box))) {
        parent[find(i)] = find(j);
        continue;
      }
      const d = polylineDistance(a.points, b.points);
      // Touching center lines or overlapping strokes read as one connected shape.
      if (d <= JOIN_DISTANCE || d <= (a.stroke + b.stroke) / 2) parent[find(i)] = find(j);
      else distances.push({ i, j, d });
    }
  }
  let minGap: number | null = null;
  let closest: [string, string] | null = null;
  for (const { i, j, d } of distances) {
    if (find(i) === find(j)) continue;
    const a = pieces[i] as (typeof pieces)[number];
    const b = pieces[j] as (typeof pieces)[number];
    const gap = d - (a.stroke + b.stroke) / 2;
    if (minGap === null || gap < minGap) {
      minGap = gap;
      closest = [a.id, b.id];
    }
  }
  return {
    area,
    centroid: count > 0 ? [sx / count, sy / count] : null,
    coverage: extent > 0 ? area / (extent * extent) : 0,
    extent,
    minGap,
    closest,
  };
}

export interface ReferenceStats {
  /** Median ink extent. */
  extent: number;
  /** 5th and 95th percentile coverage: the band of visual weight the set stays in. Absent for small samples. */
  coverage?: { min: number; max: number };
  /** 95th percentile path segment count: the most detail the set uses. Absent for small samples. */
  segments?: number;
  /** Icons measured. */
  sampled: number;
}

/** Percentile bands need at least this many icons to describe a set. */
const MIN_BAND_SAMPLE = 20;

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.round((sorted.length - 1) * p)));
  return sorted[idx] ?? 0;
}

function segmentCount(svg: string): number {
  return parseSvg(svg)
    .elements.filter((el) => !el.hidden && DRAWABLE.has(el.tag))
    .reduce((n, el) => n + (el.tag === "path" ? measurePath(el.attrs["d"] ?? "").segments : 1), 0);
}

/** Measures a sample of a library style: the size, weight and detail custom icons must match. */
export function referenceStats(svgs: string[], sample = 160): ReferenceStats | null {
  const step = Math.max(1, Math.floor(svgs.length / sample));
  const extents: number[] = [];
  const coverages: number[] = [];
  const segments: number[] = [];
  for (let k = 0; k < svgs.length; k += step) {
    const svg = svgs[k] ?? "";
    const m = measureIcon(svg);
    if (!m.ink || m.extent <= 4) continue;
    extents.push(m.extent);
    coverages.push(analyzeInk(svg).coverage);
    segments.push(segmentCount(svg));
  }
  if (extents.length === 0) return null;
  const asc = (a: number, b: number) => a - b;
  extents.sort(asc);
  coverages.sort(asc);
  segments.sort(asc);
  const banded = extents.length >= MIN_BAND_SAMPLE;
  return {
    extent: percentile(extents, 0.5),
    ...(banded
      ? {
          coverage: { min: percentile(coverages, 0.05), max: percentile(coverages, 0.95) },
          segments: percentile(segments, 0.95),
        }
      : {}),
    sampled: extents.length,
  };
}

/** A raster of the ink on the 24 unit grid: 1 where the icon paints. */
export interface InkMask {
  size: number;
  step: number;
  data: Uint8Array;
}

function fillPart(part: InkPart, step: number, size: number, data: Uint8Array): void {
  const edges: Array<[number, number, number, number]> = [];
  for (const sp of part.subpaths) {
    const pts = sp.points;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i] as Pt;
      const b = pts[(i + 1) % pts.length] as Pt;
      if (a[1] !== b[1]) edges.push([a[0], a[1], b[0], b[1]]);
    }
  }
  for (let row = 0; row < size; row++) {
    const y = (row + 0.5) * step;
    if (y < part.box.minY || y > part.box.maxY) continue;
    const xs: Array<[number, number]> = [];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push([ax + ((y - ay) * (bx - ax)) / (by - ay), by > ay ? 1 : -1]);
    }
    xs.sort((p, q) => p[0] - q[0]);
    let winding = 0;
    for (let k = 0; k + 1 < xs.length; k++) {
      const [x0, dir] = xs[k] as [number, number];
      const x1 = (xs[k + 1] as [number, number])[0];
      winding += dir;
      if (part.evenodd ? k % 2 === 1 : winding === 0) continue;
      const from = Math.max(0, Math.ceil(x0 / step - 0.5));
      const to = Math.min(size - 1, Math.floor(x1 / step - 0.5));
      for (let col = from; col <= to; col++) data[row * size + col] = 1;
    }
  }
}

function strokePart(part: InkPart, step: number, size: number, data: Uint8Array): void {
  const r = part.stroke / 2;
  const r2 = r * r;
  for (const sp of part.subpaths) {
    const pts = sp.points;
    const n = sp.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < Math.max(n, pts.length === 1 ? 1 : 0); i++) {
      const p = pts[i] as Pt;
      const q = (pts[(i + 1) % pts.length] ?? p) as Pt;
      const c0 = Math.max(0, Math.floor((Math.min(p[0], q[0]) - r) / step));
      const c1 = Math.min(size - 1, Math.ceil((Math.max(p[0], q[0]) + r) / step));
      const r0 = Math.max(0, Math.floor((Math.min(p[1], q[1]) - r) / step));
      const r1 = Math.min(size - 1, Math.ceil((Math.max(p[1], q[1]) + r) / step));
      for (let row = r0; row <= r1; row++) {
        const y = (row + 0.5) * step;
        for (let col = c0; col <= c1; col++) {
          if (segDistSq((col + 0.5) * step, y, p[0], p[1], q[0], q[1]) <= r2) data[row * size + col] = 1;
        }
      }
    }
  }
}

/** Rasterizes the ink with scanline fills and stroke stamping (nonzero or evenodd, round stroke ends). */
export function inkMask(svg: string, step = 0.125): InkMask {
  const size = Math.round(24 / step);
  const data = new Uint8Array(size * size);
  for (const part of inkParts(svg)) {
    if (part.filled) fillPart(part, step, size, data);
    if (part.stroke > 0) strokePart(part, step, size, data);
  }
  return { size, step, data };
}

/**
 * Typical line thickness of the ink on the 24 unit grid, whether drawn with strokes or
 * as filled outlines: twice the distance from the medial axis to the nearest edge,
 * as a median over the axis. Solid glyphs measure thick; line icons measure their weight.
 */
export function lineWeight(svg: string, step = 0.125): number | null {
  const { size, data } = inkMask(svg, step);
  const d = new Float64Array(size * size);
  for (let i = 0; i < d.length; i++) d[i] = data[i] ? 1e9 : 0;
  const D = Math.SQRT2;
  const at = (x: number, y: number): number => (x < 0 || y < 0 || x >= size || y >= size ? 0 : (d[y * size + x] as number));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i] as number, at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + D, at(x + 1, y - 1) + D);
    }
  }
  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x;
      if (d[i] === 0) continue;
      d[i] = Math.min(d[i] as number, at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + D, at(x - 1, y + 1) + D);
    }
  }
  const widths: number[] = [];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const v = d[y * size + x] as number;
      if (v === 0) continue;
      let max = true;
      for (let dy = -1; dy <= 1 && max; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) > v) { max = false; break; }
      if (max) widths.push((2 * v - 1) * step);
    }
  }
  if (widths.length === 0) return null;
  widths.sort((a, b) => a - b);
  return widths[Math.floor(widths.length / 2)] ?? null;
}

/**
 * Counts path segments about one line weight long, the size of a line end or an outer
 * corner: curves there mean rounded ends and corners, straight ones square ends.
 */
export function endShapes(svg: string, weight: number): { curves: number; lines: number } {
  const parsed = parseSvg(svg);
  const vb = (parsed.root["viewBox"] ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
  const scale = 24 / Math.max(vb[2] || 24, vb[3] || 24);
  let curves = 0;
  let lines = 0;
  for (const el of parsed.elements) {
    if (el.hidden || el.tag !== "path") continue;
    for (const c of measurePath(el.attrs["d"] ?? "").chords) {
      const len = c.length * scale;
      if (len < weight * 0.35 || len > weight * 1.3) continue;
      if (c.curve) curves++;
      else lines++;
    }
  }
  return { curves, lines };
}
