import type { Issue } from "../schema.js";
import {
  DRAWABLE,
  analyzeInk,
  elementBox,
  inkParts,
  measureIcon,
  measurePath,
  parseSvg,
  straightSegments,
  type IconMeasure,
  type InkAnalysis,
  type ParsedSvg,
  type Pt,
} from "./geometry.js";
import { getIconLibrary, getIconStyle } from "./catalog.js";
import type { IconCorners, IconLibraryId, IconStyleSnapshot } from "./schema.js";

/** The style a custom icon must match: the chosen library style at the chosen line weight. */
export interface CustomIconSpec {
  library: IconLibraryId;
  style: string;
  kind: "stroke" | "fill";
  corners: IconCorners;
  /** Sharp styles only: the one line end allowed. */
  caps?: "butt" | "square";
  strokeWidth: number;
  /** A custom set draws on its own grid: keyline shapes and the 15° angle family apply. */
  customSet?: boolean;
  /** Measured from the library style's own icons; rules that compare with the set apply only when present. */
  reference?: {
    /** Median ink extent on the 24 unit grid. */
    extent: number;
    /** 5th to 95th percentile coverage (ink area over extent squared). */
    coverage?: { min: number; max: number };
    /** 95th percentile path segment count. */
    segments?: number;
    /** What the numbers were measured from, for messages; defaults to "<library> icons". */
    label?: string;
  };
}

export const CUSTOM_ICON_RULES = {
  grid: 24,
  /** Ink (geometry plus half the stroke) stays this far inside the 24 unit box. */
  padding: 1,
  /** Largest allowed distance between the ink box center and the grid center. */
  centerTolerance: 1,
  /** Largest allowed distance between the center of gravity of the ink and the grid center. */
  balanceTolerance: 2,
  /** Separate shapes keep at least this many stroke widths between their edges... */
  gapStrokes: 0.75,
  /** ...and never less than this many units. */
  minGap: 1,
  /** Library detail limit never goes below this many segments. */
  minSegmentLimit: 12,
  /** Curves are measured as polylines; distances within this of a limit pass. */
  measureTolerance: 0.05,
  /** The icon's largest side may be this much under the library median... */
  extentBelow: 3,
  /** ...and this much over it. */
  extentAbove: 2,
  /** Smallest extent when no library median is known. */
  minExtent: 14,
  /**
   * Glyphs (check, close, plus, arrows, chevrons, dots) have at most this many
   * segments. Every curated library draws them smaller and lighter than its
   * objects, and arrows lean toward their head, so they take a smaller size,
   * no lower density bound and no balance check.
   */
  glyphSegments: 4,
  /** Smallest extent of a glyph: Iconoir's close is 12, Lucide's 14. */
  glyphMinExtent: 11,
  /** Circles up to this radius are dots, which glyphs (an ellipsis) may use. */
  glyphDotRadius: 1.5,
  maxDrawables: 12,
  maxSegments: 48,
  maxBytes: 4096,
  maxDecimals: 3,
  /** Straight geometry (lines, rects, circles, points) sits on this grid. */
  snap: 0.25,
  minRectSide: 2,
  minRadius: 0.5,
  /** Rounded sets: rects at least `large` units on their short side take the large radius, smaller ones the small radius. */
  rectRadius: { large: 8, largeMin: 2, largeMax: 4, smallMin: 0.5, smallMax: 1.5 },
  /**
   * Keyline shapes on the 24 grid, ink edge to ink edge (Material's 24dp keylines):
   * a circle reads as large as a smaller square, so each base shape has its own size.
   */
  keylines: { circle: 20, square: 18, portrait: [16, 20], landscape: [20, 16], tolerance: 1 },
  /** The main shape covers at least this share of the ink box to count as the icon's base shape. */
  keylineShare: 0.5,
  /** Diagonals in a custom set use multiples of this angle... */
  angleStep: 15,
  /** ...within this many degrees... */
  angleTolerance: 1,
  /** ...on straight segments at least this long. */
  angleMinLength: 2,
} as const;

