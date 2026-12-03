import type { FlattenedToken, Issue, Token } from "../schema.js";
import { resolveDarkMode } from "../schema.js";
import { formatOklch } from "./format.js";
import {
  gamutMapOklch,
  hueDifference,
  oklchToRgb,
  parseCssColor,
  rgbToOklch,
  type Oklch,
  type ParsedColor,
  type Rgb01,
} from "./oklch.js";
import {
  APCA_MIN_LC,
  apcaContrast,
  requiredLc,
  type ApcaTier,
  type RGB255,
} from "./apca.js";

const LIGHTNESS_STEP_MIN = 0.025;
const LIGHTNESS_EPSILON = 1e-6;
const RAMP_HUE_MAX_DEG = 5;
const RAMP_HUE_SHIFT_MAX_DEG = 15;
const RAMP_MIN_CHROMA = 0.03;
const RAMP_ALIGNMENT_MAX_SPREAD = 0.04;
const GAMUT_HUE_SHIFT_ERROR_DEG = 4;
const DARK_CANVAS_MAX_L = 0.25;
const DARK_ELEVATION_MAX_STEP_L = 0.08;
const DARK_CHROMA_RATIO_MAX = 0.85;
const DARK_CHROMA_ABS_MAX = 0.2;
const DARK_CHROMA_MIN_ACTIVE = 0.001;

const DARK_CANVAS_CANDIDATES = [
  "color.bg.canvas",
  "color.bg.default",
  "color.bg",
  "color.surface.base",
] as const;

const ELEVATION_LADDER = [
  "sunken",
  "canvas",
  "base",
  "default",
  "raised",
  "elevated",
  "overlay",
  "popover",
  "modal",
] as const;

const BODY_TEXT_LAST_SEGMENTS = new Set(["primary", "default", "body", "base"]);

interface RampStep {
  step: number;
  entry: FlattenedToken;
  parsed: ParsedColor;
}

interface RampGroup {
  groupPath: string;
  steps: RampStep[];
}

