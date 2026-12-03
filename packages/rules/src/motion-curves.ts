import { parseEasing, springEasingCss, springFromDurationBounce, springToLinear } from "./motion-physics.js";

export type CurveSystem = "material-3" | "carbon" | "fluent-2" | "apple" | "css";
export type CurveRole = "standard" | "enter" | "exit" | "linear";
export type BezierPoints = [number, number, number, number];

/** A published easing: a cubic Bézier or a spring given as perceptual duration and bounce. */
export interface ReferenceCurve {
  /** `<system>.<name>`, e.g. `carbon.productive-entrance`. */
  id: string;
  system: CurveSystem;
  /** Token name in the source system. */
  name: string;
  role: CurveRole;
  /** When the system uses it. */
  use: string;
  bezier?: BezierPoints;
  spring?: { duration: number; bounce: number };
}

export interface ReferenceDuration {
  system: CurveSystem;
  name: string;
  ms: number;
}

export const CURVE_SOURCES: Record<CurveSystem, string> = {
  "material-3": "https://m3.material.io/styles/motion/easing-and-duration/tokens-specs",
  carbon: "https://carbondesignsystem.com/elements/motion/overview/",
  "fluent-2": "https://www.npmjs.com/package/@fluentui/tokens",
  apple: "https://developer.apple.com/videos/play/wwdc2023/10158/",
  css: "https://www.w3.org/TR/css-easing-1/",
};

const bezier = (
  system: CurveSystem,
  name: string,
  role: CurveRole,
  points: BezierPoints,
  use: string
): ReferenceCurve => ({ id: `${system}.${name}`, system, name, role, use, bezier: points });

const spring = (name: string, duration: number, bounce: number, use: string): ReferenceCurve => ({
  id: `apple.${name}`,
  system: "apple",
  name,
  role: "standard",
  use,
  spring: { duration, bounce },
});

export const REFERENCE_CURVES: readonly ReferenceCurve[] = [
  bezier("material-3", "standard", "standard", [0.2, 0, 0, 1], "Utility moves that start and end on screen."),
  bezier("material-3", "standard-decelerate", "enter", [0, 0, 0, 1], "Utility elements entering the screen."),
  bezier("material-3", "standard-accelerate", "exit", [0.3, 0, 1, 1], "Utility elements leaving the screen."),
  bezier("material-3", "emphasized-decelerate", "enter", [0.05, 0.7, 0.1, 1], "Prominent elements entering, such as a dialog or sheet."),
  bezier("material-3", "emphasized-accelerate", "exit", [0.3, 0, 0.8, 0.15], "Prominent elements leaving."),
  bezier("carbon", "productive-standard", "standard", [0.2, 0, 0.38, 0.9], "Brisk moves in task-focused, dense interfaces."),
  bezier("carbon", "productive-entrance", "enter", [0, 0, 0.38, 0.9], "Brisk entrances in task-focused interfaces."),
  bezier("carbon", "productive-exit", "exit", [0.2, 0, 1, 0.9], "Brisk exits in task-focused interfaces."),
  bezier("carbon", "expressive-standard", "standard", [0.4, 0.14, 0.3, 1], "Noticeable moves for significant moments."),
  bezier("carbon", "expressive-entrance", "enter", [0, 0, 0.3, 1], "Noticeable entrances, such as modals and heroes."),
  bezier("carbon", "expressive-exit", "exit", [0.4, 0.14, 1, 1], "Noticeable exits."),
  bezier("fluent-2", "curveDecelerateMax", "enter", [0.1, 0.9, 0.2, 1], "Fastest start, longest settle: instant response."),
  bezier("fluent-2", "curveDecelerateMid", "enter", [0, 0, 0, 1], "Entrances."),
  bezier("fluent-2", "curveDecelerateMin", "enter", [0.33, 0, 0.1, 1], "Gentle entrances."),
  bezier("fluent-2", "curveAccelerateMax", "exit", [0.9, 0.1, 1, 0.2], "Sharpest exits."),
  bezier("fluent-2", "curveAccelerateMid", "exit", [1, 0, 1, 1], "Exits."),
  bezier("fluent-2", "curveAccelerateMin", "exit", [0.8, 0, 0.78, 1], "Gentle exits."),
  bezier("fluent-2", "curveEasyEaseMax", "standard", [0.8, 0, 0.2, 1], "Strong ease for moves on screen."),
  bezier("fluent-2", "curveEasyEase", "standard", [0.33, 0, 0.67, 1], "Symmetric ease for state changes on screen."),
  bezier("fluent-2", "curveLinear", "linear", [0, 0, 1, 1], "Progress, opacity loops and scrubbing."),
  spring("smooth", 0.5, 0, "No overshoot; the default for most moves."),
  spring("snappy", 0.5, 0.15, "Small settle; quick, tactile moves."),
  spring("bouncy", 0.5, 0.3, "Visible overshoot; playful moments only."),
];

