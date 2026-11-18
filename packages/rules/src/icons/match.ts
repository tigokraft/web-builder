import { DRAWABLE, parseSvg, referenceStats } from "./geometry.js";
import type { IconCorners, IconStyleKind } from "./schema.js";

/** Largest line weight gap two sets can have and still read as one family. */
export const MATCH_STROKE_GAP = 0.25;
/** Largest gap in median optical size, in units of the 24 grid. */
export const MATCH_SIZE_GAP = 1.5;

/** What a style draws like, measured from its icons; the inputs to a style match. */
export interface IconStyleProfile {
  /** How replies name it: "lucide outline". */
  label: string;
  kind: IconStyleKind;
  corners: IconCorners;
  strokeWidth: number;
  strokeAdjustable: boolean;
  /** stroke-linecap most icons use; absent when lines are outlined shapes. */
  cap?: string;
  /** stroke-linejoin most icons use; absent when lines are outlined shapes. */
  join?: string;
  /** Median ink extent on the 24 grid. */
  extent?: number;
  /** Ink coverage of the middle 90% of icons. */
  coverage?: { min: number; max: number };
}

export interface StyleCheck {
  measure: "kind" | "line" | "corners" | "caps" | "joins" | "size" | "density";
  ok: boolean;
  message: string;
}

export interface StyleMatch {
  ok: boolean;
  checks: StyleCheck[];
}

const SAMPLE = 60;

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

/** The icon redrawn at a line weight given on the 24 grid, scaled to its own viewBox. */
export function atStrokeWidth(svg: string, width: number): string {
  const vb = (svg.match(/viewBox="([^"]*)"/)?.[1] ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
  const units = Math.round(width * (Math.max(vb[2] || 24, vb[3] || 24) / 24) * 1000) / 1000;
  return svg.replace(/(\s)stroke-width="[^"]*"/g, `$1stroke-width="${units}"`);
}

/** The cap and join most stroked icons use; empty when fewer than half the icons are real strokes. */
export function strokeEnds(svgs: string[]): { cap?: string; join?: string } {
  const step = Math.max(1, Math.floor(svgs.length / SAMPLE));
  const caps: Record<string, number> = {};
  const joins: Record<string, number> = {};
  let sampled = 0;
  let stroked = 0;
  for (let k = 0; k < svgs.length; k += step) {
    sampled++;
    const drawn = parseSvg(svgs[k] ?? "").elements.filter((el) => !el.hidden && DRAWABLE.has(el.tag));
    const line = drawn.find((el) => (el.inherited["stroke"] ?? "none") !== "none" && (el.inherited["fill"] ?? "black") === "none");
    if (!line) continue;
    stroked++;
    const cap = line.inherited["stroke-linecap"] ?? "butt";
    const join = line.inherited["stroke-linejoin"] ?? "miter";
    caps[cap] = (caps[cap] ?? 0) + 1;
    joins[join] = (joins[join] ?? 0) + 1;
  }
  if (stroked === 0 || stroked <= sampled / 2) return {};
  const top = (counts: Record<string, number>) => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
  const cap = top(caps);
  const join = top(joins);
  return { ...(cap ? { cap } : {}), ...(join ? { join } : {}) };
}

/** Line ends, joins, size and density of a style's icons, drawn at `strokeWidth` when the line is adjustable. */
export function measureProfile(svgs: string[], strokeWidth?: number): Pick<IconStyleProfile, "cap" | "join" | "extent" | "coverage"> {
  const drawn = strokeWidth === undefined ? svgs : svgs.map((svg) => atStrokeWidth(svg, strokeWidth));
  const stats = referenceStats(drawn);
  return {
    ...strokeEnds(svgs),
    ...(stats ? { extent: stats.extent } : {}),
    ...(stats?.coverage ? { coverage: stats.coverage } : {}),
  };
}

/** Line weight a secondary set is drawn at beside the primary: the primary's when it can be set, else its own. */
export function secondaryStrokeWidth(primary: IconStyleProfile, secondary: Pick<IconStyleProfile, "kind" | "strokeWidth" | "strokeAdjustable">): number {
  return secondary.strokeAdjustable && primary.kind === secondary.kind ? primary.strokeWidth : secondary.strokeWidth;
}

/**
 * Whether a secondary set's icons sit beside the primary's: same kind, corners,
 * caps and joins, line weight within 0.25px, median size within 1.5 units and
 * density bands that overlap. `secondary` is measured at the line weight it is
 * drawn at (secondaryStrokeWidth). A measure missing on either side is skipped.
 */
export function compareIconStyles(primary: IconStyleProfile, secondary: IconStyleProfile): StyleMatch {
  const checks: StyleCheck[] = [];
  const p = primary.label;
  const s = secondary.label;
  const same = (measure: StyleCheck["measure"], noun: string, a: string | undefined, b: string | undefined) => {
    if (a === undefined || b === undefined) return;
    checks.push({ measure, ok: a === b, message: a === b ? `${noun}: ${a} in both` : `${noun}: ${p} ${a}, ${s} ${b}` });
  };

  same("kind", "kind", primary.kind, secondary.kind);

  const gap = Math.abs(primary.strokeWidth - secondary.strokeWidth);
  checks.push({
    measure: "line",
    ok: gap <= MATCH_STROKE_GAP,
    message:
      gap <= MATCH_STROKE_GAP
        ? `line: ${fmt(primary.strokeWidth)}px and ${fmt(secondary.strokeWidth)}px`
        : `line: ${p} ${fmt(primary.strokeWidth)}px, ${s} ${fmt(secondary.strokeWidth)}px, ${fmt(gap)}px apart (limit ${MATCH_STROKE_GAP})`,
  });

  same("corners", "corners", primary.corners, secondary.corners);
  same("caps", "line ends", primary.cap, secondary.cap);
  same("joins", "joins", primary.join, secondary.join);

  if (primary.extent !== undefined && secondary.extent !== undefined) {
    const d = Math.abs(primary.extent - secondary.extent);
    checks.push({
      measure: "size",
      ok: d <= MATCH_SIZE_GAP,
      message:
        d <= MATCH_SIZE_GAP
          ? `size: ${fmt(primary.extent)} and ${fmt(secondary.extent)} units`
          : `size: ${p} ${fmt(primary.extent)} units, ${s} ${fmt(secondary.extent)}, ${fmt(d)} apart (limit ${MATCH_SIZE_GAP})`,
    });
  }

  if (primary.coverage && secondary.coverage) {
    const a = primary.coverage;
    const b = secondary.coverage;
    const ok = a.min <= b.max && b.min <= a.max;
    const band = (c: { min: number; max: number }) => `${fmt(c.min)} to ${fmt(c.max)}`;
    checks.push({
      measure: "density",
      ok,
      message: ok ? `density: ${band(a)} and ${band(b)} overlap` : `density: ${p} ${band(a)}, ${s} ${band(b)}, no overlap`,
    });
  }

  return { ok: checks.every((c) => c.ok), checks };
}