const ELEMENTS = new Set(["g", ...DRAWABLE]);
const PRESENTATION = ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin", "stroke-miterlimit", "fill-rule", "clip-rule"];
const GEOMETRY: Record<string, string[]> = {
  g: [],
  path: ["d"],
  circle: ["cx", "cy", "r"],
  ellipse: ["cx", "cy", "rx", "ry"],
  rect: ["x", "y", "width", "height", "rx", "ry"],
  line: ["x1", "y1", "x2", "y2"],
  polyline: ["points"],
  polygon: ["points"],
};
const ROOT_ATTRS = new Set(["xmlns", "viewBox", "width", "height", ...PRESENTATION]);
const COLORS = new Set(["none", "currentColor"]);

export interface CustomIconCheck {
  ok: boolean;
  issues: Issue[];
  measure: IconMeasure;
  ink?: InkAnalysis;
}

function decimals(value: string): number {
  const m = value.match(/\.(\d+)/);
  return m ? (m[1] ?? "").length : 0;
}

function onGrid(n: number, step: number): boolean {
  return Math.abs(n / step - Math.round(n / step)) < 1e-6;
}

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

export function expectedCaps(corners: IconCorners, caps?: "butt" | "square"): { cap: string[]; join: string[] } {
  return corners === "rounded" ? { cap: ["round"], join: ["round"] } : { cap: caps ? [caps] : ["butt", "square"], join: ["miter"] };
}

/**
 * Checks hand-drawn icon SVG against the chosen library style. Every rule is
 * measurable; errors block icons_create and validate.
 */
