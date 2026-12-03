import type { Issue, IssueSeverity } from "../schema.js";
import {
  MAX_CRAFT_ISSUES_PER_RULE,
  metricsFor,
  type CraftBox,
  type CraftContext,
  type CraftDivider,
  type CraftFindings,
  type CraftText,
} from "./types.js";

const EPS = 1e-9;
const SAMPLE_MAX_CHARS = 40;

interface RuleOffender {
  severity: IssueSeverity;
  message: string;
  fix: string;
}

interface BodySummary {
  bodySize: number | null;
  bodySample: string;
  largestSize: number | null;
  largestSample: string;
  sizeBuckets: Map<number, CraftText[]>;
}

interface FamilyChars {
  family: string;
  chars: number;
  repText: string;
  repChars: number;
  onlyInControls: boolean;
}

function roundHalfPx(size: number): number {
  return Math.round(size * 2) / 2;
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

function formatPx(value: number): string {
  return `${formatNumber(value)}px`;
}

function quoteSample(raw: string): string {
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length <= SAMPLE_MAX_CHARS) {
    return `"${normalized}"`;
  }
  return `"${normalized.slice(0, SAMPLE_MAX_CHARS - 1)}…"`;
}

function normalizeTransform(transform: string): string {
  return transform.trim().toLowerCase();
}

function isMono(family: string): boolean {
  return /mono|code|courier/i.test(family);
}

function emitRule(
  rule: string,
  offenders: readonly RuleOffender[],
  ctx: CraftContext,
  out: Issue[]
): void {
  if (offenders.length === 0) {
    return;
  }

  const ordered = [...offenders].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1
  );
  const visible = ordered.slice(0, MAX_CRAFT_ISSUES_PER_RULE);
  const extra = ordered.length - visible.length;
  const whereSuffix =
    ctx.where.length === 0
      ? ""
      : /^\s/.test(ctx.where)
        ? ctx.where
        : ` ${ctx.where}`;

  for (let i = 0; i < visible.length; i++) {
    const item = visible[i];
    if (item === undefined) {
      continue;
    }
    const moreSuffix =
      i === visible.length - 1 && extra > 0 ? ` (and ${extra} more)` : "";
    out.push({
      rule,
      severity: item.severity,
      path: ctx.path,
      message: `${item.message}${moreSuffix}${whereSuffix}`,
      fix: item.fix,
    });
  }
}

function summarizeSizes(texts: readonly CraftText[]): BodySummary {
  const sizeBuckets = new Map<number, CraftText[]>();
  const charsBySize = new Map<number, number>();
  const repBySize = new Map<number, { text: string; chars: number }>();

  for (const t of texts) {
    if (!Number.isFinite(t.size) || t.size <= 0) {
      continue;
    }
    const size = roundHalfPx(t.size);
    const bucket = sizeBuckets.get(size);
    if (bucket !== undefined) {
      bucket.push(t);
    } else {
      sizeBuckets.set(size, [t]);
    }

    const chars = Math.max(0, t.chars);
    charsBySize.set(size, (charsBySize.get(size) ?? 0) + chars);

    const prevRep = repBySize.get(size);
    if (prevRep === undefined || chars > prevRep.chars) {
      repBySize.set(size, { text: t.text, chars });
    }
  }

  let bodySize: number | null = null;
  let maxChars = -1;
  let largestSize: number | null = null;

  for (const [size, totalChars] of charsBySize) {
    if (totalChars > maxChars) {
      maxChars = totalChars;
      bodySize = size;
    }
    if (largestSize === null || size > largestSize) {
      largestSize = size;
    }
  }

  const bodySample =
    bodySize !== null ? (repBySize.get(bodySize)?.text ?? "") : "";
  const largestSample =
    largestSize !== null ? (repBySize.get(largestSize)?.text ?? "") : "";

  return {
    bodySize,
    bodySample,
    largestSize,
    largestSample,
    sizeBuckets,
  };
}

