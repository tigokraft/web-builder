import type { AntiReference, Issue, IssueSeverity } from "./schema.js";
import type { ResolvedArtDirection, SlopPatternId } from "./art-direction.js";
import type { MeasuredLayout } from "./metrics.js";

export interface SlopFindings {
  sideTabStripes: Array<{ text: string; widthPx: number; chroma: number }>;
  glowShadows: Array<{ text: string; chroma: number }>;
  gradientText: Array<{ text: string }>;
  eyebrowNumbers: Array<{ text: string }>;
  trailingArrows: Array<{ text: string }>;
  spacingValues: number[];
  spacedElementCount: number;
  threeColumnRows: Array<{ sectionIndex: number }>;
  exceptions: Array<{ kind: string; text: string }>;
}

export const EMPTY_SLOP_FINDINGS: SlopFindings = {
  sideTabStripes: [],
  glowShadows: [],
  gradientText: [],
  eyebrowNumbers: [],
  trailingArrows: [],
  spacingValues: [],
  spacedElementCount: 0,
  threeColumnRows: [],
  exceptions: [],
};

export const ART_EXCEPTION_KINDS = [
  "focal-bleed",
  "scale-rupture",
  "asymmetric-overlap",
] as const;

export interface SlopIssueOptions {
  path: string;
  where: string;
  isScreen: boolean;
  banned?: readonly SlopPatternId[];
  antiReferences?: readonly AntiReference[];
  allowEyebrowNumbers?: boolean;
  exceptionBudget?: number;
}

const MAX_QUOTED_SAMPLES = 3;
const MAX_SAMPLE_LENGTH = 40;

