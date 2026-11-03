import type { FontClass, FontVoice } from "./schema.js";
import type { PairingFont } from "./upload.js";

export interface PairingBrief {
  voice?: FontVoice[];
  subsets?: string[];
  dataHeavy?: boolean;
}

export type PairingVerdict = "accept" | "warn" | "reject";

export interface PairScore {
  score: number;
  verdict: PairingVerdict;
  reasons: string[];
  gateFailures: string[];
  sizeAdjust?: number;
}

export interface RankedPair extends PairScore {
  headingId: string;
  bodyId: string;
}

export interface RankPairsOptions {
  limit?: number;
  headingIds?: string[];
  bodyIds?: string[];
}

const SANS: readonly FontClass[] = [
  "humanist-sans",
  "geometric-sans",
  "neo-grotesque",
  "grotesque",
];
const SERIF: readonly FontClass[] = [
  "transitional-serif",
  "old-style-serif",
  "didone",
  "slab-serif",
  "glyphic",
];

type ClassGroup = "sans" | "serif" | "mono" | "display";

function classGroup(cls: FontClass): ClassGroup {
  if (SANS.includes(cls)) return "sans";
  if (SERIF.includes(cls)) return "serif";
  if (cls === "mono") return "mono";
  return "display";
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function hasAxis(font: PairingFont, tag: string): boolean {
  return font.axes.some((a) => a.tag === tag);
}

function coversWeight(font: PairingFont, weight: number): boolean {
  if (font.styles.some((s) => s.weight === weight)) return true;
  return font.axes.some(
    (a) => a.tag === "wght" && a.min <= weight && weight <= a.max
  );
}

function hasItalic(font: PairingFont): boolean {
  return font.hasItalic || hasAxis(font, "ital") || hasAxis(font, "slnt");
}

function bodyGateFailures(body: PairingFont, subsets: string[]): string[] {
  const failures: string[] = [];
  if (!body.roles.includes("text") && !body.roles.includes("ui")) {
    failures.push(`${body.id} has no text or ui role`);
  }
  if (body.class === "display" || body.class === "script") {
    failures.push(`${body.id} is a ${body.class} face`);
  }
  const missing = subsets.filter((s) => !body.subsets.includes(s));
  if (missing.length > 0) {
    failures.push(`${body.id} lacks subsets: ${missing.join(", ")}`);
  }
  if (!hasItalic(body)) {
    failures.push(`${body.id} has no italic`);
  }
  if (!coversWeight(body, 400) || !coversWeight(body, 700)) {
    failures.push(`${body.id} does not cover weights 400 and 700`);
  }
  return failures;
}

export function scorePair(
  heading: PairingFont,
  body: PairingFont,
  brief: PairingBrief = {}
): PairScore {
  const subsets = brief.subsets ?? ["latin"];
  const sameFamily = heading.id === body.id;

  const gateFailures = bodyGateFailures(body, subsets);
  if (sameFamily) {
    if (!body.roles.includes("display") && !body.roles.includes("text")) {
      gateFailures.push(`${body.id} has no display or text role`);
    }
    if (body.weightRange[0] > 300 || body.weightRange[1] < 700) {
      gateFailures.push(`${body.id} weight range does not cover 300 to 700`);
    }
  }
  if (gateFailures.length > 0) {
    return {
      score: 0,
      verdict: "reject",
      reasons: [...gateFailures],
      gateFailures,
    };
  }

  const reasons: string[] = [];
  let total = 0;
  let sizeAdjust: number | undefined;

  if (sameFamily) {
    // One family: identical x-height by definition, weight and size give hierarchy.
    total += 15 + 25;
    reasons.push("contrast 15: single family");
    reasons.push("proportion 25: single family, identical x-height");
  } else {
    // Contrast 0-30
    const gh = classGroup(heading.class);
    const gb = classGroup(body.class);
    let contrast = 0;
    if (gh !== gb) {
      contrast = 30;
      reasons.push(`contrast 30: ${gh} with ${gb}`);
    } else if (heading.class !== body.class) {
      contrast = 15;
      reasons.push(
        `contrast 15: ${heading.class} with ${body.class}, same group`
      );
    } else {
      reasons.push(`contrast 0: both ${heading.class}`);
    }
    total += contrast;

    // Proportion 0-25
    const xa = heading.metrics.xHeightRatio;
    const xb = body.metrics.xHeightRatio;
    const d = Math.abs(xa - xb) / Math.max(xa, xb);
    let proportion: number;
    if (d <= 0.04) proportion = 25;
    else if (d <= 0.08) proportion = 18;
    else if (d <= 0.15) proportion = 8;
    else {
      proportion = 0;
      sizeAdjust = round3(xb / xa);
    }
    reasons.push(
      sizeAdjust !== undefined
        ? `proportion 0: x-height differs ${Math.round(d * 100)}%, size-adjust ${sizeAdjust}`
        : `proportion ${proportion}: x-height differs ${Math.round(d * 100)}%`
    );
    const wa = heading.metrics.avgCharWidthRatio;
    const wb = body.metrics.avgCharWidthRatio;
    const widthDiff = Math.abs(wa - wb) / Math.max(wa, wb);
    if (widthDiff > 0.15) {
      proportion -= 5;
      reasons.push(
        `average character width differs ${Math.round(widthDiff * 100)}%: -5`
      );
    }
    total += proportion;
  }

  // Role fit 0-15
  let roleFit = 0;
  if (body.roles.includes("text")) roleFit += 8;
  if (hasAxis(heading, "opsz") || hasAxis(body, "opsz")) roleFit += 4;
  if (heading.weightRange[1] >= 600) roleFit += 3;
  reasons.push(`role fit ${roleFit}`);
  total += roleFit;

  // Shared origin 0-10
  let origin = 0;
  if (sameFamily) origin = 10;
  else if (heading.designer !== "" && heading.designer === body.designer)
    origin = 6;
  if (origin > 0) reasons.push(`shared origin ${origin}`);
  total += origin;

  // Voice 0-15
  const briefVoice = new Set(brief.voice ?? []);
  let voice = 8;
  if (briefVoice.size > 0) {
    const union = new Set<FontVoice>([...heading.voice, ...body.voice]);
    let hits = 0;
    for (const v of briefVoice) if (union.has(v)) hits++;
    voice = Math.round((15 * hits) / briefVoice.size);
    reasons.push(`voice ${voice}: ${hits} of ${briefVoice.size} tags matched`);
  } else {
    reasons.push("voice 8: no brief voice");
  }
  total += voice;

  // Penalty
  if (brief.dataHeavy && !body.features.includes("tnum")) {
    total -= 5;
    reasons.push("body lacks tnum for data-heavy brief: -5");
  }

  const score = Math.max(0, Math.min(100, Math.round(total)));
  const verdict: PairingVerdict =
    score >= 70 ? "accept" : score >= 50 ? "warn" : "reject";

  const result: PairScore = { score, verdict, reasons, gateFailures: [] };
  if (sizeAdjust !== undefined) result.sizeAdjust = sizeAdjust;
  return result;
}

export function rankPairs(
  catalog: PairingFont[],
  brief: PairingBrief = {},
  options: RankPairsOptions = {}
): RankedPair[] {
  const { limit = 5, headingIds, bodyIds } = options;
  const headings = headingIds
    ? catalog.filter((f) => headingIds.includes(f.id))
    : catalog;
  const bodies = bodyIds
    ? catalog.filter((f) => bodyIds.includes(f.id))
    : catalog;

  const ranked: RankedPair[] = [];
  for (const h of headings) {
    for (const b of bodies) {
      const result = scorePair(h, b, brief);
      if (result.verdict === "reject") continue;
      ranked.push({ ...result, headingId: h.id, bodyId: b.id });
    }
  }
  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      a.headingId.localeCompare(b.headingId) ||
      a.bodyId.localeCompare(b.bodyId)
  );
  return ranked.slice(0, limit);
}
