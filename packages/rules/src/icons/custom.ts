import type { Issue } from "../schema.js";
import { DRAWABLE, measureIcon, measurePath, parseSvg, type IconMeasure } from "./geometry.js";
import { getIconLibrary, getIconStyle } from "./catalog.js";
import type { IconCorners, IconLibraryId } from "./schema.js";

/** The style a custom icon must match: the chosen library style at the chosen line weight. */
export interface CustomIconSpec {
  library: IconLibraryId;
  style: string;
  kind: "stroke" | "fill";
  corners: IconCorners;
  strokeWidth: number;
  /** Median ink extent of the library's icons on the 24 unit grid. */
  referenceExtent?: number;
}

export const CUSTOM_ICON_RULES = {
  grid: 24,
  /** Ink (geometry plus half the stroke) stays this far inside the 24 unit box. */
  padding: 1,
  /** Largest allowed distance between the ink box center and the grid center. */
  centerTolerance: 1,
  /** The icon's largest side may be this much under the library median... */
  extentBelow: 3,
  /** ...and this much over it. */
  extentAbove: 2,
  /** Smallest extent when no library median is known. */
  minExtent: 14,
  maxDrawables: 12,
  maxSegments: 48,
  maxBytes: 4096,
  maxDecimals: 3,
  /** Straight geometry (lines, rects, circles, points) sits on this grid. */
  snap: 0.25,
  minRectSide: 2,
  minRadius: 0.5,
  rectRadius: { min: 1, max: 4 },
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

export function expectedCaps(corners: IconCorners): { cap: string[]; join: string[] } {
  return corners === "rounded" ? { cap: ["round"], join: ["round"] } : { cap: ["butt", "square"], join: ["miter"] };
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

  const { cap, join } = expectedCaps(spec.corners);
  let segments = 0;
  let drawables = 0;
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
    if (el.tag === "rect") {
      const w = Number(a["width"] ?? 0);
      const h = Number(a["height"] ?? 0);
      if (w < R.minRectSide || h < R.minRectSide) error("min-size", `<rect> is ${fmt(w)}x${fmt(h)}; sides must be at least ${R.minRectSide}.`, "Enlarge the shape or drop the detail.");
      const rx = Number(a["rx"] ?? a["ry"] ?? 0);
      if (spec.corners === "sharp" && rx > 0) error("corners", `<rect> has rx ${fmt(rx)}; the set has sharp corners.`, "Remove rx and ry.");
      if (spec.corners === "rounded" && (rx < R.rectRadius.min || rx > R.rectRadius.max)) {
        error("corners", `<rect> rx is ${fmt(rx)}; rounded sets use ${R.rectRadius.min} to ${R.rectRadius.max}.`, `Set rx between ${R.rectRadius.min} and ${R.rectRadius.max} (2 matches most sets).`);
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
  if (segments > R.maxSegments) error("complexity", `${segments} path segments; limit ${R.maxSegments}.`, "Simplify curves; icons read at 16px.");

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
    if (spec.referenceExtent !== undefined) {
      const min = spec.referenceExtent - R.extentBelow;
      const max = spec.referenceExtent + R.extentAbove;
      if (measure.extent < min - 1e-6 || measure.extent > max + 1e-6) {
        error(
          "optical-size",
          `Largest side is ${fmt(measure.extent)}; ${spec.library} icons measure ${fmt(spec.referenceExtent)} (median), so it must be ${fmt(min)} to ${fmt(max)}.`,
          `Scale the drawing so its largest side is ${fmt(min)} to ${fmt(max)}.`
        );
      }
    } else if (measure.extent < R.minExtent) {
      error("optical-size", `Largest side is ${fmt(measure.extent)}; minimum ${R.minExtent}.`, "Scale the drawing up to fill the live area.");
    }
  }

  return { ok: !issues.some((i) => i.severity === "error"), issues, measure };
}

/** The style rules for a custom icon in one of the chosen styles; null for styles custom icons cannot use. */
export function customSpecFor(
  choice: { library: IconLibraryId; style: string; activeStyle?: string | undefined; strokeWidth: number },
  styleId: string,
  referenceExtent?: number
): CustomIconSpec | null {
  const library = getIconLibrary(choice.library);
  const style = library ? getIconStyle(library, styleId) : undefined;
  if (!library || !style || (style.kind !== "stroke" && style.kind !== "fill")) return null;
  if (styleId !== choice.style && styleId !== choice.activeStyle) return null;
  return {
    library: library.id,
    style: style.id,
    kind: style.kind,
    corners: style.corners,
    strokeWidth: styleId === choice.style && style.strokeAdjustable ? choice.strokeWidth : style.strokeWidth,
    ...(referenceExtent !== undefined ? { referenceExtent } : {}),
  };
}

/** Removes the attributes the server adds when it saves a custom icon, so the file can be checked again. */
export function customIconSource(svg: string): string {
  return svg.replace(/\s(class|data-icon|aria-hidden|focusable)="[^"]*"/g, "");
}

export const CUSTOM_ICON_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