function truncateSample(raw: string): string {
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length <= MAX_SAMPLE_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_SAMPLE_LENGTH - 1)}…`;
}

function formatSamples(items: ReadonlyArray<{ text: string }>): string {
  const quoted = items
    .map((item) => truncateSample(item.text))
    .filter((text) => text.length > 0)
    .slice(0, MAX_QUOTED_SAMPLES)
    .map((text) => `"${text}"`);

  if (quoted.length === 0) {
    return "";
  }
  return ` (${quoted.join(", ")})`;
}

interface PatternMeta {
  rule: string;
  severity: IssueSeverity;
  antiRefSuffix: string;
}

function resolvePatternMeta(
  patternId: SlopPatternId,
  options: SlopIssueOptions
): PatternMeta {
  const rule = `slop-${patternId}`;
  const isBanned = options.banned?.includes(patternId) ?? false;
  const matchingLabels: string[] = [];

  for (const ref of options.antiReferences ?? []) {
    const matches = ref.forbiddenTraits.some(
      (trait) => trait === patternId || trait === rule
    );
    if (matches && !matchingLabels.includes(ref.label)) {
      matchingLabels.push(ref.label);
    }
  }

  const severity: IssueSeverity =
    isBanned || matchingLabels.length > 0 ? "error" : "warning";
  const antiRefSuffix =
    matchingLabels.length > 0
      ? ` (anti-reference: ${matchingLabels.join(", ")})`
      : "";

  return { rule, severity, antiRefSuffix };
}

/**
 * Turns Layer 2 AI-slop and exception-budget findings into validator issues.
 */
export function slopIssues(
  findings: SlopFindings,
  options: SlopIssueOptions
): Issue[] {
  const issues: Issue[] = [];
  const wherePart = options.where ? ` ${options.where}` : "";

  if (findings.sideTabStripes.length > 0) {
    const meta = resolvePatternMeta("side-tab-stripe", options);
    issues.push({
      rule: meta.rule,
      severity: meta.severity,
      path: options.path,
      message: `${findings.sideTabStripes.length} element(s) use a thick colored side-tab stripe${formatSamples(findings.sideTabStripes)}${wherePart}${meta.antiRefSuffix}.`,
      fix: "Drop the colored side stripe; separate cards with spacing, a hairline or a tonal surface.",
    });
  }

  if (findings.glowShadows.length > 0) {
    const meta = resolvePatternMeta("glow-shadow", options);
    issues.push({
      rule: meta.rule,
      severity: meta.severity,
      path: options.path,
      message: `${findings.glowShadows.length} element(s) use a chromatic glow shadow${formatSamples(findings.glowShadows)}${wherePart}${meta.antiRefSuffix}.`,
      fix: "Use a neutral shadow or none.",
    });
  }

  if (findings.gradientText.length > 0) {
    const meta = resolvePatternMeta("gradient-text", options);
    issues.push({
      rule: meta.rule,
      severity: meta.severity,
      path: options.path,
      message: `${findings.gradientText.length} element(s) use gradient-clipped text${formatSamples(findings.gradientText)}${wherePart}${meta.antiRefSuffix}.`,
      fix: "Solid text color; express emphasis with size, weight or the accent.",
    });
  }

  if (
    !options.allowEyebrowNumbers &&
    (findings.eyebrowNumbers.length > 0 || findings.trailingArrows.length > 0)
  ) {
    const meta = resolvePatternMeta("eyebrow-number", options);
    const combined = [...findings.eyebrowNumbers, ...findings.trailingArrows];
    issues.push({
      rule: meta.rule,
      severity: meta.severity,
      path: options.path,
      message: `${combined.length} element(s) use numbered eyebrows or decorative trailing arrows${formatSamples(combined)}${wherePart}${meta.antiRefSuffix}.`,
      fix: "Remove numbered eyebrows and decorative arrows unless the brief asked for them.",
    });
  }

  if (
    options.isScreen &&
    findings.spacedElementCount >= 12 &&
    findings.spacingValues.length <= 3
  ) {
    const meta = resolvePatternMeta("monotonous-spacing", options);
    const valuesText =
      findings.spacingValues.length > 0
        ? findings.spacingValues.map((v) => `${v}px`).join(", ")
        : "none";
    issues.push({
      rule: meta.rule,
      severity: meta.severity,
      path: options.path,
      message: `Monotonous spacing across ${findings.spacedElementCount} elements using only [${valuesText}]${wherePart}${meta.antiRefSuffix}.`,
      fix: "Use a spacing scale with distinct steps for inside components, between groups and between sections.",
    });
  }

  if (options.isScreen && findings.threeColumnRows.length >= 2) {
    const indices = Array.from(
      new Set(findings.threeColumnRows.map((row) => row.sectionIndex))
    ).sort((a, b) => a - b);

    const consecutivePairs: string[] = [];
    for (let i = 1; i < indices.length; i++) {
      const prev = indices[i - 1];
      const curr = indices[i];
      if (prev !== undefined && curr !== undefined && curr === prev + 1) {
        consecutivePairs.push(`${prev} & ${curr}`);
      }
    }

    if (consecutivePairs.length > 0) {
      const meta = resolvePatternMeta("repeated-3col-cards", options);
      issues.push({
        rule: meta.rule,
        severity: meta.severity,
        path: options.path,
        message: `Repeated 3-column card rows in consecutive sections (${consecutivePairs.join(", ")})${wherePart}${meta.antiRefSuffix}.`,
        fix: "Vary the structure of adjacent sections.",
      });
    }
  }

  if (options.exceptionBudget !== undefined) {
    if (findings.exceptions.length > options.exceptionBudget) {
      issues.push({
        rule: "drift-exception-budget",
        severity: "error",
        path: options.path,
        message: `Found ${findings.exceptions.length} art-direction exception(s)${formatSamples(findings.exceptions)}${wherePart}, exceeding budget ${options.exceptionBudget}.`,
        fix: `Keep at most ${options.exceptionBudget} data-art-exception element(s) on this screen.`,
      });
    }

    const allowedKinds = new Set<string>(ART_EXCEPTION_KINDS);
    const unknownByKind = new Map<
      string,
      Array<{ kind: string; text: string }>
    >();

    for (const exc of findings.exceptions) {
      if (!allowedKinds.has(exc.kind)) {
        const list = unknownByKind.get(exc.kind);
        if (list) {
          list.push(exc);
        } else {
          unknownByKind.set(exc.kind, [exc]);
        }
      }
    }

    for (const [kind, items] of unknownByKind) {
      issues.push({
        rule: "drift-exception-kind",
        severity: "warning",
        path: options.path,
        message: `Unknown data-art-exception kind "${kind}"${formatSamples(items)}${wherePart}; expected one of ${ART_EXCEPTION_KINDS.join(", ")}.`,
        fix: `Use one of ${ART_EXCEPTION_KINDS.join(", ")} or remove data-art-exception.`,
      });
    }
  }

  return issues;
}

/**
 * Layer 1 spec-drift check comparing measured display-to-body type ratio
 * against the art direction's locked h1ToBodyMinRatio.
 */
export function specDriftIssues(
  layout: MeasuredLayout,
  resolved: ResolvedArtDirection,
  options: { path: string; where: string }
): Issue[] {
  const lengthBySize = new Map<number, number>();

  for (const el of layout.elements) {
    if (
      el.kind !== "text" ||
      typeof el.fontSize !== "number" ||
      !Number.isFinite(el.fontSize) ||
      el.fontSize <= 0
    ) {
      continue;
    }
    const len = el.text?.length ?? 1;
    lengthBySize.set(el.fontSize, (lengthBySize.get(el.fontSize) ?? 0) + len);
  }

  if (lengthBySize.size < 2) {
    return [];
  }

  const sortedSizes = Array.from(lengthBySize.keys()).sort((a, b) => a - b);
  const firstSize = sortedSizes[0];
  const displaySize = sortedSizes[sortedSizes.length - 1];
  if (firstSize === undefined || displaySize === undefined) {
    return [];
  }

  let bodySize = firstSize;
  let maxLength = lengthBySize.get(firstSize) ?? 0;

  for (const size of sortedSizes) {
    const totalLength = lengthBySize.get(size) ?? 0;
    if (totalLength > maxLength) {
      maxLength = totalLength;
      bodySize = size;
    }
  }

  if (bodySize <= 0) {
    return [];
  }

  const ratio = displaySize / bodySize;
  const minRatio = resolved.typography.h1ToBodyMinRatio;

  if (ratio < minRatio) {
    const wherePart = options.where ? ` ${options.where}` : "";
    return [
      {
        rule: "drift-spec",
        severity: "warning",
        path: options.path,
        message: `Display-to-body type ratio ${ratio.toFixed(2)} (${displaySize}px / ${bodySize}px)${wherePart} is below the locked minimum ${minRatio} for posture "${resolved.meta.posture}".`,
        fix: "Raise the display size or lower the body size to restore the locked ratio.",
      },
    ];
  }

  return [];
}
