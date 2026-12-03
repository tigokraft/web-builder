import type { FlattenedToken, Token, TokensFile } from "./schema.js";
import { flattenTokens } from "./schema.js";
import { parsePx } from "./tokens.js";
import { parseCssColor } from "./color/oklch.js";
import type { ParsedColor } from "./color/oklch.js";
import { extractPrimaryFamily } from "./guardrails.js";

export const TRAIT_SETS = [
  "typography",
  "color",
  "spacing_grid",
  "surface_shape",
  "motion",
] as const;

export type TraitSet = (typeof TRAIT_SETS)[number];

export type TraitVector = Record<TraitSet, number[]>;

export type TraitDistances = Record<TraitSet, number> & {
  overall: number;
};

export interface DiversityEntry {
  id: string;
  tokens: TokensFile;
}

export interface DiversityPair {
  ids: [string, string];
  overall: number;
  kernel: number;
  closestTraits: [TraitSet, TraitSet];
}

export interface DiversityGateResult {
  ok: boolean;
  score: number;
  threshold: number;
  vectors: Record<string, TraitVector>;
  pairs: DiversityPair[];
}

const DEFAULT_SIGMA = 0.15;
const DEFAULT_MIN_RATIO = 0.7;
const MISSING_FEATURE = 0.5;
const EIGEN_TOLERANCE = 1e-12;
const JACOBI_SWEEP_LIMIT = 100;
const JACOBI_ZERO_TOLERANCE = 1e-14;
const ACHROMATIC_CHROMA = 0.0001;

const FONT_WEIGHT_KEYWORDS: Record<string, number> = {
  thin: 100,
  hairline: 100,
  extralight: 200,
  "extra-light": 200,
  ultralight: 200,
  "ultra-light": 200,
  light: 300,
  normal: 400,
  regular: 400,
  book: 400,
  medium: 500,
  semibold: 600,
  "semi-bold": 600,
  demibold: 600,
  "demi-bold": 600,
  bold: 700,
  extrabold: 800,
  "extra-bold": 800,
  ultrabold: 800,
  "ultra-bold": 800,
  black: 900,
  heavy: 900,
};

/**
 * Derives the trait set membership of a DTCG token path from its top-level prefix.
 */
export function traitSetOf(path: string): TraitSet | null {
  const dot = path.indexOf(".");
  const head = dot === -1 ? path : path.slice(0, dot);
  switch (head) {
    case "color":
      return "color";
    case "font":
    case "typography":
    case "text":
    case "letterSpacing":
      return "typography";
    case "space":
    case "spacing":
    case "size":
    case "grid":
    case "layout":
    case "breakpoint":
      return "spacing_grid";
    case "radius":
    case "shadow":
    case "elevation":
    case "border":
    case "opacity":
    case "blur":
      return "surface_shape";
    case "motion":
    case "duration":
    case "easing":
      return "motion";
    default:
      return null;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isTokenNode(value: unknown): value is Token {
  return isPlainObject(value) && "$value" in value;
}

function deepClone<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => deepClone(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const copy: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      copy[key] = deepClone(val);
    }
    return copy as T;
  }
  return value;
}

function filterNodeByPredicate(
  node: unknown,
  pathParts: string[],
  predicate: (path: string) => boolean
): unknown {
  if (isTokenNode(node)) {
    return predicate(pathParts.join(".")) ? deepClone(node) : undefined;
  }
  if (!isPlainObject(node)) {
    return undefined;
  }

  const out: Record<string, unknown> = {};
  const meta: Array<[string, unknown]> = [];
  let hasTokens = false;

  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith("$")) {
      meta.push([key, child]);
      continue;
    }
    const filtered = filterNodeByPredicate(child, [...pathParts, key], predicate);
    if (filtered !== undefined) {
      out[key] = filtered;
      hasTokens = true;
    }
  }

  if (!hasTokens) {
    return undefined;
  }

  for (const [key, val] of meta) {
    out[key] = deepClone(val);
  }
  return out;
}

