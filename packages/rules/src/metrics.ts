import type { Issue, IssueSeverity } from "./schema.js";

export type MeasuredElement = {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "text" | "media" | "box";
  fontSize?: number;
  color?: string;
  text?: string;
};

export type MeasuredSection = {
  id: string;
  top: number;
  height: number;
  contentLeft: number | null;
  contentRight: number | null;
};

export type MeasuredLayout = {
  viewport: {
    width: number;
    height: number;
  };
  documentHeight: number;
  elements: MeasuredElement[];
  sections?: MeasuredSection[];
};

export type LayoutBand = {
  index: number;
  top: number;
  bottom: number;
  whitespaceRatio: number;
  textInkRatio: number;
  mediaRatio: number;
  distinctFontSizes: number;
  alignmentEdges: number;
  distinctColors: number;
  fontSizes: number[];
  edges: number[];
};

export type LayoutMetrics = {
  whitespaceRatio: number;
  textInkRatio?: number;
  mediaRatio?: number;
  distinctFontSizes: number;
  alignmentEdges: number;
  distinctColors: number;
  fontSizes: number[];
  edges: number[];
  bands?: LayoutBand[];
  sections?: MeasuredSection[];
  viewport?: {
    width: number;
    height: number;
  };
};

export type LayoutProfileName = "marketing" | "dashboard" | "mobile";

export type LayoutProfileValues = {
  minWhitespaceRatio: number;
  firstViewportMinWhitespaceRatio: number;
  maxWhitespaceRatio: number;
  maxDistinctFontSizes: number;
  maxAlignmentEdges: number;
  maxDistinctColors: number;
  maxSectionHeightRatio?: number;
  minSectionHeightRatio?: number;
  heroFoldRatio?: number;
  maxEdgeImbalancePx?: number;
};

export const LAYOUT_PROFILES: Record<LayoutProfileName, LayoutProfileValues> = {
  marketing: {
    minWhitespaceRatio: 0.45,
    firstViewportMinWhitespaceRatio: 0.30,
    maxWhitespaceRatio: 0.95,
    maxDistinctFontSizes: 6,
    maxAlignmentEdges: 10,
    maxDistinctColors: 5,
    maxSectionHeightRatio: 1.15,
    minSectionHeightRatio: 0.6,
    heroFoldRatio: 0.9,
    maxEdgeImbalancePx: 16,
  },
  dashboard: {
    minWhitespaceRatio: 0.35,
    firstViewportMinWhitespaceRatio: 0.35,
    maxWhitespaceRatio: 0.95,
    maxDistinctFontSizes: 8,
    maxAlignmentEdges: 20,
    maxDistinctColors: 7,
  },
  mobile: {
    minWhitespaceRatio: 0.40,
    firstViewportMinWhitespaceRatio: 0.40,
    maxWhitespaceRatio: 0.95,
    maxDistinctFontSizes: 7,
    maxAlignmentEdges: 8,
    maxDistinctColors: 6,
  },
} as const;

export type LayoutThresholdField = keyof LayoutProfileValues;

export type LayoutProfileOverrides = Partial<LayoutProfileValues> & {
  severity?: IssueSeverity;
};

export type LayoutThresholds = {
  profile?: LayoutProfileName;
  profiles?: Partial<Record<LayoutProfileName, LayoutProfileOverrides>>;
  minWhitespaceRatio?: number;
  firstViewportMinWhitespaceRatio?: number;
  maxWhitespaceRatio?: number;
  maxDistinctFontSizes?: number;
  maxAlignmentEdges?: number;
  maxDistinctColors?: number;
  maxSectionHeightRatio?: number;
  minSectionHeightRatio?: number;
  heroFoldRatio?: number;
  maxEdgeImbalancePx?: number;
  severity?: IssueSeverity;
};

export const DEFAULT_LAYOUT_THRESHOLDS: LayoutThresholds = LAYOUT_PROFILES.dashboard;

