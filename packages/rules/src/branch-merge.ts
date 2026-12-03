import type { FlattenedToken, Token, TokensFile } from "./schema.js";
import { flattenTokens, getDarkModeValue, resolveDarkMode } from "./schema.js";
import { parsePx } from "./tokens.js";
import { TRAIT_SETS, pickTraitSets, type TraitSet } from "./traits.js";
import {
  apcaContrast,
  requiredLc,
  type ApcaTier,
  type RGB255,
} from "./color/apca.js";
import {
  gamutMapOklch,
  oklchToRgb,
  parseCssColor,
  toSrgbHex,
  type Oklch,
  type ParsedColor,
} from "./color/oklch.js";
import { colorTokenIssues } from "./color/token-checks.js";

export type RecouplingStep =
  | "baseline-snap"
  | "concentric-radius"
  | "apca-recheck";

export interface RecouplingAdjustment {
  step: RecouplingStep;
  path: string;
  from: string;
  to: string;
  reason: string;
}

export interface RecouplingUnresolved {
  step: RecouplingStep;
  path: string;
  reason: string;
}

export interface RecouplingReport {
  adjustments: RecouplingAdjustment[];
  unresolved: RecouplingUnresolved[];
  sources: Record<TraitSet, string>;
}

export interface MergeBranchTraitsInput {
  base: TokensFile;
  branches: Record<string, TokensFile>;
  picks: Partial<Record<TraitSet, string>>;
}

export interface RecoupleTokensOptions {
  sources?: Partial<Record<TraitSet, string>>;
}

export interface RecoupleResult {
  tokens: TokensFile;
  report: RecouplingReport;
}

const DEFAULT_BASELINE_GRID_PX = 4;
const MAX_SPACE_GRID_PX = 8;
const GRID_TOLERANCE_PX = 0.01;
const BODY_LINE_HEIGHT_MIN = 1.4;
const BODY_LINE_HEIGHT_MAX = 1.6;
const OTHER_LINE_HEIGHT_MIN = 1.0;
const OTHER_LINE_HEIGHT_MAX = 1.8;
const CONCENTRIC_TOLERANCE_PX = 1;
const PILL_RADIUS_MIN_PX = 9999;
const APCA_BINARY_SEARCH_ITERS = 22;
const APCA_FALLBACK_SAMPLES = 24;

const CONVENTIONAL_OUTER_RADII = [
  "radius.card",
  "radius.surface",
  "radius.container",
] as const;

const CONVENTIONAL_INNER_RADII = [
  "radius.control",
  "radius.button",
  "radius.input",
] as const;

const CONVENTIONAL_INSET_SPACES = [
  "space.inset.card",
  "space.card",
  "space.inset.md",
] as const;

const BODY_TEXT_LAST_SEGMENTS = new Set(["primary", "default", "body", "base"]);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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

function buildTokenMap(tokens: TokensFile): {
  flattened: FlattenedToken[];
  tokenMap: Map<string, FlattenedToken>;
} {
  const flattened = flattenTokens(tokens);
  const tokenMap = new Map<string, FlattenedToken>();
  for (const entry of flattened) {
    tokenMap.set(entry.path, entry);
  }
  return { flattened, tokenMap };
}

function normalizeSources(
  partial?: Partial<Record<TraitSet, string>>
): Record<TraitSet, string> {
  const sources = {} as Record<TraitSet, string>;
  for (const trait of TRAIT_SETS) {
    const val = partial?.[trait];
    sources[trait] = val !== undefined && val !== "" ? val : "base";
  }
  return sources;
}

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function parseUnitlessLineHeight(
  val: string | number | undefined
): number | null {
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? val : null;
  }
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  if (!trimmed) return null;
  if (trimmed.endsWith("%")) {
    const pct = Number(trimmed.slice(0, -1).trim());
    return Number.isFinite(pct) && pct > 0 ? pct / 100 : null;
  }
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    const num = Number(trimmed);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

function isBodyOrBaseTypographyPath(path: string): boolean {
  return (
    path === "font.lineHeight.body" ||
    path === "font.lineHeight.base" ||
    path === "font.size.body" ||
    path === "font.size.base"
  );
}

