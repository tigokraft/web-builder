import { analyzeInk, endShapes, lineWeight, parseSvg, DRAWABLE } from "./geometry.js";
import type { IconCorners, IconStyle } from "./schema.js";

/** Icons sampled per style; enough for stable medians, small enough to run in a few seconds. */
const SAMPLE = 30;
/** Ink coverage above this reads as solid shapes rather than lines (calibrated on 13 Iconify sets). */
const SOLID_COVERAGE = 0.44;
/** Share of line-sized segments that are curves above which ends and corners read as rounded. */
const ROUNDED_ENDS = 0.53;
const RASTER = 0.0625;

const FILL_WORDS = new Set(["fill", "filled", "solid"]);
const LINE_WORDS = new Set(["outline", "outlined", "line", "linear", "stroke", "regular", "broken"]);
const TWO_TONE_WORDS = new Set(["duotone", "twotone", "two-tone"]);

function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function quarter(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 4)];
}

/** Rounds to the nearest 0.125, the precision icon libraries publish line weights in. */
function eighth(n: number): number {
  return Math.round(n * 8) / 8;
}

export type MeasuredStyle = Omit<IconStyle, "id" | "count">;

/**
 * Measures what a style draws like from a sample of its icons: real strokes or
 * filled shapes, line weight on the 24 grid, and rounded or sharp ends.
 * `name` is the style's name (fill, outline, duotone...) and settles close calls.
 */
export function measureIconStyle(svgs: string[], name = ""): MeasuredStyle {
  const words = name.toLowerCase().split("-");
  const step = Math.max(1, Math.floor(svgs.length / SAMPLE));
  let stroked = 0;
  let translucent = 0;
  let sampled = 0;
  const strokeWidths: number[] = [];
  const caps: Record<string, number> = {};
  const weights: number[] = [];
  const coverages: number[] = [];
  let curves = 0;
  let lines = 0;
  for (let k = 0; k < svgs.length; k += step) {
    const svg = svgs[k] ?? "";
    sampled++;
    const parsed = parseSvg(svg);
    const vb = (parsed.root["viewBox"] ?? "0 0 24 24").trim().split(/[\s,]+/).map(Number);
    const scale = 24 / Math.max(vb[2] || 24, vb[3] || 24);
    const drawn = parsed.elements.filter((el) => !el.hidden && DRAWABLE.has(el.tag));
    const realStroke = drawn.filter((el) => (el.inherited["stroke"] ?? "none") !== "none" && (el.inherited["fill"] ?? "black") === "none");
    if (drawn.length > 0 && realStroke.length >= drawn.length / 2) {
      stroked++;
      const sw = Number(realStroke[0]?.inherited["stroke-width"] ?? 1);
      if (Number.isFinite(sw)) strokeWidths.push(sw * scale);
      const cap = realStroke[0]?.inherited["stroke-linecap"] ?? "butt";
      caps[cap] = (caps[cap] ?? 0) + 1;
    }
    if (/\s(fill-)?opacity="0?\.\d+"/.test(svg)) translucent++;
    const weight = lineWeight(svg, RASTER);
    if (weight !== null) {
      weights.push(weight + RASTER);
      const ends = endShapes(svg, weight + RASTER);
      curves += ends.curves;
      lines += ends.lines;
    }
    const ink = analyzeInk(svg);
    if (ink.extent > 4) coverages.push(ink.coverage);
  }

  if (sampled > 0 && stroked > sampled / 2) {
    const width = eighth(median(strokeWidths) ?? 1.5);
    const round = (caps["round"] ?? 0) >= stroked / 2;
    return {
      kind: translucent > sampled / 2 ? "duotone" : "stroke",
      corners: round ? "rounded" : "sharp",
      strokeWidth: width,
      strokeAdjustable: translucent <= sampled / 2,
    };
  }

  const coverage = median(coverages) ?? 0;
  const solid = words.some((w) => FILL_WORDS.has(w))
    ? true
    : words.some((w) => LINE_WORDS.has(w))
      ? false
      : coverage > SOLID_COVERAGE;
  // The style name settles corners when it says (Material Symbols sharp, rounded); else the outlines do.
  const corners: IconCorners = words.includes("sharp")
    ? "sharp"
    : words.includes("round") || words.includes("rounded")
      ? "rounded"
      : curves / Math.max(1, curves + lines) > ROUNDED_ENDS
        ? "rounded"
        : "sharp";
  const twoTone = translucent > sampled / 2 || words.some((w) => TWO_TONE_WORDS.has(w));
  return {
    kind: twoTone ? "duotone" : solid ? "fill" : "stroke",
    corners,
    // Solid styles carry the weight of their thin details, which matches their line siblings.
    strokeWidth: eighth((solid ? quarter(weights) : median(weights)) ?? 1.5),
    strokeAdjustable: false,
    cornersEstimated: true,
  };
}
