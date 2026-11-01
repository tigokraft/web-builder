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

export type LayoutMetrics = {
  whitespaceRatio: number;
  distinctFontSizes: number;
  alignmentEdges: number;
  distinctColors: number;
  fontSizes: number[];
  edges: number[];
};

export type LayoutThresholds = {
  minWhitespaceRatio?: number;
  maxDistinctFontSizes?: number;
  maxAlignmentEdges?: number;
  maxDistinctColors?: number;
  severity?: IssueSeverity;
};

export const DEFAULT_LAYOUT_THRESHOLDS = {
  minWhitespaceRatio: 0.3,
  maxDistinctFontSizes: 6,
  maxAlignmentEdges: 8,
  maxDistinctColors: 6,
} as const satisfies LayoutThresholds;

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

export function computeLayoutMetrics(layout: MeasuredLayout): LayoutMetrics {
  const docWidth = layout.viewport.width;
  const docHeight = layout.documentHeight;
  const totalArea = docWidth * docHeight;

  let whitespaceRatio = 1;

  if (totalArea > 0) {
    const coveredCells = new Set<string>();

    for (const element of layout.elements) {
      if (element.kind !== "text" && element.kind !== "media") {
        continue;
      }

      const bx0 = Math.max(0, element.x);
      const by0 = Math.max(0, element.y);
      const bx1 = Math.min(docWidth, element.x + element.width);
      const by1 = Math.min(docHeight, element.y + element.height);

      if (bx1 <= bx0 || by1 <= by0) {
        continue;
      }

      const startCol = Math.max(0, Math.floor(bx0 / 8));
      const endCol = Math.min(Math.ceil(docWidth / 8) - 1, Math.floor(bx1 / 8));
      const startRow = Math.max(0, Math.floor(by0 / 8));
      const endRow = Math.min(Math.ceil(docHeight / 8) - 1, Math.floor(by1 / 8));

      for (let col = startCol; col <= endCol; col++) {
        const cellX0 = col * 8;
        const cellX1 = cellX0 + 8;
        const ix0 = Math.max(cellX0, bx0);
        const ix1 = Math.min(cellX1, bx1);
        const iw = ix1 - ix0;
        if (iw <= 0) continue;

        for (let row = startRow; row <= endRow; row++) {
          const cellY0 = row * 8;
          const cellY1 = cellY0 + 8;
          const iy0 = Math.max(cellY0, by0);
          const iy1 = Math.min(cellY1, by1);
          const ih = iy1 - iy0;
          if (ih <= 0) continue;

          if (iw * ih >= 32) {
            coveredCells.add(`${col},${row}`);
          }
        }
      }
    }

    const coveredArea = coveredCells.size * 64;
    whitespaceRatio = Math.max(0, Math.min(1, 1 - coveredArea / totalArea));
  }

  const fontSizesSet = new Set<number>();
  for (const element of layout.elements) {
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
  const distinctFontSizes = fontSizes.length;

  const candidateEdges: number[] = [];
  for (const element of layout.elements) {
    if (element.kind !== "text" && element.kind !== "media") {
      continue;
    }
    if (element.width < 8) {
      continue;
    }
    candidateEdges.push(element.x);
  }
  candidateEdges.sort((a, b) => a - b);

  const edges: number[] = [];
  for (const x of candidateEdges) {
    const lastEdge = edges[edges.length - 1];
    if (lastEdge === undefined || x - lastEdge > 2) {
      edges.push(x);
    }
  }
  const alignmentEdges = edges.length;

  const colorsSet = new Set<string>();
  for (const element of layout.elements) {
    if (element.kind === "text" && element.color) {
      const normalized = normalizeHexColor(element.color);
      if (normalized) {
        colorsSet.add(normalized);
      }
    }
  }
  const distinctColors = colorsSet.size;

  return {
    whitespaceRatio,
    distinctFontSizes,
    alignmentEdges,
    distinctColors,
    fontSizes,
    edges,
  };
}

export function evaluateLayout(
  metrics: LayoutMetrics,
  guardrailThresholds: LayoutThresholds | undefined,
  path: string
): Issue[] {
  const issues: Issue[] = [];

  const whitespaceLimit =
    guardrailThresholds?.minWhitespaceRatio ??
    DEFAULT_LAYOUT_THRESHOLDS.minWhitespaceRatio;
  const whitespaceSeverity =
    guardrailThresholds?.minWhitespaceRatio !== undefined
      ? guardrailThresholds.severity ?? "error"
      : "warning";
  const whitespaceSource =
    guardrailThresholds?.minWhitespaceRatio !== undefined
      ? "guardrails"
      : "defaults";

  if (metrics.whitespaceRatio < whitespaceLimit) {
    issues.push({
      rule: "layout-whitespace",
      severity: whitespaceSeverity,
      path,
      message: `Whitespace ratio ${metrics.whitespaceRatio} is below minimum threshold ${whitespaceLimit} (from ${whitespaceSource}).`,
      fix: "Increase spacing tokens to increase whitespace.",
    });
  }

  const fontSizesLimit =
    guardrailThresholds?.maxDistinctFontSizes ??
    DEFAULT_LAYOUT_THRESHOLDS.maxDistinctFontSizes;
  const fontSizesSeverity =
    guardrailThresholds?.maxDistinctFontSizes !== undefined
      ? guardrailThresholds.severity ?? "error"
      : "warning";
  const fontSizesSource =
    guardrailThresholds?.maxDistinctFontSizes !== undefined
      ? "guardrails"
      : "defaults";

  if (metrics.distinctFontSizes > fontSizesLimit) {
    issues.push({
      rule: "layout-font-sizes",
      severity: fontSizesSeverity,
      path,
      message: `Distinct font sizes (${metrics.distinctFontSizes}) exceeds maximum threshold ${fontSizesLimit} (from ${fontSizesSource}).`,
      fix: "Remove a font size.",
    });
  }

  const alignmentLimit =
    guardrailThresholds?.maxAlignmentEdges ??
    DEFAULT_LAYOUT_THRESHOLDS.maxAlignmentEdges;
  const alignmentSeverity =
    guardrailThresholds?.maxAlignmentEdges !== undefined
      ? guardrailThresholds.severity ?? "error"
      : "warning";
  const alignmentSource =
    guardrailThresholds?.maxAlignmentEdges !== undefined
      ? "guardrails"
      : "defaults";

  if (metrics.alignmentEdges > alignmentLimit) {
    issues.push({
      rule: "layout-alignment",
      severity: alignmentSeverity,
      path,
      message: `Alignment edges (${metrics.alignmentEdges}) exceeds maximum threshold ${alignmentLimit} (from ${alignmentSource}).`,
      fix: "Align to an existing edge.",
    });
  }

  const colorsLimit =
    guardrailThresholds?.maxDistinctColors ??
    DEFAULT_LAYOUT_THRESHOLDS.maxDistinctColors;
  const colorsSeverity =
    guardrailThresholds?.maxDistinctColors !== undefined
      ? guardrailThresholds.severity ?? "error"
      : "warning";
  const colorsSource =
    guardrailThresholds?.maxDistinctColors !== undefined
      ? "guardrails"
      : "defaults";

  if (metrics.distinctColors > colorsLimit) {
    issues.push({
      rule: "layout-colors",
      severity: colorsSeverity,
      path,
      message: `Distinct text colors (${metrics.distinctColors}) exceeds maximum threshold ${colorsLimit} (from ${colorsSource}).`,
      fix: "Reduce text color variants.",
    });
  }

  return issues;
}
