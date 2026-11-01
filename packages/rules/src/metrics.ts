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

export type MeasuredLayout = {
  viewport: {
    width: number;
    height: number;
  };
  documentHeight: number;
  elements: MeasuredElement[];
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
};

export type LayoutProfileName = "marketing" | "dashboard" | "mobile";

export type LayoutProfileValues = {
  minWhitespaceRatio: number;
  firstViewportMinWhitespaceRatio: number;
  maxWhitespaceRatio: number;
  maxDistinctFontSizes: number;
  maxAlignmentEdges: number;
  maxDistinctColors: number;
};

export const LAYOUT_PROFILES: Record<LayoutProfileName, LayoutProfileValues> = {
  marketing: {
    minWhitespaceRatio: 0.45,
    firstViewportMinWhitespaceRatio: 0.30,
    maxWhitespaceRatio: 0.95,
    maxDistinctFontSizes: 6,
    maxAlignmentEdges: 10,
    maxDistinctColors: 5,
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

export type LayoutThresholds = {
  profile?: LayoutProfileName;
  minWhitespaceRatio?: number;
  firstViewportMinWhitespaceRatio?: number;
  maxWhitespaceRatio?: number;
  maxDistinctFontSizes?: number;
  maxAlignmentEdges?: number;
  maxDistinctColors?: number;
  severity?: IssueSeverity;
};

export const DEFAULT_LAYOUT_THRESHOLDS: LayoutThresholds = LAYOUT_PROFILES.dashboard;

export interface EvaluateLayoutOptions {
  targetKind?: "screen" | "component";
  defaultProfile?: LayoutProfileName;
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
  const defaultProfileName = options?.defaultProfile ?? "dashboard";
  const defaultProfile = LAYOUT_PROFILES[defaultProfileName];
  const guardrailProfile = guardrailThresholds?.profile
    ? LAYOUT_PROFILES[guardrailThresholds.profile]
    : undefined;
  const defaultSeverity: IssueSeverity =
    guardrailThresholds?.severity ?? "warning";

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
    let band0Limit: number;
    let band0Severity: IssueSeverity;
    let band0Source: "guardrails" | "defaults";

    if (guardrailThresholds?.firstViewportMinWhitespaceRatio !== undefined) {
      band0Limit = guardrailThresholds.firstViewportMinWhitespaceRatio;
      band0Severity = guardrailThresholds.severity ?? "error";
      band0Source = "guardrails";
    } else if (guardrailThresholds?.minWhitespaceRatio !== undefined) {
      band0Limit = guardrailThresholds.minWhitespaceRatio;
      band0Severity = guardrailThresholds.severity ?? "error";
      band0Source = "guardrails";
    } else if (guardrailProfile?.firstViewportMinWhitespaceRatio !== undefined) {
      band0Limit = guardrailProfile.firstViewportMinWhitespaceRatio;
      band0Severity = guardrailThresholds?.severity ?? "error";
      band0Source = "guardrails";
    } else {
      band0Limit = defaultProfile.firstViewportMinWhitespaceRatio;
      band0Severity = defaultSeverity;
      band0Source = "defaults";
    }

    let otherBandsLimit: number;
    let otherBandsSeverity: IssueSeverity;
    let otherBandsSource: "guardrails" | "defaults";

    if (guardrailThresholds?.minWhitespaceRatio !== undefined) {
      otherBandsLimit = guardrailThresholds.minWhitespaceRatio;
      otherBandsSeverity = guardrailThresholds.severity ?? "error";
      otherBandsSource = "guardrails";
    } else if (guardrailProfile?.minWhitespaceRatio !== undefined) {
      otherBandsLimit = guardrailProfile.minWhitespaceRatio;
      otherBandsSeverity = guardrailThresholds?.severity ?? "error";
      otherBandsSource = "guardrails";
    } else {
      otherBandsLimit = defaultProfile.minWhitespaceRatio;
      otherBandsSeverity = defaultSeverity;
      otherBandsSource = "defaults";
    }

    interface FailingWhitespaceBand {
      band: LayoutBand;
      limit: number;
      severity: IssueSeverity;
      source: "guardrails" | "defaults";
      deficit: number;
    }

    let worstErrorWhitespaceBand: FailingWhitespaceBand | undefined;
    let worstWarningWhitespaceBand: FailingWhitespaceBand | undefined;

    for (const b of bands) {
      const limit = b.index === 0 ? band0Limit : otherBandsLimit;
      const severity = b.index === 0 ? band0Severity : otherBandsSeverity;
      const source = b.index === 0 ? band0Source : otherBandsSource;

      if (b.whitespaceRatio < limit) {
        const deficit = limit - b.whitespaceRatio;
        const candidate: FailingWhitespaceBand = {
          band: b,
          limit,
          severity,
          source,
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
        message: `Whitespace ratio ${chosenWhitespaceBand.band.whitespaceRatio} in band ${chosenWhitespaceBand.band.index} (y: ${chosenWhitespaceBand.band.top}-${chosenWhitespaceBand.band.bottom}) is below minimum threshold ${chosenWhitespaceBand.limit} (from ${chosenWhitespaceBand.source}).`,
        fix: "Increase spacing tokens to increase whitespace.",
      });
    }

    // 2. Maximum whitespace ratio (blank render check, applies to band 0 only)
    let maxWhitespaceLimit: number;
    let maxWhitespaceSeverity: IssueSeverity;
    let maxWhitespaceSource: "guardrails" | "defaults";

    if (guardrailThresholds?.maxWhitespaceRatio !== undefined) {
      maxWhitespaceLimit = guardrailThresholds.maxWhitespaceRatio;
      maxWhitespaceSeverity = guardrailThresholds.severity ?? "error";
      maxWhitespaceSource = "guardrails";
    } else if (guardrailProfile?.maxWhitespaceRatio !== undefined) {
      maxWhitespaceLimit = guardrailProfile.maxWhitespaceRatio;
      maxWhitespaceSeverity = guardrailThresholds?.severity ?? "error";
      maxWhitespaceSource = "guardrails";
    } else {
      maxWhitespaceLimit = defaultProfile.maxWhitespaceRatio;
      maxWhitespaceSeverity = defaultSeverity;
      maxWhitespaceSource = "defaults";
    }

    const band0 = bands[0];
    if (band0 && band0.whitespaceRatio > maxWhitespaceLimit) {
      issues.push({
        rule: "layout-blank",
        severity: maxWhitespaceSeverity,
        path,
        message: `Whitespace ratio ${band0.whitespaceRatio} in band 0 (y: ${band0.top}-${band0.bottom}) exceeds maximum threshold ${maxWhitespaceLimit} (from ${maxWhitespaceSource}). Possible blank render.`,
        fix: "Verify that content rendered and containers are not collapsed.",
      });
    }
  }

  // 3. Distinct font sizes
  let fontSizesLimit: number;
  let fontSizesSeverity: IssueSeverity;
  let fontSizesSource: "guardrails" | "defaults";

  if (guardrailThresholds?.maxDistinctFontSizes !== undefined) {
    fontSizesLimit = guardrailThresholds.maxDistinctFontSizes;
    fontSizesSeverity = guardrailThresholds.severity ?? "error";
    fontSizesSource = "guardrails";
  } else if (guardrailProfile?.maxDistinctFontSizes !== undefined) {
    fontSizesLimit = guardrailProfile.maxDistinctFontSizes;
    fontSizesSeverity = guardrailThresholds?.severity ?? "error";
    fontSizesSource = "guardrails";
  } else {
    fontSizesLimit = defaultProfile.maxDistinctFontSizes;
    fontSizesSeverity = defaultSeverity;
    fontSizesSource = "defaults";
  }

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
      message: `Distinct font sizes (${worstFontSizesBand.distinctFontSizes}) in band ${worstFontSizesBand.index} (y: ${worstFontSizesBand.top}-${worstFontSizesBand.bottom}) exceeds maximum threshold ${fontSizesLimit} (from ${fontSizesSource}).`,
      fix: "Remove a font size.",
    });
  }

  // 4. Alignment edges (skipped for components)
  if (targetKind !== "component") {
    let alignmentLimit: number;
    let alignmentSeverity: IssueSeverity;
    let alignmentSource: "guardrails" | "defaults";

    if (guardrailThresholds?.maxAlignmentEdges !== undefined) {
      alignmentLimit = guardrailThresholds.maxAlignmentEdges;
      alignmentSeverity = guardrailThresholds.severity ?? "error";
      alignmentSource = "guardrails";
    } else if (guardrailProfile?.maxAlignmentEdges !== undefined) {
      alignmentLimit = guardrailProfile.maxAlignmentEdges;
      alignmentSeverity = guardrailThresholds?.severity ?? "error";
      alignmentSource = "guardrails";
    } else {
      alignmentLimit = defaultProfile.maxAlignmentEdges;
      alignmentSeverity = defaultSeverity;
      alignmentSource = "defaults";
    }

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
        message: `Alignment edges (${worstAlignmentBand.alignmentEdges}) in band ${worstAlignmentBand.index} (y: ${worstAlignmentBand.top}-${worstAlignmentBand.bottom}) exceeds maximum threshold ${alignmentLimit} (from ${alignmentSource}).`,
        fix: "Align to an existing edge.",
      });
    }
  }

  // 5. Distinct colors
  let colorsLimit: number;
  let colorsSeverity: IssueSeverity;
  let colorsSource: "guardrails" | "defaults";

  if (guardrailThresholds?.maxDistinctColors !== undefined) {
    colorsLimit = guardrailThresholds.maxDistinctColors;
    colorsSeverity = guardrailThresholds.severity ?? "error";
    colorsSource = "guardrails";
  } else if (guardrailProfile?.maxDistinctColors !== undefined) {
    colorsLimit = guardrailProfile.maxDistinctColors;
    colorsSeverity = guardrailThresholds?.severity ?? "error";
    colorsSource = "guardrails";
  } else {
    colorsLimit = defaultProfile.maxDistinctColors;
    colorsSeverity = defaultSeverity;
    colorsSource = "defaults";
  }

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
      message: `Distinct text colors (${worstColorsBand.distinctColors}) in band ${worstColorsBand.index} (y: ${worstColorsBand.top}-${worstColorsBand.bottom}) exceeds maximum threshold ${colorsLimit} (from ${colorsSource}).`,
      fix: "Reduce text color variants.",
    });
  }

  return issues;
}