export type ThresholdSource = "profile-override" | "guardrails" | "defaults";

export type ResolvedThreshold = {
  value: number;
  severity: IssueSeverity;
  source: ThresholdSource;
};

export type ResolvedLayoutThresholds = {
  profile: LayoutProfileName;
  minWhitespaceRatio: ResolvedThreshold;
  firstViewportMinWhitespaceRatio: ResolvedThreshold;
  maxWhitespaceRatio: ResolvedThreshold;
  maxDistinctFontSizes: ResolvedThreshold;
  maxAlignmentEdges: ResolvedThreshold;
  maxDistinctColors: ResolvedThreshold;
  maxSectionHeightRatio?: ResolvedThreshold;
  minSectionHeightRatio?: ResolvedThreshold;
  heroFoldRatio?: ResolvedThreshold;
  maxEdgeImbalancePx?: ResolvedThreshold;
};

export interface ResolveLayoutThresholdsOptions {
  /** Profile set on the screen itself. */
  screenProfile?: LayoutProfileName;
  guardrails?: LayoutThresholds;
  /** Platform default, used when neither screen nor guardrails pick a profile. */
  defaultProfile?: LayoutProfileName;
}

export const LAYOUT_THRESHOLD_FIELDS: readonly LayoutThresholdField[] = [
  "minWhitespaceRatio",
  "firstViewportMinWhitespaceRatio",
  "maxWhitespaceRatio",
  "maxDistinctFontSizes",
  "maxAlignmentEdges",
  "maxDistinctColors",
  "maxSectionHeightRatio",
  "minSectionHeightRatio",
  "heroFoldRatio",
  "maxEdgeImbalancePx",
];

/**
 * Effective profile: screen, then guardrails.profile, then platform default.
 * Per field: guardrails.profiles[profile], then top-level guardrails, then the
 * profile's built-in value. firstViewportMinWhitespaceRatio falls back to the
 * min-whitespace value of the same level before moving to the next level.
 * Severity: the level's own severity, then guardrails.severity, then "error".
 * Built-in profile values always warn, unless guardrails.profile selected that
 * profile explicitly (then they count as guardrail limits).
 */
export function resolveLayoutThresholds(
  options: ResolveLayoutThresholdsOptions = {}
): ResolvedLayoutThresholds {
  const { guardrails } = options;
  const profile: LayoutProfileName =
    options.screenProfile ??
    guardrails?.profile ??
    options.defaultProfile ??
    "dashboard";
  const overrides = guardrails?.profiles?.[profile];
  const builtIn = LAYOUT_PROFILES[profile];
  const guardrailSeverity: IssueSeverity = guardrails?.severity ?? "error";
  const builtInIsGuardrail = guardrails?.profile === profile;

  const fromOverride = (f: LayoutThresholdField): ResolvedThreshold | undefined => {
    const value = overrides?.[f];
    return value === undefined
      ? undefined
      : {
          value,
          severity: overrides?.severity ?? guardrailSeverity,
          source: "profile-override",
        };
  };
  const fromGuardrails = (f: LayoutThresholdField): ResolvedThreshold | undefined => {
    const value = guardrails?.[f];
    return value === undefined
      ? undefined
      : { value, severity: guardrailSeverity, source: "guardrails" };
  };
  const resolved: Partial<Record<LayoutThresholdField, ResolvedThreshold>> = {};
  for (const field of LAYOUT_THRESHOLD_FIELDS) {
    const fv = field === "firstViewportMinWhitespaceRatio";
    const builtInVal = builtIn[field];
    const builtInThreshold: ResolvedThreshold | undefined =
      builtInVal !== undefined
        ? builtInIsGuardrail
          ? { value: builtInVal, severity: guardrailSeverity, source: "guardrails" }
          : { value: builtInVal, severity: "warning", source: "defaults" }
        : undefined;

    const val =
      fromOverride(field) ??
      fromGuardrails(field) ??
      (fv ? fromOverride("minWhitespaceRatio") : undefined) ??
      (fv ? fromGuardrails("minWhitespaceRatio") : undefined) ??
      builtInThreshold;

    if (val !== undefined) {
      resolved[field] = val;
    }
  }

  return {
    profile,
    minWhitespaceRatio: resolved.minWhitespaceRatio!,
    firstViewportMinWhitespaceRatio: resolved.firstViewportMinWhitespaceRatio!,
    maxWhitespaceRatio: resolved.maxWhitespaceRatio!,
    maxDistinctFontSizes: resolved.maxDistinctFontSizes!,
    maxAlignmentEdges: resolved.maxAlignmentEdges!,
    maxDistinctColors: resolved.maxDistinctColors!,
    maxSectionHeightRatio: resolved.maxSectionHeightRatio,
    minSectionHeightRatio: resolved.minSectionHeightRatio,
    heroFoldRatio: resolved.heroFoldRatio,
    maxEdgeImbalancePx: resolved.maxEdgeImbalancePx,
  };
}