function isOnBaselineGrid(lineBoxPx: number, grid: number): boolean {
  const nearest = Math.round(lineBoxPx / grid) * grid;
  return Math.abs(lineBoxPx - nearest) <= GRID_TOLERANCE_PX;
}

function runBaselineSnap(
  tokens: TokensFile,
  adjustments: RecouplingAdjustment[],
  unresolved: RecouplingUnresolved[]
): void {
  const { flattened, tokenMap } = buildTokenMap(tokens);

  const positiveSpaces: number[] = [];
  for (const entry of flattened) {
    if (entry.path === "space" || entry.path.startsWith("space.")) {
      const px = parsePx(entry.resolvedValue);
      if (px !== null && Number.isFinite(px) && px > 0) {
        positiveSpaces.push(px);
      }
    }
  }
  const minSpace = positiveSpaces.length > 0 ? Math.min(...positiveSpaces) : null;
  const grid =
    minSpace !== null && minSpace <= MAX_SPACE_GRID_PX
      ? minSpace
      : DEFAULT_BASELINE_GRID_PX;

  interface SizeLineHeightBinding {
    sizeEntry: FlattenedToken;
    sizePx: number;
    lhEntry: FlattenedToken;
  }

  const byLhPath = new Map<string, SizeLineHeightBinding[]>();

  for (const entry of flattened) {
    if (entry.path !== "font.size" && !entry.path.startsWith("font.size.")) {
      continue;
    }
    const sizePx = parsePx(entry.resolvedValue);
    if (sizePx === null || !Number.isFinite(sizePx) || sizePx <= 0) {
      continue;
    }

    const name = entry.path.startsWith("font.size.")
      ? entry.path.slice("font.size.".length)
      : "";
    const candidates: string[] = [];
    if (name.length > 0) {
      candidates.push(`font.lineHeight.${name}`);
    }
    candidates.push("font.lineHeight.body", "font.lineHeight.base");

    let matchedLh: FlattenedToken | undefined;
    for (const candPath of candidates) {
      const found = tokenMap.get(candPath);
      if (found !== undefined) {
        matchedLh = found;
        break;
      }
    }
    if (!matchedLh) continue;
    if (parseUnitlessLineHeight(matchedLh.resolvedValue) === null) continue;

    const list = byLhPath.get(matchedLh.path);
    const binding: SizeLineHeightBinding = {
      sizeEntry: entry,
      sizePx,
      lhEntry: matchedLh,
    };
    if (list) {
      list.push(binding);
    } else {
      byLhPath.set(matchedLh.path, [binding]);
    }
  }

  for (const [lhPath, bindings] of byLhPath.entries()) {
    const primary =
      bindings.find((b) => b.sizeEntry.path === "font.size.body") ??
      bindings.find((b) => b.sizeEntry.path === "font.size.base") ??
      bindings[0];
    if (!primary) continue;

    const currentLh = parseUnitlessLineHeight(primary.lhEntry.resolvedValue);
    if (currentLh === null) continue;

    let effectiveLh = currentLh;
    const lineBox = primary.sizePx * currentLh;

    if (!isOnBaselineGrid(lineBox, grid)) {
      const restricted =
        isBodyOrBaseTypographyPath(lhPath) ||
        isBodyOrBaseTypographyPath(primary.sizeEntry.path);
      const minLh = restricted ? BODY_LINE_HEIGHT_MIN : OTHER_LINE_HEIGHT_MIN;
      const maxLh = restricted ? BODY_LINE_HEIGHT_MAX : OTHER_LINE_HEIGHT_MAX;

      const minK = Math.max(
        1,
        Math.floor((minLh * primary.sizePx) / grid) - 1
      );
      const maxK = Math.ceil((maxLh * primary.sizePx) / grid) + 1;

      let bestRoundedLh: number | null = null;
      let bestDist = Infinity;

      for (let k = minK; k <= maxK; k++) {
        const candidatePx = k * grid;
        const roundedLh = Math.round((candidatePx / primary.sizePx) * 1000) / 1000;
        if (roundedLh < minLh || roundedLh > maxLh) continue;

        const dist = Math.abs(candidatePx - lineBox);
        if (dist < bestDist - 1e-9) {
          bestDist = dist;
          bestRoundedLh = roundedLh;
        }
      }

      if (bestRoundedLh === null) {
        unresolved.push({
          step: "baseline-snap",
          path: lhPath,
          reason: `No multiple of ${grid}px keeps ${lhPath} for ${primary.sizeEntry.path} (${primary.sizePx}px) within [${minLh}, ${maxLh}].`,
        });
      } else if (bestRoundedLh !== currentLh) {
        const fromVal = String(primary.lhEntry.token.$value);
        primary.lhEntry.token.$value = bestRoundedLh;
        effectiveLh = bestRoundedLh;
        adjustments.push({
          step: "baseline-snap",
          path: lhPath,
          from: fromVal,
          to: String(bestRoundedLh),
          reason: `Snapped ${primary.sizeEntry.path} (${primary.sizePx}px) line box from ${Number(lineBox.toFixed(2))}px to ${Number((primary.sizePx * bestRoundedLh).toFixed(2))}px on ${grid}px baseline grid.`,
        });
      }
    }

    for (const binding of bindings) {
      if (binding === primary) continue;
      const otherLineBox = binding.sizePx * effectiveLh;
      if (!isOnBaselineGrid(otherLineBox, grid)) {
        unresolved.push({
          step: "baseline-snap",
          path: binding.sizeEntry.path,
          reason: `${binding.sizeEntry.path} (${binding.sizePx}px × ${effectiveLh} = ${Number(otherLineBox.toFixed(2))}px) shares ${lhPath} with ${primary.sizeEntry.path} and does not align to ${grid}px baseline grid.`,
        });
      }
    }
  }
}