export const REFERENCE_DURATIONS: readonly ReferenceDuration[] = [
  ...(
    [
      ["short1", 50], ["short2", 100], ["short3", 150], ["short4", 200],
      ["medium1", 250], ["medium2", 300], ["medium3", 350], ["medium4", 400],
      ["long1", 450], ["long2", 500], ["long3", 550], ["long4", 600],
      ["extra-long1", 700], ["extra-long2", 800], ["extra-long3", 900], ["extra-long4", 1000],
    ] as const
  ).map(([name, ms]) => ({ system: "material-3" as const, name, ms })),
  ...(
    [
      ["fast-01", 70], ["fast-02", 110], ["moderate-01", 150],
      ["moderate-02", 240], ["slow-01", 400], ["slow-02", 700],
    ] as const
  ).map(([name, ms]) => ({ system: "carbon" as const, name, ms })),
  ...(
    [
      ["durationUltraFast", 50], ["durationFaster", 100], ["durationFast", 150], ["durationNormal", 200],
      ["durationGentle", 250], ["durationSlow", 300], ["durationSlower", 400], ["durationUltraSlow", 500],
    ] as const
  ).map(([name, ms]) => ({ system: "fluent-2" as const, name, ms })),
];

export function findReferenceCurve(id: string): ReferenceCurve | undefined {
  return REFERENCE_CURVES.find((c) => c.id === id);
}

/** The curve as CSS: `cubic-bezier()` or a spring compiled to `linear()`. */
export function referenceCurveCss(curve: ReferenceCurve): string {
  if (curve.spring) return springEasingCss({ type: "spring", ...curve.spring });
  const p = curve.bezier ?? [0, 0, 1, 1];
  return `cubic-bezier(${p.join(", ")})`;
}

const KEYWORD_POINTS: Record<string, BezierPoints> = {
  linear: [0, 0, 1, 1],
  ease: [0.25, 0.1, 0.25, 1],
  "ease-in": [0.42, 0, 1, 1],
  "ease-out": [0, 0, 0.58, 1],
  "ease-in-out": [0.42, 0, 0.58, 1],
};

function bezierAxis(t: number, a: number, b: number): number {
  const u = 1 - t;
  return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t;
}

/** Progress of a cubic Bézier easing at normalized time `x` (Newton steps with bisection fallback). */
export function bezierProgress(points: BezierPoints, x: number): number {
  const [x1, y1, x2, y2] = points;
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = bezierAxis(t, x1, x2) - x;
    if (Math.abs(err) < 1e-7) return bezierAxis(t, y1, y2);
    const u = 1 - t;
    const slope = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2);
    if (Math.abs(slope) < 1e-6) break;
    t -= err / slope;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  for (let i = 0; i < 40; i++) {
    const v = bezierAxis(t, x1, x2);
    if (Math.abs(v - x) < 1e-7) break;
    if (v < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return bezierAxis(t, y1, y2);
}

function linearProgress(values: number[], x: number): number {
  if (values.length === 0) return x;
  if (values.length === 1) return values[0] ?? x;
  const pos = Math.min(1, Math.max(0, x)) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(pos));
  const a = values[i] ?? 0;
  const b = values[i + 1] ?? 1;
  return a + (b - a) * (pos - i);
}

const SAMPLES = 41;