function filterTokensByBucket(
  tokens: TokensFile,
  bucket: TraitSet | "other"
): TokensFile {
  const out: TokensFile = {};
  for (const [key, child] of Object.entries(tokens)) {
    if (key.startsWith("$")) continue;
    const filtered = filterNodeByPredicate(
      child,
      [key],
      (path) => (traitSetOf(path) ?? "other") === bucket
    );
    if (filtered !== undefined) {
      out[key] = filtered;
    }
  }
  return out;
}

function removeTraitsFromNode(
  node: unknown,
  pathParts: string[],
  targets: ReadonlySet<TraitSet>
): unknown {
  if (isTokenNode(node)) {
    const trait = traitSetOf(pathParts.join("."));
    return trait !== null && targets.has(trait) ? undefined : deepClone(node);
  }
  if (!isPlainObject(node)) {
    return deepClone(node);
  }

  const out: Record<string, unknown> = {};
  let hasContent = false;
  const meta: Array<[string, unknown]> = [];

  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith("$") && pathParts.length > 0) {
      meta.push([key, child]);
      continue;
    }
    if (key.startsWith("$") && pathParts.length === 0) {
      out[key] = deepClone(child);
      continue;
    }
    const pruned = removeTraitsFromNode(child, [...pathParts, key], targets);
    if (pruned !== undefined) {
      out[key] = pruned;
      hasContent = true;
    }
  }

  if (pathParts.length > 0 && !hasContent) {
    return undefined;
  }

  for (const [key, val] of meta) {
    out[key] = deepClone(val);
  }
  return out;
}

function deepMergeTrees(
  target: Record<string, unknown>,
  source: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = deepClone(target);
  for (const [key, srcVal] of Object.entries(source)) {
    const existing = out[key];
    if (
      isPlainObject(existing) &&
      !isTokenNode(existing) &&
      isPlainObject(srcVal) &&
      !isTokenNode(srcVal)
    ) {
      out[key] = deepMergeTrees(existing, srcVal);
    } else {
      out[key] = deepClone(srcVal);
    }
  }
  return out;
}

/**
 * Splits a TokensFile into deep-copied subtrees per trait set, plus `other` for unmatched paths.
 */
export function splitTokensByTrait(
  tokens: TokensFile
): Record<TraitSet | "other", TokensFile> {
  return {
    typography: filterTokensByBucket(tokens, "typography"),
    color: filterTokensByBucket(tokens, "color"),
    spacing_grid: filterTokensByBucket(tokens, "spacing_grid"),
    surface_shape: filterTokensByBucket(tokens, "surface_shape"),
    motion: filterTokensByBucket(tokens, "motion"),
    other: filterTokensByBucket(tokens, "other"),
  };
}

/**
 * Replaces tokens of each listed trait set in `base` with the corresponding trait subtree from `sources`.
 */
export function pickTraitSets(
  base: TokensFile,
  sources: Partial<Record<TraitSet, TokensFile>>
): TokensFile {
  const replacedTraits = new Set<TraitSet>();
  for (const trait of TRAIT_SETS) {
    if (sources[trait] !== undefined) {
      replacedTraits.add(trait);
    }
  }

  const pruned = removeTraitsFromNode(base, [], replacedTraits);
  let merged: Record<string, unknown> = isPlainObject(pruned) ? pruned : {};

  for (const trait of TRAIT_SETS) {
    const src = sources[trait];
    if (src === undefined) continue;
    const subtree = filterTokensByBucket(src, trait);
    merged = deepMergeTrees(merged, subtree);
  }

  return merged as TokensFile;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return MISSING_FEATURE;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function linearMap01(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) return MISSING_FEATURE;
  return clamp01((value - min) / (max - min));
}

