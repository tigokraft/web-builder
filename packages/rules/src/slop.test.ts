import { describe, it, expect } from "vitest";
import { resolveArtDirection } from "./art-direction.js";
import type { MeasuredLayout } from "./metrics.js";
import {
  ART_EXCEPTION_KINDS,
  EMPTY_SLOP_FINDINGS,
  slopIssues,
  specDriftIssues,
  type SlopFindings,
} from "./slop.js";

function makeFindings(overrides: Partial<SlopFindings> = {}): SlopFindings {
  return {
    ...EMPTY_SLOP_FINDINGS,
    ...overrides,
  };
}

describe("slopIssues", () => {
  it("returns no issues for EMPTY_SLOP_FINDINGS", () => {
    expect(
      slopIssues(EMPTY_SLOP_FINDINGS, {
        path: "screens.landing",
        where: "at desktop light",
        isScreen: true,
        exceptionBudget: 1,
      })
    ).toEqual([]);
  });

  it("emits warning by default for every pattern and aggregates with at most 3 samples truncated to 40 chars", () => {
    const longText = "A".repeat(55);
    const findings = makeFindings({
      sideTabStripes: [
        { text: longText, widthPx: 4, chroma: 0.14 },
        { text: "Card Two", widthPx: 4, chroma: 0.12 },
        { text: "Card Three", widthPx: 4, chroma: 0.12 },
        { text: "Card Four", widthPx: 4, chroma: 0.12 },
      ],
      glowShadows: [{ text: "CTA", chroma: 0.15 }],
      gradientText: [{ text: "Hero Title" }],
      eyebrowNumbers: [{ text: "01 — OVERVIEW" }],
      trailingArrows: [{ text: "Learn more →" }],
      spacingValues: [16, 24],
      spacedElementCount: 12,
      threeColumnRows: [{ sectionIndex: 1 }, { sectionIndex: 2 }],
    });

    const issues = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
    });

    expect(issues.map((i) => i.rule)).toEqual([
      "slop-side-tab-stripe",
      "slop-glow-shadow",
      "slop-gradient-text",
      "slop-eyebrow-number",
      "slop-monotonous-spacing",
      "slop-repeated-3col-cards",
    ]);

    for (const issue of issues) {
      expect(issue.severity).toBe("warning");
      expect(issue.path).toBe("screens.landing");
      expect(issue.message).toContain("at desktop light");
      expect(issue.fix).toBeTruthy();
    }

    const sideTabIssue = issues[0]!;
    expect(sideTabIssue.message).not.toContain("A".repeat(41));
    expect(sideTabIssue.message).toContain(`${"A".repeat(39)}…`);
    expect(sideTabIssue.message).toContain("Card Two");
    expect(sideTabIssue.message).toContain("Card Three");
    expect(sideTabIssue.message).not.toContain("Card Four");

    const eyebrowIssue = issues[3]!;
    expect(eyebrowIssue.message).toContain("01 — OVERVIEW");
    expect(eyebrowIssue.message).toContain("Learn more →");
  });

  it("elevates severity to error when pattern id is in banned", () => {
    const findings = makeFindings({
      glowShadows: [{ text: "Glow Card", chroma: 0.1 }],
      gradientText: [{ text: "Headline" }],
    });

    const issues = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
      banned: ["glow-shadow"],
    });

    expect(issues).toHaveLength(2);
    expect(issues[0]!.rule).toBe("slop-glow-shadow");
    expect(issues[0]!.severity).toBe("error");
    expect(issues[1]!.rule).toBe("slop-gradient-text");
    expect(issues[1]!.severity).toBe("warning");
  });

  it("elevates severity to error via antiReferences (exact or slop- prefixed) and names the label", () => {
    const findings = makeFindings({
      glowShadows: [{ text: "Card", chroma: 0.12 }],
      gradientText: [{ text: "Title" }],
    });

    const issues = slopIssues(findings, {
      path: "screens.landing",
      where: "at mobile dark",
      isScreen: true,
      antiReferences: [
        {
          label: "Generic SaaS Template",
          forbiddenTraits: ["glow-shadow"],
        },
        {
          label: "Neon Startup",
          forbiddenTraits: ["slop-gradient-text"],
        },
      ],
    });

    expect(issues).toHaveLength(2);
    expect(issues[0]!.severity).toBe("error");
    expect(issues[0]!.message).toContain("Generic SaaS Template");
    expect(issues[1]!.severity).toBe("error");
    expect(issues[1]!.message).toContain("Neon Startup");
  });

  it("skips eyebrow-number when allowEyebrowNumbers is true", () => {
    const findings = makeFindings({
      eyebrowNumbers: [{ text: "01 — STEP" }],
      trailingArrows: [{ text: "Next →" }],
    });

    const skipped = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
      allowEyebrowNumbers: true,
    });
    expect(skipped).toEqual([]);

    const flagged = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
      allowEyebrowNumbers: false,
    });
    expect(flagged).toHaveLength(1);
    expect(flagged[0]!.rule).toBe("slop-eyebrow-number");
  });

  it("enforces monotonous-spacing thresholds (11 elements ok, 12 with 3 values flagged, 4 values ok)", () => {
    const belowCount = slopIssues(
      makeFindings({
        spacedElementCount: 11,
        spacingValues: [16, 24],
      }),
      {
        path: "screens.landing",
        where: "at desktop light",
        isScreen: true,
      }
    );
    expect(belowCount).toEqual([]);

    const monotonous = slopIssues(
      makeFindings({
        spacedElementCount: 12,
        spacingValues: [8, 16, 24],
      }),
      {
        path: "screens.landing",
        where: "at desktop light",
        isScreen: true,
      }
    );
    expect(monotonous).toHaveLength(1);
    expect(monotonous[0]!.rule).toBe("slop-monotonous-spacing");
    expect(monotonous[0]!.message).toContain("8");
    expect(monotonous[0]!.message).toContain("16");
    expect(monotonous[0]!.message).toContain("24");

    const varied = slopIssues(
      makeFindings({
        spacedElementCount: 12,
        spacingValues: [8, 16, 24, 48],
      }),
      {
        path: "screens.landing",
        where: "at desktop light",
        isScreen: true,
      }
    );
    expect(varied).toEqual([]);
  });

  it("never emits monotonous-spacing or repeated-3col-cards when isScreen is false", () => {
    const findings = makeFindings({
      spacedElementCount: 20,
      spacingValues: [16],
      threeColumnRows: [{ sectionIndex: 0 }, { sectionIndex: 1 }],
    });

    const issues = slopIssues(findings, {
      path: "components.card",
      where: "at desktop light",
      isScreen: false,
    });

    expect(issues).toEqual([]);
  });

  it("does not emit repeated-3col-cards for non-consecutive sectionIndex values", () => {
    const issues = slopIssues(
      makeFindings({
        threeColumnRows: [{ sectionIndex: 0 }, { sectionIndex: 2 }],
      }),
      {
        path: "screens.landing",
        where: "at desktop light",
        isScreen: true,
      }
    );

    expect(issues).toEqual([]);
  });

  it("checks exceptionBudget and unknown exception kinds only when exceptionBudget is defined", () => {
    const findings = makeFindings({
      exceptions: [
        { kind: ART_EXCEPTION_KINDS[0], text: "Hero Bleed" },
        { kind: "floating-badge", text: "Badge" },
      ],
    });

    const omittedBudget = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
    });
    expect(omittedBudget).toEqual([]);

    const withinBudget = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
      exceptionBudget: 2,
    });
    expect(withinBudget).toHaveLength(1);
    expect(withinBudget[0]!.rule).toBe("drift-exception-kind");
    expect(withinBudget[0]!.severity).toBe("warning");
    expect(withinBudget[0]!.message).toContain("floating-badge");

    const overBudget = slopIssues(findings, {
      path: "screens.landing",
      where: "at desktop light",
      isScreen: true,
      exceptionBudget: 1,
    });
    expect(overBudget.map((i) => [i.rule, i.severity])).toEqual([
      ["drift-exception-budget", "error"],
      ["drift-exception-kind", "warning"],
    ]);
  });
});

