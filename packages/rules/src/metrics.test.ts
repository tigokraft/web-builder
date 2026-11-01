import { describe, it, expect } from "vitest";
import {
  computeLayoutMetrics,
  evaluateLayout,
  DEFAULT_LAYOUT_THRESHOLDS,
  type MeasuredLayout,
  type LayoutMetrics,
} from "./metrics.js";

describe("metrics", () => {
  it("empty layout", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 1000, height: 800 },
      documentHeight: 800,
      elements: [],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.whitespaceRatio).toBe(1);
    expect(metrics.distinctFontSizes).toBe(0);
    expect(metrics.fontSizes).toEqual([]);
    expect(metrics.alignmentEdges).toBe(0);
    expect(metrics.edges).toEqual([]);
    expect(metrics.distinctColors).toBe(0);
  });

  it("full-coverage layout", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        {
          x: 0,
          y: 0,
          width: 800,
          height: 600,
          kind: "media",
        },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.whitespaceRatio).toBe(0);
  });

  it("box kind ignored for whitespace", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        {
          x: 0,
          y: 0,
          width: 800,
          height: 600,
          kind: "box",
        },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.whitespaceRatio).toBe(1);
  });

  it("font-size rounding", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        { x: 0, y: 0, width: 100, height: 20, kind: "text", fontSize: 14.1 },
        { x: 0, y: 30, width: 100, height: 20, kind: "text", fontSize: 13.9 },
        { x: 0, y: 60, width: 100, height: 20, kind: "text", fontSize: 16.3 },
        { x: 0, y: 90, width: 100, height: 20, kind: "text", fontSize: 16.7 },
        { x: 0, y: 120, width: 100, height: 20, kind: "box", fontSize: 24 },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.distinctFontSizes).toBe(2);
    expect(metrics.fontSizes).toEqual([14, 16.5]);
  });

  it("edge clustering within tolerance", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        { x: 10, y: 0, width: 100, height: 20, kind: "text" },
        { x: 11.5, y: 30, width: 100, height: 20, kind: "media" },
        { x: 20, y: 60, width: 50, height: 20, kind: "text" },
        { x: 21.8, y: 90, width: 50, height: 20, kind: "text" },
        { x: 50, y: 120, width: 6, height: 20, kind: "text" },
        { x: 80, y: 150, width: 50, height: 20, kind: "box" },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.alignmentEdges).toBe(2);
    expect(metrics.edges).toEqual([10, 20]);
  });

  it("color normalization", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        { x: 0, y: 0, width: 100, height: 20, kind: "text", color: "#FFF" },
        { x: 0, y: 30, width: 100, height: 20, kind: "text", color: "#ffffff" },
        { x: 0, y: 60, width: 100, height: 20, kind: "text", color: "#F00" },
        { x: 0, y: 90, width: 100, height: 20, kind: "text", color: "#ff0000" },
        { x: 0, y: 120, width: 100, height: 20, kind: "text", color: "#123456" },
        { x: 0, y: 150, width: 100, height: 20, kind: "box", color: "#000000" },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.distinctColors).toBe(3);
  });

  it("default thresholds give warnings", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.1,
      distinctFontSizes: 8,
      alignmentEdges: 10,
      distinctColors: 8,
      fontSizes: [12, 14, 16, 18, 20, 24, 28, 32],
      edges: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
    };
    const issues = evaluateLayout(metrics, undefined, "screens/home");
    expect(issues).toHaveLength(4);
    for (const issue of issues) {
      expect(issue.severity).toBe("warning");
      expect(issue.path).toBe("screens/home");
      expect(issue.message).toContain("defaults");
      expect(issue.fix).toBeDefined();
    }
    expect(issues.map((i) => i.rule)).toEqual([
      "layout-whitespace",
      "layout-font-sizes",
      "layout-alignment",
      "layout-colors",
    ]);
  });

  it("guardrail thresholds give errors", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.35,
      distinctFontSizes: 5,
      alignmentEdges: 7,
      distinctColors: 5,
      fontSizes: [12, 14, 16, 18, 20],
      edges: [10, 20, 30, 40, 50, 60, 70],
    };
    const guardrails = {
      minWhitespaceRatio: 0.4,
      maxDistinctFontSizes: 4,
      maxAlignmentEdges: 6,
      maxDistinctColors: 4,
    };
    const issues = evaluateLayout(metrics, guardrails, "screens/home");
    expect(issues).toHaveLength(4);
    for (const issue of issues) {
      expect(issue.severity).toBe("error");
      expect(issue.path).toBe("screens/home");
      expect(issue.message).toContain("guardrails");
      expect(issue.fix).toBeDefined();
    }
  });

  it("guardrail severity warning respected", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.2,
      distinctFontSizes: 2,
      alignmentEdges: 2,
      distinctColors: 2,
      fontSizes: [14, 16],
      edges: [10, 20],
    };
    const guardrails = {
      minWhitespaceRatio: 0.4,
      severity: "warning" as const,
    };
    const issues = evaluateLayout(metrics, guardrails, "screens/home");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("layout-whitespace");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.message).toContain("guardrails");
  });

  it("partial guardrail threshold overrides only specified metric", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.35,
      distinctFontSizes: 7,
      alignmentEdges: 4,
      distinctColors: 2,
      fontSizes: [12, 14, 16, 18, 20, 24, 28],
      edges: [10, 20, 30, 40],
    };
    const guardrails = {
      minWhitespaceRatio: 0.4,
    };
    const issues = evaluateLayout(metrics, guardrails, "screens/home");
    expect(issues).toHaveLength(2);

    const whitespaceIssue = issues.find((i) => i.rule === "layout-whitespace");
    const fontSizesIssue = issues.find((i) => i.rule === "layout-font-sizes");

    expect(whitespaceIssue?.severity).toBe("error");
    expect(whitespaceIssue?.message).toContain("guardrails");

    expect(fontSizesIssue?.severity).toBe("warning");
    expect(fontSizesIssue?.message).toContain("defaults");
  });

  it("satisfies default thresholds without issues", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: DEFAULT_LAYOUT_THRESHOLDS.minWhitespaceRatio,
      distinctFontSizes: DEFAULT_LAYOUT_THRESHOLDS.maxDistinctFontSizes,
      alignmentEdges: DEFAULT_LAYOUT_THRESHOLDS.maxAlignmentEdges,
      distinctColors: DEFAULT_LAYOUT_THRESHOLDS.maxDistinctColors,
      fontSizes: [14, 16, 18, 20, 24, 28],
      edges: [10, 20, 30, 40, 50, 60, 70, 80],
    };
    const issues = evaluateLayout(metrics, undefined, "screens/home");
    expect(issues).toHaveLength(0);
  });
});