interface ConcentricPair {
  innerPath: string;
  outerPath: string;
  insetPath: string;
}

function getConcentricExtension(
  token: Token
): { outer: string; inset: string } | null {
  const ext = token.$extensions;
  if (!isPlainObject(ext)) return null;
  const designAgent = ext["design-agent"];
  if (!isPlainObject(designAgent)) return null;
  const concentric = designAgent["concentric"];
  if (!isPlainObject(concentric)) return null;
  const outer = concentric["outer"];
  const inset = concentric["inset"];
  if (typeof outer !== "string" || typeof inset !== "string") return null;
  const outerTrimmed = outer.trim();
  const insetTrimmed = inset.trim();
  if (!outerTrimmed || !insetTrimmed) return null;
  return { outer: outerTrimmed, inset: insetTrimmed };
}

function findFirstPath(
  tokenMap: ReadonlyMap<string, FlattenedToken>,
  candidates: readonly string[]
): string | null {
  for (const path of candidates) {
    if (tokenMap.has(path)) return path;
  }
  return null;
}

function isPillRadius(resolvedValue: string | number | undefined): boolean {
  if (resolvedValue === undefined) return false;
  const str = String(resolvedValue).trim().toLowerCase();
  if (str === "full" || str === "pill") return true;
  const px = parsePx(resolvedValue);
  return px !== null && px >= PILL_RADIUS_MIN_PX;
}

