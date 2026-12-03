import { z } from "zod";
import type { ResolvedArtDirection } from "./art-direction.js";
import type { LayoutProfileName } from "./metrics.js";
import type { Issue } from "./schema.js";

export interface Spring {
  stiffness: number;
  damping: number;
  mass: number;
  zeta: number;
}

export interface SpringToLinearOptions {
  maxPoints?: number;
  tolerance?: number;
}

export interface SpringLinearResult {
  css: string;
  durationMs: number;
}

export const SpringDurationBounceValueSchema = z.object({
  type: z.literal("spring"),
  duration: z.number().positive(),
  bounce: z.number().min(-1).lt(1),
});

export const SpringStiffnessZetaValueSchema = z.object({
  type: z.literal("spring"),
  stiffness: z.number().positive(),
  zeta: z.number().positive(),
});

export const SpringEasingValueSchema = z.union([
  SpringDurationBounceValueSchema,
  SpringStiffnessZetaValueSchema,
]);

export type SpringEasingValue = z.infer<typeof SpringEasingValueSchema>;

export type EasingKeyword =
  | "linear"
  | "ease"
  | "ease-in"
  | "ease-out"
  | "ease-in-out";

export type ParsedEasing =
  | {
      kind: "cubic-bezier";
      points: [number, number, number, number];
      overshoots: boolean;
    }
  | {
      kind: "linear-function";
      values: number[];
      overshoots: boolean;
    }
  | {
      kind: "keyword";
      keyword: EasingKeyword;
      overshoots: false;
    }
  | {
      kind: "steps";
      overshoots: false;
    }
  | {
      kind: "unknown";
      overshoots: false;
    };

export interface ParsedTransition {
  selector: string;
  properties: string[];
  durationMs: number;
  delayMs: number;
  easing: ParsedEasing;
}

export interface ParsedAnimation {
  selector: string;
  name: string;
  properties: string[];
  durationMs: number;
  delayMs: number;
  easing: ParsedEasing;
  iterationInfinite: boolean;
}

export interface ParsedMotionDeclarations {
  transitions: ParsedTransition[];
  animations: ParsedAnimation[];
}

export interface MotionPhysicsInput {
  path: string;
  css: string;
  profile?: LayoutProfileName;
  resolved?: ResolvedArtDirection;
}

const EPSILON = 1e-7;
const DEFAULT_MAX_POINTS = 40;
const DEFAULT_RDP_TOLERANCE = 0.002;
const DEFAULT_SETTLE_TOLERANCE = 0.01;
const MAX_ISSUES_PER_RULE = 5;

const DEFAULT_EASING: ParsedEasing = {
  kind: "keyword",
  keyword: "ease",
  overshoots: false,
};

const EFFECT_PROPERTIES = new Set([
  "opacity",
  "color",
  "background-color",
  "border-color",
  "border-top-color",
  "border-right-color",
  "border-bottom-color",
  "border-left-color",
  "fill",
  "stroke",
  "box-shadow",
  "filter",
]);

const LAYOUT_PROPERTIES = new Set([
  "width",
  "height",
  "min-width",
  "min-height",
  "max-width",
  "max-height",
  "margin",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "margin-inline",
  "margin-inline-start",
  "margin-inline-end",
  "margin-block",
  "margin-block-start",
  "margin-block-end",
  "padding",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "padding-inline",
  "padding-inline-start",
  "padding-inline-end",
  "padding-block",
  "padding-block-start",
  "padding-block-end",
  "top",
  "right",
  "bottom",
  "left",
  "inset",
  "inset-block",
  "inset-block-start",
  "inset-block-end",
  "inset-inline",
  "inset-inline-start",
  "inset-inline-end",
]);

const SPATIAL_PROPERTIES = new Set(["transform", "translate", "scale", "rotate"]);

const EASING_KEYWORDS = new Set<EasingKeyword>([
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
]);

const ANIMATION_NON_NAME_KEYWORDS = new Set([
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
  "none",
  "forwards",
  "backwards",
  "both",
  "running",
  "paused",
  "infinite",
  "step-start",
  "step-end",
]);

/**
 * Constructs a unit-mass harmonic spring from perceptual duration (seconds) and bounce.
 */
export function springFromDurationBounce(
  durationSeconds: number,
  bounce: number
): Spring {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new RangeError("durationSeconds must be a positive finite number");
  }
  if (!Number.isFinite(bounce)) {
    throw new RangeError("bounce must be a finite number");
  }
  const omega = (2 * Math.PI) / durationSeconds;
  const stiffness = omega * omega;
  const zeta = 1 - bounce;
  const damping = (4 * Math.PI * (1 - bounce)) / durationSeconds;
  return { stiffness, damping, mass: 1, zeta };
}

/**
 * Constructs a harmonic spring from stiffness and damping ratio (zeta), defaulting mass to 1.
 */
export function springFromStiffnessZeta(
  stiffness: number,
  zeta: number,
  mass = 1
): Spring {
  if (!Number.isFinite(stiffness) || stiffness <= 0) {
    throw new RangeError("stiffness must be a positive finite number");
  }
  if (!Number.isFinite(zeta) || zeta < 0) {
    throw new RangeError("zeta must be a non-negative finite number");
  }
  if (!Number.isFinite(mass) || mass <= 0) {
    throw new RangeError("mass must be a positive finite number");
  }
  const damping = 2 * zeta * Math.sqrt(stiffness * mass);
  return { stiffness, damping, mass, zeta };
}

/**
 * Computes percentage overshoot for a damping ratio (0 when critically damped or overdamped).
 */
export function overshootPercent(zeta: number): number {
  if (!Number.isFinite(zeta) || zeta >= 1) return 0;
  if (zeta <= 0) return 100;
  return 100 * Math.exp((-Math.PI * zeta) / Math.sqrt(1 - zeta * zeta));
}

/**
 * Evaluates the closed-form unit step response (0 -> 1) of a spring at time `tSeconds`.
 */
export function springPosition(spring: Spring, tSeconds: number): number {
  if (!Number.isFinite(tSeconds) || tSeconds <= 0) return 0;
  const { stiffness, mass, zeta } = spring;
  if (stiffness <= 0 || mass <= 0) return 1;

  const omega0 = Math.sqrt(stiffness / mass);

  if (zeta < 1 - EPSILON) {
    const root = Math.sqrt(1 - zeta * zeta);
    const omegaD = omega0 * root;
    const decay = Math.exp(-zeta * omega0 * tSeconds);
    return (
      1 -
      decay *
        (Math.cos(omegaD * tSeconds) +
          (zeta / root) * Math.sin(omegaD * tSeconds))
    );
  }

  if (Math.abs(zeta - 1) <= EPSILON) {
    const u = omega0 * tSeconds;
    return 1 - Math.exp(-u) * (1 + u);
  }

  const root = Math.sqrt(zeta * zeta - 1);
  const r1 = -omega0 * (zeta - root);
  const r2 = -omega0 * (zeta + root);
  return (
    1 -
    ((zeta + root) * Math.exp(r1 * tSeconds) -
      (zeta - root) * Math.exp(r2 * tSeconds)) /
      (2 * root)
  );
}

