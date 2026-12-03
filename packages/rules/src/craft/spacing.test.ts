import { describe, it, expect } from "vitest";
import {
  EMPTY_CRAFT_FINDINGS,
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
  type CraftText,
} from "./types.js";
import { shadowFromLayers } from "./shadow.js";
import { insetScalingIssues, spacingIssues } from "./spacing.js";

function makeBox(overrides: Partial<CraftBox> & { id: number }): CraftBox {
  return {
    parent: null,
    surfaceDepth: 0,
    tag: "div",
    role: "",
    text: "",
    x: 0,
    y: 0,
    width: 400,
    height: 200,
    padding: [0, 0, 0, 0],
    rowGap: 0,
    columnGap: 0,
    display: "flex",
    flexDirection: "column",
    childCount: 0,
    childSpacing: null,
    childrenAreSurfaces: false,
    radius: [0, 0, 0, 0],
    border: [0, 0, 0, 0],
    borderL: null,
    borderChroma: 0,
    borderAlpha: 1,
    fillL: null,
    parentFillL: 1,
    shadow: null,
    isSurface: false,
    position: "static",
    zIndex: null,
    clipsOverflow: false,
    isControl: false,
    isCheckbox: false,
    isListItem: false,
    lineCount: 0,
    font: null,
    icon: null,
    iconGap: null,
    ...overrides,
  };
}

function makeText(overrides: Partial<CraftText> = {}): CraftText {
  return {
    family: "Inter",
    size: 16,
    lineHeight: 24,
    weight: 400,
    letterSpacingEm: 0,
    transform: "none",
    numeric: "normal",
    opticalSizing: "auto",
    textBoxTrim: "",
    boxId: null,
    text: "Sample text",
    x: 24,
    y: 0,
    width: 200,
    chars: 11,
    lines: 1,
    align: "left",
    isData: false,
    isNumeric: false,
    ...overrides,
  };
}

function makeFindings(overrides: Partial<CraftFindings> = {}): CraftFindings {
  return {
    ...EMPTY_CRAFT_FINDINGS,
    viewport: { width: 1200, height: 800 },
    ...overrides,
  };
}

function makeCtx(overrides: Partial<CraftContext> = {}): CraftContext {
  return {
    path: "screens.home.desktop.light",
    where: "at desktop light",
    isScreen: true,
    fontMetrics: {},
    ...overrides,
  };
}

