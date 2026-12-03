import { z } from "zod";
import { CUSTOM_ICON_RULES, expectedCaps, type CustomIconSpec } from "./custom.js";

const Point = z.tuple([z.number(), z.number()]);
const Center = { cx: z.number().optional(), cy: z.number().optional() };

/** Primitives on the 24 unit grid; the builder writes the SVG in the set's style. */
export const IconShapeSchema = z.discriminatedUnion("shape", [
  z.object({
    shape: z.literal("circle"),
    ...Center,
    r: z.number().positive().optional().describe("Omit to draw the circle keyline"),
  }),
  z.object({
    shape: z.literal("rect"),
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().positive().optional(),
    height: z.number().positive().optional(),
    rx: z.number().min(0).optional().describe("Omit for the set's corner radius"),
    keyline: z.enum(["square", "portrait", "landscape"]).optional().describe("Draw this keyline instead of x, y, width, height"),
  }),
  z.object({ shape: z.literal("line"), from: Point, to: Point }),
  z.object({ shape: z.literal("polyline"), points: z.array(Point).min(2), closed: z.boolean().optional() }),
  z.object({
    shape: z.literal("arc"),
    ...Center,
    r: z.number().positive(),
    start: z.number().describe("Degrees clockwise from 12 o'clock"),
    end: z.number().describe("Degrees clockwise from 12 o'clock"),
  }),
  z.object({
    shape: z.literal("polygon"),
    ...Center,
    sides: z.number().int().min(3).max(12),
    r: z.number().positive(),
    rotation: z.number().optional().describe("Degrees; 0 puts a vertex at the top"),
  }),
  z.object({
    shape: z.literal("chevron"),
    ...Center,
    direction: z.enum(["up", "down", "left", "right"]),
    size: z.number().positive().optional().describe("Arm reach from the tip, default 6; arms run at 45°"),
  }),
  z.object({ shape: z.literal("plus"), ...Center, size: z.number().positive().optional() }),
  z.object({
    shape: z.literal("arrow"),
    from: Point,
    to: Point,
    head: z.number().positive().optional().describe("Head arm length, default 5; arms run at 45°"),
  }),
  z.object({ shape: z.literal("dot"), ...Center }),
]);

export type IconShape = z.infer<typeof IconShapeSchema>;

export interface BuiltIcon {
  svg: string;
  /** Adjustments the builder made, such as snapping a stroke onto whole pixels. */
  notes: string[];
}

type Pt = [number, number];

function fmt(n: number): string {
  const v = Math.round(n * 1000) / 1000;
  return String(Object.is(v, -0) ? 0 : v);
}

function snap(n: number): number {
  const step = CUSTOM_ICON_RULES.snap;
  return Math.round(n / step) * step;
}

/** Moves a stroke center so its edge lands on a whole pixel (or a fill edge onto a whole unit). */
function crisp(n: number, half: number): number {
  return Math.round(n - half) + half;
}

/**
 * Shifts the whole chain so its first vertical and first horizontal runs put
 * their stroke edges on whole pixels; shifting the whole chain keeps its angles.
 */
function crispChain(pts: Pt[], half: number, notes: string[]): Pt[] {
  let dx = 0;
  let dy = 0;
  let seenX = false;
  let seenY = false;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i] as Pt;
    const b = pts[i + 1] as Pt;
    if (!seenX && a[0] === b[0] && a[1] !== b[1]) {
      seenX = true;
      dx = crisp(a[0], half) - a[0];
    } else if (!seenY && a[1] === b[1] && a[0] !== b[0]) {
      seenY = true;
      dy = crisp(a[1], half) - a[1];
    }
  }
  if (dx === 0 && dy === 0) return pts;
  notes.push(`Shifted a polyline by (${fmt(dx)}, ${fmt(dy)}) so its straight runs land on whole pixels.`);
  return pts.map(([x, y]) => [x + dx, y + dy] as Pt);
}

function pointsAttr(pts: Pt[]): string {
  return pts.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(" ");
}