export function checkCustomIcon(svg: string, spec: CustomIconSpec, name = "icon"): CustomIconCheck {
  const R = CUSTOM_ICON_RULES;
  const path = `icons.custom.${name}`;
  const issues: Issue[] = [];
  const error = (rule: string, message: string, fix: string) => issues.push({ rule: `custom-icon-${rule}`, severity: "error", path, message, fix });
  const warn = (rule: string, message: string, fix: string) => issues.push({ rule: `custom-icon-${rule}`, severity: "warning", path, message, fix });

  const parsed = parseSvg(svg);
  const measure = measureIcon(svg);
  if (Object.keys(parsed.root).length === 0 && !/<svg\b/.test(svg)) {
    error("structure", "No <svg> root element.", "Send one <svg> element with the drawing inside.");
    return { ok: false, issues, measure };
  }
  if (parsed.unbalanced) error("structure", "Tags are not balanced.", "Close every element.");
  if (parsed.strayText.length > 0) error("structure", "Text content found; icons hold no text.", "Draw letters as paths or drop them.");
  const bytes = new TextEncoder().encode(svg).length;
  if (bytes > R.maxBytes) error("complexity", `SVG is ${bytes} bytes; limit ${R.maxBytes}.`, "Simplify the drawing.");

  if ((parsed.root["viewBox"] ?? "").trim().replace(/\s+/g, " ") !== "0 0 24 24") {
    error("viewbox", `viewBox is "${parsed.root["viewBox"] ?? ""}"; custom icons use "0 0 24 24".`, 'Set viewBox="0 0 24 24" and draw on the 24 unit grid.');
  }
  for (const [k, v] of Object.entries(parsed.root)) {
    if (!ROOT_ATTRS.has(k)) error("attribute", `<svg> attribute "${k}" is not allowed.`, `Remove ${k}; the server adds class, data-icon and aria attributes.`);
    if ((k === "fill" || k === "stroke") && !COLORS.has(v)) {
      error("color", `<svg> ${k}="${v}"; only none and currentColor are allowed.`, "Use currentColor so the icon follows the text color.");
    }
  }

  const { cap, join } = expectedCaps(spec.corners, spec.caps);
  let segments = 0;
  let drawables = 0;
  let closedShape = false;
  for (const el of parsed.elements) {
    if (!ELEMENTS.has(el.tag)) {
      error("element", `<${el.tag}> is not allowed.`, "Use only path, circle, ellipse, rect, line, polyline, polygon and g.");
      continue;
    }
    const allowed = new Set([...PRESENTATION, ...(GEOMETRY[el.tag] ?? [])]);
    for (const [k, v] of Object.entries(el.attrs)) {
      if (!allowed.has(k)) {
        error("attribute", `<${el.tag}> attribute "${k}" is not allowed.`, k === "transform" ? "Write final coordinates instead of transforms." : `Remove ${k}.`);
        continue;
      }
      if ((k === "fill" || k === "stroke") && !COLORS.has(v)) {
        error("color", `<${el.tag}> ${k}="${v}"; only none and currentColor are allowed.`, "Use currentColor so the icon follows the text color.");
      }
      if ((GEOMETRY[el.tag] ?? []).includes(k)) {
        const values = k === "d" ? measurePath(v).numbers : v.split(/[\s,]+/).filter(Boolean);
        if (values.some((n) => decimals(n) > R.maxDecimals)) {
          error("decimals", `<${el.tag}> ${k} has more than ${R.maxDecimals} decimals.`, `Round coordinates to ${R.maxDecimals} decimals.`);
        }
      }
    }
    if (el.tag === "g" || el.hidden) continue;
    drawables++;

    const fill = el.inherited["fill"] ?? "black";
    const stroke = el.inherited["stroke"] ?? "none";
    if (spec.kind === "stroke") {
      if (fill !== "none") error("fill", `<${el.tag}> is filled; the ${spec.style} style draws open strokes.`, 'Set fill="none" on the <svg> and draw every shape as a stroke.');
      if (stroke !== "currentColor") error("stroke", `<${el.tag}> has no currentColor stroke.`, 'Set stroke="currentColor" on the <svg>.');
      const width = Number(el.inherited["stroke-width"] ?? "1");
      if (Math.abs(width - spec.strokeWidth) > 1e-3) {
        error("stroke-width", `<${el.tag}> stroke-width is ${fmt(width)}; the set uses ${fmt(spec.strokeWidth)}.`, `Set stroke-width="${fmt(spec.strokeWidth)}" once on the <svg> and nowhere else.`);
      }
      const lc = el.inherited["stroke-linecap"] ?? "butt";
      const lj = el.inherited["stroke-linejoin"] ?? "miter";
      if (!cap.includes(lc)) error("linecap", `<${el.tag}> stroke-linecap is ${lc}; ${spec.corners} sets use ${cap.join(" or ")}.`, `Set stroke-linecap="${cap[cap.length - 1]}" on the <svg>.`);
      if (!join.includes(lj)) error("linejoin", `<${el.tag}> stroke-linejoin is ${lj}; ${spec.corners} sets use ${join.join(" or ")}.`, `Set stroke-linejoin="${join[0]}" on the <svg>.`);
    } else {
      if (fill !== "currentColor") error("fill", `<${el.tag}> is not filled with currentColor; the ${spec.style} style is solid.`, 'Set fill="currentColor" on the <svg>; cut holes with fill-rule="evenodd".');
      if (stroke !== "none") error("stroke", `<${el.tag}> has a stroke; the ${spec.style} style is solid shapes only.`, "Outline strokes as filled shapes.");
    }

    const a = el.attrs;
    if (el.tag === "path") segments += measurePath(a["d"] ?? "").segments;
    else segments += 1;
    if (!openOrDot(el.tag, a)) closedShape = true;
    if (el.tag === "rect") {
      const w = Number(a["width"] ?? 0);
      const h = Number(a["height"] ?? 0);
      if (w < R.minRectSide || h < R.minRectSide) error("min-size", `<rect> is ${fmt(w)}x${fmt(h)}; sides must be at least ${R.minRectSide}.`, "Enlarge the shape or drop the detail.");
      const rx = Number(a["rx"] ?? a["ry"] ?? 0);
      if (spec.corners === "sharp" && rx > 0) error("corners", `<rect> has rx ${fmt(rx)}; the set has sharp corners.`, "Remove rx and ry.");
      if (spec.corners === "rounded") {
        const big = Math.min(w, h) >= R.rectRadius.large;
        const lo = big ? R.rectRadius.largeMin : R.rectRadius.smallMin;
        const hi = big ? R.rectRadius.largeMax : R.rectRadius.smallMax;
        if (rx < lo || rx > hi) {
          error(
            "corners",
            `<rect> ${fmt(w)}x${fmt(h)} has rx ${fmt(rx)}; rounded sets use ${fmt(lo)} to ${fmt(hi)} for shapes ${big ? "at least" : "under"} ${R.rectRadius.large} units.`,
            `Set rx="${big ? 2 : 1}".`
          );
        }
      }
    }
    if ((el.tag === "circle" && Number(a["r"] ?? 0) < R.minRadius) || (el.tag === "ellipse" && Math.min(Number(a["rx"] ?? 0), Number(a["ry"] ?? 0)) < R.minRadius)) {
      error("min-size", `<${el.tag}> radius is under ${R.minRadius}.`, "Enlarge the shape or drop the detail.");
    }
    if (el.tag !== "path") {
      const coords = (GEOMETRY[el.tag] ?? [])
        .filter((k) => k !== "rx" && k !== "ry" && k !== "r")
        .flatMap((k) => (a[k] ?? "").split(/[\s,]+/).filter(Boolean))
        .map(Number);
      if (coords.some((n) => !onGrid(n, R.snap))) {
        warn("grid", `<${el.tag}> coordinates are off the ${R.snap} grid.`, `Snap straight geometry to multiples of ${R.snap}.`);
      }
    }
  }

  if (drawables === 0) error("structure", "Nothing is drawn.", "Add the icon's shapes.");
  if (drawables > R.maxDrawables) error("complexity", `${drawables} shapes; limit ${R.maxDrawables}.`, "Merge shapes into fewer paths or drop detail that will not read at 16px.");
  const segmentLimit = Math.min(R.maxSegments, Math.max(R.minSegmentLimit, spec.reference?.segments ?? R.maxSegments));
  if (segments > segmentLimit) {
    error(
      "complexity",
      `${segments} path segments; limit ${segmentLimit}${spec.reference?.segments !== undefined ? ` (more detail than 95% of ${referenceName(spec)})` : ""}.`,
      "Drop detail that is not needed to recognize the icon at 16px."
    );
  }

  const glyph = drawables > 0 && !closedShape && segments <= R.glyphSegments;
  const ink = measure.ink;
  if (ink) {
    const lo = R.padding;
    const hi = R.grid - R.padding;
    if (ink.minX < lo - 1e-6 || ink.minY < lo - 1e-6 || ink.maxX > hi + 1e-6 || ink.maxY > hi + 1e-6) {
      error(
        "bounds",
        `Ink spans x ${fmt(ink.minX)} to ${fmt(ink.maxX)}, y ${fmt(ink.minY)} to ${fmt(ink.maxY)} (stroke included); it must stay within ${lo} to ${hi}.`,
        `Keep geometry plus half the stroke width inside ${lo} to ${hi}.`
      );
    }
    const cx = (ink.minX + ink.maxX) / 2;
    const cy = (ink.minY + ink.maxY) / 2;
    if (Math.abs(cx - 12) > R.centerTolerance || Math.abs(cy - 12) > R.centerTolerance) {
      error("centered", `Ink center is (${fmt(cx)}, ${fmt(cy)}); it must be within ${R.centerTolerance} of (12, 12).`, `Shift the drawing by (${fmt(12 - cx)}, ${fmt(12 - cy)}).`);
    }
    if (spec.reference !== undefined) {
      const ref = spec.reference.extent;
      const min = glyph ? Math.min(R.glyphMinExtent, ref - R.extentBelow) : ref - R.extentBelow;
      const max = ref + R.extentAbove;
      if (measure.extent < min - 1e-6 || measure.extent > max + 1e-6) {
        error(
          "optical-size",
          `Largest side is ${fmt(measure.extent)}; ${referenceName(spec)} measure ${fmt(ref)} (median), so it must be ${fmt(min)} to ${fmt(max)}.`,
          `Scale the drawing so its largest side is ${fmt(min)} to ${fmt(max)}.`
        );
      }
    } else if (measure.extent < (glyph ? R.glyphMinExtent : R.minExtent)) {
      error("optical-size", `Largest side is ${fmt(measure.extent)}; minimum ${glyph ? R.glyphMinExtent : R.minExtent}.`, "Scale the drawing up to fill the live area.");
    }
  }

  if (drawables > 0 && !parsed.unbalanced) {
    const ink = analyzeInk(svg);
    checkInk(ink, spec, error, glyph);
    checkPixels(svg, spec, warn);
    if (spec.customSet) {
      checkKeylines(parsed, spec, measure, warn);
      checkAngles(parsed, warn);
    }
    return { ok: !issues.some((i) => i.severity === "error"), issues, measure, ink };
  }
  return { ok: !issues.some((i) => i.severity === "error"), issues, measure };
}