function checkScaleStep(
  sizeBuckets: Map<number, CraftText[]>,
  ctx: CraftContext,
  out: Issue[]
): void {
  const sizes = Array.from(sizeBuckets.keys()).sort((a, b) => a - b);
  const offenders: RuleOffender[] = [];

  for (let i = 0; i < sizes.length - 1; i++) {
    const s1 = sizes[i];
    const s2 = sizes[i + 1];
    if (s1 === undefined || s2 === undefined || s1 <= 0) {
      continue;
    }
    const group1 = sizeBuckets.get(s1);
    const group2 = sizeBuckets.get(s2);
    if (group1 === undefined || group2 === undefined) {
      continue;
    }

    let match: { t1: CraftText; t2: CraftText } | null = null;
    for (const t1 of group1) {
      const tr1 = normalizeTransform(t1.transform);
      for (const t2 of group2) {
        if (
          t1.weight === t2.weight &&
          tr1 === normalizeTransform(t2.transform)
        ) {
          match = { t1, t2 };
          break;
        }
      }
      if (match !== null) {
        break;
      }
    }

    if (match === null) {
      continue;
    }

    const ratio = s2 / s1;
    if (ratio < 1.125 - EPS) {
      offenders.push({
        severity: "error",
        message: `Scale step between ${formatPx(s1)} (${quoteSample(match.t1.text)}) and ${formatPx(s2)} (${quoteSample(match.t2.text)}) has ratio ${ratio.toFixed(2)} (< 1.13)`,
        fix: "Increase font-size on the larger step so the ratio is at least 1.25 (hard floor 1.125), or separate with font-weight or text-transform.",
      });
    } else if (ratio < 1.25 - EPS) {
      offenders.push({
        severity: "warning",
        message: `Scale step between ${formatPx(s1)} (${quoteSample(match.t1.text)}) and ${formatPx(s2)} (${quoteSample(match.t2.text)}) has ratio ${ratio.toFixed(2)} (< 1.25)`,
        fix: "Increase font-size on the larger step to at least 1.25x, or differentiate with font-weight or text-transform.",
      });
    }
  }

  emitRule("typ-scale-step", offenders, ctx, out);
}

function checkBodyMin(
  summary: BodySummary,
  ctx: CraftContext,
  out: Issue[]
): void {
  if (summary.bodySize === null || summary.bodySize >= 12) {
    return;
  }
  emitRule(
    "typ-body-min",
    [
      {
        severity: "error",
        message: `Body font size ${formatPx(summary.bodySize)} (${quoteSample(summary.bodySample)}) is below 12px`,
        fix: "Increase body font-size to at least 12px (14px–16px recommended).",
      },
    ],
    ctx,
    out
  );
}

function checkHeroRatio(
  summary: BodySummary,
  ctx: CraftContext,
  out: Issue[]
): void {
  if (
    !ctx.isScreen ||
    ctx.resolved !== undefined ||
    summary.bodySize === null ||
    summary.bodySize <= 0 ||
    summary.largestSize === null
  ) {
    return;
  }

  const ratio = summary.largestSize / summary.bodySize;
  if (ratio < 1.5 - EPS) {
    emitRule(
      "typ-hero-ratio",
      [
        {
          severity: "warning",
          message: `Hero-to-body size ratio ${ratio.toFixed(2)} (${formatPx(summary.largestSize)} ${quoteSample(summary.largestSample)} / ${formatPx(summary.bodySize)} ${quoteSample(summary.bodySample)}) is below 1.50`,
          fix: "Raise the hero display font-size so the largest size is at least 1.5x the body size.",
        },
      ],
      ctx,
      out
    );
  }
}