describe("spacingIssues", () => {
  it("returns no issues for empty findings", () => {
    expect(spacingIssues(EMPTY_CRAFT_FINDINGS, makeCtx())).toEqual([]);
  });

  describe("spa-nested-padding", () => {
    it("passes when nested surface minPad is at most 0.75x parent minPad or either minPad is 0", () => {
      const exact75 = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            padding: [16, 16, 16, 16],
            text: "Outer",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            padding: [12, 16, 12, 16],
            text: "Inner",
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: true,
            padding: [0, 16, 16, 16],
            text: "Zero minPad",
          }),
        ],
      });

      expect(spacingIssues(exact75, makeCtx())).toEqual([]);
    });

    it("warns when ratio is above 0.75 and at most 1, and errors when child minPad exceeds parent", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            padding: [16, 16, 16, 16],
            text: "Parent Panel",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: false,
            text: "Wrapper",
          }),
          makeBox({
            id: 3,
            parent: 2,
            isSurface: true,
            padding: [14, 14, 14, 14],
            text: "Warn Child",
          }),
          makeBox({
            id: 4,
            parent: 1,
            isSurface: true,
            padding: [16, 16, 16, 16],
            text: "Equal Child",
          }),
          makeBox({
            id: 5,
            parent: 1,
            isSurface: true,
            padding: [20, 20, 20, 20],
            text: "",
            tag: "section",
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-nested-padding"
      );

      expect(issues).toHaveLength(3);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("section");
      expect(issues[0]!.message).toContain('"Parent Panel"');
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Warn Child"');
      expect(issues[2]!.severity).toBe("warning");
      expect(issues[2]!.message).toContain('"Equal Child"');

      for (const issue of issues) {
        expect(issue.path).toBe(ctx.path);
        expect(issue.message.endsWith(ctx.where)).toBe(true);
        expect(issue.fix).toContain("padding");
      }
    });

    it("skips control and checkbox children", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            padding: [12, 12, 12, 12],
            text: "Panel",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            isControl: true,
            padding: [16, 24, 16, 24],
            text: "Save",
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: true,
            isCheckbox: true,
            padding: [16, 16, 16, 16],
            text: "Agree",
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-nested-padding"
      );
      expect(issues).toEqual([]);
    });
  });

  describe("spa-nested-gap", () => {
    it("passes when nested gap is at most parent gap or undefined", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            childCount: 2,
            childSpacing: 16,
            text: "Outer",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            childCount: 2,
            childSpacing: 16,
            text: "Equal Gap",
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: true,
            childCount: 1,
            rowGap: 0,
            columnGap: 0,
            text: "No Gap",
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-nested-gap"
      );
      expect(issues).toEqual([]);
    });

    it("errors when child gap exceeds parent gap (via childSpacing or rowGap/columnGap fallback)", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            childCount: 2,
            childSpacing: 12,
            text: "Outer",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            childCount: 2,
            childSpacing: 16,
            text: "Inner Stack",
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: true,
            childCount: 1,
            childSpacing: null,
            rowGap: 8,
            columnGap: 18,
            text: "Inner Grid",
          }),
          makeBox({
            id: 4,
            parent: 1,
            isSurface: true,
            isControl: true,
            childCount: 2,
            childSpacing: 20,
            text: "Control",
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-nested-gap"
      );

      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Inner Stack"');
      expect(issues[0]!.message).toContain("16px");
      expect(issues[0]!.message).toContain("12px");
      expect(issues[1]!.severity).toBe("error");
      expect(issues[1]!.message).toContain('"Inner Grid"');
      expect(issues[1]!.message).toContain("18px");
      expect(issues[0]!.message.endsWith(ctx.where)).toBe(true);
      expect(issues[0]!.fix).toContain("gap");
    });
  });

  describe("spa-card-depth", () => {
    it("passes for top-level cards, cards inside full-width surfaces, and exempts 1-ancestor pre/code/iframe/figure", () => {
      const findings = makeFindings({
        viewport: { width: 1000, height: 800 },
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 960,
            border: [1, 1, 1, 1],
            text: "Full Width Section",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            width: 400,
            radius: [8, 8, 8, 8],
            text: "Top Card",
          }),
          makeBox({
            id: 3,
            parent: 2,
            tag: "pre",
            isSurface: true,
            width: 340,
            radius: [4, 4, 4, 4],
            text: "const x = 1;",
          }),
          makeBox({
            id: 4,
            parent: 2,
            tag: "code",
            isSurface: true,
            width: 120,
            border: [1, 1, 1, 1],
            text: "npm test",
          }),
          makeBox({
            id: 5,
            parent: 2,
            tag: "iframe",
            isSurface: true,
            width: 300,
            border: [1, 1, 1, 1],
            text: "",
          }),
          makeBox({
            id: 6,
            parent: 2,
            tag: "figure",
            isSurface: true,
            width: 300,
            shadow: shadowFromLayers([{ y: 4, blur: 8, alpha: 0.1 }]),
            text: "Chart",
          }),
          makeBox({
            id: 7,
            parent: 2,
            tag: "button",
            isControl: true,
            isSurface: true,
            width: 100,
            radius: [6, 6, 6, 6],
            text: "Action",
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-card-depth"
      );
      expect(issues).toEqual([]);
    });

    it("warns at 1 card ancestor and errors at 2 or more card ancestors (even for exempt tags)", () => {
      const findings = makeFindings({
        viewport: { width: 1000, height: 800 },
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 600,
            border: [1, 1, 1, 1],
            text: "Card 1",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: true,
            width: 500,
            shadow: shadowFromLayers([{ y: 3, blur: 6, alpha: 0.12 }]),
            text: "Card 2",
          }),
          makeBox({
            id: 3,
            parent: 2,
            tag: "pre",
            isSurface: true,
            width: 400,
            radius: [8, 8, 8, 8],
            text: "Deep Pre",
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-card-depth"
      );

      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Deep Pre"');
      expect(issues[0]!.message).toContain("2 card ancestors");
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Card 2"');
      expect(issues[0]!.message.endsWith(ctx.where)).toBe(true);
    });
  });

  describe("spa-containment", () => {
    it("passes when ratio >= 1.0 or element is full-width, non-surface, or control", () => {
      const findings = makeFindings({
        viewport: { width: 1000, height: 800 },
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 400,
            padding: [16, 16, 16, 16],
            childCount: 3,
            childSpacing: 16,
            text: "Balanced",
          }),
          makeBox({
            id: 2,
            isSurface: true,
            width: 920,
            padding: [8, 8, 8, 8],
            childCount: 3,
            childSpacing: 24,
            text: "Full Width",
          }),
          makeBox({
            id: 3,
            isSurface: true,
            isControl: true,
            width: 160,
            padding: [8, 12, 8, 12],
            childCount: 2,
            childSpacing: 12,
            text: "Control",
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-containment"
      );
      expect(issues).toEqual([]);
    });

    it("warns in [0.85, 1.0) and errors below 0.85", () => {
      const findings = makeFindings({
        viewport: { width: 1000, height: 800 },
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 400,
            padding: [17, 20, 17, 20],
            childCount: 2,
            childSpacing: 20,
            text: "Boundary Warn",
          }),
          makeBox({
            id: 2,
            isSurface: true,
            width: 400,
            padding: [12, 16, 12, 16],
            childCount: 2,
            childSpacing: 16,
            text: "Cramped Error",
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-containment"
      );

      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Cramped Error"');
      expect(issues[0]!.message).toContain("0.75");
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Boundary Warn"');
      expect(issues[1]!.message).toContain("0.85");
      expect(issues[0]!.message.endsWith(ctx.where)).toBe(true);
    });
  });

  describe("spa-grouping", () => {
    it("passes when inter/intra ratio >= 2.0 or fewer than 2 matching child groups exist", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 24,
            text: "Good Form",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 12,
            text: "Field A",
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 12,
            text: "Field B",
          }),
          makeBox({
            id: 4,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 12,
            text: "Mismatched Wrapper",
          }),
          makeBox({
            id: 5,
            parent: 4,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 12,
            text: "Only One Match",
          }),
          makeBox({
            id: 6,
            parent: 4,
            isSurface: false,
            display: "flex",
            flexDirection: "row",
            childCount: 2,
            childSpacing: 12,
            text: "Different Direction",
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-grouping"
      );
      expect(issues).toEqual([]);
    });

    it("warns when ratio is in [1.5, 2.0) and errors below 1.5 using median of child groups", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 18,
            text: "Warn Group",
          }),
          makeBox({
            id: 2,
            parent: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 10,
          }),
          makeBox({
            id: 3,
            parent: 1,
            isSurface: false,
            display: "flex",
            flexDirection: "column",
            childCount: 2,
            childSpacing: 14,
          }),
          makeBox({
            id: 10,
            isSurface: false,
            display: "flex",
            flexDirection: "row",
            childCount: 3,
            childSpacing: 12,
            text: "Crowded Toolbar",
          }),
          makeBox({
            id: 11,
            parent: 10,
            isSurface: false,
            display: "flex",
            flexDirection: "row",
            childCount: 2,
            childSpacing: 8,
          }),
          makeBox({
            id: 12,
            parent: 10,
            isSurface: false,
            display: "flex",
            flexDirection: "row",
            childCount: 2,
            childSpacing: 10,
          }),
          makeBox({
            id: 13,
            parent: 10,
            isSurface: false,
            display: "flex",
            flexDirection: "row",
            childCount: 2,
            childSpacing: 16,
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-grouping"
      );

      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Crowded Toolbar"');
      expect(issues[0]!.message).toContain(
        "spacing between groups must clearly exceed spacing inside them"
      );
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Warn Group"');
      expect(issues[1]!.message).toContain(
        "spacing between groups must clearly exceed spacing inside them"
      );
      expect(issues[0]!.message.endsWith(ctx.where)).toBe(true);
    });
  });

  describe("spa-off-grid", () => {
    it("passes when all padding and gap values are 0 or multiples of 2px within 0.25px tolerance", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            padding: [12, 16.25, 13.75, 0],
            rowGap: 8,
            columnGap: 16,
            childCount: 2,
            childSpacing: 12,
          }),
        ],
      });

      const issues = spacingIssues(findings, makeCtx()).filter(
        (i) => i.rule === "spa-off-grid"
      );
      expect(issues).toEqual([]);
    });

    it("warns once per render with distinct sorted offending values", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            id: 1,
            padding: [13, 16, 13, 15],
            rowGap: 7,
            columnGap: 0,
            childCount: 2,
            childSpacing: 13,
          }),
          makeBox({
            id: 2,
            padding: [12.26, 16, 12, 16],
            rowGap: 15,
            columnGap: 0,
            childCount: 1,
            childSpacing: null,
          }),
        ],
      });

      const ctx = makeCtx();
      const issues = spacingIssues(findings, ctx).filter(
        (i) => i.rule === "spa-off-grid"
      );

      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.message).toContain("7px");
      expect(issues[0]!.message).toContain("12.26px");
      expect(issues[0]!.message).toContain("13px");
      expect(issues[0]!.message).toContain("15px");
      expect(issues[0]!.message.match(/13px/g)).toHaveLength(1);
      expect(issues[0]!.message.endsWith(ctx.where)).toBe(true);
      expect(issues[0]!.fix).toContain("padding");
    });
  });

  it("caps each rule at MAX_CRAFT_ISSUES_PER_RULE and appends (and N more) while keeping ctx.where at end", () => {
    const boxes: CraftBox[] = [
      makeBox({
        id: 1,
        isSurface: true,
        padding: [12, 12, 12, 12],
        text: "Outer",
      }),
    ];
    for (let i = 0; i < MAX_CRAFT_ISSUES_PER_RULE + 2; i += 1) {
      boxes.push(
        makeBox({
          id: i + 2,
          parent: 1,
          isSurface: true,
          padding: [16 + i, 16 + i, 16 + i, 16 + i],
          text: `Child ${i + 1}`,
        })
      );
    }

    const ctx = makeCtx({ where: "at mobile dark" });
    const issues = spacingIssues(makeFindings({ boxes }), ctx).filter(
      (i) => i.rule === "spa-nested-padding"
    );

    expect(issues).toHaveLength(MAX_CRAFT_ISSUES_PER_RULE);
    for (const issue of issues) {
      expect(issue.message.endsWith("at mobile dark")).toBe(true);
    }
    expect(issues[MAX_CRAFT_ISSUES_PER_RULE - 1]!.message).toContain(
      "(and 2 more) at mobile dark"
    );
  });
});