export interface EvaluateLayoutOptions {
  targetKind?: "screen" | "component";
  defaultProfile?: LayoutProfileName;
  /** Pre-resolved thresholds; when omitted they are resolved from the arguments. */
  resolvedThresholds?: ResolvedLayoutThresholds;
  viewport?: "desktop" | "mobile";
  skipEdgeBalance?: boolean;
}

function normalizeHexColor(raw: string): string | undefined {
  let c = raw.trim().toLowerCase();
  if (c.startsWith("#")) {
    c = c.slice(1);
  }
  if (/^[0-9a-f]{3}$/.test(c)) {
    const c0 = c[0];
    const c1 = c[1];
    const c2 = c[2];
    if (c0 && c1 && c2) {
      c = `${c0}${c0}${c1}${c1}${c2}${c2}`;
    }
  }
  if (/^[0-9a-f]{6}$/.test(c) || /^[0-9a-f]{8}$/.test(c)) {
    return `#${c}`;
  }
  return undefined;
}

function computeCoverage(
  elements: MeasuredElement[],
  width: number,
  startRow: number,
  endRow: number
): {
  whitespaceRatio: number;
  textInkRatio: number;
  mediaRatio: number;
} {
  const numRows = endRow >= startRow ? endRow - startRow + 1 : 0;
  const area = width * (numRows * 8);
  if (area <= 0) {
    return { whitespaceRatio: 1, textInkRatio: 0, mediaRatio: 0 };
  }

  const textCells = new Set<string>();
  const mediaCells = new Set<string>();
  const coveredCells = new Set<string>();

  const startColBound = 0;
  const endColBound = Math.max(0, Math.ceil(width / 8) - 1);
  const startRowBound = startRow;
  const endRowBound = endRow;
  const y0 = startRow * 8;
  const y1 = (endRow + 1) * 8;

  for (const element of elements) {
    if (element.kind !== "text" && element.kind !== "media") {
      continue;
    }

    const bx0 = Math.max(0, element.x);
    const by0 = Math.max(y0, element.y);
    const bx1 = Math.min(width, element.x + element.width);
    const by1 = Math.min(y1, element.y + element.height);

    if (bx1 <= bx0 || by1 <= by0) {
      continue;
    }

    const startCol = Math.max(startColBound, Math.floor(bx0 / 8));
    const endCol = Math.min(endColBound, Math.floor(bx1 / 8));
    const elemStartRow = Math.max(startRowBound, Math.floor(by0 / 8));
    const elemEndRow = Math.min(endRowBound, Math.floor(by1 / 8));

    for (let col = startCol; col <= endCol; col++) {
      const cellX0 = col * 8;
      const cellX1 = cellX0 + 8;
      const ix0 = Math.max(cellX0, bx0);
      const ix1 = Math.min(cellX1, bx1);
      const iw = ix1 - ix0;
      if (iw <= 0) continue;

      for (let row = elemStartRow; row <= elemEndRow; row++) {
        const cellY0 = row * 8;
        const cellY1 = cellY0 + 8;
        const iy0 = Math.max(cellY0, by0);
        const iy1 = Math.min(cellY1, by1);
        const ih = iy1 - iy0;
        if (ih <= 0) continue;

        if (iw * ih >= 32) {
          const key = `${col},${row}`;
          coveredCells.add(key);
          if (element.kind === "text") {
            textCells.add(key);
          } else if (element.kind === "media") {
            mediaCells.add(key);
          }
        }
      }
    }
  }

  const coveredArea = coveredCells.size * 64;
  const textCoveredArea = textCells.size * 64;
  const mediaCoveredArea = mediaCells.size * 64;

  const whitespaceRatio = Math.max(0, Math.min(1, 1 - coveredArea / area));
  const textInkRatio = Math.max(0, Math.min(1, textCoveredArea / area));
  const mediaRatio = Math.max(0, Math.min(1, mediaCoveredArea / area));

  return { whitespaceRatio, textInkRatio, mediaRatio };
}