/**
 * Finds the settle time in seconds when the spring response enters and stays within `tolerance` of 1.
 */
export function settleTime(
  spring: Spring,
  tolerance = DEFAULT_SETTLE_TOLERANCE
): number {
  const tol = Math.max(tolerance, 1e-6);
  const { stiffness, mass, zeta } = spring;
  if (stiffness <= 0 || mass <= 0 || zeta <= 0) return 0;

  const omega0 = Math.sqrt(stiffness / mass);

  if (zeta >= 1 - EPSILON) {
    const slowRate =
      zeta > 1 + EPSILON
        ? omega0 * (zeta - Math.sqrt(zeta * zeta - 1))
        : omega0;
    const tCap = Math.max(1, (Math.log(1 / tol) + 5) / slowRate);
    const step = Math.max(tCap / 20000, Math.min(0.0005, 0.05 / slowRate));
    let t = step;
    while (t <= tCap) {
      if (Math.abs(springPosition(spring, t) - 1) > tol) {
        t += step;
        continue;
      }
      return t;
    }
    return tCap;
  }

  const root = Math.sqrt(1 - zeta * zeta);
  const omegaD = omega0 * root;
  const tEnv = Math.max(
    0,
    Math.log(1 / (tol * root)) / (zeta * omega0)
  );
  const tCap = tEnv + Math.PI / omegaD;
  const step = Math.max(
    tCap / 20000,
    Math.min(0.0005, Math.PI / (24 * omegaD))
  );

  let lastOutside = 0;
  for (let t = 0; t <= tCap; t += step) {
    if (Math.abs(springPosition(spring, t) - 1) > tol) {
      lastOutside = t;
    }
  }
  return lastOutside + step;
}

interface CurvePoint {
  u: number;
  v: number;
}

function perpendicularDistance(
  p: CurvePoint,
  a: CurvePoint,
  b: CurvePoint
): number {
  const dx = b.u - a.u;
  const dy = b.v - a.v;
  const len = Math.hypot(dx, dy);
  if (len === 0) {
    return Math.hypot(p.u - a.u, p.v - a.v);
  }
  return Math.abs(dy * (p.u - a.u) - dx * (p.v - a.v)) / len;
}

function rdpSimplify(
  points: readonly CurvePoint[],
  epsilon: number
): CurvePoint[] {
  if (points.length <= 2) return [...points];

  const first = points[0];
  const last = points[points.length - 1];
  if (!first || !last) return [...points];

  let maxDist = -1;
  let maxIndex = -1;
  for (let i = 1; i < points.length - 1; i++) {
    const pt = points[i];
    if (!pt) continue;
    const dist = perpendicularDistance(pt, first, last);
    if (dist > maxDist) {
      maxDist = dist;
      maxIndex = i;
    }
  }

  if (maxDist > epsilon && maxIndex > 0) {
    const left = rdpSimplify(points.slice(0, maxIndex + 1), epsilon);
    const right = rdpSimplify(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [first, last];
}

function formatDecimal(n: number, digits: number): string {
  const rounded = Number(n.toFixed(digits));
  const normalized =
    Object.is(rounded, -0) || Math.abs(rounded) === 0 ? 0 : rounded;
  return String(normalized);
}

/**
 * Compiles a harmonic spring into a CSS `linear()` timing function and rounded settle duration.
 */
export function springToLinear(
  spring: Spring,
  options?: SpringToLinearOptions
): SpringLinearResult {
  const maxPoints = Math.max(
    2,
    Math.floor(options?.maxPoints ?? DEFAULT_MAX_POINTS)
  );
  const tolerance = Math.max(
    1e-7,
    options?.tolerance ?? DEFAULT_RDP_TOLERANCE
  );
  const tSettle = settleTime(spring);
  const durationMs = Math.round(tSettle * 1000);

  const sampleCount = Math.max(200, maxPoints * 8);
  const samples: CurvePoint[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const u = i / (sampleCount - 1);
    const v =
      i === 0 ? 0 : i === sampleCount - 1 ? 1 : springPosition(spring, u * tSettle);
    samples.push({ u, v });
  }

  let simplified = rdpSimplify(samples, tolerance);
  if (simplified.length > maxPoints) {
    let lo = tolerance;
    let hi = tolerance * 2;
    while (rdpSimplify(samples, hi).length > maxPoints && hi < 16) {
      lo = hi;
      hi *= 2;
    }
    for (let iter = 0; iter < 30; iter++) {
      const mid = (lo + hi) / 2;
      const candidate = rdpSimplify(samples, mid);
      if (candidate.length <= maxPoints) {
        hi = mid;
        simplified = candidate;
      } else {
        lo = mid;
      }
    }
    if (simplified.length > maxPoints) {
      simplified = rdpSimplify(samples, hi);
    }
  }

  const stops: string[] = [];
  for (let i = 0; i < simplified.length; i++) {
    const pt = simplified[i];
    if (!pt) continue;
    if (i === 0) {
      stops.push("0");
    } else if (i === simplified.length - 1) {
      stops.push("1");
    } else {
      stops.push(
        `${formatDecimal(pt.v, 4)} ${formatDecimal(pt.u * 100, 2)}%`
      );
    }
  }

  return {
    css: `linear(${stops.join(", ")})`,
    durationMs,
  };
}

/**
 * Compiles a spring easing token value object into a CSS `linear()` string.
 */
export function springEasingCss(value: SpringEasingValue): string {
  const spring =
    "duration" in value
      ? springFromDurationBounce(value.duration, value.bounce)
      : springFromStiffnessZeta(value.stiffness, value.zeta);
  return springToLinear(spring).css;
}

function splitTopLevelCommas(input: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = 0;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote !== null) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      if (depth > 0) depth--;
    } else if (ch === "," && depth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts.filter((p) => p.length > 0);
}

/**
 * Parses a CSS easing expression and detects whether its curve overshoots [0, 1].
 */
export function parseEasing(text: string): ParsedEasing {
  const trimmed = text.trim();
  if (!trimmed) {
    return { kind: "unknown", overshoots: false };
  }
  const lower = trimmed.toLowerCase();

  if (EASING_KEYWORDS.has(lower as EasingKeyword)) {
    return {
      kind: "keyword",
      keyword: lower as EasingKeyword,
      overshoots: false,
    };
  }

  if (lower === "step-start" || lower === "step-end") {
    return { kind: "steps", overshoots: false };
  }

  const stepsMatch = lower.match(/^steps\s*\(([\s\S]*)\)$/);
  if (stepsMatch) {
    return { kind: "steps", overshoots: false };
  }

  const bezierMatch = lower.match(/^cubic-bezier\s*\(([\s\S]*)\)$/);
  if (bezierMatch && bezierMatch[1] !== undefined) {
    const rawArgs = splitTopLevelCommas(bezierMatch[1]);
    if (rawArgs.length === 4) {
      const nums = rawArgs.map((arg) => Number(arg));
      const x1 = nums[0];
      const y1 = nums[1];
      const x2 = nums[2];
      const y2 = nums[3];
      if (
        x1 !== undefined &&
        y1 !== undefined &&
        x2 !== undefined &&
        y2 !== undefined &&
        Number.isFinite(x1) &&
        Number.isFinite(y1) &&
        Number.isFinite(x2) &&
        Number.isFinite(y2)
      ) {
        return {
          kind: "cubic-bezier",
          points: [x1, y1, x2, y2],
          overshoots: y1 < 0 || y1 > 1 || y2 < 0 || y2 > 1,
        };
      }
    }
    return { kind: "unknown", overshoots: false };
  }

  const linearMatch = lower.match(/^linear\s*\(([\s\S]*)\)$/);
  if (linearMatch && linearMatch[1] !== undefined) {
    const rawStops = splitTopLevelCommas(linearMatch[1]);
    if (rawStops.length === 0) {
      return { kind: "unknown", overshoots: false };
    }
    const values: number[] = [];
    for (const stop of rawStops) {
      const firstToken = stop.split(/\s+/)[0];
      if (!firstToken) {
        return { kind: "unknown", overshoots: false };
      }
      const num = Number(firstToken);
      if (!Number.isFinite(num)) {
        return { kind: "unknown", overshoots: false };
      }
      values.push(num);
    }
    return {
      kind: "linear-function",
      values,
      overshoots: values.some((v) => v < 0 || v > 1),
    };
  }

  return { kind: "unknown", overshoots: false };
}

interface RawDeclaration {
  prop: string;
  value: string;
}

interface RawRule {
  selector: string;
  declarations: RawDeclaration[];
}

interface DetailedTransition extends ParsedTransition {
  hasDelay: boolean;
  explicitPropertyOrShorthand: boolean;
}

interface DetailedAnimation extends ParsedAnimation {
  hasDelay: boolean;
}

interface DetailedMotionResult {
  transitions: DetailedTransition[];
  animations: DetailedAnimation[];
  keyframes: Map<string, Set<string>>;
}

function findMatchingBrace(text: string, openIdx: number): number {
  let depth = 1;
  let quote: string | null = null;
  let i = openIdx + 1;
  while (i < text.length && depth > 0) {
    const ch = text[i];
    if (quote !== null) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
    } else {
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === "{") {
        depth++;
      } else if (ch === "}") {
        depth--;
      }
    }
    i++;
  }
  return depth === 0 ? i - 1 : text.length;
}