function checkTracking(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    if (!Number.isFinite(t.size) || t.size <= 0) {
      continue;
    }
    const size = roundHalfPx(t.size);
    const transform = normalizeTransform(t.transform);

    if (size >= 36 && t.letterSpacingEm > 0.001) {
      offenders.push({
        severity: "error",
        message: `Display text ${quoteSample(t.text)} (${formatPx(size)}) has positive letter-spacing ${t.letterSpacingEm.toFixed(2)}em`,
        fix: "Set letter-spacing to 0em or slightly negative (-0.01em to -0.03em) on display text >= 36px.",
      });
    } else if (
      size >= 14 &&
      size <= 18 &&
      transform === "none" &&
      t.chars > 40 &&
      t.letterSpacingEm > 0.05
    ) {
      offenders.push({
        severity: "error",
        message: `Body text ${quoteSample(t.text)} (${formatPx(size)}, ${t.chars} chars) has loose letter-spacing ${t.letterSpacingEm.toFixed(2)}em (> 0.05em)`,
        fix: "Reduce letter-spacing to between -0.02em and 0.03em on body prose.",
      });
    } else if (transform === "uppercase" && t.letterSpacingEm < 0.04) {
      offenders.push({
        severity: "warning",
        message: `Uppercase text ${quoteSample(t.text)} has tight letter-spacing ${t.letterSpacingEm.toFixed(2)}em (< 0.04em)`,
        fix: "Increase letter-spacing to at least 0.04em (0.05em–0.10em recommended) when text-transform is uppercase.",
      });
    }
  }

  emitRule("typ-tracking", offenders, ctx, out);
}

function checkLeading(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    if (
      t.lines < 2 ||
      !Number.isFinite(t.size) ||
      t.size <= 0 ||
      !Number.isFinite(t.lineHeight)
    ) {
      continue;
    }
    const size = roundHalfPx(t.size);
    const ratio = t.lineHeight / t.size;

    if (size >= 14 && size <= 18) {
      if (ratio < 1.3 - EPS) {
        offenders.push({
          severity: "error",
          message: `Body text ${quoteSample(t.text)} (${formatPx(size)}) has tight line-height ratio ${ratio.toFixed(2)} (< 1.30)`,
          fix: "Increase line-height to 1.35–1.65 (unitless) for body text.",
        });
      } else if (ratio > 1.85 + EPS) {
        offenders.push({
          severity: "error",
          message: `Body text ${quoteSample(t.text)} (${formatPx(size)}) has excessive line-height ratio ${ratio.toFixed(2)} (> 1.85)`,
          fix: "Reduce line-height to 1.35–1.65 (unitless) for body text.",
        });
      }
    } else if (size >= 36 && ratio > 1.25 + EPS) {
      offenders.push({
        severity: "warning",
        message: `Display text ${quoteSample(t.text)} (${formatPx(size)}) has loose line-height ratio ${ratio.toFixed(2)} (> 1.25)`,
        fix: "Tighten display line-height to 0.98–1.18 (unitless).",
      });
    }
  }

  emitRule("typ-leading", offenders, ctx, out);
}

function checkCapsBodyAndJustify(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const capsOffenders: RuleOffender[] = [];
  const justifyOffenders: RuleOffender[] = [];

  for (const t of texts) {
    if (t.chars <= 120) {
      continue;
    }
    if (normalizeTransform(t.transform) === "uppercase") {
      capsOffenders.push({
        severity: "error",
        message: `Long text ${quoteSample(t.text)} (${t.chars} chars) uses uppercase transform`,
        fix: "Set text-transform: none for copy longer than 120 characters.",
      });
    }
    if (t.align.trim().toLowerCase() === "justify") {
      justifyOffenders.push({
        severity: "error",
        message: `Long text ${quoteSample(t.text)} (${t.chars} chars) uses justified alignment`,
        fix: "Change text-align from justify to start or left for prose longer than 120 characters.",
      });
    }
  }

  emitRule("typ-caps-body", capsOffenders, ctx, out);
  emitRule("typ-justify", justifyOffenders, ctx, out);
}

/** Centered body text longer than this many lines or characters reads as a ragged wall. */
export const CENTERED_MAX_LINES = 3;
export const CENTERED_MAX_CHARS = 200;
const CENTERED_MAX_SIZE_PX = 20;