interface ParsedSurface {
  entry: FlattenedToken;
  light: ParsedColor | null;
  lightRgb: RGB255 | null;
  dark: ParsedColor | null;
  darkRgb: RGB255 | null;
}

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function parseVisibleColor(
  value: string | number | undefined
): ParsedColor | null {
  if (typeof value !== "string") return null;
  const parsed = parseCssColor(value);
  if (!parsed || parsed.alpha <= 0) return null;
  return parsed;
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

function hasHueShiftExtension(token: Token | undefined): boolean {
  if (!token) return false;
  const ext = token.$extensions as Record<string, unknown> | undefined;
  const designAgent = ext?.["design-agent"] as
    | Record<string, unknown>
    | undefined;
  return Boolean(designAgent?.hueShift);
}

function isCriticalColorPath(path: string): boolean {
  return (
    path === "color.text" ||
    path.startsWith("color.text.") ||
    path === "color.surface" ||
    path.startsWith("color.surface.") ||
    path === "color.bg" ||
    path.startsWith("color.bg.") ||
    path === "color.accent" ||
    path.startsWith("color.accent.")
  );
}

function isSurfacePath(path: string): boolean {
  return (
    path === "color.surface" ||
    path.startsWith("color.surface.") ||
    path === "color.bg" ||
    path.startsWith("color.bg.")
  );
}

function isTextColorPath(path: string): boolean {
  if (
    path === "color.text.disabled" ||
    path.startsWith("color.text.disabled.")
  ) {
    return false;
  }
  return path === "color.text" || path.startsWith("color.text.");
}

function textTokenTier(path: string): ApcaTier {
  if (path === "color.text") return "body";
  const lastSegment = path.split(".").pop()?.toLowerCase() ?? "";
  return BODY_TEXT_LAST_SEGMENTS.has(lastSegment) ? "body" : "ui-text";
}

function hasSubtleOrDividerName(suffix: string): boolean {
  const lower = suffix.toLowerCase();
  return lower.includes("subtle") || lower.includes("divider");
}

function formatLcDisplay(lc: number): string {
  const signed = lc.toFixed(1);
  if (lc < 0) {
    return `${signed} (|Lc| ${Math.abs(lc).toFixed(1)})`;
  }
  return signed;
}

function suggestContrastHex(
  fg: Oklch,
  bgRgb: RGB255,
  bgL: number,
  tier: ApcaTier
): string | null {
  const directions: number[] = bgL >= 0.5 ? [0, 1] : [1, 0];

  for (const extremeL of directions) {
    let low = fg.L;
    let high = extremeL;
    let bestL: number | null = null;

    // Test the extreme first to confirm the target |Lc| is reachable in this polarity.
    const extremeRgb = parsedToRgb255({
      rgb: oklchToRgb({ L: extremeL, C: 0, h: 0 }),
      alpha: 1,
      oklch: { L: extremeL, C: 0, h: 0 },
      inGamut: true,
      source: "oklch",
    });
    const extremeLc = apcaContrast(extremeRgb, bgRgb);
    const extremeReq = requiredLc(tier, extremeRgb, extremeLc);
    if (Math.abs(extremeLc) < extremeReq) {
      continue;
    }

    for (let iter = 0; iter < 18; iter++) {
      const mid = (low + high) / 2;
      const candLch: Oklch = { L: mid, C: fg.C, h: fg.h };
      const mapped = gamutMapOklch(candLch);
      const candRgb = oklchToRgb(mapped);
      const cand255: RGB255 = {
        r: Math.round(clamp01(candRgb.r) * 255),
        g: Math.round(clamp01(candRgb.g) * 255),
        b: Math.round(clamp01(candRgb.b) * 255),
      };
      const lc = apcaContrast(cand255, bgRgb);
      const req = requiredLc(tier, cand255, lc);
      if (Math.abs(lc) >= req) {
        bestL = mid;
        high = mid;
      } else {
        low = mid;
      }
    }

    if (bestL !== null) {
      return formatOklch(gamutMapOklch({ L: bestL, C: fg.C, h: fg.h }));
    }
    return extremeL === 0 ? "oklch(0 0 0)" : "oklch(1 0 0)";
  }

  return null;
}

function extractRamps(flattened: FlattenedToken[]): RampGroup[] {
  const byGroup = new Map<string, FlattenedToken[]>();

  for (const entry of flattened) {
    const parts = entry.path.split(".");
    if (parts.length < 2) continue;
    const groupPath = parts.slice(0, -1).join(".");
    const list = byGroup.get(groupPath);
    if (list) {
      list.push(entry);
    } else {
      byGroup.set(groupPath, [entry]);
    }
  }

  const ramps: RampGroup[] = [];
  for (const [groupPath, children] of byGroup.entries()) {
    if (children.length < 3) continue;

    const steps: RampStep[] = [];
    let allNumericColors = true;

    for (const child of children) {
      const lastSeg = child.path.split(".").pop() ?? "";
      if (!/^\d+$/.test(lastSeg)) {
        allNumericColors = false;
        break;
      }
      const parsed = parseVisibleColor(child.resolvedValue);
      if (!parsed) {
        allNumericColors = false;
        break;
      }
      steps.push({ step: Number(lastSeg), entry: child, parsed });
    }

    if (!allNumericColors || steps.length < 3) continue;
    steps.sort((a, b) => a.step - b.step);
    ramps.push({ groupPath, steps });
  }

  return ramps;
}

function checkRampLightnessAndHue(
  ramps: RampGroup[],
  tokenMap: Map<string, FlattenedToken>,
  issues: Issue[]
): void {
  for (const ramp of ramps) {
    const { steps } = ramp;
    const first = steps[0];
    const last = steps[steps.length - 1];
    if (!first || !last) continue;

    const decreasing = last.parsed.oklch.L <= first.parsed.oklch.L;

    for (let i = 1; i < steps.length; i++) {
      const prev = steps[i - 1];
      const curr = steps[i];
      if (!prev || !curr) continue;

      const prevL = prev.parsed.oklch.L;
      const currL = curr.parsed.oklch.L;
      const isMonotonic = decreasing ? currL < prevL : currL > prevL;

      if (!isMonotonic) {
        const targetL = decreasing
          ? Math.max(0, prevL - 0.04)
          : Math.min(1, prevL + 0.04);
        const suggested = formatOklch(gamutMapOklch({
          L: targetL,
          C: curr.parsed.oklch.C,
          h: curr.parsed.oklch.h,
        }));
        issues.push({
          rule: "color-ramp-lightness",
          severity: "error",
          path: curr.entry.path,
          message: `Ramp "${ramp.groupPath}" lightness is not strictly ${decreasing ? "decreasing" : "increasing"}: ${curr.entry.path} (L=${currL.toFixed(3)}) vs ${prev.entry.path} (L=${prevL.toFixed(3)}).`,
          fix: `Adjust ${curr.entry.path} to ${suggested} (L=${targetL.toFixed(3)}) so lightness steps strictly ${decreasing ? "down" : "up"}.`,
        });
      } else {
        const diff = Math.abs(currL - prevL);
        if (diff < LIGHTNESS_STEP_MIN - LIGHTNESS_EPSILON) {
          const targetL = decreasing
            ? Math.max(0, prevL - LIGHTNESS_STEP_MIN)
            : Math.min(1, prevL + LIGHTNESS_STEP_MIN);
          const suggested = formatOklch(gamutMapOklch({
            L: targetL,
            C: curr.parsed.oklch.C,
            h: curr.parsed.oklch.h,
          }));
          issues.push({
            rule: "color-ramp-lightness",
            severity: "warning",
            path: curr.entry.path,
            message: `Adjacent ramp steps ${prev.entry.path} (L=${prevL.toFixed(3)}) and ${curr.entry.path} (L=${currL.toFixed(3)}) differ by ${diff.toFixed(3)} L, below 0.025.`,
            fix: `Adjust ${curr.entry.path} to ${suggested} (L=${targetL.toFixed(3)}) for at least 0.025 L separation.`,
          });
        }
      }
    }

    const base = steps[Math.floor(steps.length / 2)];
    if (base && base.parsed.oklch.C >= RAMP_MIN_CHROMA) {
      const groupToken = tokenMap.get(ramp.groupPath)?.token;
      const allowHueShift =
        hasHueShiftExtension(groupToken) ||
        hasHueShiftExtension(base.entry.token);
      const maxHueDeg = allowHueShift
        ? RAMP_HUE_SHIFT_MAX_DEG
        : RAMP_HUE_MAX_DEG;

      for (const step of steps) {
        if (step === base || step.parsed.oklch.C < RAMP_MIN_CHROMA) continue;
        const diff = hueDifference(step.parsed.oklch.h, base.parsed.oklch.h);
        if (diff > maxHueDeg) {
          const suggested = formatOklch(gamutMapOklch({
            L: step.parsed.oklch.L,
            C: step.parsed.oklch.C,
            h: base.parsed.oklch.h,
          }));
          issues.push({
            rule: "color-ramp-hue",
            severity: "warning",
            path: step.entry.path,
            message: `Ramp step ${step.entry.path} hue (${step.parsed.oklch.h.toFixed(1)}°) differs from base ${base.entry.path} (${base.parsed.oklch.h.toFixed(1)}°) by ${diff.toFixed(1)}°, exceeding ${maxHueDeg}°.`,
            fix: `Adjust ${step.entry.path} hue to ${base.parsed.oklch.h.toFixed(1)}° (${suggested})${allowHueShift ? "" : ', or set $extensions["design-agent"].hueShift if an intentional hue shift up to 15° is desired'}.`,
          });
        }
      }
    }
  }
}

function checkRampAlignment(ramps: RampGroup[], issues: Issue[]): void {
  const byStepSignature = new Map<string, RampGroup[]>();

  for (const ramp of ramps) {
    const sig = ramp.steps.map((s) => s.step).join(",");
    const bucket = byStepSignature.get(sig);
    if (bucket) {
      bucket.push(ramp);
    } else {
      byStepSignature.set(sig, [ramp]);
    }
  }

  for (const bucket of byStepSignature.values()) {
    if (bucket.length < 2) continue;
    const firstRamp = bucket[0];
    if (!firstRamp) continue;

    for (let idx = 0; idx < firstRamp.steps.length; idx++) {
      const atStep: RampStep[] = [];
      let minL = Infinity;
      let maxL = -Infinity;

      for (const ramp of bucket) {
        const s = ramp.steps[idx];
        if (!s) continue;
        atStep.push(s);
        if (s.parsed.oklch.L < minL) minL = s.parsed.oklch.L;
        if (s.parsed.oklch.L > maxL) maxL = s.parsed.oklch.L;
      }

      if (atStep.length < 2) continue;
      const spread = maxL - minL;
      if (spread > RAMP_ALIGNMENT_MAX_SPREAD) {
        const sortedLs = atStep
          .map((s) => s.parsed.oklch.L)
          .sort((a, b) => a - b);
        const mid = Math.floor(sortedLs.length / 2);
        const midVal = sortedLs[mid] ?? minL;
        const midPrev = sortedLs[mid - 1];
        const medianL =
          sortedLs.length % 2 === 0 && midPrev !== undefined
            ? (midPrev + midVal) / 2
            : midVal;

        const firstAtStep = atStep[0];
        if (!firstAtStep) continue;
        let outlier = firstAtStep;
        let maxDist = -1;
        for (const s of atStep) {
          const d = Math.abs(s.parsed.oklch.L - medianL);
          if (d > maxDist) {
            maxDist = d;
            outlier = s;
          }
        }

        const suggested = formatOklch(gamutMapOklch({
          L: medianL,
          C: outlier.parsed.oklch.C,
          h: outlier.parsed.oklch.h,
        }));
        issues.push({
          rule: "color-ramp-alignment",
          severity: "warning",
          path: outlier.entry.path,
          message: `Step ${outlier.step} lightness spread across ramps is ${spread.toFixed(3)} (${minL.toFixed(3)}..${maxL.toFixed(3)}), exceeding ${RAMP_ALIGNMENT_MAX_SPREAD.toFixed(2)}.`,
          fix: `Align ${outlier.entry.path} lightness toward ${medianL.toFixed(3)} (${suggested}) so step ${outlier.step} stays within 0.04 L across ramps.`,
        });
      }
    }
  }
}

function checkGamut(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  issues: Issue[]
): void {
  function inspectValue(
    entry: FlattenedToken,
    rawValue: string | number | undefined,
    mode: "light" | "dark"
  ): void {
    const parsed = parseVisibleColor(rawValue);
    if (!parsed || parsed.inGamut) return;

    const mapped = gamutMapOklch(parsed.oklch);
    const mappedValue = formatOklch(mapped, parsed.alpha);
    const clippedRgb: Rgb01 = {
      r: clamp01(parsed.rgb.r),
      g: clamp01(parsed.rgb.g),
      b: clamp01(parsed.rgb.b),
    };
    const clippedOklch = rgbToOklch(clippedRgb);
    const hueShift =
      parsed.oklch.C >= 0.0001 && clippedOklch.C >= 0.0001
        ? hueDifference(clippedOklch.h, parsed.oklch.h)
        : 0;

    const severity =
      hueShift > GAMUT_HUE_SHIFT_ERROR_DEG && isCriticalColorPath(entry.path)
        ? "error"
        : "warning";

    const modePrefix = mode === "dark" ? "Dark mode color" : "Color";
    issues.push({
      rule: "color-gamut",
      severity,
      path: entry.path,
      message: `${modePrefix} on "${entry.path}" (${rawValue}) is outside sRGB gamut; the gamut-mapped value is ${mappedValue} and naive clipping shifts hue by ${hueShift.toFixed(1)}°.`,
      fix: `Use the gamut-mapped ${mappedValue} (same lightness and hue, chroma ${mapped.C.toFixed(3)}).`,
    });
  }

  for (const entry of flattened) {
    inspectValue(entry, entry.resolvedValue, "light");
    const darkVal = resolveDarkMode(entry.token, tokenMap);
    inspectValue(entry, darkVal, "dark");
  }
}

function checkApcaContrast(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  surfaces: ParsedSurface[],
  issues: Issue[]
): void {
  const textTokens = flattened.filter((t) => isTextColorPath(t.path));

  for (const text of textTokens) {
    const tier = textTokenTier(text.path);
    const lightParsed = parseVisibleColor(text.resolvedValue);
    const lightRgb = lightParsed ? parsedToRgb255(lightParsed) : null;
    const darkParsed = parseVisibleColor(resolveDarkMode(text.token, tokenMap));
    const darkRgb = darkParsed ? parsedToRgb255(darkParsed) : null;

    for (const surface of surfaces) {
      if (lightParsed && lightRgb && surface.light && surface.lightRgb) {
        const lc = apcaContrast(lightRgb, surface.lightRgb);
        const req = requiredLc(tier, lightRgb, lc);
        if (Math.abs(lc) < req) {
          const suggested = suggestContrastHex(
            lightParsed.oklch,
            surface.lightRgb,
            surface.light.oklch.L,
            tier
          );
          issues.push({
            rule: "apca-text",
            severity: "error",
            path: text.path,
            message: `APCA contrast between ${text.path} and ${surface.entry.path} in light mode is Lc ${formatLcDisplay(lc)}, below required ${req} (${tier}).`,
            fix: suggested
              ? `Update ${text.path} to ${suggested} to reach APCA |Lc| >= ${req} against ${surface.entry.path}.`
              : `Adjust ${text.path} or ${surface.entry.path} lightness in light mode to reach APCA |Lc| >= ${req}.`,
          });
        }
      }

      if (darkParsed && darkRgb && surface.dark && surface.darkRgb) {
        const lc = apcaContrast(darkRgb, surface.darkRgb);
        const req = requiredLc(tier, darkRgb, lc);
        if (Math.abs(lc) < req) {
          const suggested = suggestContrastHex(
            darkParsed.oklch,
            surface.darkRgb,
            surface.dark.oklch.L,
            tier
          );
          issues.push({
            rule: "apca-text",
            severity: "error",
            path: text.path,
            message: `APCA contrast between ${text.path} and ${surface.entry.path} in dark mode is Lc ${formatLcDisplay(lc)}, below required ${req} (${tier}).`,
            fix: suggested
              ? `Update ${text.path} dark mode value to ${suggested} to reach APCA |Lc| >= ${req} against ${surface.entry.path}.`
              : `Adjust ${text.path} or ${surface.entry.path} lightness in dark mode to reach APCA |Lc| >= ${req}.`,
          });
        }
      }
    }
  }

  for (const ui of flattened) {
    const isFocus =
      ui.path === "color.focus" || ui.path.startsWith("color.focus.");
    const isBorder =
      ui.path === "color.border" || ui.path.startsWith("color.border.");
    const borderSuffix = ui.path.startsWith("color.border.")
      ? ui.path.slice("color.border.".length)
      : "";
    const isInteractiveBorder =
      isBorder && !hasSubtleOrDividerName(borderSuffix);
    const isDivider =
      ui.path === "color.divider" || ui.path.startsWith("color.divider.");
    const isSubtleBorder =
      ui.path.startsWith("color.border.") &&
      borderSuffix.toLowerCase().includes("subtle");

    let minLc: number | null = null;
    let severity: "error" | "warning" = "error";
    let tier: ApcaTier = "spot";

    if (isFocus || isInteractiveBorder) {
      minLc = APCA_MIN_LC.spot;
      severity = "error";
      tier = "spot";
    } else if (isDivider || isSubtleBorder) {
      minLc = APCA_MIN_LC.divider;
      severity = "warning";
      tier = "divider";
    }

    if (minLc === null) continue;

    const lightParsed = parseVisibleColor(ui.resolvedValue);
    const lightRgb = lightParsed ? parsedToRgb255(lightParsed) : null;
    const darkParsed = parseVisibleColor(resolveDarkMode(ui.token, tokenMap));
    const darkRgb = darkParsed ? parsedToRgb255(darkParsed) : null;

    for (const surface of surfaces) {
      if (lightParsed && lightRgb && surface.light && surface.lightRgb) {
        const lc = apcaContrast(lightRgb, surface.lightRgb);
        if (Math.abs(lc) < minLc) {
          const suggested = suggestContrastHex(
            lightParsed.oklch,
            surface.lightRgb,
            surface.light.oklch.L,
            tier
          );
          const decorativeHint = isInteractiveBorder
            ? " or move decorative borders to color.divider.*"
            : "";
          issues.push({
            rule: "apca-ui",
            severity,
            path: ui.path,
            message: `APCA contrast between ${ui.path} and ${surface.entry.path} in light mode is Lc ${formatLcDisplay(lc)}, below required ${minLc}.`,
            fix: suggested
              ? `Update ${ui.path} to ${suggested} for APCA |Lc| >= ${minLc} against ${surface.entry.path}${decorativeHint}.`
              : `Adjust ${ui.path} lightness in light mode to reach APCA |Lc| >= ${minLc}${decorativeHint}.`,
          });
        }
      }

      if (darkParsed && darkRgb && surface.dark && surface.darkRgb) {
        const lc = apcaContrast(darkRgb, surface.darkRgb);
        if (Math.abs(lc) < minLc) {
          const suggested = suggestContrastHex(
            darkParsed.oklch,
            surface.darkRgb,
            surface.dark.oklch.L,
            tier
          );
          const decorativeHint = isInteractiveBorder
            ? " or move decorative borders to color.divider.*"
            : "";
          issues.push({
            rule: "apca-ui",
            severity,
            path: ui.path,
            message: `APCA contrast between ${ui.path} and ${surface.entry.path} in dark mode is Lc ${formatLcDisplay(lc)}, below required ${minLc}.`,
            fix: suggested
              ? `Update ${ui.path} dark mode value to ${suggested} for APCA |Lc| >= ${minLc} against ${surface.entry.path}${decorativeHint}.`
              : `Adjust ${ui.path} lightness in dark mode to reach APCA |Lc| >= ${minLc}${decorativeHint}.`,
          });
        }
      }
    }
  }
}

function findDarkCanvas(
  tokenMap: Map<string, FlattenedToken>
): { path: string; parsed: ParsedColor } | null {
  for (const candidate of DARK_CANVAS_CANDIDATES) {
    const entry = tokenMap.get(candidate);
    if (!entry) continue;
    const parsed = parseVisibleColor(resolveDarkMode(entry.token, tokenMap));
    if (parsed) {
      return { path: candidate, parsed };
    }
  }
  return null;
}

function checkDarkElevation(
  surfaces: ParsedSurface[],
  issues: Issue[]
): void {
  const rankMap = new Map<string, number>();
  ELEVATION_LADDER.forEach((seg, idx) => rankMap.set(seg, idx));

  const byRank = new Map<
    number,
    Array<{ entry: FlattenedToken; parsed: ParsedColor }>
  >();

  for (const s of surfaces) {
    if (!s.dark) continue;
    const lastSeg = s.entry.path.split(".").pop()?.toLowerCase() ?? "";
    const rank = rankMap.get(lastSeg);
    if (rank === undefined) continue;
    const bucket = byRank.get(rank);
    if (bucket) {
      bucket.push({ entry: s.entry, parsed: s.dark });
    } else {
      byRank.set(rank, [{ entry: s.entry, parsed: s.dark }]);
    }
  }

  const orderedRanks = Array.from(byRank.keys()).sort((a, b) => a - b);
  let prevStep: { entry: FlattenedToken; parsed: ParsedColor } | null = null;

  for (const rank of orderedRanks) {
    const bucket = byRank.get(rank);
    if (!bucket || bucket.length === 0) continue;

    for (const curr of bucket) {
      if (prevStep) {
        const prevL = prevStep.parsed.oklch.L;
        const currL = curr.parsed.oklch.L;
        if (currL <= prevL) {
          const targetL = Math.min(1, prevL + 0.03);
          const suggested = formatOklch(gamutMapOklch({
            L: targetL,
            C: curr.parsed.oklch.C,
            h: curr.parsed.oklch.h,
          }));
          issues.push({
            rule: "dark-elevation",
            severity: "error",
            path: curr.entry.path,
            message: `Dark elevation surface ${curr.entry.path} (L=${currL.toFixed(3)}) must be lighter than ${prevStep.entry.path} (L=${prevL.toFixed(3)}).`,
            fix: `Raise ${curr.entry.path} dark mode value to ${suggested} (L=${targetL.toFixed(3)}).`,
          });
        } else if (currL - prevL > DARK_ELEVATION_MAX_STEP_L) {
          const targetL = Math.min(1, prevL + 0.05);
          const suggested = formatOklch(gamutMapOklch({
            L: targetL,
            C: curr.parsed.oklch.C,
            h: curr.parsed.oklch.h,
          }));
          issues.push({
            rule: "dark-elevation",
            severity: "warning",
            path: curr.entry.path,
            message: `Dark elevation step from ${prevStep.entry.path} (L=${prevL.toFixed(3)}) to ${curr.entry.path} (L=${currL.toFixed(3)}) increases by ${(currL - prevL).toFixed(3)} L, above 0.080.`,
            fix: `Moderate ${curr.entry.path} dark mode lightness to ${suggested} (L=${targetL.toFixed(3)}, step <= 0.08 L).`,
          });
        }
      }
    }

    const firstInBucket = bucket[0];
    if (!firstInBucket) continue;
    // Advance reference to the surface token (preferring color.surface.* if both bg and surface share a rank).
    const preferred =
      bucket.find((b) => b.entry.path.startsWith("color.surface.")) ??
      firstInBucket;
    prevStep = preferred;
  }
}

function checkDarkChroma(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  issues: Issue[]
): void {
  for (const entry of flattened) {
    const isBrandOrAccent =
      entry.path === "color.accent" ||
      entry.path.startsWith("color.accent.") ||
      entry.path === "color.primary" ||
      entry.path.startsWith("color.primary.") ||
      entry.path === "color.brand" ||
      entry.path.startsWith("color.brand.");
    if (!isBrandOrAccent) continue;

    const isOnAccent =
      entry.path === "color.on-accent" ||
      entry.path.startsWith("color.on-accent.") ||
      entry.path.includes(".on-accent");
    if (isOnAccent) continue;

    const lightParsed = parseVisibleColor(entry.resolvedValue);
    const darkParsed = parseVisibleColor(
      resolveDarkMode(entry.token, tokenMap)
    );
    if (!lightParsed || !darkParsed) continue;

    const lightC = lightParsed.oklch.C;
    const darkC = darkParsed.oklch.C;
    if (darkC <= DARK_CHROMA_MIN_ACTIVE) continue;

    const exceedsRatio = darkC > DARK_CHROMA_RATIO_MAX * lightC;
    const exceedsAbs = darkC > DARK_CHROMA_ABS_MAX;

    if (exceedsRatio || exceedsAbs) {
      const targetC = Math.min(
        DARK_CHROMA_RATIO_MAX * lightC,
        DARK_CHROMA_ABS_MAX
      );
      const suggested = formatOklch(gamutMapOklch({
        L: darkParsed.oklch.L,
        C: targetC,
        h: darkParsed.oklch.h,
      }));
      issues.push({
        rule: "dark-chroma",
        severity: "warning",
        path: entry.path,
        message: `Dark mode chroma on ${entry.path} (C=${darkC.toFixed(3)}) should attenuate below 0.85x light chroma (${(DARK_CHROMA_RATIO_MAX * lightC).toFixed(3)}) and <= 0.200.`,
        fix: `Reduce ${entry.path} dark mode chroma to <= ${targetC.toFixed(3)} (e.g. ${suggested}).`,
      });
    }
  }
}

const ACCENT_ROOTS = ["color.accent", "color.primary", "color.brand", "color.link"];
const ACCENT_FILL_RE = /(^|[.-])(subtle|bg|background|surface|tint|tinted|container|muted|soft|weak|hover|pressed|active|disabled)($|[.-])/;
const ACCENT_FOREGROUND_RE = /(^|[.-])(text|fg|foreground|link|icon)($|[.-])/;

/**
 * Accent, brand and link colors on a dark canvas need enough lightness to
 * read: |Lc| >= 60 when used as text or icons, >= 30 as fills and marks.
 */
function checkDarkAccentLightness(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  canvas: { path: string; parsed: ParsedColor },
  issues: Issue[]
): void {
  const canvasRgb = parsedToRgb255(canvas.parsed);
  for (const entry of flattened) {
    const path = entry.path;
    if (!ACCENT_ROOTS.some((r) => path === r || path.startsWith(`${r}.`))) continue;
    if (path.includes("on-accent") || path.includes(".on-") || path.endsWith(".on")) continue;
    const suffix = path.split(".").slice(2).join(".");
    if (ACCENT_FILL_RE.test(suffix)) continue;

    // Without a dark override the light value renders in dark mode too.
    const dark = parseVisibleColor(resolveDarkMode(entry.token, tokenMap) ?? entry.resolvedValue);
    if (!dark || dark.alpha < 1) continue;
    const isForeground = path === "color.link" || ACCENT_FOREGROUND_RE.test(suffix);
    const tier: ApcaTier = isForeground ? "ui-text" : "spot";
    const minLc = APCA_MIN_LC[tier];
    const lc = apcaContrast(parsedToRgb255(dark), canvasRgb);
    if (Math.abs(lc) >= minLc) continue;

    const suggested = suggestContrastHex(dark.oklch, canvasRgb, canvas.parsed.oklch.L, tier);
    const use = isForeground ? "text and icons" : "fills and marks";
    issues.push({
      rule: "dark-accent-lightness",
      severity: "warning",
      path,
      message: `Dark mode ${path} (L=${dark.oklch.L.toFixed(3)}) is Lc ${formatLcDisplay(lc)} against ${canvas.path}, below ${minLc} for ${use}.`,
      fix: suggested
        ? `Raise ${path} dark mode lightness, for example ${suggested}; light-mode accents are usually too dark on a dark canvas.`
        : `Raise ${path} dark mode lightness to reach APCA |Lc| >= ${minLc} against ${canvas.path}.`,
    });
  }
}

/**
 * Run universal perceptual color checks (COL-01, COL-02) across flattened design tokens.
 */
export function colorTokenIssues(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>
): Issue[] {
  const issues: Issue[] = [];

  const ramps = extractRamps(flattened);
  checkRampLightnessAndHue(ramps, tokenMap, issues);
  checkRampAlignment(ramps, issues);
  checkGamut(flattened, tokenMap, issues);

  const surfaces: ParsedSurface[] = flattened
    .filter((t) => isSurfacePath(t.path))
    .map((entry) => {
      const light = parseVisibleColor(entry.resolvedValue);
      const dark = parseVisibleColor(resolveDarkMode(entry.token, tokenMap));
      return {
        entry,
        light,
        lightRgb: light ? parsedToRgb255(light) : null,
        dark,
        darkRgb: dark ? parsedToRgb255(dark) : null,
      };
    });

  checkApcaContrast(flattened, tokenMap, surfaces, issues);

  const darkCanvas = findDarkCanvas(tokenMap);
  if (darkCanvas && darkCanvas.parsed.oklch.L < DARK_CANVAS_MAX_L) {
    checkDarkElevation(surfaces, issues);
    checkDarkChroma(flattened, tokenMap, issues);
    checkDarkAccentLightness(flattened, tokenMap, darkCanvas, issues);
  }

  return issues;
}