function parseDeclarationsBlock(body: string): RawDeclaration[] {
  const decls: RawDeclaration[] = [];
  let depth = 0;
  let braceDepth = 0;
  let quote: string | null = null;
  let start = 0;

  const pushDecl = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned || cleaned.includes("{")) return;
    const colonIdx = cleaned.indexOf(":");
    if (colonIdx <= 0) return;
    const prop = cleaned.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = cleaned
      .slice(colonIdx + 1)
      .replace(/\s*!important\s*$/i, "")
      .trim();
    if (prop && rawValue) {
      decls.push({ prop, value: rawValue });
    }
  };

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (quote !== null) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      depth++;
    } else if (ch === ")") {
      if (depth > 0) depth--;
    } else if (ch === "{") {
      braceDepth++;
    } else if (ch === "}") {
      if (braceDepth > 0) {
        braceDepth--;
        if (braceDepth === 0) {
          start = i + 1;
        }
      }
    } else if (ch === ";" && depth === 0 && braceDepth === 0) {
      pushDecl(body.slice(start, i));
      start = i + 1;
    }
  }
  if (braceDepth === 0) {
    pushDecl(body.slice(start));
  }
  return decls;
}

function extractKeyframeProperties(body: string): Set<string> {
  const props = new Set<string>();
  let i = 0;
  while (i < body.length) {
    const openIdx = body.indexOf("{", i);
    if (openIdx === -1) break;
    const closeIdx = findMatchingBrace(body, openIdx);
    const stopBody = body.slice(openIdx + 1, closeIdx);
    for (const decl of parseDeclarationsBlock(stopBody)) {
      if (
        decl.prop !== "animation-timing-function" &&
        !decl.prop.startsWith("--")
      ) {
        props.add(decl.prop);
      }
    }
    i = closeIdx + 1;
  }
  return props;
}

function findStatementTerminator(
  css: string,
  start: number
): { index: number; char: "{" | ";" } | null {
  let quote: string | null = null;
  let parenDepth = 0;
  let i = start;
  while (i < css.length) {
    const ch = css[i];
    if (quote !== null) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      if (parenDepth > 0) parenDepth--;
    } else if ((ch === "{" || ch === ";") && parenDepth === 0) {
      return { index: i, char: ch };
    }
    i++;
  }
  return null;
}