describe("insetScalingIssues", () => {
  it("returns [] when not a screen or fewer than 2 renders", () => {
    const render = {
      viewportWidth: 390,
      findings: makeFindings({
        viewport: { width: 390, height: 844 },
        texts: [makeText({ x: 8, width: 200 })],
      }),
    };

    expect(
      insetScalingIssues([render, { ...render, viewportWidth: 1440 }], makeCtx({ isScreen: false }))
    ).toEqual([]);
    expect(insetScalingIssues([render], makeCtx({ isScreen: true }))).toEqual([]);
  });

  it("passes when insets are >= 12px, non-decreasing across widths, and card padding scales up", () => {
    const mobile = {
      viewportWidth: 390,
      findings: makeFindings({
        viewport: { width: 390, height: 844 },
        texts: [
          makeText({ x: 0, width: 380 }),
          makeText({ x: 16, width: 300 }),
        ],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 340,
            padding: [16, 16, 16, 16],
            radius: [8, 8, 8, 8],
          }),
        ],
      }),
    };
    const tablet = {
      viewportWidth: 768,
      findings: makeFindings({
        viewport: { width: 768, height: 1024 },
        texts: [makeText({ x: 24, width: 500 })],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 500,
            padding: [20, 20, 20, 20],
            radius: [8, 8, 8, 8],
          }),
        ],
      }),
    };
    const desktop = {
      viewportWidth: 1440,
      findings: makeFindings({
        viewport: { width: 1440, height: 900 },
        texts: [makeText({ x: 48, width: 640 })],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 600,
            padding: [24, 24, 24, 24],
            radius: [8, 8, 8, 8],
          }),
        ],
      }),
    };

    expect(insetScalingIssues([desktop, mobile, tablet], makeCtx())).toEqual([]);
  });

  it("flags narrow inset < 12px, shrinking inset on wider render, and shrinking cardPad as errors", () => {
    const narrow = {
      viewportWidth: 390,
      findings: makeFindings({
        viewport: { width: 390, height: 844 },
        texts: [makeText({ x: 10, width: 300 })],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 340,
            padding: [24, 24, 24, 24],
            border: [1, 1, 1, 1],
          }),
        ],
      }),
    };
    const middle = {
      viewportWidth: 768,
      findings: makeFindings({
        viewport: { width: 768, height: 1024 },
        texts: [makeText({ x: 24, width: 500 })],
        boxes: [],
      }),
    };
    const wide = {
      viewportWidth: 1440,
      findings: makeFindings({
        viewport: { width: 1440, height: 900 },
        texts: [makeText({ x: 16, width: 600 })],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 600,
            padding: [16, 16, 16, 16],
            border: [1, 1, 1, 1],
          }),
        ],
      }),
    };

    const ctx = makeCtx({ where: "across breakpoints" });
    const issues = insetScalingIssues([wide, narrow, middle], ctx);

    expect(issues).toHaveLength(3);
    for (const issue of issues) {
      expect(issue.rule).toBe("spa-inset-scaling");
      expect(issue.severity).toBe("error");
      expect(issue.path).toBe(ctx.path);
      expect(issue.message.endsWith(ctx.where)).toBe(true);
      expect(issue.fix).toBeTruthy();
    }
  });

  it("warns when cardPad is equal and positive at narrowest and widest, and ignores when both are 0", () => {
    const makeFlatRender = (viewportWidth: number, pad: number) => ({
      viewportWidth,
      findings: makeFindings({
        viewport: { width: viewportWidth, height: 800 },
        texts: [makeText({ x: 16, width: 280 })],
        boxes: [
          makeBox({
            id: 1,
            isSurface: true,
            width: 300,
            padding: [pad, pad, pad, pad],
            radius: [8, 8, 8, 8],
          }),
        ],
      }),
    });

    const warnIssues = insetScalingIssues(
      [makeFlatRender(390, 16), makeFlatRender(1440, 16)],
      makeCtx()
    );
    expect(warnIssues).toHaveLength(1);
    expect(warnIssues[0]!.rule).toBe("spa-inset-scaling");
    expect(warnIssues[0]!.severity).toBe("warning");

    const zeroIssues = insetScalingIssues(
      [makeFlatRender(390, 0), makeFlatRender(1440, 0)],
      makeCtx()
    );
    expect(zeroIssues).toEqual([]);
  });
});
