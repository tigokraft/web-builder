import { describe, it, expect } from "vitest";
import {
  computeLayoutMetrics,
  evaluateLayout,
  resolveLayoutThresholds,
  DEFAULT_LAYOUT_THRESHOLDS,
  LAYOUT_PROFILES,
  type MeasuredLayout,
  type LayoutMetrics,
  type MeasuredSection,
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

  it("844px band boundary coverage", () => {
    // 844 viewport height: band 0 has rows 0..105, band 1 has rows 106..210
    // Total document height 1688 = 2 * 844
    const layoutRow105: MeasuredLayout = {
      viewport: { width: 390, height: 844 },
      documentHeight: 1688,
      elements: [
        {
          x: 0,
          y: 840,
          width: 390,
          height: 8,
          kind: "media",
        },
      ],
    };
    const metricsRow105 = computeLayoutMetrics(layoutRow105);
    expect(metricsRow105.bands).toHaveLength(2);
    const band0_105 = metricsRow105.bands![0]!;
    const band1_105 = metricsRow105.bands![1]!;

    // Row 105 belongs to band 0 only
    expect(band0_105.mediaRatio).toBeGreaterThan(0);
    expect(band0_105.whitespaceRatio).toBeLessThan(1);
    expect(band1_105.mediaRatio).toBe(0);
    expect(band1_105.whitespaceRatio).toBe(1);

    // Row 106 (y: 848..856) belongs to band 1 only
    const layoutRow106: MeasuredLayout = {
      viewport: { width: 390, height: 844 },
      documentHeight: 1688,
      elements: [
        {
          x: 0,
          y: 848,
          width: 390,
          height: 8,
          kind: "media",
        },
      ],
    };
    const metricsRow106 = computeLayoutMetrics(layoutRow106);
    expect(metricsRow106.bands).toHaveLength(2);
    const band0_106 = metricsRow106.bands![0]!;
    const band1_106 = metricsRow106.bands![1]!;

    expect(band0_106.mediaRatio).toBe(0);
    expect(band0_106.whitespaceRatio).toBe(1);
    expect(band1_106.mediaRatio).toBeGreaterThan(0);
    expect(band1_106.whitespaceRatio).toBeLessThan(1);

    // Full coverage per band computes 0 whitespace / 1 media ratio
    const layoutFullBand0: MeasuredLayout = {
      viewport: { width: 390, height: 844 },
      documentHeight: 1688,
      elements: [
        {
          x: 0,
          y: 0,
          width: 390,
          height: 848, // All 106 rows (0..105) of band 0
          kind: "media",
        },
      ],
    };
    const metricsFullBand0 = computeLayoutMetrics(layoutFullBand0);
    expect(metricsFullBand0.bands![0]!.whitespaceRatio).toBe(0);
    expect(metricsFullBand0.bands![0]!.mediaRatio).toBe(1);
    expect(metricsFullBand0.bands![1]!.whitespaceRatio).toBe(1);
    expect(metricsFullBand0.bands![1]!.mediaRatio).toBe(0);
  });

  it("error band not demoted", () => {
    // Band 0 violates an error threshold with a smaller deficit (0.05).
    // Band 1 violates a warning threshold with a larger deficit (0.25).
    // The error band must be reported and not demoted to the warning band.
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.2,
      distinctFontSizes: 4,
      alignmentEdges: 5,
      distinctColors: 3,
      fontSizes: [12, 14, 16, 18],
      edges: [10, 20, 30, 40, 50],
      bands: [
        {
          index: 0,
          top: 0,
          bottom: 800,
          whitespaceRatio: 0.3, // Limit 0.35 -> deficit 0.05 (error from guardrails)
          textInkRatio: 0.3,
          mediaRatio: 0.4,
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
          whitespaceRatio: 0.1, // Limit 0.35 -> deficit 0.25 (warning from defaults)
          textInkRatio: 0.4,
          mediaRatio: 0.5,
          distinctFontSizes: 4,
          alignmentEdges: 3,
          distinctColors: 2,
          fontSizes: [12, 14, 16, 18],
          edges: [30, 40, 50],
        },
      ],
    };

    const guardrails = {
      firstViewportMinWhitespaceRatio: 0.35,
    };

    const issues = evaluateLayout(metrics, guardrails, "screens/home");
    const whitespaceIssues = issues.filter(
      (i) => i.rule === "layout-whitespace"
    );
    expect(whitespaceIssues).toHaveLength(1);
    expect(whitespaceIssues[0]?.severity).toBe("error");
    expect(whitespaceIssues[0]?.message).toContain("band 0");
    expect(whitespaceIssues[0]?.message).toContain("0.3");

    // When error band does not fail, warning band is reported
    const metricsPassBand0: LayoutMetrics = {
      ...metrics,
      bands: [
        {
          ...metrics.bands![0]!,
          whitespaceRatio: 0.4, // Passes 0.35
        },
        metrics.bands![1]!,
      ],
    };
    const issuesWarning = evaluateLayout(
      metricsPassBand0,
      guardrails,
      "screens/home"
    );
    const warningIssues = issuesWarning.filter(
      (i) => i.rule === "layout-whitespace"
    );
    expect(warningIssues).toHaveLength(1);
    expect(warningIssues[0]?.severity).toBe("warning");
    expect(warningIssues[0]?.message).toContain("band 1");
  });

  it("guardrail severity does not escalate default profile thresholds", () => {
    // layout.severity only applies to thresholds the guardrails set. Profile defaults always warn.
    const metrics: LayoutMetrics = {
      whitespaceRatio: 0.5,
      distinctFontSizes: 10, // Exceeds default limit 8
      alignmentEdges: 5,
      distinctColors: 3,
      fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28],
      edges: [10, 20, 30, 40, 50],
    };

    const guardrails = {
      severity: "error" as const,
    };

    const issuesWithGuardrails = evaluateLayout(
      metrics,
      guardrails,
      "screens/home"
    );
    const fontIssue = issuesWithGuardrails.find(
      (i) => i.rule === "layout-font-sizes"
    );
    expect(fontIssue).toBeDefined();
    expect(fontIssue?.severity).toBe("warning");
    expect(fontIssue?.message).toContain("defaults");

    // Without guardrails layout section, default profile thresholds remain warnings
    const issuesWithoutGuardrails = evaluateLayout(
      metrics,
      undefined,
      "screens/home"
    );
    const fontIssueWarning = issuesWithoutGuardrails.find(
      (i) => i.rule === "layout-font-sizes"
    );
    expect(fontIssueWarning).toBeDefined();
    expect(fontIssueWarning?.severity).toBe("warning");
    expect(fontIssueWarning?.message).toContain("defaults");
  });

  describe("resolveLayoutThresholds", () => {
    it("resolves profile fallback: screen.profile > guardrails.profile > platform default > dashboard", () => {
      // 1. screen.profile wins
      const res1 = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: { profile: "mobile" },
        defaultProfile: "dashboard",
      });
      expect(res1.profile).toBe("marketing");

      // 2. guardrails.profile wins over defaultProfile
      const res2 = resolveLayoutThresholds({
        guardrails: { profile: "mobile" },
        defaultProfile: "dashboard",
      });
      expect(res2.profile).toBe("mobile");

      // 3. defaultProfile wins when guardrails has no profile
      const res3 = resolveLayoutThresholds({
        defaultProfile: "mobile",
      });
      expect(res3.profile).toBe("mobile");

      // 4. defaults to dashboard
      const res4 = resolveLayoutThresholds({});
      expect(res4.profile).toBe("dashboard");
    });

    it("resolves threshold order: profile override > top-level guardrails > profile default", () => {
      const guardrails = {
        maxDistinctFontSizes: 12,
        maxAlignmentEdges: 15,
        profiles: {
          marketing: {
            maxDistinctFontSizes: 5,
          },
        },
      };

      const resolved = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails,
      });

      // maxDistinctFontSizes: came from profile override
      expect(resolved.maxDistinctFontSizes.value).toBe(5);
      expect(resolved.maxDistinctFontSizes.source).toBe("profile-override");

      // maxAlignmentEdges: came from top-level guardrails
      expect(resolved.maxAlignmentEdges.value).toBe(15);
      expect(resolved.maxAlignmentEdges.source).toBe("guardrails");

      // maxDistinctColors: came from LAYOUT_PROFILES.marketing default (5)
      expect(resolved.maxDistinctColors.value).toBe(LAYOUT_PROFILES.marketing.maxDistinctColors);
      expect(resolved.maxDistinctColors.source).toBe("defaults");
    });

    it("resolves firstViewportMinWhitespaceRatio fallback order", () => {
      // 1. Profile override firstViewportMinWhitespaceRatio
      const res1 = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          firstViewportMinWhitespaceRatio: 0.25,
          minWhitespaceRatio: 0.35,
          profiles: {
            marketing: {
              firstViewportMinWhitespaceRatio: 0.2,
              minWhitespaceRatio: 0.4,
            },
          },
        },
      });
      expect(res1.firstViewportMinWhitespaceRatio.value).toBe(0.2);
      expect(res1.firstViewportMinWhitespaceRatio.source).toBe("profile-override");

      // 2. Top-level guardrails firstViewportMinWhitespaceRatio
      const res2 = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          firstViewportMinWhitespaceRatio: 0.25,
          minWhitespaceRatio: 0.35,
          profiles: {
            marketing: {
              minWhitespaceRatio: 0.4,
            },
          },
        },
      });
      expect(res2.firstViewportMinWhitespaceRatio.value).toBe(0.25);
      expect(res2.firstViewportMinWhitespaceRatio.source).toBe("guardrails");

      // 3. Profile override minWhitespaceRatio
      const res3 = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          minWhitespaceRatio: 0.35,
          profiles: {
            marketing: {
              minWhitespaceRatio: 0.4,
            },
          },
        },
      });
      expect(res3.firstViewportMinWhitespaceRatio.value).toBe(0.4);
      expect(res3.firstViewportMinWhitespaceRatio.source).toBe("profile-override");

      // 4. Top-level guardrails minWhitespaceRatio
      const res4 = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          minWhitespaceRatio: 0.35,
        },
      });
      expect(res4.firstViewportMinWhitespaceRatio.value).toBe(0.35);
      expect(res4.firstViewportMinWhitespaceRatio.source).toBe("guardrails");

      // 5. Profile default
      const res5 = resolveLayoutThresholds({
        screenProfile: "marketing",
      });
      expect(res5.firstViewportMinWhitespaceRatio.value).toBe(
        LAYOUT_PROFILES.marketing.firstViewportMinWhitespaceRatio
      );
      expect(res5.firstViewportMinWhitespaceRatio.source).toBe("defaults");
    });

    it("resolves severity: entry severity > top-level severity > default (error for guardrails, warning for defaults)", () => {
      // Profile override with own severity
      const resEntrySev = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          severity: "error",
          profiles: {
            marketing: {
              maxDistinctFontSizes: 5,
              severity: "warning",
            },
          },
        },
      });
      expect(resEntrySev.maxDistinctFontSizes.severity).toBe("warning");

      // Profile override inheriting top-level severity
      const resInheritTop = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          severity: "warning",
          profiles: {
            marketing: {
              maxDistinctFontSizes: 5,
            },
          },
        },
      });
      expect(resInheritTop.maxDistinctFontSizes.severity).toBe("warning");

      // Profile override defaulting to error
      const resDefaultError = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          profiles: {
            marketing: {
              maxDistinctFontSizes: 5,
            },
          },
        },
      });
      expect(resDefaultError.maxDistinctFontSizes.severity).toBe("error");

      // Top-level guardrails with own severity
      const resTopSev = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          maxDistinctFontSizes: 5,
          severity: "warning",
        },
      });
      expect(resTopSev.maxDistinctFontSizes.severity).toBe("warning");

      // Top-level guardrails defaulting to error
      const resTopDefaultError = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          maxDistinctFontSizes: 5,
        },
      });
      expect(resTopDefaultError.maxDistinctFontSizes.severity).toBe("error");

      // Profile default with NO guardrails layout section -> warning
      const resNoGuardrails = resolveLayoutThresholds({
        screenProfile: "marketing",
      });
      expect(resNoGuardrails.maxDistinctFontSizes.severity).toBe("warning");

      // Profile default always warns, even when guardrails.layout.severity is set
      const resWithGuardrailSev = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: {
          severity: "error",
        },
      });
      expect(resWithGuardrailSev.maxDistinctFontSizes.severity).toBe("warning");

      // A profile chosen by guardrails.profile counts as a guardrail limit
      const resGuardrailProfile = resolveLayoutThresholds({
        guardrails: { profile: "mobile" },
      });
      expect(resGuardrailProfile.maxAlignmentEdges.severity).toBe("error");
      expect(resGuardrailProfile.maxAlignmentEdges.source).toBe("guardrails");

      // ...but a screen profile that differs from it does not
      const resScreenOther = resolveLayoutThresholds({
        screenProfile: "marketing",
        guardrails: { profile: "mobile" },
      });
      expect(resScreenOther.maxAlignmentEdges.severity).toBe("warning");
    });

    it("names the profile used and source in evaluateLayout issue messages", () => {
      const metrics: LayoutMetrics = {
        whitespaceRatio: 0.1,
        distinctFontSizes: 10,
        alignmentEdges: 25,
        distinctColors: 10,
        fontSizes: [10, 12, 14, 16, 18, 20, 22, 24, 26, 28],
        edges: [10, 20, 30, 40, 50, 60, 70, 80, 90, 100],
      };

      const guardrails = {
        maxAlignmentEdges: 20,
        profiles: {
          marketing: {
            maxDistinctFontSizes: 6,
          },
        },
      };

      const issues = evaluateLayout(metrics, guardrails, "screens/home", {
        resolvedThresholds: resolveLayoutThresholds({
          screenProfile: "marketing",
          guardrails,
        }),
      });

      // font sizes from screen profile override
      const fontIssue = issues.find((i) => i.rule === "layout-font-sizes");
      expect(fontIssue).toBeDefined();
      expect(fontIssue?.message).toContain('profile "marketing"');
      expect(fontIssue?.message).toContain("guardrails.profiles.marketing");

      // alignment edges from guardrails
      const edgeIssue = issues.find((i) => i.rule === "layout-alignment");
      expect(edgeIssue).toBeDefined();
      expect(edgeIssue?.message).toContain('profile "marketing"');
      expect(edgeIssue?.message).toContain("guardrails");

      // colors from profile default
      const colorIssue = issues.find((i) => i.rule === "layout-colors");
      expect(colorIssue).toBeDefined();
      expect(colorIssue?.message).toContain('profile "marketing"');
      expect(colorIssue?.message).toContain("defaults");
    });
  });

  describe("section metrics", () => {
    const baseMetrics: LayoutMetrics = {
      whitespaceRatio: 0.5,
      distinctFontSizes: 2,
      alignmentEdges: 2,
      distinctColors: 2,
      fontSizes: [14, 16],
      edges: [100, 200],
      bands: [
        {
          index: 0,
          top: 0,
          bottom: 800,
          whitespaceRatio: 0.5,
          textInkRatio: 0.2,
          mediaRatio: 0.3,
          distinctFontSizes: 2,
          alignmentEdges: 2,
          distinctColors: 2,
          fontSizes: [14, 16],
          edges: [100, 200],
        },
      ],
    };

    it("passes sections through unchanged in computeLayoutMetrics", () => {
      const sections: MeasuredSection[] = [
        { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
        { id: "features", top: 800, height: 700, contentLeft: 100, contentRight: 1340 },
      ];
      const layout: MeasuredLayout = {
        viewport: { width: 1440, height: 800 },
        documentHeight: 1500,
        elements: [],
        sections,
      };
      const metrics = computeLayoutMetrics(layout);
      expect(metrics.sections).toBe(sections);
    });

    describe("hero-fold", () => {
      it("fires when next section top / viewport height is below heroFoldRatio (0.9)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 700, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const heroIssue = issues.find((i) => i.rule === "hero-fold");
        expect(heroIssue).toBeDefined();
        expect(heroIssue?.severity).toBe("warning");
        expect(heroIssue?.path).toBe("screens/home.sections.hero");
        expect(heroIssue?.message).toMatch(
          /hero shares the first screen with the next section/i
        );
        expect(heroIssue?.message).toContain("0.88");
        expect(heroIssue?.message).toContain("defaults");
        expect(heroIssue?.fix).toBe(
          "Give the hero the first screen alone or move content out of it."
        );
      });

      it("stays silent at boundary (ratio == 0.9)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 720, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "hero-fold")).toBeUndefined();
      });

      it("is exempt when first section is not hero", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "intro", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 500, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "hero-fold")).toBeUndefined();
      });

      it("is exempt when there is no next section", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "hero-fold")).toBeUndefined();
      });

      it("is checked on mobile", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 20, contentRight: 370 },
            { id: "features", top: 700, height: 800, contentLeft: 20, contentRight: 370 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
          viewport: "mobile",
        });
        expect(issues.find((i) => i.rule === "hero-fold")).toBeDefined();
      });
    });

    describe("section-height", () => {
      it("fires when section height exceeds maxSectionHeightRatio (1.15) and <= 3", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 960, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const heightIssue = issues.find((i) => i.rule === "section-height");
        expect(heightIssue).toBeDefined();
        expect(heightIssue?.severity).toBe("warning");
        expect(heightIssue?.path).toBe("screens/home.sections.features");
        expect(heightIssue?.message).toContain('"features"');
        expect(heightIssue?.message).toContain("1.2");
        expect(heightIssue?.message).toContain("defaults");
        expect(heightIssue?.fix).toBe("Split it or tighten it to fit one screen.");
      });

      it("rounds section-height ratio in message to two decimals", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 950, contentLeft: 100, contentRight: 1340 }, // 950/800 = 1.1875
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const heightIssue = issues.find((i) => i.rule === "section-height");
        expect(heightIssue?.message).toContain("1.19");
      });

      it("stays silent at boundary (ratio == 1.15)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 920, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeUndefined();
      });

      it("hero is exempt from section-height", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 1200, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 1200, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeUndefined();
      });

      it("sections taller than 3 viewports skip section-height", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "faq", top: 800, height: 2500, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeUndefined();
      });

      it("fires when section height is exactly 3 viewports (ratio == 3)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "pricing", top: 800, height: 2400, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeDefined();
      });

      it("is skipped on mobile", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 960, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
          viewport: "mobile",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeUndefined();
      });
    });

    describe("section-fill", () => {
      it("fires when section height is below minSectionHeightRatio (0.6)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 400, contentLeft: 100, contentRight: 1340 },
            { id: "footer", top: 1200, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const fillIssue = issues.find((i) => i.rule === "section-fill");
        expect(fillIssue).toBeDefined();
        expect(fillIssue?.severity).toBe("warning");
        expect(fillIssue?.path).toBe("screens/home.sections.features");
        expect(fillIssue?.message).toContain('"features"');
        expect(fillIssue?.message).toContain("0.5");
        expect(fillIssue?.message).toContain("defaults");
        expect(fillIssue?.fix).toBe(
          "Give the section enough content or room to fill most of a screen, or merge it with a neighbour."
        );
      });

      it("rounds section-fill ratio in message to two decimals", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 450, contentLeft: 100, contentRight: 1340 }, // 450/800 = 0.5625
            { id: "footer", top: 1250, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const fillIssue = issues.find((i) => i.rule === "section-fill");
        expect(fillIssue?.message).toContain("0.56");
      });

      it("stays silent at boundary (ratio == 0.6)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 480, contentLeft: 100, contentRight: 1340 },
            { id: "footer", top: 1280, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-fill")).toBeUndefined();
      });

      it("hero is exempt from section-fill", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 400, contentLeft: 100, contentRight: 1340 },
            { id: "footer", top: 800, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-fill")).toBeUndefined();
      });

      it("last section is exempt from section-fill", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "footer", top: 800, height: 300, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-fill")).toBeUndefined();
      });

      it("is skipped on mobile", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 400, contentLeft: 100, contentRight: 1340 },
            { id: "footer", top: 1200, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
          viewport: "mobile",
        });
        expect(issues.find((i) => i.rule === "section-fill")).toBeUndefined();
      });
    });

    describe("edge-balance", () => {
      it("fires when content left and right gaps differ by more than maxEdgeImbalancePx (16)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "features", top: 800, height: 800, contentLeft: 100, contentRight: 1300 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const edgeIssue = issues.find((i) => i.rule === "edge-balance");
        expect(edgeIssue).toBeDefined();
        expect(edgeIssue?.severity).toBe("warning");
        expect(edgeIssue?.path).toBe("screens/home.sections.features");
        expect(edgeIssue?.message).toContain('"features"');
        expect(edgeIssue?.message).toContain("left gap 100px");
        expect(edgeIssue?.message).toContain("right gap 140px");
        expect(edgeIssue?.message).toContain("defaults");
        expect(edgeIssue?.fix).toBe(
          "Centre the content column or give both sides the same margin token."
        );
      });

      it("stays silent at boundary (imbalance == 16)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "features", top: 800, height: 800, contentLeft: 100, contentRight: 1324 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "edge-balance")).toBeUndefined();
      });

      it("skips sections without content (null contentLeft / contentRight)", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "spacer", top: 800, height: 800, contentLeft: null, contentRight: null },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "edge-balance")).toBeUndefined();
      });

      it("is skipped on mobile", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "features", top: 800, height: 800, contentLeft: 100, contentRight: 1300 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
          viewport: "mobile",
        });
        expect(issues.find((i) => i.rule === "edge-balance")).toBeUndefined();
      });

      it("skips edge-balance when skipEdgeBalance is true, and checks it when omitted or false", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "features", top: 800, height: 800, contentLeft: 100, contentRight: 1300 },
          ],
        };
        const issuesSkipped = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
          skipEdgeBalance: true,
        });
        expect(issuesSkipped.find((i) => i.rule === "edge-balance")).toBeUndefined();

        const issuesNormal = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issuesNormal.find((i) => i.rule === "edge-balance")).toBeDefined();
      });
    });

    describe("profile and guardrail overrides", () => {
      it("dashboard profile runs none of the section metrics", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 1200, contentLeft: 100, contentRight: 1300 },
            { id: "features", top: 500, height: 300, contentLeft: 100, contentRight: 1300 },
            { id: "footer", top: 800, height: 800, contentLeft: 100, contentRight: 1300 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "dashboard",
        });
        expect(
          issues.filter((i) =>
            ["hero-fold", "section-height", "section-fill", "edge-balance"].includes(i.rule)
          )
        ).toHaveLength(0);
      });

      it("guardrails override changes the value and makes it an error with source guardrails", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 1000, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(
          metrics,
          { maxSectionHeightRatio: 1.2 },
          "screens/home",
          { defaultProfile: "marketing" }
        );
        const heightIssue = issues.find((i) => i.rule === "section-height");
        expect(heightIssue).toBeDefined();
        expect(heightIssue?.severity).toBe("error");
        expect(heightIssue?.message).toContain("guardrails");
        expect(heightIssue?.message).toContain("1.2");
      });
    });

    describe("viewport fallbacks in section checks", () => {
      it("falls back to first band height when metrics.viewport is missing", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          bands: [
            {
              ...baseMetrics.bands![0]!,
              top: 0,
              bottom: 1000,
            },
          ],
          sections: [
            { id: "hero", top: 0, height: 1000, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 1000, height: 1100, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        expect(issues.find((i) => i.rule === "section-height")).toBeUndefined();
      });

      it("falls back to first band height and 1440 width when viewport dimensions are 0 or less", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          viewport: { width: 0, height: 0 },
          bands: [
            {
              ...baseMetrics.bands![0]!,
              top: 0,
              bottom: 800,
            },
          ],
          sections: [
            { id: "features", top: 800, height: 800, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        // 1440 width fallback means leftGap (100) == rightGap (1440 - 1340 = 100), so no edge-balance issue
        expect(issues.find((i) => i.rule === "edge-balance")).toBeUndefined();
      });

      it("falls back to 800 height and 1440 width when viewport is missing and bands have no height", () => {
        const metrics: LayoutMetrics = {
          ...baseMetrics,
          viewport: undefined,
          bands: [],
          sections: [
            { id: "hero", top: 0, height: 800, contentLeft: 100, contentRight: 1340 },
            { id: "features", top: 800, height: 960, contentLeft: 100, contentRight: 1340 },
          ],
        };
        const issues = evaluateLayout(metrics, undefined, "screens/home", {
          defaultProfile: "marketing",
        });
        const heightIssue = issues.find((i) => i.rule === "section-height");
        expect(heightIssue).toBeDefined();
        expect(heightIssue?.message).toContain("1.2");
      });
    });
  });
});
