import type { Issue } from "../schema.js";
import { rgbToOklch } from "./oklch.js";

export const VIVID_CHROMA_MIN = 0.12;
export const NEUTRAL_CHROMA_MAX = 0.03;
export const DEFAULT_MAX_VIVID_ERROR_PCT = 15;
export const DEFAULT_MAX_VIVID_WARN_PCT = 10;
export const DEFAULT_MIN_NEUTRAL_WARN_PCT = 60;
export const DEFAULT_MAX_COLORFULNESS = 82;

const ALPHA_THRESHOLD = 128;
const PIXEL_CACHE_LIMIT = 4096;

export interface PixelStats {
  vividShare: number;
  neutralShare: number;
  colorfulness: number;
  sampled: number;
}

export interface ComputePixelStatsOptions {
  maxHeight?: number | undefined;
  step?: number | undefined;
}

export interface PixelCaps {
  maxVividAreaPct?: number | undefined;
  maxColorfulness?: number | undefined;
}

export interface PixelIssueContext {
  path: string;
  where: string;
}

/**
 * Samples RGBA image pixels up to maxHeight and computes vivid share
 * (OKLCH C >= 0.12), neutral share (C < 0.03), and Hasler-Susstrunk M.
 */
export function computePixelStats(
  data: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  options?: ComputePixelStatsOptions
): PixelStats {
  if (width <= 0 || height <= 0 || data.length < 4) {
    return { vividShare: 0, neutralShare: 0, colorfulness: 0, sampled: 0 };
  }

  const rawStep = options?.step ?? 2;
  const step =
    Number.isFinite(rawStep) && rawStep >= 1 ? Math.floor(rawStep) : 1;

  const rawMaxHeight = options?.maxHeight;
  const rowLimit =
    rawMaxHeight !== undefined && Number.isFinite(rawMaxHeight)
      ? Math.min(height, Math.max(0, Math.floor(rawMaxHeight)))
      : height;

  if (rowLimit <= 0) {
    return { vividShare: 0, neutralShare: 0, colorfulness: 0, sampled: 0 };
  }

  // 0 = mid-chroma (0.03 <= C < 0.12), 1 = vivid (C >= 0.12), 2 = neutral (C < 0.03)
  const cache = new Map<number, 0 | 1 | 2>();

  let sampled = 0;
  let vividCount = 0;
  let neutralCount = 0;

  let meanRg = 0;
  let m2Rg = 0;
  let meanYb = 0;
  let m2Yb = 0;

  for (let y = 0; y < rowLimit; y += step) {
    const rowOffset = y * width;
    for (let x = 0; x < width; x += step) {
      const idx = (rowOffset + x) * 4;
      if (idx + 3 >= data.length) {
        break;
      }

      const a = data[idx + 3] ?? 0;
      if (a < ALPHA_THRESHOLD) {
        continue;
      }

      const r = data[idx] ?? 0;
      const g = data[idx + 1] ?? 0;
      const b = data[idx + 2] ?? 0;

      sampled += 1;

      const key = (r << 16) | (g << 8) | b;
      let cls = cache.get(key);
      if (cls === undefined) {
        const { C } = rgbToOklch({ r: r / 255, g: g / 255, b: b / 255 });
        cls = C >= VIVID_CHROMA_MIN ? 1 : C < NEUTRAL_CHROMA_MAX ? 2 : 0;
        if (cache.size < PIXEL_CACHE_LIMIT) {
          cache.set(key, cls);
        }
      }

      if (cls === 1) {
        vividCount += 1;
      } else if (cls === 2) {
        neutralCount += 1;
      }

      const rg = r - g;
      const yb = 0.5 * (r + g) - b;

      const deltaRg = rg - meanRg;
      meanRg += deltaRg / sampled;
      m2Rg += deltaRg * (rg - meanRg);

      const deltaYb = yb - meanYb;
      meanYb += deltaYb / sampled;
      m2Yb += deltaYb * (yb - meanYb);
    }
  }

  if (sampled === 0) {
    return { vividShare: 0, neutralShare: 0, colorfulness: 0, sampled: 0 };
  }

  const varRg = Math.max(0, m2Rg) / sampled;
  const varYb = Math.max(0, m2Yb) / sampled;
  const colorfulness =
    Math.sqrt(varRg + varYb) +
    0.3 * Math.sqrt(meanRg * meanRg + meanYb * meanYb);

  return {
    vividShare: vividCount / sampled,
    neutralShare: neutralCount / sampled,
    colorfulness,
    sampled,
  };
}