function runConcentricRadii(
  tokens: TokensFile,
  adjustments: RecouplingAdjustment[]
): void {
  const { flattened, tokenMap } = buildTokenMap(tokens);

  const pairs: ConcentricPair[] = [];
  for (const entry of flattened) {
    if (entry.path !== "radius" && !entry.path.startsWith("radius.")) {
      continue;
    }
    const ext = getConcentricExtension(entry.token);
    if (ext) {
      pairs.push({
        innerPath: entry.path,
        outerPath: ext.outer,
        insetPath: ext.inset,
      });
    }
  }

  if (pairs.length === 0) {
    const outerPath = findFirstPath(tokenMap, CONVENTIONAL_OUTER_RADII);
    const innerPath = findFirstPath(tokenMap, CONVENTIONAL_INNER_RADII);
    const insetPath = findFirstPath(tokenMap, CONVENTIONAL_INSET_SPACES);
    if (outerPath && innerPath && insetPath && outerPath !== innerPath) {
      pairs.push({ innerPath, outerPath, insetPath });
    }
  }

  for (const pair of pairs) {
    const innerEntry = tokenMap.get(pair.innerPath);
    const outerEntry = tokenMap.get(pair.outerPath);
    const insetEntry = tokenMap.get(pair.insetPath);
    if (!innerEntry || !outerEntry || !insetEntry) continue;

    if (isPillRadius(outerEntry.resolvedValue)) continue;

    const outerPx = parsePx(outerEntry.resolvedValue);
    const insetPx = parsePx(insetEntry.resolvedValue);
    const innerPx = parsePx(innerEntry.resolvedValue);
    if (outerPx === null || insetPx === null || innerPx === null) continue;

    const rawConcentric = outerPx - insetPx;
    const clampedPx = Math.max(0, rawConcentric);
    if (innerPx > rawConcentric + CONCENTRIC_TOLERANCE_PX && clampedPx < innerPx) {
      const formatted = `${Math.round(clampedPx * 100) / 100}px`;
      const fromVal = String(innerEntry.token.$value);
      innerEntry.token.$value = formatted;
      innerEntry.resolvedValue = formatted;
      innerEntry.resolved = formatted;
      adjustments.push({
        step: "concentric-radius",
        path: pair.innerPath,
        from: fromVal,
        to: formatted,
        reason: `Adjusted ${pair.innerPath} (${fromVal}) to ${formatted} to maintain concentric radius inside ${pair.outerPath} (${outerPx}px) with inset ${pair.insetPath} (${insetPx}px).`,
      });
    }
  }
}

function isSurfacePath(path: string): boolean {
  return (
    path === "color.surface" ||
    path.startsWith("color.surface.") ||
    path === "color.bg" ||
    path.startsWith("color.bg.")
  );
}

function textTokenTier(path: string): ApcaTier {
  if (path === "color.text") return "body";
  const lastSegment = path.split(".").pop()?.toLowerCase() ?? "";
  return BODY_TEXT_LAST_SEGMENTS.has(lastSegment) ? "body" : "ui-text";
}

function parsedToRgb255(parsed: ParsedColor): RGB255 {
  const rgb = parsed.inGamut
    ? parsed.rgb
    : oklchToRgb(gamutMapOklch(parsed.oklch));
  const toByte = (v: number): number => Math.round(clamp01(v) * 255);
  return {
    r: toByte(rgb.r),
    g: toByte(rgb.g),
    b: toByte(rgb.b),
  };
}

function formatNumber(n: number, decimals: number): string {
  return String(Number(n.toFixed(decimals)));
}

function formatOklchColor(lch: Oklch, alpha: number): string {
  const mapped = gamutMapOklch(lch);
  const l = formatNumber(mapped.L, 4);
  const c = formatNumber(mapped.C, 4);
  const h = formatNumber(mapped.h, 2);
  if (alpha < 1) {
    return `oklch(${l} ${c} ${h} / ${formatNumber(alpha, 3)})`;
  }
  return `oklch(${l} ${c} ${h})`;
}

function formatColorForSource(
  lch: Oklch,
  alpha: number,
  source: ParsedColor["source"]
): string {
  if (source === "oklch") {
    return formatOklchColor(lch, alpha);
  }
  return toSrgbHex(lch, alpha);
}

function setTokenColorValue(
  token: Token,
  mode: "light" | "dark",
  value: string | number
): void {
  if (mode === "light") {
    token.$value = value;
    return;
  }
  const ext = token.$extensions;
  if (!isPlainObject(ext)) return;
  const designAgent = ext["design-agent"];
  if (!isPlainObject(designAgent)) return;
  const modes = designAgent["modes"];
  if (!isPlainObject(modes)) return;
  modes["dark"] = value;
}

function issueMode(message: string): "light" | "dark" {
  return message.includes(" in dark mode ") ? "dark" : "light";
}

function hasApcaTextIssueFor(
  issues: readonly ReturnType<typeof colorTokenIssues>[number][],
  path: string,
  mode: "light" | "dark"
): boolean {
  return issues.some(
    (issue) =>
      issue.rule === "apca-text" &&
      issue.severity === "error" &&
      issue.path === path &&
      issueMode(issue.message) === mode
  );
}