function checkCenteredLong(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    if (t.align.trim().toLowerCase() !== "center") {
      continue;
    }
    if (!Number.isFinite(t.size) || t.size <= 0 || t.size > CENTERED_MAX_SIZE_PX) {
      continue;
    }
    if (t.lines <= CENTERED_MAX_LINES && t.chars <= CENTERED_MAX_CHARS) {
      continue;
    }
    offenders.push({
      severity: "warning",
      message: `Centered text ${quoteSample(t.text)} runs ${t.lines} lines (${t.chars} chars); centered copy past ${CENTERED_MAX_LINES} lines or ${CENTERED_MAX_CHARS} chars has no fixed edge to return to`,
      fix: "Set text-align: start on body copy longer than 3 lines, and keep centering for headings, short subheads and single-line CTAs.",
    });
  }

  emitRule("typ-centered-long", offenders, ctx, out);
}

function checkTabularNums(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    if (
      t.isData &&
      t.isNumeric &&
      !isMono(t.family) &&
      !t.numeric.toLowerCase().includes("tabular-nums")
    ) {
      offenders.push({
        severity: "error",
        message: `Numeric data ${quoteSample(t.text)} (${t.family}) lacks tabular-nums`,
        fix: "Set font-variant-numeric: tabular-nums on numeric cells, timestamps, and KPIs.",
      });
    }
  }

  emitRule("typ-tabular-nums", offenders, ctx, out);
}

function checkFamiliesAndXHeight(
  texts: readonly CraftText[],
  boxes: readonly CraftBox[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const boxById = new Map<number, CraftBox>();
  for (const box of boxes) {
    boxById.set(box.id, box);
  }

  const nonMonoByKey = new Map<string, FamilyChars>();

  for (const t of texts) {
    const raw = t.family.trim();
    if (raw.length === 0 || isMono(raw)) {
      continue;
    }
    const key = raw.toLowerCase();
    const chars = Math.max(0, t.chars);
    const isControl =
      t.boxId !== null && boxById.get(t.boxId)?.isControl === true;
    const existing = nonMonoByKey.get(key);
    if (existing !== undefined) {
      existing.chars += chars;
      existing.onlyInControls = existing.onlyInControls && isControl;
      if (chars > existing.repChars) {
        existing.repText = t.text;
        existing.repChars = chars;
      }
    } else {
      nonMonoByKey.set(key, {
        family: raw,
        chars,
        repText: t.text,
        repChars: chars,
        onlyInControls: isControl,
      });
    }
  }

  const families = Array.from(nonMonoByKey.values());
  if (families.length > 2) {
    const names = families.map((f) => f.family).join(", ");
    const sample = families[0]?.repText ?? "";
    const controlOnly = families.filter((f) => f.onlyInControls);
    const controlNote =
      controlOnly.length > 0
        ? `; ${controlOnly.map((f) => f.family).join(", ")} appears only in controls`
        : "";
    const fix =
      controlOnly.length > 0
        ? "Set font: inherit on button, input, select and textarea"
        : "Consolidate font-family declarations to at most 2 non-monospace families.";
    emitRule(
      "typ-families",
      [
        {
          severity: "error",
          message: `Found ${families.length} non-monospace font families (${names}; e.g. ${quoteSample(sample)}${controlNote}), exceeding the limit of 2`,
          fix,
        },
      ],
      ctx,
      out
    );
  }

  const byChars = [...families].sort((a, b) => b.chars - a.chars);
  const first = byChars[0];
  const second = byChars[1];
  if (first !== undefined && second !== undefined) {
    const m1 = metricsFor(ctx, first.family);
    const m2 = metricsFor(ctx, second.family);
    const diff = Math.abs(m1.xHeightRatio - m2.xHeightRatio);
    if (diff > 0.08 + EPS) {
      emitRule(
        "typ-xheight-pair",
        [
          {
            severity: "warning",
            message: `Font pair ${first.family} (x-height ${m1.xHeightRatio.toFixed(2)}, ${quoteSample(first.repText)}) and ${second.family} (x-height ${m2.xHeightRatio.toFixed(2)}, ${quoteSample(second.repText)}) differ by ${diff.toFixed(2)} (> 0.08)`,
            fix: "Apply font-size-adjust to normalize x-height or pair families whose x-height ratios differ by at most 0.08.",
          },
        ],
        ctx,
        out
      );
    }
  }
}

function checkOpticalSizing(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const seen = new Set<string>();
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    const family = t.family.trim();
    if (family.length === 0) {
      continue;
    }
    const key = family.toLowerCase();
    if (seen.has(key)) {
      continue;
    }
    if (
      metricsFor(ctx, family).hasOpsz &&
      t.opticalSizing.trim().toLowerCase() === "none"
    ) {
      seen.add(key);
      offenders.push({
        severity: "warning",
        message: `Text ${quoteSample(t.text)} uses variable font ${family} with font-optical-sizing: none`,
        fix: `Set font-optical-sizing: auto on elements using ${family}.`,
      });
    }
  }

  emitRule("typ-optical-sizing", offenders, ctx, out);
}