/**
 * Evaluates COL-03 pixel area and colorfulness budgets against guardrail caps
 * or universal defaults.
 */
export function pixelIssues(
  stats: PixelStats,
  caps: PixelCaps,
  ctx: PixelIssueContext
): Issue[] {
  if (stats.sampled <= 0) {
    return [];
  }

  const issues: Issue[] = [];
  const whereSuffix = ctx.where ? ` ${ctx.where}` : "";
  const vividPct = stats.vividShare * 100;
  const neutralPct = stats.neutralShare * 100;

  if (caps.maxVividAreaPct !== undefined) {
    if (vividPct > caps.maxVividAreaPct) {
      issues.push({
        rule: "color-vivid-area",
        severity: "error",
        path: ctx.path,
        message: `Vivid pixels cover ${vividPct.toFixed(1)}% of the rendered viewport${whereSuffix}, exceeding the ${caps.maxVividAreaPct.toFixed(1)}% cap.`,
        fix: `Reduce vivid accent fills, saturated backgrounds, or imagery to keep vivid pixels at or below ${caps.maxVividAreaPct.toFixed(1)}%.`,
      });
    }
  } else {
    if (vividPct > DEFAULT_MAX_VIVID_ERROR_PCT) {
      issues.push({
        rule: "color-vivid-area",
        severity: "error",
        path: ctx.path,
        message: `Vivid pixels cover ${vividPct.toFixed(1)}% of the rendered viewport${whereSuffix}, exceeding the ${DEFAULT_MAX_VIVID_ERROR_PCT.toFixed(1)}% limit.`,
        fix: `Reduce vivid accent fills, saturated backgrounds, or imagery to keep vivid pixels at or below ${DEFAULT_MAX_VIVID_ERROR_PCT.toFixed(1)}%.`,
      });
    } else if (vividPct > DEFAULT_MAX_VIVID_WARN_PCT) {
      issues.push({
        rule: "color-vivid-area",
        severity: "warning",
        path: ctx.path,
        message: `Vivid pixels cover ${vividPct.toFixed(1)}% of the rendered viewport${whereSuffix}, above the ${DEFAULT_MAX_VIVID_WARN_PCT.toFixed(1)}% target.`,
        fix: `Reduce vivid accent fills, saturated backgrounds, or imagery to keep vivid pixels at or below ${DEFAULT_MAX_VIVID_WARN_PCT.toFixed(1)}%.`,
      });
    }

    if (neutralPct < DEFAULT_MIN_NEUTRAL_WARN_PCT) {
      issues.push({
        rule: "color-vivid-area",
        severity: "warning",
        path: ctx.path,
        message: `Neutral pixels cover ${neutralPct.toFixed(1)}% of the rendered viewport${whereSuffix}, below the ${DEFAULT_MIN_NEUTRAL_WARN_PCT.toFixed(1)}% minimum.`,
        fix: `Expand neutral surfaces and reduce saturated backgrounds, accent fills, or imagery so at least ${DEFAULT_MIN_NEUTRAL_WARN_PCT.toFixed(1)}% of pixels stay neutral.`,
      });
    }
  }

  const maxM = caps.maxColorfulness ?? DEFAULT_MAX_COLORFULNESS;
  if (stats.colorfulness > maxM) {
    issues.push({
      rule: "color-colorfulness",
      severity: "error",
      path: ctx.path,
      message: `Hasler-Susstrunk colorfulness M is ${stats.colorfulness.toFixed(1)}${whereSuffix}, exceeding the ${maxM.toFixed(1)} limit.`,
      fix: `Reduce saturated backgrounds, accent fills, or vivid imagery to bring colorfulness M at or below ${maxM.toFixed(1)}.`,
    });
  }

  return issues;
}