function scanCss(
  css: string,
  keyframes: Map<string, Set<string>>,
  rules: RawRule[]
): void {
  const inlineDecls: RawDeclaration[] = [];
  let i = 0;
  const len = css.length;

  while (i < len) {
    while (i < len && /\s/.test(css[i]!)) i++;
    if (i >= len) break;

    if (css[i] === "@") {
      const start = i;
      const term = findStatementTerminator(css, i);
      if (!term) break;
      if (term.char === ";") {
        i = term.index + 1;
        continue;
      }

      const header = css.slice(start, term.index).trim();
      const closeIdx = findMatchingBrace(css, term.index);
      const body = css.slice(term.index + 1, closeIdx);
      i = closeIdx + 1;

      if (/^@media\b/i.test(header)) {
        const query = header.replace(/^@media\b/i, "");
        if (!/prefers-reduced-motion/i.test(query)) {
          scanCss(body, keyframes, rules);
        }
      } else if (/^@(?:-\w+-)?keyframes\b/i.test(header)) {
        const rawName = header
          .replace(/^@(?:-\w+-)?keyframes\s+/i, "")
          .trim()
          .replace(/^['"]|['"]$/g, "");
        if (rawName) {
          const existing = keyframes.get(rawName) ?? new Set<string>();
          for (const prop of extractKeyframeProperties(body)) {
            existing.add(prop);
          }
          keyframes.set(rawName, existing);
        }
      } else if (/^@(?:supports|layer|document|container|scope)\b/i.test(header)) {
        scanCss(body, keyframes, rules);
      }
      continue;
    }

    const start = i;
    const term = findStatementTerminator(css, i);
    if (!term) {
      const trailing = css.slice(start).trim();
      if (trailing.includes(":")) {
        inlineDecls.push(...parseDeclarationsBlock(trailing));
      }
      break;
    }

    if (term.char === ";") {
      inlineDecls.push(...parseDeclarationsBlock(css.slice(start, term.index)));
      i = term.index + 1;
      continue;
    }

    const selector = css
      .slice(start, term.index)
      .trim()
      .replace(/\s+/g, " ");
    const closeIdx = findMatchingBrace(css, term.index);
    const body = css.slice(term.index + 1, closeIdx);
    i = closeIdx + 1;

    const declarations = parseDeclarationsBlock(body);
    if (declarations.length > 0) {
      rules.push({ selector, declarations });
    }
  }

  if (inlineDecls.length > 0) {
    rules.push({ selector: "", declarations: inlineDecls });
  }
}

function splitCssTokens(item: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = -1;

  for (let i = 0; i < item.length; i++) {
    const ch = item[i]!;
    if (quote !== null) {
      if (ch === "\\") {
        i++;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      if (start === -1) start = i;
      quote = ch;
    } else if (ch === "(") {
      if (start === -1) start = i;
      depth++;
    } else if (ch === ")") {
      if (depth > 0) depth--;
    } else if (/\s/.test(ch) && depth === 0) {
      if (start !== -1) {
        tokens.push(item.slice(start, i));
        start = -1;
      }
    } else if (start === -1) {
      start = i;
    }
  }
  if (start !== -1) {
    tokens.push(item.slice(start));
  }
  return tokens;
}

function parseTimeMs(token: string, allowBareZero: boolean): number | null {
  const trimmed = token.trim().toLowerCase();
  if (allowBareZero && trimmed === "0") return 0;
  const match = trimmed.match(/^(-?(?:\d+\.\d+|\d+|\.\d+))(ms|s)$/);
  if (!match) return null;
  const numStr = match[1];
  const unit = match[2];
  if (numStr === undefined || unit === undefined) return null;
  const num = Number(numStr);
  if (!Number.isFinite(num)) return null;
  return unit === "s" ? num * 1000 : num;
}

function isTimingToken(token: string): boolean {
  const lower = token.trim().toLowerCase();
  return (
    EASING_KEYWORDS.has(lower as EasingKeyword) ||
    lower === "step-start" ||
    lower === "step-end" ||
    /^(?:cubic-bezier|linear|steps)\s*\(/.test(lower)
  );
}

function isGlobalKeyword(token: string): boolean {
  const lower = token.trim().toLowerCase();
  return (
    lower === "inherit" ||
    lower === "initial" ||
    lower === "unset" ||
    lower === "revert"
  );
}

function parseTransitionShorthandItem(
  item: string,
  selector: string
): DetailedTransition | null {
  const tokens = splitCssTokens(item);
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0]!.toLowerCase() === "none") return null;

  let property: string | null = null;
  let durationMs: number | null = null;
  let delayMs = 0;
  let hasDelay = false;
  let easing: ParsedEasing | null = null;

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (isGlobalKeyword(lower)) return null;
    const ms = parseTimeMs(tok, true);
    if (ms !== null) {
      if (durationMs === null) {
        durationMs = ms;
      } else if (!hasDelay) {
        delayMs = ms;
        hasDelay = true;
      }
      continue;
    }
    if (isTimingToken(tok)) {
      if (easing === null) easing = parseEasing(tok);
      continue;
    }
    if (/^var\s*\(/i.test(lower)) {
      continue;
    }
    if (lower === "none") {
      return null;
    }
    if (property === null) {
      property = lower;
    }
  }

  return {
    selector,
    properties: [property ?? "all"],
    durationMs: durationMs ?? 0,
    delayMs,
    easing: easing ?? DEFAULT_EASING,
    hasDelay,
    explicitPropertyOrShorthand: true,
  };
}

function parseAnimationShorthandItem(
  item: string,
  selector: string,
  keyframes: ReadonlyMap<string, ReadonlySet<string>>
): DetailedAnimation | null {
  const tokens = splitCssTokens(item);
  if (tokens.length === 0) return null;
  if (tokens.length === 1 && tokens[0]!.toLowerCase() === "none") return null;

  let name = "";
  let durationMs: number | null = null;
  let delayMs = 0;
  let hasDelay = false;
  let easing: ParsedEasing | null = null;
  let iterationInfinite = false;

  for (const tok of tokens) {
    const lower = tok.toLowerCase();
    if (isGlobalKeyword(lower)) return null;
    const ms = parseTimeMs(tok, false);
    if (ms !== null) {
      if (durationMs === null) {
        durationMs = ms;
      } else if (!hasDelay) {
        delayMs = ms;
        hasDelay = true;
      }
      continue;
    }
    if (isTimingToken(tok)) {
      if (easing === null) easing = parseEasing(tok);
      continue;
    }
    if (/^var\s*\(/i.test(lower)) {
      continue;
    }
    if (lower === "infinite") {
      iterationInfinite = true;
      continue;
    }
    if (/^(?:\d+\.\d+|\d+|\.\d+)$/.test(lower)) {
      continue;
    }
    if (ANIMATION_NON_NAME_KEYWORDS.has(lower)) {
      continue;
    }
    if (!name) {
      name = tok.replace(/^['"]|['"]$/g, "");
    }
  }

  if (!name && durationMs === null && !hasDelay && easing === null && !iterationInfinite) {
    return null;
  }

  const kfProps = name ? keyframes.get(name) : undefined;
  return {
    selector,
    name,
    properties: kfProps ? [...kfProps] : [],
    durationMs: durationMs ?? 0,
    delayMs,
    easing: easing ?? DEFAULT_EASING,
    iterationInfinite,
    hasDelay,
  };
}

function cyclicAt<T>(list: readonly T[], index: number): T {
  return list[index % list.length]!;
}

function resolveRuleTransitions(
  rule: RawRule
): DetailedTransition[] {
  let shorthandItems: DetailedTransition[] | null = null;
  let longhandProps: string[] | null = null;
  let longhandDurations: number[] | null = null;
  let longhandDelays: { value: number; explicit: boolean }[] | null = null;
  let longhandEasings: ParsedEasing[] | null = null;

  for (const decl of rule.declarations) {
    switch (decl.prop) {
      case "transition": {
        longhandProps = null;
        longhandDurations = null;
        longhandDelays = null;
        longhandEasings = null;
        if (decl.value.trim().toLowerCase() === "none") {
          shorthandItems = [];
        } else {
          const items: DetailedTransition[] = [];
          for (const part of splitTopLevelCommas(decl.value)) {
            const parsed = parseTransitionShorthandItem(part, rule.selector);
            if (parsed) items.push(parsed);
          }
          shorthandItems = items;
        }
        break;
      }
      case "transition-property": {
        const lower = decl.value.trim().toLowerCase();
        if (lower === "none") {
          longhandProps = [];
        } else {
          longhandProps = splitTopLevelCommas(lower).filter(
            (p) => p !== "none" && !isGlobalKeyword(p)
          );
        }
        break;
      }
      case "transition-duration": {
        const vals: number[] = [];
        for (const part of splitTopLevelCommas(decl.value)) {
          const ms = parseTimeMs(part, true);
          vals.push(ms ?? 0);
        }
        if (vals.length > 0) longhandDurations = vals;
        break;
      }
      case "transition-delay": {
        const vals: { value: number; explicit: boolean }[] = [];
        for (const part of splitTopLevelCommas(decl.value)) {
          const ms = parseTimeMs(part, true);
          vals.push({ value: ms ?? 0, explicit: true });
        }
        if (vals.length > 0) longhandDelays = vals;
        break;
      }
      case "transition-timing-function": {
        const vals = splitTopLevelCommas(decl.value).map((part) =>
          parseEasing(part)
        );
        if (vals.length > 0) longhandEasings = vals;
        break;
      }
    }
  }

  if (shorthandItems !== null) {
    if (longhandProps !== null && longhandProps.length === 0) return [];
    const baseCount =
      longhandProps !== null
        ? longhandProps.length
        : shorthandItems.length;
    if (baseCount === 0) return [];

    const out: DetailedTransition[] = [];
    for (let i = 0; i < baseCount; i++) {
      const base =
        shorthandItems.length > 0
          ? cyclicAt(shorthandItems, i)
          : {
              selector: rule.selector,
              properties: ["all"],
              durationMs: 0,
              delayMs: 0,
              easing: DEFAULT_EASING,
              hasDelay: false,
              explicitPropertyOrShorthand: false,
            };
      const delayOverride = longhandDelays ? cyclicAt(longhandDelays, i) : null;
      out.push({
        selector: rule.selector,
        properties:
          longhandProps !== null
            ? [longhandProps[i]!]
            : [...base.properties],
        durationMs: longhandDurations
          ? cyclicAt(longhandDurations, i)
          : base.durationMs,
        delayMs: delayOverride ? delayOverride.value : base.delayMs,
        easing: longhandEasings ? cyclicAt(longhandEasings, i) : base.easing,
        hasDelay: delayOverride ? delayOverride.explicit : base.hasDelay,
        explicitPropertyOrShorthand:
          base.explicitPropertyOrShorthand || longhandProps !== null,
      });
    }
    return out;
  }

  if (
    longhandProps === null &&
    longhandDurations === null &&
    longhandDelays === null &&
    longhandEasings === null
  ) {
    return [];
  }
  if (longhandProps !== null && longhandProps.length === 0) return [];

  const props = longhandProps ?? ["all"];
  const durs = longhandDurations ?? [0];
  const dels = longhandDelays ?? [{ value: 0, explicit: false }];
  const easings = longhandEasings ?? [DEFAULT_EASING];
  const hasExplicitProp = longhandProps !== null;

  if (durs.length === 1 && dels.length === 1 && easings.length === 1) {
    return [
      {
        selector: rule.selector,
        properties: props,
        durationMs: durs[0]!,
        delayMs: dels[0]!.value,
        easing: easings[0]!,
        hasDelay: dels[0]!.explicit,
        explicitPropertyOrShorthand: hasExplicitProp,
      },
    ];
  }

  const count = Math.max(props.length, durs.length, dels.length, easings.length);
  const out: DetailedTransition[] = [];
  for (let i = 0; i < count; i++) {
    const del = cyclicAt(dels, i);
    out.push({
      selector: rule.selector,
      properties: [cyclicAt(props, i)],
      durationMs: cyclicAt(durs, i),
      delayMs: del.value,
      easing: cyclicAt(easings, i),
      hasDelay: del.explicit,
      explicitPropertyOrShorthand: hasExplicitProp,
    });
  }
  return out;
}

function resolveRuleAnimations(
  rule: RawRule,
  keyframes: ReadonlyMap<string, ReadonlySet<string>>
): DetailedAnimation[] {
  let shorthandItems: DetailedAnimation[] | null = null;
  let longhandNames: string[] | null = null;
  let longhandDurations: number[] | null = null;
  let longhandDelays: { value: number; explicit: boolean }[] | null = null;
  let longhandEasings: ParsedEasing[] | null = null;
  let longhandInfinites: boolean[] | null = null;

  for (const decl of rule.declarations) {
    switch (decl.prop) {
      case "animation": {
        longhandNames = null;
        longhandDurations = null;
        longhandDelays = null;
        longhandEasings = null;
        longhandInfinites = null;
        if (decl.value.trim().toLowerCase() === "none") {
          shorthandItems = [];
        } else {
          const items: DetailedAnimation[] = [];
          for (const part of splitTopLevelCommas(decl.value)) {
            const parsed = parseAnimationShorthandItem(
              part,
              rule.selector,
              keyframes
            );
            if (parsed) items.push(parsed);
          }
          shorthandItems = items;
        }
        break;
      }
      case "animation-name": {
        const lower = decl.value.trim();
        if (lower.toLowerCase() === "none") {
          longhandNames = [];
        } else {
          longhandNames = splitTopLevelCommas(lower)
            .map((n) => n.replace(/^['"]|['"]$/g, ""))
            .filter(
              (n) =>
                n.length > 0 &&
                n.toLowerCase() !== "none" &&
                !isGlobalKeyword(n)
            );
        }
        break;
      }
      case "animation-duration": {
        const vals: number[] = [];
        for (const part of splitTopLevelCommas(decl.value)) {
          const ms = parseTimeMs(part, false);
          vals.push(ms ?? 0);
        }
        if (vals.length > 0) longhandDurations = vals;
        break;
      }
      case "animation-delay": {
        const vals: { value: number; explicit: boolean }[] = [];
        for (const part of splitTopLevelCommas(decl.value)) {
          const ms = parseTimeMs(part, false);
          vals.push({ value: ms ?? 0, explicit: true });
        }
        if (vals.length > 0) longhandDelays = vals;
        break;
      }
      case "animation-timing-function": {
        const vals = splitTopLevelCommas(decl.value).map((part) =>
          parseEasing(part)
        );
        if (vals.length > 0) longhandEasings = vals;
        break;
      }
      case "animation-iteration-count": {
        const vals = splitTopLevelCommas(decl.value).map(
          (part) => part.trim().toLowerCase() === "infinite"
        );
        if (vals.length > 0) longhandInfinites = vals;
        break;
      }
    }
  }

  if (shorthandItems !== null) {
    if (longhandNames !== null && longhandNames.length === 0) return [];
    const baseCount =
      longhandNames !== null ? longhandNames.length : shorthandItems.length;
    if (baseCount === 0) return [];

    const out: DetailedAnimation[] = [];
    for (let i = 0; i < baseCount; i++) {
      const base =
        shorthandItems.length > 0
          ? cyclicAt(shorthandItems, i)
          : {
              selector: rule.selector,
              name: "",
              properties: [],
              durationMs: 0,
              delayMs: 0,
              easing: DEFAULT_EASING,
              iterationInfinite: false,
              hasDelay: false,
            };
      const name = longhandNames !== null ? longhandNames[i]! : base.name;
      const kfProps = name ? keyframes.get(name) : undefined;
      const delayOverride = longhandDelays ? cyclicAt(longhandDelays, i) : null;
      out.push({
        selector: rule.selector,
        name,
        properties: kfProps ? [...kfProps] : [...base.properties],
        durationMs: longhandDurations
          ? cyclicAt(longhandDurations, i)
          : base.durationMs,
        delayMs: delayOverride ? delayOverride.value : base.delayMs,
        easing: longhandEasings ? cyclicAt(longhandEasings, i) : base.easing,
        iterationInfinite: longhandInfinites
          ? cyclicAt(longhandInfinites, i)
          : base.iterationInfinite,
        hasDelay: delayOverride ? delayOverride.explicit : base.hasDelay,
      });
    }
    return out;
  }

  if (
    longhandNames === null &&
    longhandDurations === null &&
    longhandDelays === null &&
    longhandEasings === null &&
    longhandInfinites === null
  ) {
    return [];
  }
  if (longhandNames !== null && longhandNames.length === 0) return [];

  const names = longhandNames ?? [""];
  const durs = longhandDurations ?? [0];
  const dels = longhandDelays ?? [{ value: 0, explicit: false }];
  const easings = longhandEasings ?? [DEFAULT_EASING];
  const infs = longhandInfinites ?? [false];

  const count = Math.max(
    names.length,
    durs.length,
    dels.length,
    easings.length,
    infs.length
  );
  const out: DetailedAnimation[] = [];
  for (let i = 0; i < count; i++) {
    const name = cyclicAt(names, i);
    const kfProps = name ? keyframes.get(name) : undefined;
    const del = cyclicAt(dels, i);
    out.push({
      selector: rule.selector,
      name,
      properties: kfProps ? [...kfProps] : [],
      durationMs: cyclicAt(durs, i),
      delayMs: del.value,
      easing: cyclicAt(easings, i),
      iterationInfinite: cyclicAt(infs, i),
      hasDelay: del.explicit,
    });
  }
  return out;
}

function parseMotionDetailed(css: string): DetailedMotionResult {
  const cleanCss = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const keyframes = new Map<string, Set<string>>();
  const rules: RawRule[] = [];
  scanCss(cleanCss, keyframes, rules);

  const transitions: DetailedTransition[] = [];
  const animations: DetailedAnimation[] = [];

  for (const rule of rules) {
    transitions.push(...resolveRuleTransitions(rule));
    animations.push(...resolveRuleAnimations(rule, keyframes));
  }

  return { transitions, animations, keyframes };
}

/**
 * Extracts CSS transitions and animations per rule block (excluding `prefers-reduced-motion` media blocks).
 */
export function parseMotionDeclarations(css: string): ParsedMotionDeclarations {
  const { transitions, animations } = parseMotionDetailed(css);
  return {
    transitions: transitions.map(
      ({ selector, properties, durationMs, delayMs, easing }) => ({
        selector,
        properties,
        durationMs,
        delayMs,
        easing,
      })
    ),
    animations: animations.map(
      ({
        selector,
        name,
        properties,
        durationMs,
        delayMs,
        easing,
        iterationInfinite,
      }) => ({
        selector,
        name,
        properties,
        durationMs,
        delayMs,
        easing,
        iterationInfinite,
      })
    ),
  };
}

function isInteractiveSelector(selector: string): boolean {
  if (!selector) return false;
  if (/:(?:hover|focus-visible|focus|active)\b/i.test(selector)) {
    return true;
  }
  if (/(?<![\w-])(button|input|select|textarea)(?![\w-])/i.test(selector)) {
    return true;
  }
  if (/\[\s*role\s*=\s*(?:["']?button["']?)\s*\]/i.test(selector)) {
    return true;
  }
  if (/\[\s*href\b/i.test(selector)) {
    return true;
  }
  if (/(?:^|[\s,+>~])a(?=$|[\s.:#[,+>~])/i.test(selector)) {
    return true;
  }
  return false;
}

interface EnterExitMatch {
  role: "enter" | "exit";
  canonicalKey: string;
}

function classifyEnterExitSelector(selector: string): EnterExitMatch | null {
  const trimmed = selector.trim();
  if (!trimmed) return null;

  const stateRegex = /(data-state\s*=\s*["']?)(open|closed)(["']?)/gi;
  const stateMatches = [...trimmed.matchAll(stateRegex)];
  if (stateMatches.length === 1) {
    const m = stateMatches[0]!;
    const state = m[2]?.toLowerCase();
    if (state === "open" || state === "closed") {
      const canonicalKey = trimmed.replace(
        stateRegex,
        "$1<STATE_PAIR>$3"
      );
      return {
        role: state === "open" ? "enter" : "exit",
        canonicalKey,
      };
    }
  }

  const tokenRegex = /(?<![a-zA-Z])(entering|leaving|enter|exit)(?![a-zA-Z])/gi;
  const tokenMatches = [...trimmed.matchAll(tokenRegex)];
  if (tokenMatches.length === 1) {
    const m = tokenMatches[0]!;
    const tok = m[1]?.toLowerCase();
    if (tok === "enter" || tok === "exit") {
      return {
        role: tok,
        canonicalKey: trimmed.replace(tokenRegex, "<EE_PAIR>"),
      };
    }
    if (tok === "entering" || tok === "leaving") {
      return {
        role: tok === "entering" ? "enter" : "exit",
        canonicalKey: trimmed.replace(tokenRegex, "<EL_PAIR>"),
      };
    }
  }

  return null;
}

function selectorLabel(selector: string): string {
  return selector || "(inline style)";
}

/**
 * Validates parsed CSS transitions and animations against MOT-01 physics, latency, and choreography rules.
 */
export function motionPhysicsIssues(input: MotionPhysicsInput): Issue[] {
  const issues: Issue[] = [];
  const counts = new Map<string, number>();

  const pushIssue = (issue: Issue) => {
    const current = counts.get(issue.rule) ?? 0;
    if (current >= MAX_ISSUES_PER_RULE) return;
    counts.set(issue.rule, current + 1);
    issues.push(issue);
  };

  const { transitions, animations, keyframes } = parseMotionDetailed(input.css);

  const checkDuration = (
    kind: "Transition" | "Animation",
    selector: string,
    durationMs: number
  ) => {
    const label = selectorLabel(selector);
    if (durationMs > 1000) {
      pushIssue({
        rule: "mot-duration",
        severity: "error",
        path: input.path,
        message: `${kind} duration ${durationMs}ms on "${label}" exceeds 1000ms cap.`,
        fix: "keep motion durations at or below 1000ms",
      });
    } else if (isInteractiveSelector(selector)) {
      if (durationMs > 500) {
        pushIssue({
          rule: "mot-duration",
          severity: "error",
          path: input.path,
          message: `Interactive ${kind.toLowerCase()} duration ${durationMs}ms on "${label}" exceeds 500ms.`,
          fix: "keep interactive motion at or below 400ms",
        });
      } else if (durationMs > 400) {
        pushIssue({
          rule: "mot-duration",
          severity: "warning",
          path: input.path,
          message: `Interactive ${kind.toLowerCase()} duration ${durationMs}ms on "${label}" exceeds 400ms.`,
          fix: "keep interactive motion at or below 400ms",
        });
      }
    }
  };

  // 1. mot-effects-overshoot, mot-layout-property, mot-transition-all, mot-duration
  for (const t of transitions) {
    const label = selectorLabel(t.selector);

    if (t.explicitPropertyOrShorthand && t.properties.includes("all")) {
      pushIssue({
        rule: "mot-transition-all",
        severity: "warning",
        path: input.path,
        message: `Selector "${label}" uses "transition: all", which can animate unintended layout properties.`,
        fix: "list explicit compositor properties such as opacity or transform",
      });
    }

    for (const prop of t.properties) {
      if (LAYOUT_PROPERTIES.has(prop)) {
        pushIssue({
          rule: "mot-layout-property",
          severity: "error",
          path: input.path,
          message: `Transition on "${prop}" in "${label}" animates a layout property.`,
          fix: "animate compositor-only properties (transform, opacity) instead",
        });
      }
      if (t.easing.overshoots && EFFECT_PROPERTIES.has(prop)) {
        pushIssue({
          rule: "mot-effects-overshoot",
          severity: "error",
          path: input.path,
          message: `Effect property "${prop}" in "${label}" uses an overshooting easing.`,
          fix: "use a non-overshooting curve (cubic-bezier y1, y2 in [0, 1] or zeta >= 1)",
        });
      }
    }

    checkDuration("Transition", t.selector, t.durationMs);
  }

  const referencedKeyframes = new Set<string>();
  for (const a of animations) {
    if (a.name) referencedKeyframes.add(a.name);
    const label = selectorLabel(a.selector);

    for (const prop of a.properties) {
      if (LAYOUT_PROPERTIES.has(prop)) {
        pushIssue({
          rule: "mot-layout-property",
          severity: "error",
          path: input.path,
          message: `Animation "${a.name || label}" animates layout property "${prop}".`,
          fix: "animate compositor-only properties (transform, opacity) instead",
        });
      }
      if (a.easing.overshoots && EFFECT_PROPERTIES.has(prop)) {
        pushIssue({
          rule: "mot-effects-overshoot",
          severity: "error",
          path: input.path,
          message: `Effect property "${prop}" in animation "${a.name || label}" uses an overshooting easing.`,
          fix: "use a non-overshooting curve (cubic-bezier y1, y2 in [0, 1] or zeta >= 1)",
        });
      }
    }

    if (!a.iterationInfinite) {
      checkDuration("Animation", a.selector, a.durationMs);
    }
  }

  for (const [kfName, kfProps] of keyframes.entries()) {
    if (referencedKeyframes.has(kfName)) continue;
    for (const prop of kfProps) {
      if (LAYOUT_PROPERTIES.has(prop)) {
        pushIssue({
          rule: "mot-layout-property",
          severity: "error",
          path: input.path,
          message: `@keyframes "${kfName}" animates layout property "${prop}".`,
          fix: "animate compositor-only properties (transform, opacity) instead",
        });
      }
    }
  }

  // 2. mot-exit-ratio
  const [minExitRatio, maxExitRatio] =
    input.resolved?.motion.exitToEnterRatio ?? [0.5, 0.75];

  interface PairBucket {
    enter?: { selector: string; durationMs: number };
    exit?: { selector: string; durationMs: number };
  }
  const pairBuckets = new Map<string, PairBucket>();

  const recordPairCandidate = (selector: string, durationMs: number) => {
    if (durationMs <= 0) return;
    const match = classifyEnterExitSelector(selector);
    if (!match) return;
    const bucket = pairBuckets.get(match.canonicalKey) ?? {};
    const existing = bucket[match.role];
    if (!existing || durationMs > existing.durationMs) {
      bucket[match.role] = { selector, durationMs };
    }
    pairBuckets.set(match.canonicalKey, bucket);
  };

  for (const t of transitions) recordPairCandidate(t.selector, t.durationMs);
  for (const a of animations) recordPairCandidate(a.selector, a.durationMs);

  for (const bucket of pairBuckets.values()) {
    if (!bucket.enter || !bucket.exit) continue;
    const ratio = bucket.exit.durationMs / bucket.enter.durationMs;
    if (ratio < minExitRatio - 1e-9 || ratio > maxExitRatio + 1e-9) {
      pushIssue({
        rule: "mot-exit-ratio",
        severity: "warning",
        path: input.path,
        message: `Exit "${bucket.exit.selector}" (${bucket.exit.durationMs}ms) to enter "${bucket.enter.selector}" (${bucket.enter.durationMs}ms) ratio is ${ratio.toFixed(2)}, outside ${minExitRatio.toFixed(2)} to ${maxExitRatio.toFixed(2)}.`,
        fix: `set exit duration to ${Math.round(bucket.enter.durationMs * minExitRatio)}-${Math.round(bucket.enter.durationMs * maxExitRatio)}ms`,
      });
    }
  }

  // 3. mot-stagger
  const baseTransitionDurations = new Map<string, number>();
  for (const t of transitions) {
    if (t.selector && t.durationMs > 0) {
      const prev = baseTransitionDurations.get(t.selector) ?? 0;
      if (t.durationMs > prev) baseTransitionDurations.set(t.selector, t.durationMs);
    }
  }
  const baseAnimationDurations = new Map<string, number>();
  for (const a of animations) {
    if (a.selector && a.durationMs > 0) {
      const prev = baseAnimationDurations.get(a.selector) ?? 0;
      if (a.durationMs > prev) baseAnimationDurations.set(a.selector, a.durationMs);
    }
  }

  interface StaggerItem {
    index: number;
    selector: string;
    delayMs: number;
    durationMs: number;
  }

  const checkStaggerGroups = (
    items: readonly { selector: string; delayMs: number; durationMs: number; hasDelay: boolean }[],
    baseDurations: ReadonlyMap<string, number>
  ) => {
    const groups = new Map<string, StaggerItem[]>();
    const nthRegex = /:nth-child\(\s*(\d+)\s*\)/i;

    for (const item of items) {
      if (!item.hasDelay) continue;
      const match = item.selector.match(nthRegex);
      if (!match || !match[1]) continue;
      const index = parseInt(match[1], 10);
      if (!Number.isFinite(index) || index < 1) continue;

      const baseSelector = item.selector.replace(nthRegex, "").trim();
      const groupKey = item.selector.replace(nthRegex, ":nth-child(*)");
      const effectiveDuration =
        item.durationMs > 0
          ? item.durationMs
          : baseDurations.get(baseSelector) ?? 0;

      const list = groups.get(groupKey) ?? [];
      list.push({
        index,
        selector: item.selector,
        delayMs: item.delayMs,
        durationMs: effectiveDuration,
      });
      groups.set(groupKey, list);
    }

    for (const list of groups.values()) {
      list.sort((a, b) => a.index - b.index);
      if (list.length === 0) continue;

      if (list.length >= 2) {
        for (let i = 1; i < list.length; i++) {
          const prev = list[i - 1]!;
          const curr = list[i]!;
          const deltaN = curr.index - prev.index;
          if (deltaN <= 0) continue;
          const stepDelay = (curr.delayMs - prev.delayMs) / deltaN;
          if (stepDelay < 20 || stepDelay > 50) {
            pushIssue({
              rule: "mot-stagger",
              severity: "warning",
              path: input.path,
              message: `Stagger step delay ${stepDelay}ms on "${curr.selector}" is outside 20 to 50ms.`,
              fix: "use a per-item stagger delay between 20ms and 50ms",
            });
            break;
          }
        }
      } else {
        const only = list[0]!;
        if (!(only.index === 1 && only.delayMs === 0)) {
          const stepDelay =
            only.index > 1 ? only.delayMs / (only.index - 1) : only.delayMs;
          if (stepDelay < 20 || stepDelay > 50) {
            pushIssue({
              rule: "mot-stagger",
              severity: "warning",
              path: input.path,
              message: `Stagger step delay ${stepDelay}ms on "${only.selector}" is outside 20 to 50ms.`,
              fix: "use a per-item stagger delay between 20ms and 50ms",
            });
          }
        }
      }

      const last = list[list.length - 1]!;
      const cumulative = last.delayMs + last.durationMs;
      if (cumulative > 500) {
        pushIssue({
          rule: "mot-stagger",
          severity: "warning",
          path: input.path,
          message: `Cumulative stagger duration ${cumulative}ms (delay ${last.delayMs}ms + duration ${last.durationMs}ms) on "${last.selector}" exceeds 500ms.`,
          fix: "reduce stagger delay or item count so last delay + duration <= 500ms",
        });
      }
    }
  };

  checkStaggerGroups(transitions, baseTransitionDurations);
  checkStaggerGroups(animations, baseAnimationDurations);

  // 4. mot-expressive-leak
  const isSpatialOvershoot = (
    props: readonly string[],
    easing: ParsedEasing
  ): boolean =>
    easing.overshoots && props.some((p) => SPATIAL_PROPERTIES.has(p));

  const posture = input.resolved?.meta.posture;
  const forbidsSpatialOvershoot =
    input.profile === "dashboard" ||
    posture === "utilitarian_dense" ||
    posture === "classical_swiss";

  if (forbidsSpatialOvershoot) {
    for (const t of transitions) {
      if (isSpatialOvershoot(t.properties, t.easing)) {
        pushIssue({
          rule: "mot-expressive-leak",
          severity: "warning",
          path: input.path,
          message: `Overshooting spatial easing on "${selectorLabel(t.selector)}" leaks expressive motion into ${input.profile === "dashboard" ? "dashboard profile" : `posture ${posture}`}.`,
          fix: "use a non-overshooting curve (such as Carbon productive bezier or zeta >= 1)",
        });
      }
    }
    for (const a of animations) {
      if (isSpatialOvershoot(a.properties, a.easing)) {
        pushIssue({
          rule: "mot-expressive-leak",
          severity: "warning",
          path: input.path,
          message: `Overshooting spatial animation "${a.name || selectorLabel(a.selector)}" leaks expressive motion into ${input.profile === "dashboard" ? "dashboard profile" : `posture ${posture}`}.`,
          fix: "use a non-overshooting curve (such as Carbon productive bezier or zeta >= 1)",
        });
      }
    }
  } else if (input.resolved?.motion.expressiveMomentsMax !== undefined) {
    const maxMoments = input.resolved.motion.expressiveMomentsMax;
    const overshootingAnimations = animations.filter((a) =>
      isSpatialOvershoot(a.properties, a.easing)
    );
    if (overshootingAnimations.length > maxMoments) {
      pushIssue({
        rule: "mot-expressive-leak",
        severity: "warning",
        path: input.path,
        message: `Found ${overshootingAnimations.length} overshooting spatial animations, exceeding expressiveMomentsMax (${maxMoments}).`,
        fix: `limit overshooting spatial animations to at most ${maxMoments}`,
      });
    }
  }

  return issues;
}