function runApcaRecheck(
  tokens: TokensFile,
  adjustments: RecouplingAdjustment[],
  unresolved: RecouplingUnresolved[]
): void {
  let state = buildTokenMap(tokens);
  let currentIssues = colorTokenIssues(state.flattened, state.tokenMap);

  interface ApcaTextTarget {
    path: string;
    mode: "light" | "dark";
    firstMessage: string;
  }

  const targets: ApcaTextTarget[] = [];
  const seenTargets = new Set<string>();

  for (const issue of currentIssues) {
    if (issue.rule !== "apca-text" || issue.severity !== "error") continue;
    const mode = issueMode(issue.message);
    const key = `${issue.path}\0${mode}`;
    if (seenTargets.has(key)) continue;
    seenTargets.add(key);
    targets.push({
      path: issue.path,
      mode,
      firstMessage: issue.message,
    });
  }

  for (const target of targets) {
    if (!hasApcaTextIssueFor(currentIssues, target.path, target.mode)) {
      continue;
    }

    const entry = state.tokenMap.get(target.path);
    if (!entry) continue;

    const rawVal =
      target.mode === "dark"
        ? getDarkModeValue(entry.token)
        : entry.token.$value;
    if (typeof rawVal !== "string") {
      unresolved.push({
        step: "apca-recheck",
        path: target.path,
        reason: target.firstMessage,
      });
      continue;
    }
    const parsed = parseCssColor(rawVal);

    if (!parsed || parsed.alpha <= 0) {
      unresolved.push({
        step: "apca-recheck",
        path: target.path,
        reason: target.firstMessage,
      });
      continue;
    }

    const modeSurfaces: Array<{ rgb: RGB255; L: number }> = [];
    for (const s of state.flattened) {
      if (!isSurfacePath(s.path)) continue;
      const surfaceRaw =
        target.mode === "dark"
          ? resolveDarkMode(s.token, state.tokenMap)
          : s.resolvedValue;
      const surfaceParsed =
        typeof surfaceRaw === "string" ? parseCssColor(surfaceRaw) : null;
      if (!surfaceParsed || surfaceParsed.alpha <= 0) continue;
      modeSurfaces.push({
        rgb: parsedToRgb255(surfaceParsed),
        L: surfaceParsed.oklch.L,
      });
    }

    const tier = textTokenTier(target.path);
    const origRgb = parsedToRgb255(parsed);
    const failingSurface = modeSurfaces.find((surface) => {
      const lc = apcaContrast(origRgb, surface.rgb);
      return Math.abs(lc) < requiredLc(tier, origRgb, lc);
    });
    const refSurface = failingSurface ?? modeSurfaces[0];
    if (!refSurface) {
      unresolved.push({
        step: "apca-recheck",
        path: target.path,
        reason: target.firstMessage,
      });
      continue;
    }

    const bgL = refSurface.L;
    const directions: number[] = bgL >= 0.5 ? [0, 1] : [1, 0];

    const passesAllSurfaces = (candStr: string): boolean => {
      const candParsed = parseCssColor(candStr);
      if (!candParsed || candParsed.alpha <= 0) return false;
      const candRgb = parsedToRgb255(candParsed);
      for (const surface of modeSurfaces) {
        const lc = apcaContrast(candRgb, surface.rgb);
        if (Math.abs(lc) < requiredLc(tier, candRgb, lc)) {
          return false;
        }
      }
      return true;
    };

    const formatCandidate = (L: number): string =>
      formatColorForSource(
        { L, C: parsed.oklch.C, h: parsed.oklch.h },
        parsed.alpha,
        parsed.source
      );

    let fixed = false;

    for (const extremeL of directions) {
      const extremeStr = formatCandidate(extremeL);
      let searchHigh = extremeL;
      let canReach = passesAllSurfaces(extremeStr);

      if (!canReach) {
        for (let i = 1; i <= APCA_FALLBACK_SAMPLES; i++) {
          const sampleL =
            parsed.oklch.L +
            (extremeL - parsed.oklch.L) * (i / APCA_FALLBACK_SAMPLES);
          if (passesAllSurfaces(formatCandidate(sampleL))) {
            searchHigh = sampleL;
            canReach = true;
            break;
          }
        }
      }

      if (!canReach) continue;

      let low = parsed.oklch.L;
      let high = searchHigh;
      let bestStr: string | null = null;

      for (let iter = 0; iter < APCA_BINARY_SEARCH_ITERS; iter++) {
        const mid = (low + high) / 2;
        const candStr = formatCandidate(mid);
        if (passesAllSurfaces(candStr)) {
          bestStr = candStr;
          high = mid;
        } else {
          low = mid;
        }
      }

      const candidate = bestStr ?? formatCandidate(searchHigh);
      setTokenColorValue(entry.token, target.mode, candidate);

      const nextState = buildTokenMap(tokens);
      const nextIssues = colorTokenIssues(nextState.flattened, nextState.tokenMap);

      if (!hasApcaTextIssueFor(nextIssues, target.path, target.mode)) {
        state = nextState;
        currentIssues = nextIssues;
        const adjustedParsed = parseCssColor(candidate);
        const newL = adjustedParsed ? adjustedParsed.oklch.L.toFixed(3) : "?";
        adjustments.push({
          step: "apca-recheck",
          path: target.path,
          from: rawVal,
          to: candidate,
          reason: `Adjusted ${target.path}${target.mode === "dark" ? " (dark mode)" : ""} OKLCH lightness from ${parsed.oklch.L.toFixed(3)} to ${newL} to satisfy APCA ${tier} contrast.`,
        });
        fixed = true;
        break;
      }

      setTokenColorValue(entry.token, target.mode, rawVal);
    }

    if (!fixed) {
      unresolved.push({
        step: "apca-recheck",
        path: target.path,
        reason: target.firstMessage,
      });
    }
  }

  const seenUiPaths = new Set<string>();
  for (const issue of currentIssues) {
    if (issue.rule !== "apca-ui" || issue.severity !== "error") continue;
    if (seenUiPaths.has(issue.path)) continue;
    seenUiPaths.add(issue.path);
    unresolved.push({
      step: "apca-recheck",
      path: issue.path,
      reason: issue.message,
    });
  }
}