type Report = (rule: string, message: string, fix: string) => void;

/** Open strokes and dots, the stuff of glyphs; rects, polygons, closed paths and larger circles are objects. */
function openOrDot(tag: string, a: Record<string, string>): boolean {
  if (tag === "line" || tag === "polyline") return true;
  if (tag === "path") return !/z/i.test(a["d"] ?? "");
  if (tag === "circle") return Number(a["r"] ?? 0) <= CUSTOM_ICON_RULES.glyphDotRadius;
  return false;
}

function referenceName(spec: CustomIconSpec): string {
  return spec.reference?.label ?? `${spec.library} icons`;
}

function partLabel(id: string): string {
  const [el, sub] = id.split(".");
  return sub === undefined ? `shape ${Number(el) + 1}` : `shape ${Number(el) + 1} part ${Number(sub) + 1}`;
}

/** Spacing, balance and weight: the measurements behind "matches the set" in published icon guidelines. */
function checkInk(ink: InkAnalysis, spec: CustomIconSpec, error: Report, glyph: boolean): void {
  const R = CUSTOM_ICON_RULES;
  const required = Math.max(R.minGap, R.gapStrokes * spec.strokeWidth);
  if (ink.minGap !== null && ink.minGap < required - R.measureTolerance) {
    const [a, b] = ink.closest ?? ["?", "?"];
    error(
      "spacing",
      `${partLabel(a)} and ${partLabel(b)} are ${fmt(ink.minGap)} apart edge to edge; separate shapes need ${fmt(required)}.`,
      `Join them so their lines meet, or move them apart to a gap of at least ${fmt(required)}.`
    );
  }
  if (ink.centroid && !glyph) {
    const [gx, gy] = ink.centroid;
    if (Math.abs(gx - 12) > R.balanceTolerance || Math.abs(gy - 12) > R.balanceTolerance) {
      error(
        "balance",
        `The visual weight centers at (${fmt(gx)}, ${fmt(gy)}); it must be within ${R.balanceTolerance} of (12, 12).`,
        "Move or rebalance shapes toward the light side so the icon does not look off center."
      );
    }
  }
  const band = spec.reference?.coverage;
  if (band && ink.extent > 0) {
    const pct = (n: number) => `${Math.round(n * 100)}%`;
    if ((ink.coverage < band.min - 1e-6 && !glyph) || ink.coverage > band.max + 1e-6) {
      const light = ink.coverage < band.min;
      error(
        "density",
        `Ink covers ${pct(ink.coverage)} of its box; ${referenceName(spec)} cover ${pct(band.min)} to ${pct(band.max)}, so it reads ${light ? "lighter" : "heavier"} than the set.`,
        light ? "Fill the live area with the main shape or add a defining detail." : "Remove inner detail, merge parallel lines, or enlarge counters."
      );
    }
  }
}