function polar(cx: number, cy: number, r: number, deg: number): Pt {
  const t = (deg * Math.PI) / 180;
  return [cx + r * Math.sin(t), cy - r * Math.cos(t)];
}

/**
 * Writes an icon from primitives in the given style: stroke width, caps and
 * joins on the root, keyline sizes for circles and rects, 45° chevrons and
 * arrow heads, and straight strokes snapped so their edges land on whole
 * pixels. The result still goes through `checkCustomIcon`.
 */
export function buildIconSvg(shapes: readonly IconShape[], spec: Pick<CustomIconSpec, "kind" | "corners" | "caps" | "strokeWidth">): BuiltIcon {
  const K = CUSTOM_ICON_RULES.keylines;
  const stroke = spec.kind === "stroke";
  const sw = stroke ? spec.strokeWidth : 0;
  const half = sw / 2;
  const notes: string[] = [];
  const body: string[] = [];

  const axisLine = (a: Pt, b: Pt): [Pt, Pt] => {
    if (a[1] === b[1]) {
      const y = crisp(a[1], half);
      if (y !== a[1]) notes.push(`Moved the horizontal line at y=${fmt(a[1])} to y=${fmt(y)} so its edges land on whole pixels.`);
      return [[snap(a[0]), y], [snap(b[0]), y]];
    }
    if (a[0] === b[0]) {
      const x = crisp(a[0], half);
      if (x !== a[0]) notes.push(`Moved the vertical line at x=${fmt(a[0])} to x=${fmt(x)} so its edges land on whole pixels.`);
      return [[x, snap(a[1])], [x, snap(b[1])]];
    }
    return [[snap(a[0]), snap(a[1])], [snap(b[0]), snap(b[1])]];
  };
  const line = (a: Pt, b: Pt) => {
    const [p, q] = axisLine(a, b);
    body.push(`<path d="M${fmt(p[0])} ${fmt(p[1])}L${fmt(q[0])} ${fmt(q[1])}"/>`);
  };
  const cornerRadius = (w: number, h: number, given?: number): number => {
    if (spec.corners === "sharp") return 0;
    if (given !== undefined) return given;
    return Math.min(w, h) >= CUSTOM_ICON_RULES.rectRadius.large ? 2 : 1;
  };

  const OPEN = new Set(["line", "arc", "chevron", "plus", "arrow"]);
  for (const s of shapes) {
    if (!stroke && (OPEN.has(s.shape) || (s.shape === "polyline" && !s.closed))) {
      throw new Error(`a ${s.shape} is an open stroke; fill styles draw closed shapes (circle, rect, polygon, dot, closed polyline).`);
    }
    switch (s.shape) {
      case "circle": {
        const r = s.r ?? (K.circle - sw) / 2;
        body.push(`<circle cx="${fmt(snap(s.cx ?? 12))}" cy="${fmt(snap(s.cy ?? 12))}" r="${fmt(r)}"/>`);
        break;
      }
      case "dot": {
        const r = stroke ? 1 : 1.5;
        body.push(`<circle cx="${fmt(snap(s.cx ?? 12))}" cy="${fmt(snap(s.cy ?? 12))}" r="${fmt(r)}"/>`);
        break;
      }
      case "rect": {
        let x: number;
        let y: number;
        let w: number;
        let h: number;
        if (s.keyline || s.width === undefined || s.height === undefined) {
          const [kw, kh] = s.keyline === "portrait" ? K.portrait : s.keyline === "landscape" ? K.landscape : [K.square, K.square];
          w = kw - sw;
          h = kh - sw;
          x = 12 - w / 2;
          y = 12 - h / 2;
        } else {
          x = crisp(snap(s.x ?? 12 - s.width / 2), half);
          y = crisp(snap(s.y ?? 12 - s.height / 2), half);
          w = Math.round(s.width);
          h = Math.round(s.height);
          if (w !== s.width || h !== s.height) notes.push(`Rounded the ${fmt(s.width)}x${fmt(s.height)} rect to ${w}x${h} so both edges land on whole pixels.`);
        }
        const rx = cornerRadius(w, h, s.rx);
        body.push(`<rect x="${fmt(x)}" y="${fmt(y)}" width="${fmt(w)}" height="${fmt(h)}"${rx > 0 ? ` rx="${fmt(rx)}"` : ""}/>`);
        break;
      }
      case "line":
        line(s.from, s.to);
        break;
      case "polyline": {
        const pts = crispChain(s.points.map(([x, y]) => [snap(x), snap(y)] as Pt), half, notes);
        body.push(s.closed ? `<polygon points="${pointsAttr(pts)}"/>` : `<polyline points="${pointsAttr(pts)}"/>`);
        break;
      }
      case "arc": {
        const cx = s.cx ?? 12;
        const cy = s.cy ?? 12;
        const sweep = (((s.end - s.start) % 360) + 360) % 360;
        if (sweep === 0) {
          body.push(`<circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(s.r)}"/>`);
          break;
        }
        const [x0, y0] = polar(cx, cy, s.r, s.start);
        const [x1, y1] = polar(cx, cy, s.r, s.end);
        body.push(`<path d="M${fmt(x0)} ${fmt(y0)}A${fmt(s.r)} ${fmt(s.r)} 0 ${sweep > 180 ? 1 : 0} 1 ${fmt(x1)} ${fmt(y1)}"/>`);
        break;
      }
      case "polygon": {
        const cx = s.cx ?? 12;
        const cy = s.cy ?? 12;
        const rot = s.rotation ?? 0;
        const pts = Array.from({ length: s.sides }, (_, i) => polar(cx, cy, s.r, rot + (360 * i) / s.sides)).map(
          ([x, y]) => [snap(x), snap(y)] as Pt
        );
        body.push(`<polygon points="${pointsAttr(pts)}"/>`);
        break;
      }
      case "chevron": {
        const cx = s.cx ?? 12;
        const cy = s.cy ?? 12;
        const h = s.size ?? 6;
        const d = h / 2;
        const pts: Pt[] =
          s.direction === "right"
            ? [[cx - d, cy - h], [cx + d, cy], [cx - d, cy + h]]
            : s.direction === "left"
              ? [[cx + d, cy - h], [cx - d, cy], [cx + d, cy + h]]
              : s.direction === "down"
                ? [[cx - h, cy - d], [cx, cy + d], [cx + h, cy - d]]
                : [[cx - h, cy + d], [cx, cy - d], [cx + h, cy + d]];
        body.push(`<polyline points="${pointsAttr(pts.map(([x, y]) => [snap(x), snap(y)] as Pt))}"/>`);
        break;
      }
      case "plus": {
        const cx = s.cx ?? 12;
        const cy = s.cy ?? 12;
        const r = (s.size ?? 14) / 2;
        line([cx - r, cy], [cx + r, cy]);
        line([cx, cy - r], [cx, cy + r]);
        break;
      }
      case "arrow": {
        line(s.from, s.to);
        const [fx, fy] = s.from;
        const [tx, ty] = s.to;
        const len = Math.hypot(tx - fx, ty - fy) || 1;
        const ux = (tx - fx) / len;
        const uy = (ty - fy) / len;
        const head = (s.head ?? 5) / Math.SQRT2;
        // Back along the shaft and out to each side by the same amount: 45° arms.
        const a: Pt = [tx - head * ux + head * uy, ty - head * uy - head * ux];
        const b: Pt = [tx - head * ux - head * uy, ty - head * uy + head * ux];
        body.push(`<polyline points="${pointsAttr(([a, [tx, ty], b] as Pt[]).map(([x, y]) => [snap(x), snap(y)] as Pt))}"/>`);
        break;
      }
    }
  }

  const { cap, join } = expectedCaps(spec.corners, spec.caps);
  const root = stroke
    ? `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${fmt(sw)}" stroke-linecap="${cap[cap.length - 1] ?? "round"}" stroke-linejoin="${join[0] ?? "round"}"`
    : `xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"`;
  return { svg: `<svg ${root}>${body.join("")}</svg>`, notes };
}