function computeEdges(
  elements: MeasuredElement[],
  viewportWidth: number
): { edges: number[]; alignmentEdges: number } {
  const valid = elements.filter((el) => {
    if (el.kind !== "text" && el.kind !== "media") {
      return false;
    }
    if (el.x >= viewportWidth) {
      return false;
    }
    if (el.x + el.width <= 0) {
      return false;
    }
    return true;
  });

  const textElements = valid
    .filter((el) => el.kind === "text")
    .sort((a, b) => a.y - b.y);

  const lines: MeasuredElement[][] = [];
  for (const el of textElements) {
    const currentLine = lines[lines.length - 1];
    if (
      !currentLine ||
      currentLine[0] === undefined ||
      el.y - currentLine[0].y > 2
    ) {
      lines.push([el]);
    } else {
      currentLine.push(el);
    }
  }

  const candidateEdges: number[] = [];
  for (const line of lines) {
    let leftmost = line[0]!;
    for (let i = 1; i < line.length; i++) {
      const box = line[i]!;
      if (box.x < leftmost.x) {
        leftmost = box;
      }
    }
    candidateEdges.push(leftmost.x);
  }

  for (const el of valid) {
    if (el.kind === "media") {
      candidateEdges.push(el.x);
    }
  }

  candidateEdges.sort((a, b) => a - b);
  const edges: number[] = [];
  for (const x of candidateEdges) {
    const lastEdge = edges[edges.length - 1];
    if (lastEdge === undefined || x - lastEdge > 2) {
      edges.push(x);
    }
  }

  return {
    edges,
    alignmentEdges: edges.length,
  };
}

function computeFontSizes(elements: MeasuredElement[]): {
  fontSizes: number[];
  distinctFontSizes: number;
} {
  const fontSizesSet = new Set<number>();
  for (const element of elements) {
    if (
      element.kind === "text" &&
      typeof element.fontSize === "number" &&
      !Number.isNaN(element.fontSize) &&
      element.fontSize > 0
    ) {
      const rounded = Math.round(element.fontSize * 2) / 2;
      fontSizesSet.add(rounded);
    }
  }
  const fontSizes = Array.from(fontSizesSet).sort((a, b) => a - b);
  return { fontSizes, distinctFontSizes: fontSizes.length };
}

function computeColors(elements: MeasuredElement[]): {
  distinctColors: number;
} {
  const colorsSet = new Set<string>();
  for (const element of elements) {
    if (element.kind === "text" && element.color) {
      const normalized = normalizeHexColor(element.color);
      if (normalized) {
        colorsSet.add(normalized);
      }
    }
  }
  return { distinctColors: colorsSet.size };
}