/** Straight horizontal and vertical strokes and fill edges render crisp at 24px when an edge lands on a whole pixel. */
function checkPixels(svg: string, spec: CustomIconSpec, warn: Report): void {
  const half = spec.kind === "stroke" ? spec.strokeWidth / 2 : 0;
  const off: Array<{ axis: string; at: number }> = [];
  for (const part of inkParts(svg)) {
    for (const sp of part.subpaths) {
      const pts = sp.points;
      for (let i = 0; i + 1 < pts.length; i++) {
        const [x1, y1] = pts[i] as Pt;
        const [x2, y2] = pts[i + 1] as Pt;
        const vertical = Math.abs(x1 - x2) < 1e-6 && Math.abs(y1 - y2) >= 1;
        const horizontal = Math.abs(y1 - y2) < 1e-6 && Math.abs(x1 - x2) >= 1;
        if (!vertical && !horizontal) continue;
        const at = vertical ? x1 : y1;
        const whole = (edge: number) => Math.abs(edge - Math.round(edge)) <= 0.01;
        if (!whole(at - half) && !whole(at + half)) off.push({ axis: vertical ? "x" : "y", at });
      }
    }
  }
  const first = off[0];
  if (first) {
    const list = [...new Set(off.map((o) => `${o.axis}=${fmt(o.at)}`))].slice(0, 4).join(", ");
    const snapped = Math.round(first.at - half) + half;
    warn(
      "pixel",
      spec.kind === "stroke"
        ? `Straight strokes at ${list} have no edge on a whole pixel at 24px, so they render blurred.`
        : `Straight edges at ${list} are off whole pixels at 24px, so they render blurred.`,
      spec.kind === "stroke"
        ? `Offset straight ${fmt(spec.strokeWidth)} strokes by ${fmt(half)} from a whole unit, for example ${first.axis}=${fmt(snapped)}.`
        : `Put straight fill edges on whole units, for example ${first.axis}=${fmt(snapped)}.`
    );
  }
}

