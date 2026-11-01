import { describe, it, expect } from "vitest";
import {
  computeLayoutMetrics,
  evaluateLayout,
  DEFAULT_LAYOUT_THRESHOLDS,
  LAYOUT_PROFILES,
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
    expect(metrics.textInkRatio).toBe(0);
    expect(metrics.mediaRatio).toBe(0);
    expect(metrics.distinctFontSizes).toBe(0);
    expect(metrics.fontSizes).toEqual([]);
    expect(metrics.alignmentEdges).toBe(0);
    expect(metrics.edges).toEqual([]);
    expect(metrics.distinctColors).toBe(0);
    expect(metrics.bands).toHaveLength(1);
    expect(metrics.bands[0]?.whitespaceRatio).toBe(1);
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
    expect(metrics.mediaRatio).toBe(1);
    expect(metrics.textInkRatio).toBe(0);
    expect(metrics.bands[0]?.whitespaceRatio).toBe(0);
    expect(metrics.bands[0]?.mediaRatio).toBe(1);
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
    expect(metrics.bands[0]?.whitespaceRatio).toBe(1);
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
        { x: 50, y: 90, width: 50, height: 20, kind: "text" }, // Same line as 21.8, not leftmost -> ignored
        { x: 80, y: 150, width: 50, height: 20, kind: "box" },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.alignmentEdges).toBe(2);
    expect(metrics.edges).toEqual([10, 20]);
  });

  it("first-box-per-line edges and viewport clipping", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 600 },
      documentHeight: 600,
      elements: [
        // Line 1: y=50, two text boxes. Leftmost is x=40, second is x=150
        { x: 150, y: 50, width: 100, height: 20, kind: "text" },
        { x: 40, y: 50, width: 80, height: 20, kind: "text" },
        // Line 2: y=100.2 (within 2px of y=100), two text boxes. Leftmost is x=80
        { x: 200, y: 100, width: 100, height: 20, kind: "text" },
        { x: 80, y: 101, width: 90, height: 20, kind: "text" },
        // Media left edge at x=120
        { x: 120, y: 200, width: 50, height: 50, kind: "media" },
        // Box with x at or beyond viewport.width -> ignored
        { x: 800, y: 250, width: 50, height: 20, kind: "text" },
        { x: 850, y: 280, width: 50, height: 20, kind: "text" },
        // Box with right edge at or below 0 -> ignored
        { x: -50, y: 300, width: 40, height: 20, kind: "text" },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    // Candidate edges: 40 (line 1), 80 (line 2), 120 (media)
    expect(metrics.edges).toEqual([40, 80, 120]);
    expect(metrics.alignmentEdges).toBe(3);
  });

  it("banding across viewport height slices", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 800, height: 800 },
      documentHeight: 1600,
      elements: [
        // Band 0 element (y < 800)
        { x: 20, y: 100, width: 200, height: 40, kind: "text", fontSize: 16, color: "#111111" },
        // Band 1 element (y >= 800)
        { x: 50, y: 900, width: 200, height: 40, kind: "text", fontSize: 24, color: "#ffffff" },
      ],
    };
    const metrics = computeLayoutMetrics(layout);
    expect(metrics.bands).toHaveLength(2);

    const band0 = metrics.bands[0]!;
    expect(band0.index).toBe(0);
    expect(band0.top).toBe(0);
    expect(band0.bottom).toBe(800);
    expect(band0.distinctFontSizes).toBe(1);
    expect(band0.fontSizes).toEqual([16]);
    expect(band0.distinctColors).toBe(1);
    expect(band0.edges).toEqual([20]);

    const band1 = metrics.bands[1]!;
    expect(band1.index).toBe(1);
    expect(band1.top).toBe(800);
    expect(band1.bottom).toBe(1600);
    expect(band1.distinctFontSizes).toBe(1);
    expect(band1.fontSizes).toEqual([24]);
    expect(band1.distinctColors).toBe(1);
    expect(band1.edges).toEqual([50]);

    // Page-level accumulates both
    expect(metrics.distinctFontSizes).toBe(2);
    expect(metrics.fontSizes).toEqual([16, 24]);
    expect(metrics.distinctColors).toBe(2);
  });

  it("reports the worst band naming band index and y range", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.5,
      distinctFontSizes: 12,
      alignmentEdges: 5,
      distinctColors: 3,
      fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32],
      edges: [10, 20, 30, 40, 50],
      bands: [
        {
          index: 0,
          top: 0,
          bottom: 800,
          whitespaceRatio: 0.5,
          textInkRatio: 0.2,
          mediaRatio: 0.3,
          distinctFontSizes: 4,
          alignmentEdges: 2,
          distinctColors: 2,
          fontSizes: [12, 14, 16, 18],
          edges: [10, 20],
        },
        {
          index: 1,
          top: 800,
          bottom: 1600,
          whitespaceRatio: 0.5,
          textInkRatio: 0.2,
          mediaRatio: 0.3,
          distinctFontSizes: 12, // Exceeds default limit of 8
          alignmentEdges: 3,
          distinctColors: 3,
          fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32],
          edges: [30, 40, 50],
        },
      ],
    };

    const issues = evaluateLayout(metrics, undefined, "screens/home");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("layout-font-sizes");
    expect(issues[0]?.message).toContain("band 1 (y: 800-1600)");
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
      distinctFontSizes: 10,
      alignmentEdges: 25,
      distinctColors: 10,
      fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28],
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
      distinctFontSizes: 10,
      alignmentEdges: 4,
      distinctColors: 2,
      fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28],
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
      whitespaceRatio: DEFAULT_LAYOUT_THRESHOLDS.minWhitespaceRatio ?? 0.35,
      distinctFontSizes: DEFAULT_LAYOUT_THRESHOLDS.maxDistinctFontSizes ?? 8,
      alignmentEdges: DEFAULT_LAYOUT_THRESHOLDS.maxAlignmentEdges ?? 20,
      distinctColors: DEFAULT_LAYOUT_THRESHOLDS.maxDistinctColors ?? 7,
      fontSizes: [14, 16, 18, 20, 24, 28],
      edges: [10, 20, 30, 40, 50, 60, 70, 80],
    };
    const issues = evaluateLayout(metrics, undefined, "screens/home");
    expect(issues).toHaveLength(0);
  });

  it("profile resolution order: explicit number > guardrail profile > options default profile", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.42,
      distinctFontSizes: 7,
      alignmentEdges: 9,
      distinctColors: 5,
      fontSizes: [12, 14, 16, 18, 20, 22, 24],
      edges: [10, 20, 30, 40, 50, 60, 70, 80, 90],
    };

    // 1. With options defaultProfile "marketing" (minWhitespaceRatio 0.30 for band 0, maxDistinctFontSizes 6):
    // distinctFontSizes: 7 > 6 -> triggers warning from defaults
    const issuesOptions = evaluateLayout(metrics, undefined, "screens/home", {
      defaultProfile: "marketing",
    });
    const fontIssueOptions = issuesOptions.find((i) => i.rule === "layout-font-sizes");
    expect(fontIssueOptions).toBeDefined();
    expect(fontIssueOptions?.severity).toBe("warning");
    expect(fontIssueOptions?.message).toContain("(from defaults)");

    // 2. With guardrail profile "mobile" (maxDistinctFontSizes 7, maxAlignmentEdges 8):
    // alignmentEdges 9 > 8 -> triggers error from guardrails
    const issuesGuardrailProfile = evaluateLayout(
      metrics,
      { profile: "mobile" },
      "screens/home",
      { defaultProfile: "dashboard" }
    );
    const edgeIssueProfile = issuesGuardrailProfile.find((i) => i.rule === "layout-alignment");
    expect(edgeIssueProfile).toBeDefined();
    expect(edgeIssueProfile?.severity).toBe("error");
    expect(edgeIssueProfile?.message).toContain("(from guardrails)");

    // 3. Explicit guardrail number overrides profile value
    const issuesExplicit = evaluateLayout(
      metrics,
      { profile: "mobile", maxAlignmentEdges: 15 },
      "screens/home"
    );
    // alignmentEdges: 9 <= 15 -> passes
    const edgeIssueExplicit = issuesExplicit.find((i) => i.rule === "layout-alignment");
    expect(edgeIssueExplicit).toBeUndefined();
  });

  it("component target skipping: skips whitespace and edge rules", () => {
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.1, // Would violate whitespace
      distinctFontSizes: 12, // Violates font sizes
      alignmentEdges: 30, // Would violate alignment edges
      distinctColors: 10, // Violates colors
      fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32],
      edges: [10, 20, 30, 40, 50],
    };

    const issues = evaluateLayout(metrics, undefined, "components/button", {
      targetKind: "component",
    });

    const ruleNames = issues.map((i) => i.rule);
    expect(ruleNames).not.toContain("layout-whitespace");
    expect(ruleNames).not.toContain("layout-blank");
    expect(ruleNames).not.toContain("layout-alignment");
    expect(ruleNames).toContain("layout-font-sizes");
    expect(ruleNames).toContain("layout-colors");
  });

  it("layout-blank fires on band 0 whitespace ratio exceeding maxWhitespaceRatio", () => {
    const blankMetrics: LayoutMetrics = {
      whitespaceRatio: 0.98,
      distinctFontSizes: 0,
      alignmentEdges: 0,
      distinctColors: 0,
      fontSizes: [],
      edges: [],
      bands: [
        {
          index: 0,
          top: 0,
          bottom: 800,
          whitespaceRatio: 0.98,
          textInkRatio: 0,
          mediaRatio: 0,
          distinctFontSizes: 0,
          alignmentEdges: 0,
          distinctColors: 0,
          fontSizes: [],
          edges: [],
        },
      ],
    };

    const issues = evaluateLayout(blankMetrics, undefined, "screens/blank");
    const blankIssue = issues.find((i) => i.rule === "layout-blank");
    expect(blankIssue).toBeDefined();
    expect(blankIssue?.rule).toBe("layout-blank");
    expect(blankIssue?.severity).toBe("warning");
    expect(blankIssue?.message).toContain("band 0 (y: 0-800)");
    expect(blankIssue?.message).toContain("0.98");

    // Guardrail severity gives error
    const guardrailIssues = evaluateLayout(
      blankMetrics,
      { maxWhitespaceRatio: 0.95 },
      "screens/blank"
    );
    const guardrailBlank = guardrailIssues.find((i) => i.rule === "layout-blank");
    expect(guardrailBlank?.severity).toBe("error");

    // Component target skips layout-blank
    const componentIssues = evaluateLayout(blankMetrics, undefined, "components/card", {
      targetKind: "component",
    });
    expect(componentIssues.find((i) => i.rule === "layout-blank")).toBeUndefined();
  });
});