function checkHighContrastBody(
  texts: readonly CraftText[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const t of texts) {
    if (!Number.isFinite(t.size) || t.size <= 0) {
      continue;
    }
    const size = roundHalfPx(t.size);
    if (
      size < 18 &&
      t.chars > 40 &&
      metricsFor(ctx, t.family).strokeContrast === "high"
    ) {
      offenders.push({
        severity: "error",
        message: `Body text ${quoteSample(t.text)} (${formatPx(size)}, ${t.chars} chars) uses high-contrast typeface ${t.family}`,
        fix: "Change font-family to a low- or medium-contrast face below 18px, or increase font-size to at least 18px.",
      });
    }
  }

  emitRule("typ-high-contrast-body", offenders, ctx, out);
}

function checkDividerInset(
  dividers: readonly CraftDivider[],
  ctx: CraftContext,
  out: Issue[]
): void {
  const offenders: RuleOffender[] = [];

  for (const d of dividers) {
    if (
      !d.inHomogeneousList ||
      d.textStartX === null ||
      d.x <= d.containerX + 1
    ) {
      continue;
    }
    const diff = Math.abs(d.x - d.textStartX);
    if (diff >= 3 - EPS && diff <= 12 + EPS) {
      offenders.push({
        severity: "error",
        message: `Inset list divider at x=${formatPx(d.x)} (y=${formatPx(d.y)}) misses text start at ${formatPx(d.textStartX)} by ${formatPx(diff)}`,
        fix: "Align the divider start (margin-inline-start) with the text start, or make it full-bleed (margin-inline: 0) for section boundaries.",
      });
    }
  }

  emitRule("spa-divider-inset", offenders, ctx, out);
}

/**
 * Evaluates TYP-01, TYP-02, TYP-03, and SPA-08 inset list divider craft rules.
 */
export function typeIssues(
  findings: CraftFindings,
  ctx: CraftContext
): Issue[] {
  const issues: Issue[] = [];
  const summary = summarizeSizes(findings.texts);

  checkScaleStep(summary.sizeBuckets, ctx, issues);
  checkBodyMin(summary, ctx, issues);
  checkHeroRatio(summary, ctx, issues);
  checkTracking(findings.texts, ctx, issues);
  checkLeading(findings.texts, ctx, issues);
  checkCapsBodyAndJustify(findings.texts, ctx, issues);
  checkCenteredLong(findings.texts, ctx, issues);
  checkTabularNums(findings.texts, ctx, issues);
  checkFamiliesAndXHeight(findings.texts, findings.boxes, ctx, issues);
  checkOpticalSizing(findings.texts, ctx, issues);
  checkHighContrastBody(findings.texts, ctx, issues);
  checkDividerInset(findings.dividers, ctx, issues);

  return issues;
}