/**
 * Runs the post-merge re-coupling pass (baseline snap, concentric radii, APCA re-check) on a deep copy of `tokens`.
 */
export function recoupleTokens(
  tokens: TokensFile,
  options?: RecoupleTokensOptions
): RecoupleResult {
  const working = deepClone(tokens);
  const sources = normalizeSources(options?.sources);
  const adjustments: RecouplingAdjustment[] = [];
  const unresolved: RecouplingUnresolved[] = [];

  runBaselineSnap(working, adjustments, unresolved);
  runConcentricRadii(working, adjustments);
  runApcaRecheck(working, adjustments, unresolved);

  return {
    tokens: working,
    report: {
      adjustments,
      unresolved,
      sources,
    },
  };
}

/**
 * Merges trait sets picked from `base` and `branches`, then runs `recoupleTokens` when more than one source is used.
 */
export function mergeBranchTraits(
  input: MergeBranchTraitsInput
): RecoupleResult {
  const unknownBranches = new Set<string>();
  const pickSources: Partial<Record<TraitSet, TokensFile>> = {};
  const sources = {} as Record<TraitSet, string>;

  for (const trait of TRAIT_SETS) {
    const pick = input.picks[trait];
    if (pick === undefined || pick === "base") {
      sources[trait] = "base";
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(input.branches, pick)) {
      unknownBranches.add(pick);
      continue;
    }
    const branchTokens = input.branches[pick];
    if (branchTokens === undefined) {
      unknownBranches.add(pick);
      continue;
    }
    sources[trait] = pick;
    pickSources[trait] = branchTokens;
  }

  if (unknownBranches.size > 0) {
    const names = [...unknownBranches].sort().join(", ");
    throw new Error(`Unknown branch id(s): ${names}`);
  }

  const merged = pickTraitSets(input.base, pickSources);
  const distinctSources = new Set(Object.values(sources));

  if (distinctSources.size <= 1) {
    return {
      tokens: merged,
      report: {
        adjustments: [],
        unresolved: [],
        sources,
      },
    };
  }

  return recoupleTokens(merged, { sources });
}