function logMap01(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0 || min <= 0 || max <= min) {
    return MISSING_FEATURE;
  }
  return clamp01(
    (Math.log(value) - Math.log(min)) / (Math.log(max) - Math.log(min))
  );
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const midVal = sorted[mid];
  if (midVal === undefined) return null;
  if (sorted.length % 2 === 1) {
    return midVal;
  }
  const prevVal = sorted[mid - 1];
  return prevVal === undefined ? midVal : (prevVal + midVal) / 2;
}

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}.`);
}

function parseVisibleColor(
  value: string | number | undefined
): ParsedColor | null {
  if (typeof value !== "string") return null;
  const parsed = parseCssColor(value);
  if (!parsed || parsed.alpha <= 0) return null;
  return parsed;
}

function isExcludedAccentSegment(segment: string): boolean {
  const lower = segment.toLowerCase();
  if (
    lower.includes("hover") ||
    lower.includes("pressed") ||
    lower.includes("subtle") ||
    lower.includes("muted") ||
    lower.includes("disabled") ||
    lower.includes("focus") ||
    lower.includes("active") ||
    lower.includes("selected")
  ) {
    return true;
  }
  if (
    lower === "fg" ||
    lower === "foreground" ||
    lower === "contrast" ||
    lower === "text"
  ) {
    return true;
  }
  return /^on[-_]/i.test(segment) || /^on[A-Z]/.test(segment);
}

function pickMiddleAccentColor(
  flattened: readonly FlattenedToken[]
): ParsedColor | null {
  const prefixes = ["color.accent", "color.primary", "color.brand"] as const;
  for (const prefix of prefixes) {
    const allMatches: Array<{ token: FlattenedToken; parsed: ParsedColor }> = [];
    for (const token of flattened) {
      if (!matchesPrefix(token.path, prefix)) continue;
      const parsed = parseVisibleColor(token.resolvedValue);
      if (parsed) {
        allMatches.push({ token, parsed });
      }
    }
    if (allMatches.length === 0) continue;

    const nonExcluded = allMatches.filter(({ token }) => {
      const lastSeg = token.path.split(".").pop() ?? "";
      return token.path === prefix || !isExcludedAccentSegment(lastSeg);
    });
    const pool = nonExcluded.length > 0 ? nonExcluded : allMatches;

    const numericSteps = pool
      .map((item) => {
        const lastSeg = item.token.path.split(".").pop() ?? "";
        return /^\d+$/.test(lastSeg)
          ? { step: Number(lastSeg), parsed: item.parsed }
          : null;
      })
      .filter((x): x is { step: number; parsed: ParsedColor } => x !== null)
      .sort((a, b) => a.step - b.step);

    if (numericSteps.length > 0) {
      const mid = numericSteps[Math.floor(numericSteps.length / 2)];
      if (mid) return mid.parsed;
    }

    for (const preferred of ["default", "base", "main", "primary"]) {
      const found = pool.find(
        ({ token }) => token.path.split(".").pop()?.toLowerCase() === preferred
      );
      if (found) return found.parsed;
    }

    const mid = pool[Math.floor(pool.length / 2)];
    if (mid) return mid.parsed;
  }
  return null;
}

function pickCanvasColor(flattened: readonly FlattenedToken[]): ParsedColor | null {
  for (const prefix of ["color.bg", "color.surface"] as const) {
    for (const token of flattened) {
      if (!matchesPrefix(token.path, prefix)) continue;
      const parsed = parseVisibleColor(token.resolvedValue);
      if (parsed) return parsed;
    }
  }
  return null;
}

function colorFeatures(flattened: readonly FlattenedToken[]): number[] {
  const accent = pickMiddleAccentColor(flattened);
  let accentSin = MISSING_FEATURE;
  let accentCos = MISSING_FEATURE;
  let accentChroma = MISSING_FEATURE;

  if (accent) {
    if (accent.oklch.C >= ACHROMATIC_CHROMA) {
      const rad = (accent.oklch.h * Math.PI) / 180;
      accentSin = clamp01((1 + Math.sin(rad)) / 2);
      accentCos = clamp01((1 + Math.cos(rad)) / 2);
    }
    accentChroma = clamp01(accent.oklch.C / 0.37);
  }

  const canvas = pickCanvasColor(flattened);
  const canvasLightness = canvas ? clamp01(canvas.oklch.L) : MISSING_FEATURE;
  const neutralChroma = canvas
    ? clamp01(canvas.oklch.C / 0.05)
    : MISSING_FEATURE;

  return [
    accentSin,
    accentCos,
    accentChroma,
    canvasLightness,
    neutralChroma,
  ];
}

function parseFontWeight(value: string | number | undefined): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  const keyword = FONT_WEIGHT_KEYWORDS[trimmed];
  if (keyword !== undefined) return keyword;
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function parseLineHeight(
  value: string | number | undefined,
  bodySizePx: number | null
): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1).trim());
    return Number.isFinite(pct) && pct > 0 ? pct / 100 : null;
  }
  if (trimmed.endsWith("px") || trimmed.endsWith("rem")) {
    const px = parsePx(trimmed);
    if (px !== null && px > 0 && bodySizePx !== null && bodySizePx > 0) {
      return px / bodySizePx;
    }
    return null;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function hashString01(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0xffffffff;
}

function findFirstByPaths(
  tokenMap: ReadonlyMap<string, FlattenedToken>,
  paths: readonly string[]
): FlattenedToken | undefined {
  for (const path of paths) {
    const hit = tokenMap.get(path);
    if (hit !== undefined) return hit;
  }
  return undefined;
}

function familySignature(token: FlattenedToken | undefined): number {
  if (!token || token.resolvedValue === undefined) return MISSING_FEATURE;
  const raw = String(token.resolvedValue).trim();
  if (!raw) return MISSING_FEATURE;
  const primary = extractPrimaryFamily(raw).toLowerCase();
  if (!primary) return MISSING_FEATURE;
  return clamp01(hashString01(primary));
}

function typographyFeatures(
  flattened: readonly FlattenedToken[],
  tokenMap: ReadonlyMap<string, FlattenedToken>
): number[] {
  const bodySizeToken = findFirstByPaths(tokenMap, [
    "font.size.body",
    "font.size.base",
    "font.size.default",
    "font.size.md",
    "font.size",
  ]);
  const bodySizePx = bodySizeToken ? parsePx(bodySizeToken.resolvedValue) : null;
  const validBodyPx =
    bodySizePx !== null && bodySizePx > 0 ? bodySizePx : null;

  const fontSizes: number[] = [];
  for (const token of flattened) {
    if (!matchesPrefix(token.path, "font.size")) continue;
    const px = parsePx(token.resolvedValue);
    if (px !== null && px > 0) {
      fontSizes.push(px);
    }
  }

  const bodySizeFeature =
    validBodyPx !== null
      ? linearMap01(validBodyPx, 12, 22)
      : MISSING_FEATURE;

  const maxFontSize =
    fontSizes.length > 0 ? Math.max(...fontSizes) : null;
  const scaleRatioFeature =
    validBodyPx !== null && maxFontSize !== null
      ? logMap01(maxFontSize / validBodyPx, 1.5, 6)
      : MISSING_FEATURE;

  const weights: number[] = [];
  for (const token of flattened) {
    if (!matchesPrefix(token.path, "font.weight")) continue;
    const w = parseFontWeight(token.resolvedValue);
    if (w !== null) {
      weights.push(w);
    }
  }
  const headingWeightFeature =
    weights.length > 0
      ? linearMap01(Math.max(...weights), 100, 900)
      : MISSING_FEATURE;

  const lineHeightToken = findFirstByPaths(tokenMap, [
    "font.lineHeight.body",
    "font.lineHeight.base",
    "font.lineHeight.default",
    "font.lineHeight.normal",
    "font.lineHeight",
  ]);
  const bodyLineHeight = lineHeightToken
    ? parseLineHeight(lineHeightToken.resolvedValue, validBodyPx)
    : null;
  const lineHeightFeature =
    bodyLineHeight !== null
      ? linearMap01(bodyLineHeight, 1.2, 1.8)
      : MISSING_FEATURE;

  const headingFamilyToken = findFirstByPaths(tokenMap, [
    "font.family.heading",
    "font.family.display",
    "font.family.title",
    "font.family.hero",
  ]);
  const bodyFamilyToken = findFirstByPaths(tokenMap, [
    "font.family.body",
    "font.family.text",
    "font.family.base",
    "font.family.default",
    "font.family.sans",
    "font.family.ui",
    "font.family.primary",
    "font.family",
  ]);

  return [
    bodySizeFeature,
    scaleRatioFeature,
    headingWeightFeature,
    lineHeightFeature,
    familySignature(headingFamilyToken),
    familySignature(bodyFamilyToken),
  ];
}

function spacingGridFeatures(flattened: readonly FlattenedToken[]): number[] {
  const spaceValues: number[] = [];
  for (const token of flattened) {
    if (!matchesPrefix(token.path, "space")) continue;
    const px = parsePx(token.resolvedValue);
    if (px !== null && px > 0) {
      spaceValues.push(px);
    }
  }

  if (spaceValues.length === 0) {
    for (const token of flattened) {
      if (!matchesPrefix(token.path, "spacing")) continue;
      const px = parsePx(token.resolvedValue);
      if (px !== null && px > 0) {
        spaceValues.push(px);
      }
    }
  }

  if (spaceValues.length === 0) {
    return [MISSING_FEATURE, MISSING_FEATURE];
  }

  const minSpace = Math.min(...spaceValues);
  const maxSpace = Math.max(...spaceValues);

  return [
    linearMap01(minSpace, 2, 12),
    logMap01(maxSpace / minSpace, 1, 32),
  ];
}

function parseRadiusPx(value: string | number | undefined): number | null {
  if (value === undefined) return null;
  const str = String(value).trim().toLowerCase();
  if (str === "full" || str === "pill") return 32;
  const px = parsePx(value);
  if (px === null || px < 0) return null;
  return px >= 999 ? 32 : px;
}

function parseBorderWidthPx(value: string | number | undefined): number | null {
  if (value === undefined) return null;
  const direct = parsePx(value);
  if (direct !== null && direct >= 0) return direct;
  if (typeof value !== "string") return null;
  const str = value.trim().toLowerCase();
  if (str === "none") return 0;
  const match = str.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(px|rem)\b/);
  if (!match) return null;
  const numStr = match[1];
  const unit = match[2];
  if (numStr === undefined || unit === undefined) return null;
  const num = Number(numStr);
  if (!Number.isFinite(num) || num < 0) return null;
  return unit === "rem" ? num * 16 : num;
}

function isNoneElevation(value: string | number | undefined): boolean {
  if (value === undefined) return true;
  if (typeof value === "number") return value === 0;
  const str = value.trim().toLowerCase();
  return str === "" || str === "none" || str === "0" || str === "0px";
}

function surfaceShapeFeatures(flattened: readonly FlattenedToken[]): number[] {
  const radii: number[] = [];
  const shadowTokens: FlattenedToken[] = [];
  const borderWidths: number[] = [];

  for (const token of flattened) {
    if (matchesPrefix(token.path, "radius")) {
      const px = parseRadiusPx(token.resolvedValue);
      if (px !== null) radii.push(px);
    } else if (
      matchesPrefix(token.path, "shadow") ||
      matchesPrefix(token.path, "elevation")
    ) {
      shadowTokens.push(token);
    } else if (matchesPrefix(token.path, "border")) {
      const width = parseBorderWidthPx(token.resolvedValue);
      if (width !== null) borderWidths.push(width);
    }
  }

  const medianRadius = median(radii);
  const radiusFeature =
    medianRadius !== null
      ? clamp01(Math.log1p(Math.min(medianRadius, 32)) / Math.log1p(32))
      : MISSING_FEATURE;

  const shadowFeature =
    shadowTokens.length > 0
      ? shadowTokens.filter((t) => !isNoneElevation(t.resolvedValue)).length /
        shadowTokens.length
      : MISSING_FEATURE;

  const medianBorder = median(borderWidths);
  const borderFeature =
    medianBorder !== null
      ? linearMap01(medianBorder, 0, 4)
      : MISSING_FEATURE;

  return [radiusFeature, shadowFeature, borderFeature];
}

function parseDurationMs(
  value: string | number | undefined,
  allowBareNumber: boolean
): number | null {
  if (typeof value === "number") {
    return allowBareNumber && Number.isFinite(value) && value >= 0
      ? value
      : null;
  }
  if (typeof value !== "string") return null;
  const str = value.trim().toLowerCase();
  if (!str) return null;
  const match = str.match(/^(\d+(?:\.\d+)?|\.\d+)\s*(ms|s)$/);
  if (match) {
    const numStr = match[1];
    const unit = match[2];
    if (numStr === undefined || unit === undefined) return null;
    const num = Number(numStr);
    if (!Number.isFinite(num) || num < 0) return null;
    return unit === "s" ? num * 1000 : num;
  }
  if (allowBareNumber && /^\d+(\.\d+)?$/.test(str)) {
    const num = Number(str);
    return Number.isFinite(num) && num >= 0 ? num : null;
  }
  return null;
}

function isOvershootingEasing(value: string | number | undefined): boolean {
  if (typeof value !== "string") return false;
  const str = value.trim().toLowerCase();
  if (!str) return false;
  if (/^linear\s*\([^)]+\)$/.test(str)) {
    return true;
  }
  const bezierMatch = str.match(
    /^cubic-bezier\s*\(\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^,]+)\s*,\s*([^)]+)\s*\)$/
  );
  if (!bezierMatch) return false;
  const y1Str = bezierMatch[2]?.trim();
  const y2Str = bezierMatch[4]?.trim();
  if (y1Str === undefined || y2Str === undefined) return false;
  const y1 = Number(y1Str);
  const y2 = Number(y2Str);
  if (!Number.isFinite(y1) || !Number.isFinite(y2)) return false;
  return y1 < 0 || y1 > 1 || y2 < 0 || y2 > 1;
}

function isEasingString(value: string | number | undefined): boolean {
  if (typeof value !== "string") return false;
  const str = value.trim().toLowerCase();
  return (
    /^(ease|ease-in|ease-out|ease-in-out|linear|step-start|step-end)$/.test(
      str
    ) ||
    /^cubic-bezier\s*\(/.test(str) ||
    /^linear\s*\(/.test(str) ||
    /^steps\s*\(/.test(str)
  );
}

function motionFeatures(flattened: readonly FlattenedToken[]): number[] {
  const durations: number[] = [];
  const explicitEasings: FlattenedToken[] = [];
  const fallbackEasings: FlattenedToken[] = [];

  for (const token of flattened) {
    const isExplicitDuration =
      matchesPrefix(token.path, "motion.duration") ||
      matchesPrefix(token.path, "duration");
    const isExplicitEasing =
      matchesPrefix(token.path, "motion.easing") ||
      matchesPrefix(token.path, "easing");

    if (isExplicitDuration) {
      const ms = parseDurationMs(token.resolvedValue, true);
      if (ms !== null) durations.push(ms);
    } else if (isExplicitEasing) {
      explicitEasings.push(token);
    } else if (matchesPrefix(token.path, "motion")) {
      const ms = parseDurationMs(token.resolvedValue, false);
      if (ms !== null) {
        durations.push(ms);
      } else if (isEasingString(token.resolvedValue)) {
        fallbackEasings.push(token);
      }
    }
  }

  const medianDuration = median(durations);
  const durationFeature =
    medianDuration !== null
      ? linearMap01(medianDuration, 0, 800)
      : MISSING_FEATURE;

  const easings = explicitEasings.length > 0 ? explicitEasings : fallbackEasings;
  const easingFeature =
    easings.length > 0
      ? easings.filter((t) => isOvershootingEasing(t.resolvedValue)).length /
        easings.length
      : MISSING_FEATURE;

  return [durationFeature, easingFeature];
}

/**
 * Computes normalized 0..1 trait feature vectors from a DTCG TokensFile (or flattened tokens).
 */
export function traitVector(
  tokens: TokensFile | readonly FlattenedToken[]
): TraitVector {
  const flattened = Array.isArray(tokens)
    ? (tokens as readonly FlattenedToken[])
    : flattenTokens(tokens as TokensFile);

  const tokenMap = new Map<string, FlattenedToken>();
  for (const token of flattened) {
    tokenMap.set(token.path, token);
  }

  return {
    color: colorFeatures(flattened),
    typography: typographyFeatures(flattened, tokenMap),
    spacing_grid: spacingGridFeatures(flattened),
    surface_shape: surfaceShapeFeatures(flattened),
    motion: motionFeatures(flattened),
  };
}

/**
 * Computes normalized Euclidean distances per trait set (0..1) and RMS overall distance.
 */
export function traitDistance(a: TraitVector, b: TraitVector): TraitDistances {
  const distances = {} as TraitDistances;
  let sumSqTrait = 0;

  for (const trait of TRAIT_SETS) {
    const va = a[trait];
    const vb = b[trait];
    const len = Math.min(va.length, vb.length);
    if (len === 0) {
      distances[trait] = 0;
      continue;
    }
    let sumSq = 0;
    for (let i = 0; i < len; i++) {
      const ai = va[i] ?? MISSING_FEATURE;
      const bi = vb[i] ?? MISSING_FEATURE;
      const diff = ai - bi;
      sumSq += diff * diff;
    }
    const d = Math.sqrt(sumSq / len);
    distances[trait] = d;
    sumSqTrait += d * d;
  }

  distances.overall = Math.sqrt(sumSqTrait / TRAIT_SETS.length);
  return distances;
}

/**
 * Computes eigenvalues of a real symmetric matrix using the cyclic Jacobi method, sorted descending.
 */
export function symmetricEigenvalues(
  matrix: readonly (readonly number[])[]
): number[] {
  const n = matrix.length;
  if (n === 0) return [];
  if (n === 1) {
    const v = matrix[0]?.[0] ?? 0;
    return [v];
  }

  const m: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      const aij = matrix[i]?.[j] ?? 0;
      const aji = matrix[j]?.[i] ?? 0;
      return 0.5 * (aij + aji);
    })
  );

  for (let sweep = 0; sweep < JACOBI_SWEEP_LIMIT; sweep++) {
    let maxOff = 0;
    for (let p = 0; p < n - 1; p++) {
      const rowP = m[p];
      if (!rowP) continue;
      for (let q = p + 1; q < n; q++) {
        const val = Math.abs(rowP[q] ?? 0);
        if (val > maxOff) maxOff = val;
      }
    }
    if (maxOff <= JACOBI_ZERO_TOLERANCE) break;

    for (let p = 0; p < n - 1; p++) {
      const rowP = m[p];
      if (!rowP) continue;
      for (let q = p + 1; q < n; q++) {
        const rowQ = m[q];
        if (!rowQ) continue;
        const apq = rowP[q] ?? 0;
        if (Math.abs(apq) <= JACOBI_ZERO_TOLERANCE) continue;

        const app = rowP[p] ?? 0;
        const aqq = rowQ[q] ?? 0;
        const tau = (aqq - app) / (2 * apq);
        const absTau = Math.abs(tau);
        const denom = absTau + Math.sqrt(1 + tau * tau);
        const t = tau >= 0 ? 1 / denom : -1 / denom;
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        rowP[p] = app - t * apq;
        rowQ[q] = aqq + t * apq;
        rowP[q] = 0;
        rowQ[p] = 0;

        for (let r = 0; r < n; r++) {
          if (r === p || r === q) continue;
          const rowR = m[r];
          if (!rowR) continue;
          const arp = rowR[p] ?? 0;
          const arq = rowR[q] ?? 0;
          const nextRp = c * arp - s * arq;
          const nextRq = s * arp + c * arq;
          rowR[p] = nextRp;
          rowP[r] = nextRp;
          rowR[q] = nextRq;
          rowQ[r] = nextRq;
        }
      }
    }
  }

  const eigenvalues: number[] = [];
  for (let i = 0; i < n; i++) {
    eigenvalues.push(m[i]?.[i] ?? 0);
  }
  return eigenvalues.sort((a, b) => b - a);
}

function kernelSimilarity(overallDistance: number, sigma: number): number {
  return Math.exp(-(overallDistance * overallDistance) / (2 * sigma * sigma));
}

/**
 * Computes the Vendi diversity score exp(-sum(lambda * log(lambda))) of trait vectors under a Gaussian RBF kernel.
 */
export function vendiScore(
  vectors: readonly TraitVector[],
  sigma = DEFAULT_SIGMA
): number {
  const n = vectors.length;
  if (n === 0) return 0;
  if (n === 1) return 1;

  const kernelMatrix: number[][] = Array.from({ length: n }, () =>
    new Array<number>(n).fill(0)
  );

  for (let i = 0; i < n; i++) {
    const rowI = kernelMatrix[i];
    const vi = vectors[i];
    if (!rowI || !vi) continue;
    rowI[i] = 1 / n;

    for (let j = i + 1; j < n; j++) {
      const rowJ = kernelMatrix[j];
      const vj = vectors[j];
      if (!rowJ || !vj) continue;
      const dist = traitDistance(vi, vj).overall;
      const entry = kernelSimilarity(dist, sigma) / n;
      rowI[j] = entry;
      rowJ[i] = entry;
    }
  }

  const eigenvalues = symmetricEigenvalues(kernelMatrix);
  let entropy = 0;
  for (const lambda of eigenvalues) {
    if (lambda > EIGEN_TOLERANCE) {
      entropy -= lambda * Math.log(lambda);
    }
  }
  return Math.exp(entropy);
}

/**
 * Evaluates whether candidate token directions satisfy the Vendi diversity fork gate.
 */
export function diversityGate(
  entries: readonly DiversityEntry[],
  minRatio = DEFAULT_MIN_RATIO,
  sigma = DEFAULT_SIGMA
): DiversityGateResult {
  const vectors: Record<string, TraitVector> = {};
  const vectorList: TraitVector[] = [];

  for (const entry of entries) {
    const vec = traitVector(entry.tokens);
    vectors[entry.id] = vec;
    vectorList.push(vec);
  }

  const score = vendiScore(vectorList, sigma);
  const threshold = minRatio * entries.length;
  const pairs: DiversityPair[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entryA = entries[i];
    const vecA = vectorList[i];
    if (!entryA || !vecA) continue;

    for (let j = i + 1; j < entries.length; j++) {
      const entryB = entries[j];
      const vecB = vectorList[j];
      if (!entryB || !vecB) continue;

      const dist = traitDistance(vecA, vecB);
      const sortedTraits = [...TRAIT_SETS].sort((a, b) => dist[a] - dist[b]);
      const closestA = sortedTraits[0] ?? "typography";
      const closestB = sortedTraits[1] ?? "color";

      pairs.push({
        ids: [entryA.id, entryB.id],
        overall: dist.overall,
        kernel: kernelSimilarity(dist.overall, sigma),
        closestTraits: [closestA, closestB],
      });
    }
  }

  pairs.sort((a, b) => b.kernel - a.kernel);

  return {
    ok: score >= threshold,
    score,
    threshold,
    vectors,
    pairs,
  };
}