export function computeLayoutMetrics(layout: MeasuredLayout): LayoutMetrics {
  const docWidth = layout.viewport.width;
  const bandHeight = layout.viewport.height > 0 ? layout.viewport.height : 800;
  const docHeight = Math.max(layout.documentHeight, bandHeight);
  const numBands = Math.max(1, Math.ceil(docHeight / bandHeight));

  const totalPageEndRow = Math.max(
    0,
    Math.ceil(Math.max(docHeight, layout.documentHeight) / 8) - 1
  );
  const pageCoverage = computeCoverage(
    layout.elements,
    docWidth,
    0,
    totalPageEndRow
  );
  const pageFontSizes = computeFontSizes(layout.elements);
  const pageColors = computeColors(layout.elements);
  const pageEdges = computeEdges(layout.elements, docWidth);

  const bandElementGroups: MeasuredElement[][] = Array.from(
    { length: numBands },
    () => []
  );

  for (const element of layout.elements) {
    let bandIndex = Math.floor(element.y / bandHeight);
    if (bandIndex < 0) {
      bandIndex = 0;
    } else if (bandIndex >= numBands) {
      bandIndex = numBands - 1;
    }
    const group = bandElementGroups[bandIndex];
    if (group) {
      group.push(element);
    }
  }

  const bands: LayoutBand[] = [];
  for (let i = 0; i < numBands; i++) {
    const top = i * bandHeight;
    const bottom = (i + 1) * bandHeight;
    const elementsInBand = bandElementGroups[i] ?? [];

    const startRow = Math.ceil((i * bandHeight) / 8);
    const endRow = Math.ceil(((i + 1) * bandHeight) / 8) - 1;

    const bandCoverage = computeCoverage(
      layout.elements,
      docWidth,
      startRow,
      endRow
    );
    const bandFontSizes = computeFontSizes(elementsInBand);
    const bandColors = computeColors(elementsInBand);
    const bandEdges = computeEdges(elementsInBand, docWidth);

    bands.push({
      index: i,
      top,
      bottom,
      whitespaceRatio: bandCoverage.whitespaceRatio,
      textInkRatio: bandCoverage.textInkRatio,
      mediaRatio: bandCoverage.mediaRatio,
      distinctFontSizes: bandFontSizes.distinctFontSizes,
      alignmentEdges: bandEdges.alignmentEdges,
      distinctColors: bandColors.distinctColors,
      fontSizes: bandFontSizes.fontSizes,
      edges: bandEdges.edges,
    });
  }

  return {
    whitespaceRatio: pageCoverage.whitespaceRatio,
    textInkRatio: pageCoverage.textInkRatio,
    mediaRatio: pageCoverage.mediaRatio,
    distinctFontSizes: pageFontSizes.distinctFontSizes,
    alignmentEdges: pageEdges.alignmentEdges,
    distinctColors: pageColors.distinctColors,
    fontSizes: pageFontSizes.fontSizes,
    edges: pageEdges.edges,
    bands,
    sections: layout.sections,
    viewport: layout.viewport,
  };
}