describe("specDriftIssues", () => {
  const swiss = resolveArtDirection({
    version: 1,
    meta: { posture: "classical_swiss" },
  });

  it("emits drift-spec warning when display-to-body ratio is below h1ToBodyMinRatio", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [
        {
          x: 0,
          y: 0,
          width: 400,
          height: 40,
          kind: "text",
          fontSize: 24,
          text: "Short Title",
        },
        {
          x: 0,
          y: 60,
          width: 400,
          height: 60,
          kind: "text",
          fontSize: 16,
          text: "Body paragraph copy that is much longer than the heading.",
        },
        {
          x: 0,
          y: 140,
          width: 100,
          height: 16,
          kind: "text",
          fontSize: 12,
          text: "Tag",
        },
      ],
    };

    const issues = specDriftIssues(layout, swiss, {
      path: "screens.landing",
      where: "at desktop light",
    });

    expect(issues).toHaveLength(1);
    expect(issues[0]!.rule).toBe("drift-spec");
    expect(issues[0]!.severity).toBe("warning");
    expect(issues[0]!.path).toBe("screens.landing");
    expect(issues[0]!.message).toContain("1.50");
    expect(issues[0]!.message).toContain(
      String(swiss.typography.h1ToBodyMinRatio)
    );
    expect(issues[0]!.message).toContain("classical_swiss");
    expect(issues[0]!.fix).toBeTruthy();
  });

  it("returns no issues when ratio meets or exceeds h1ToBodyMinRatio", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [
        {
          x: 0,
          y: 0,
          width: 500,
          height: 60,
          kind: "text",
          fontSize: 40,
          text: "Headline",
        },
        {
          x: 0,
          y: 80,
          width: 400,
          height: 60,
          kind: "text",
          fontSize: 16,
          text: "Body paragraph copy longer than headline.",
        },
      ],
    };

    expect(
      specDriftIssues(layout, swiss, {
        path: "screens.landing",
        where: "at desktop light",
      })
    ).toEqual([]);
  });

  it("defaults omitted element text length to 1 when picking body size", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [
        { x: 0, y: 0, width: 400, height: 40, kind: "text", fontSize: 24 },
        { x: 0, y: 60, width: 400, height: 20, kind: "text", fontSize: 16 },
        { x: 0, y: 90, width: 400, height: 20, kind: "text", fontSize: 16 },
      ],
    };

    const issues = specDriftIssues(layout, swiss, {
      path: "screens.landing",
      where: "at desktop light",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]!.rule).toBe("drift-spec");
    expect(issues[0]!.message).toContain("1.50");
  });

  it("returns no issues when there is only a single font size", () => {
    const layout: MeasuredLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [
        {
          x: 0,
          y: 0,
          width: 400,
          height: 24,
          kind: "text",
          fontSize: 16,
          text: "Line one",
        },
        {
          x: 0,
          y: 30,
          width: 400,
          height: 24,
          kind: "text",
          fontSize: 16,
          text: "Line two",
        },
        {
          x: 0,
          y: 70,
          width: 400,
          height: 200,
          kind: "box",
          fontSize: 48,
        },
      ],
    };

    expect(
      specDriftIssues(layout, swiss, {
        path: "screens.landing",
        where: "at desktop light",
      })
    ).toEqual([]);
  });
});