type KeylineShape = "circle" | "square" | "portrait" | "landscape";

/** The base shape: the largest closed drawable, when it covers most of the ink box. */
function baseShape(parsed: ParsedSvg, ink: { minX: number; minY: number; maxX: number; maxY: number }): { shape: KeylineShape; w: number; h: number } | null {
  let best: { tag: string; w: number; h: number; area: number } | null = null;
  for (const el of parsed.elements) {
    if (el.hidden || !DRAWABLE.has(el.tag) || openOrDot(el.tag, el.attrs)) continue;
    const box = elementBox(el);
    if (!box) continue;
    const w = box.maxX - box.minX;
    const h = box.maxY - box.minY;
    if (!best || w * h > best.area) best = { tag: el.tag, w, h, area: w * h };
  }
  const inkArea = (ink.maxX - ink.minX) * (ink.maxY - ink.minY);
  if (!best || inkArea <= 0 || best.area < CUSTOM_ICON_RULES.keylineShare * inkArea) return null;
  const round = best.tag === "circle" || (best.tag === "ellipse" && Math.abs(best.w - best.h) < 0.5);
  const shape: KeylineShape = round ? "circle" : Math.abs(best.w - best.h) <= 1 ? "square" : best.w < best.h ? "portrait" : "landscape";
  return { shape, w: best.w, h: best.h };
}