export function evaluateLayout(
  metrics: LayoutMetrics,
  guardrailThresholds: LayoutThresholds | undefined,
  path: string,
  options?: EvaluateLayoutOptions
): Issue[] {
  const issues: Issue[] = [];
  const targetKind = options?.targetKind ?? "screen";
  const resolved =
    options?.resolvedThresholds ??
    resolveLayoutThresholds({
      guardrails: guardrailThresholds,
      defaultProfile: options?.defaultProfile,
    });
  const limitText = (t: ResolvedThreshold): string => {
    const from =
      t.source === "profile-override"
        ? `guardrails.profiles.${resolved.profile}`
        : t.source;
    return `${t.value} for profile "${resolved.profile}" (from ${from})`;
  };

  const bands =
    metrics.bands && metrics.bands.length > 0
      ? metrics.bands
      : [
          {
            index: 0,
            top: 0,
            bottom: 800,
            whitespaceRatio: metrics.whitespaceRatio,
            textInkRatio: metrics.textInkRatio ?? 0,
            mediaRatio: metrics.mediaRatio ?? 0,
            distinctFontSizes: metrics.distinctFontSizes,
            alignmentEdges: metrics.alignmentEdges,
            distinctColors: metrics.distinctColors,
            fontSizes: metrics.fontSizes,
            edges: metrics.edges,
          },
        ];

  if (targetKind !== "component") {
    // 1. Minimum whitespace ratio (Band 0 uses firstViewportMinWhitespaceRatio)
    const band0Threshold = resolved.firstViewportMinWhitespaceRatio;
    const otherBandsThreshold = resolved.minWhitespaceRatio;

    interface FailingWhitespaceBand {
      band: LayoutBand;
      limit: number;
      severity: IssueSeverity;
      threshold: ResolvedThreshold;
      deficit: number;
    }

    let worstErrorWhitespaceBand: FailingWhitespaceBand | undefined;
    let worstWarningWhitespaceBand: FailingWhitespaceBand | undefined;

    for (const b of bands) {
      const threshold = b.index === 0 ? band0Threshold : otherBandsThreshold;
      const limit = threshold.value;
      const severity = threshold.severity;

      if (b.whitespaceRatio < limit) {
        const deficit = limit - b.whitespaceRatio;
        const candidate: FailingWhitespaceBand = {
          band: b,
          limit,
          severity,
          threshold,
          deficit,
        };

        if (severity === "error") {
          if (
            !worstErrorWhitespaceBand ||
            deficit > worstErrorWhitespaceBand.deficit
          ) {
            worstErrorWhitespaceBand = candidate;
          }
        } else {
          if (
            !worstWarningWhitespaceBand ||
            deficit > worstWarningWhitespaceBand.deficit
          ) {
            worstWarningWhitespaceBand = candidate;
          }
        }
      }
    }

    const chosenWhitespaceBand =
      worstErrorWhitespaceBand ?? worstWarningWhitespaceBand;

    if (chosenWhitespaceBand) {
      issues.push({
        rule: "layout-whitespace",
        severity: chosenWhitespaceBand.severity,
        path,
        message: `Whitespace ratio ${chosenWhitespaceBand.band.whitespaceRatio} in band ${chosenWhitespaceBand.band.index} (y: ${chosenWhitespaceBand.band.top}-${chosenWhitespaceBand.band.bottom}) is below minimum threshold ${limitText(chosenWhitespaceBand.threshold)}.`,
        fix: "Increase spacing tokens to increase whitespace.",
      });
    }

    // 2. Maximum whitespace ratio (blank render check, applies to band 0 only)
    const maxWhitespace = resolved.maxWhitespaceRatio;

    const band0 = bands[0];
    if (band0 && band0.whitespaceRatio > maxWhitespace.value) {
      issues.push({
        rule: "layout-blank",
        severity: maxWhitespace.severity,
        path,
        message: `Whitespace ratio ${band0.whitespaceRatio} in band 0 (y: ${band0.top}-${band0.bottom}) exceeds maximum threshold ${limitText(maxWhitespace)}. Possible blank render.`,
        fix: "Verify that content rendered and containers are not collapsed.",
      });
    }
  }

  // 3. Distinct font sizes
  const fontSizes = resolved.maxDistinctFontSizes;
  const fontSizesLimit = fontSizes.value;
  const fontSizesSeverity = fontSizes.severity;

  let worstErrorFontBand: LayoutBand | undefined;
  let worstWarningFontBand: LayoutBand | undefined;
  for (const b of bands) {
    if (b.distinctFontSizes > fontSizesLimit) {
      if (fontSizesSeverity === "error") {
        if (
          !worstErrorFontBand ||
          b.distinctFontSizes > worstErrorFontBand.distinctFontSizes
        ) {
          worstErrorFontBand = b;
        }
      } else {
        if (
          !worstWarningFontBand ||
          b.distinctFontSizes > worstWarningFontBand.distinctFontSizes
        ) {
          worstWarningFontBand = b;
        }
      }
    }
  }

  const worstFontSizesBand = worstErrorFontBand ?? worstWarningFontBand;
  if (worstFontSizesBand) {
    issues.push({
      rule: "layout-font-sizes",
      severity: fontSizesSeverity,
      path,
      message: `Distinct font sizes (${worstFontSizesBand.distinctFontSizes}) in band ${worstFontSizesBand.index} (y: ${worstFontSizesBand.top}-${worstFontSizesBand.bottom}) exceeds maximum threshold ${limitText(fontSizes)}.`,
      fix: "Remove a font size.",
    });
  }

  // 4. Alignment edges (skipped for components)
  if (targetKind !== "component") {
    const alignment = resolved.maxAlignmentEdges;
    const alignmentLimit = alignment.value;
    const alignmentSeverity = alignment.severity;

    let worstErrorAlignmentBand: LayoutBand | undefined;
    let worstWarningAlignmentBand: LayoutBand | undefined;
    for (const b of bands) {
      if (b.alignmentEdges > alignmentLimit) {
        if (alignmentSeverity === "error") {
          if (
            !worstErrorAlignmentBand ||
            b.alignmentEdges > worstErrorAlignmentBand.alignmentEdges
          ) {
            worstErrorAlignmentBand = b;
          }
        } else {
          if (
            !worstWarningAlignmentBand ||
            b.alignmentEdges > worstWarningAlignmentBand.alignmentEdges
          ) {
            worstWarningAlignmentBand = b;
          }
        }
      }
    }

    const worstAlignmentBand =
      worstErrorAlignmentBand ?? worstWarningAlignmentBand;
    if (worstAlignmentBand) {
      issues.push({
        rule: "layout-alignment",
        severity: alignmentSeverity,
        path,
        message: `Alignment edges (${worstAlignmentBand.alignmentEdges}) in band ${worstAlignmentBand.index} (y: ${worstAlignmentBand.top}-${worstAlignmentBand.bottom}) exceeds maximum threshold ${limitText(alignment)}.`,
        fix: "Align to an existing edge.",
      });
    }
  }

  // 5. Distinct colors
  const colors = resolved.maxDistinctColors;
  const colorsLimit = colors.value;
  const colorsSeverity = colors.severity;

  let worstErrorColorsBand: LayoutBand | undefined;
  let worstWarningColorsBand: LayoutBand | undefined;
  for (const b of bands) {
    if (b.distinctColors > colorsLimit) {
      if (colorsSeverity === "error") {
        if (
          !worstErrorColorsBand ||
          b.distinctColors > worstErrorColorsBand.distinctColors
        ) {
          worstErrorColorsBand = b;
        }
      } else {
        if (
          !worstWarningColorsBand ||
          b.distinctColors > worstWarningColorsBand.distinctColors
        ) {
          worstWarningColorsBand = b;
        }
      }
    }
  }

  const worstColorsBand = worstErrorColorsBand ?? worstWarningColorsBand;
  if (worstColorsBand) {
    issues.push({
      rule: "layout-colors",
      severity: colorsSeverity,
      path,
      message: `Distinct text colors (${worstColorsBand.distinctColors}) in band ${worstColorsBand.index} (y: ${worstColorsBand.top}-${worstColorsBand.bottom}) exceeds maximum threshold ${limitText(colors)}.`,
      fix: "Reduce text color variants.",
    });
  }

  if (metrics.sections && metrics.sections.length > 0) {
    const viewportMode = options?.viewport ?? "desktop";
    const isDesktop = viewportMode === "desktop";
    const firstBand = bands[0];
    const firstBandHeight =
      firstBand && firstBand.bottom > firstBand.top
        ? firstBand.bottom - firstBand.top
        : 800;
    const rawHeight = metrics.viewport?.height;
    const viewportHeight =
      typeof rawHeight === "number" && Number.isFinite(rawHeight) && rawHeight > 0
        ? rawHeight
        : firstBandHeight > 0
          ? firstBandHeight
          : 800;

    const rawWidth = metrics.viewport?.width;
    const viewportWidth =
      typeof rawWidth === "number" && Number.isFinite(rawWidth) && rawWidth > 0
        ? rawWidth
        : 1440;

    // a. hero-fold (checked at desktop and mobile)
    const heroFold = resolved.heroFoldRatio;
    if (heroFold !== undefined && metrics.sections.length > 1) {
      const firstSection = metrics.sections[0]!;
      const nextSection = metrics.sections[1]!;
      if (firstSection.id === "hero" && nextSection) {
        const ratio = nextSection.top / viewportHeight;
        if (ratio < heroFold.value) {
          const displayRatio = Math.round(ratio * 100) / 100;
          issues.push({
            rule: "hero-fold",
            severity: heroFold.severity,
            path: `${path}.sections.${firstSection.id}`,
            message: `Hero shares the first screen with the next section "${nextSection.id}" (ratio ${displayRatio} is below minimum threshold ${limitText(heroFold)}).`,
            fix: "Give the hero the first screen alone or move content out of it.",
          });
        }
      }
    }

    if (isDesktop) {
      // b. section-height (desktop)
      const sectionHeight = resolved.maxSectionHeightRatio;
      if (sectionHeight !== undefined) {
        for (const section of metrics.sections) {
          if (section.id === "hero") continue;
          const ratio = section.height / viewportHeight;
          if (ratio > sectionHeight.value && ratio <= 3) {
            const displayRatio = Math.round(ratio * 100) / 100;
            issues.push({
              rule: "section-height",
              severity: sectionHeight.severity,
              path: `${path}.sections.${section.id}`,
              message: `Section "${section.id}" height ratio ${displayRatio} exceeds maximum threshold ${limitText(sectionHeight)}.`,
              fix: "Split it or tighten it to fit one screen.",
            });
          }
        }
      }

      // c. section-fill (desktop)
      const sectionFill = resolved.minSectionHeightRatio;
      if (sectionFill !== undefined) {
        for (let i = 0; i < metrics.sections.length - 1; i++) {
          const section = metrics.sections[i]!;
          if (section.id === "hero") continue;
          const ratio = section.height / viewportHeight;
          if (ratio < sectionFill.value) {
            const displayRatio = Math.round(ratio * 100) / 100;
            issues.push({
              rule: "section-fill",
              severity: sectionFill.severity,
              path: `${path}.sections.${section.id}`,
              message: `Section "${section.id}" height ratio ${displayRatio} is below minimum threshold ${limitText(sectionFill)}.`,
              fix: "Give the section enough content or room to fill most of a screen, or merge it with a neighbour.",
            });
          }
        }
      }

      // d. edge-balance (desktop)
      const edgeBalance = resolved.maxEdgeImbalancePx;
      if (edgeBalance !== undefined && !options?.skipEdgeBalance) {
        for (const section of metrics.sections) {
          if (section.contentLeft !== null && section.contentRight !== null) {
            const leftGap = section.contentLeft;
            const rightGap = viewportWidth - section.contentRight;
            const imbalance = Math.abs(leftGap - rightGap);
            if (imbalance > edgeBalance.value) {
              issues.push({
                rule: "edge-balance",
                severity: edgeBalance.severity,
                path: `${path}.sections.${section.id}`,
                message: `Section "${section.id}" edge imbalance (${imbalance}px; left gap ${leftGap}px, right gap ${rightGap}px) exceeds maximum threshold ${limitText(edgeBalance)}.`,
                fix: "Centre the content column or give both sides the same margin token.",
              });
            }
          }
        }
      }
    }
  }

  return issues;
}