/** Progress sampled at 41 evenly spaced times, or `null` for steps and unknown easings. */
export function sampleEasing(text: string): number[] | null {
  const parsed = parseEasing(text);
  let at: ((x: number) => number) | null = null;
  if (parsed.kind === "cubic-bezier") {
    const p = parsed.points;
    at = (x) => bezierProgress(p, x);
  } else if (parsed.kind === "keyword") {
    const p = KEYWORD_POINTS[parsed.keyword] ?? [0, 0, 1, 1];
    at = (x) => bezierProgress(p, x);
  } else if (parsed.kind === "linear-function") {
    const v = parsed.values;
    at = (x) => linearProgress(v, x);
  }
  if (!at) return null;
  const fn = at;
  return Array.from({ length: SAMPLES }, (_, i) => fn(i / (SAMPLES - 1)));
}

export interface EasingDescription {
  easing: string;
  /** Plain words for the curve's character. */
  words: string[];
  role: CurveRole;
  /** Slope at the start; above 1 starts faster than linear. */
  startVelocity: number;
  /** Slope at the end; near 0 lands softly. */
  endVelocity: number;
  /** Peak progress above 1, as a percentage. */
  overshootPercent: number;
  /** Lowest progress below 0, as a percentage. */
  anticipationPercent: number;
  /** Closest published curves by mean progress difference. */
  nearest: Array<{ id: string; css: string; difference: number }>;
}

function slopeAt(samples: number[], end: "start" | "end"): number {
  const dx = 1 / (SAMPLES - 1);
  if (end === "start") return ((samples[1] ?? 0) - (samples[0] ?? 0)) / dx;
  return ((samples[SAMPLES - 1] ?? 1) - (samples[SAMPLES - 2] ?? 1)) / dx;
}

function meanDifference(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0));
  return sum / a.length;
}

let referenceSamples: Array<{ curve: ReferenceCurve; css: string; samples: number[] }> | null = null;

function referenceSampleTable(): Array<{ curve: ReferenceCurve; css: string; samples: number[] }> {
  if (!referenceSamples) {
    referenceSamples = REFERENCE_CURVES.map((curve) => {
      const css = referenceCurveCss(curve);
      return { curve, css, samples: sampleEasing(css) ?? [] };
    });
  }
  return referenceSamples;
}

/** Reads an easing as words: start and end speed, overshoot, role and the nearest published curves. */
export function describeEasing(easing: string): EasingDescription | null {
  const samples = sampleEasing(easing);
  if (!samples) return null;
  const start = slopeAt(samples, "start");
  const end = slopeAt(samples, "end");
  const peak = Math.max(...samples);
  const low = Math.min(...samples);
  const overshoot = Math.max(0, (peak - 1) * 100);
  const anticipation = Math.max(0, -low * 100);

  const words: string[] = [];
  const isLinear = samples.every((v, i) => Math.abs(v - i / (SAMPLES - 1)) < 0.01);
  if (isLinear) {
    words.push("linear", "constant speed");
  } else {
    if (start >= 3) words.push("fast start", "snappy");
    else if (start <= 0.5) words.push("slow start");
    else words.push("moderate start");
    if (end <= 0.35) words.push("soft landing");
    else if (end >= 1.2) words.push("abrupt stop");
    if (start <= 0.5 && end <= 0.35) words.push("eases in and out");
  }
  if (anticipation > 0.5) words.push(`anticipation (dips ${anticipation.toFixed(1)}%)`);
  if (overshoot > 0.5) words.push(`overshoots by ${overshoot.toFixed(1)}%`, "springy");

  let role: CurveRole = "standard";
  if (isLinear) role = "linear";
  else if (start > 1.2 && end <= 0.5) role = "enter";
  else if (start < 0.8 && end >= 1.2) role = "exit";

  const nearest = referenceSampleTable()
    .filter((r) => r.samples.length === SAMPLES)
    .map((r) => ({ id: r.curve.id, css: r.css, difference: Number(meanDifference(samples, r.samples).toFixed(4)) }))
    .sort((a, b) => a.difference - b.difference)
    .slice(0, 3);

  return {
    easing,
    words,
    role,
    startVelocity: Number(start.toFixed(2)),
    endVelocity: Number(end.toFixed(2)),
    overshootPercent: Number(overshoot.toFixed(1)),
    anticipationPercent: Number(anticipation.toFixed(1)),
    nearest,
  };
}

/** Settle time in ms of a duration/bounce spring compiled to `linear()`. */
export function springSettleMs(duration: number, bounce: number): number {
  return Math.round(springToLinear(springFromDurationBounce(duration, bounce)).durationMs);
}