/** Base shapes sit on their keyline so circles, squares and rectangles read the same size. */
function checkKeylines(parsed: ParsedSvg, spec: CustomIconSpec, measure: IconMeasure, warn: Report): void {
  const K = CUSTOM_ICON_RULES.keylines;
  if (!measure.ink) return;
  const base = baseShape(parsed, measure.ink);
  if (!base) return;
  const sw = spec.kind === "stroke" ? spec.strokeWidth : 0;
  const w = base.w + sw;
  const h = base.h + sw;
  const target: [number, number] =
    base.shape === "circle" ? [K.circle, K.circle] : base.shape === "square" ? [K.square, K.square] : [...K[base.shape]];
  if (Math.abs(w - target[0]) <= K.tolerance && Math.abs(h - target[1]) <= K.tolerance) return;
  const geometry = base.shape === "circle" ? `r="${fmt((target[0] - sw) / 2)}"` : `${fmt(target[0] - sw)}x${fmt(target[1] - sw)} geometry`;
  warn(
    "keyline",
    `The ${base.shape} base shape measures ${fmt(w)}x${fmt(h)} with its stroke; the ${base.shape} keyline is ${target[0]}x${target[1]}.`,
    `Resize it to the keyline (${geometry}, centered on 12,12) so it matches the optical size of other base shapes.`
  );
}

/** Diagonals share one angle family so the set reads as drawn by one hand. */
function checkAngles(parsed: ParsedSvg, warn: Report): void {
  const R = CUSTOM_ICON_RULES;
  const off = new Set<string>();
  for (const el of parsed.elements) {
    if (el.hidden || !DRAWABLE.has(el.tag)) continue;
    for (const [[x1, y1], [x2, y2]] of straightSegments(el)) {
      if (Math.hypot(x2 - x1, y2 - y1) < R.angleMinLength) continue;
      const deg = ((Math.atan2(y1 - y2, x2 - x1) * 180) / Math.PI + 180) % 180;
      const nearest = Math.round(deg / R.angleStep) * R.angleStep;
      if (Math.abs(deg - nearest) > R.angleTolerance) off.add(`${fmt(deg)}° (nearest ${nearest % 180}°)`);
    }
  }
  if (off.size === 0) return;
  warn(
    "angle",
    `Straight segments run at ${[...off].slice(0, 3).join(", ")}; custom sets draw diagonals at multiples of ${R.angleStep}°.`,
    `Move segment ends so diagonals run at 45° or another multiple of ${R.angleStep}°, keeping the set to one angle family.`
  );
}

/**
 * The style rules for a custom icon in one of the chosen styles; null for styles custom
 * icons cannot use. Reads the style from the choice's snapshot (any library), else from
 * the curated catalog (icons.json files written before snapshots existed).
 */
export function customSpecFor(
  choice: {
    library: IconLibraryId;
    style: string;
    activeStyle?: string | undefined;
    strokeWidth: number;
    styles?: Record<string, IconStyleSnapshot> | undefined;
    origin?: string | undefined;
  },
  styleId: string,
  reference?: CustomIconSpec["reference"]
): CustomIconSpec | null {
  if (styleId !== choice.style && styleId !== choice.activeStyle) return null;
  const curated = getIconLibrary(choice.library);
  const style = choice.styles?.[styleId] ?? (curated ? getIconStyle(curated, styleId) : undefined);
  if (!style || (style.kind !== "stroke" && style.kind !== "fill")) return null;
  return {
    library: choice.library,
    style: styleId,
    kind: style.kind,
    corners: style.corners,
    ...(style.corners === "sharp" && style.caps ? { caps: style.caps } : {}),
    strokeWidth: styleId === choice.style && style.strokeAdjustable ? choice.strokeWidth : style.strokeWidth,
    ...(choice.origin === "custom" ? { customSet: true } : {}),
    ...(reference !== undefined ? { reference } : {}),
  };
}

/** Removes the attributes the server adds when it saves a custom icon, so the file can be checked again. */
export function customIconSource(svg: string): string {
  return svg.replace(/\s(class|data-icon|aria-hidden|focusable)="[^"]*"/g, "");
}

export const CUSTOM_ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
