import { describe, it, expect } from "vitest";
import {
  EMPTY_CRAFT_FINDINGS,
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
} from "./types.js";
import { shadowFromLayers } from "./shadow.js";
import { surfaceIssues } from "./surface.js";

const BASE_CTX: CraftContext = {
  path: "screens.dashboard",
  where: "at desktop light",
  isScreen: true,
  fontMetrics: {},
};

let nextId = 1;

function makeBox(overrides: Partial<CraftBox> = {}): CraftBox {
  const id = overrides.id ?? nextId++;
  return {
    id,
    parent: 0,
    surfaceDepth: 0,
    tag: "div",
    role: "",
    text: "Card",
    x: 0,
    y: 0,
    width: 240,
    height: 120,
    padding: [16, 16, 16, 16],
    rowGap: 8,
    columnGap: 8,
    display: "flex",
    flexDirection: "column",
    childCount: 1,
    childSpacing: null,
    childrenAreSurfaces: false,
    radius: [8, 8, 8, 8],
    border: [0, 0, 0, 0],
    borderL: null,
    borderChroma: 0,
    borderAlpha: 1,
    fillL: null,
    parentFillL: 0.98,
    shadow: null,
    isSurface: false,
    position: "static",
    zIndex: null,
    clipsOverflow: false,
    isControl: false,
    isCheckbox: false,
    isListItem: false,
    lineCount: 1,
    font: null,
    icon: null,
    iconGap: null,
    ...overrides,
  };
}

function makeFindings(overrides: Partial<CraftFindings> = {}): CraftFindings {
  return {
    ...EMPTY_CRAFT_FINDINGS,
    ...overrides,
  };
}

describe("surfaceIssues", () => {
  it("returns no issues for EMPTY_CRAFT_FINDINGS", () => {
    expect(surfaceIssues(EMPTY_CRAFT_FINDINGS, BASE_CTX)).toEqual([]);
  });

  describe("srf-depth-stack", () => {
    it("emits error when a resting box combines fill step, border, and shadow", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            text: "Pricing Card",
            fillL: 0.94,
            parentFillL: 0.98,
            border: [1, 1, 1, 1],
            shadow: shadowFromLayers([{ y: 4, blur: 8, alpha: 0.1 }]),
            isSurface: true,
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("srf-depth-stack");
      expect(issue.severity).toBe("error");
      expect(issue.path).toBe(BASE_CTX.path);
      expect(issue.message).toContain('"Pricing Card"');
      expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issue.fix).toBeTruthy();
    });

    it("emits warning when a resting box combines border and shadow without fill step on light background", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            tag: "section",
            text: "",
            fillL: 0.97,
            parentFillL: 0.98,
            border: [0, 0, 1, 0],
            shadow: shadowFromLayers([{ y: 2, blur: 4, alpha: 0.12 }]),
            isSurface: true,
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("srf-depth-stack");
      expect(issue.severity).toBe("warning");
      expect(issue.message).toContain("<section>");
      expect(issue.message).not.toContain('""');
      expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
    });

    it("allows border + shadow without fill step on dark background (parentFillL <= 0.5)", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            fillL: null,
            parentFillL: 0.18,
            border: [1, 1, 1, 1],
            shadow: shadowFromLayers([{ y: 6, blur: 12, alpha: 0.3 }]),
            isSurface: true,
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });

    it("allows two cues when one is fill step, sub-threshold blur/border, or non-resting control/checkbox", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            fillL: 0.9,
            parentFillL: 0.98,
            border: [1, 1, 1, 1],
            shadow: null,
            isSurface: true,
          }),
          makeBox({
            fillL: 0.9,
            parentFillL: 0.98,
            border: [0, 0, 0, 0],
            shadow: shadowFromLayers([
              { y: 1, blur: 2, alpha: 0.08 },
              { y: 6, blur: 12, alpha: 0.1 },
            ]),
            isSurface: true,
          }),
          makeBox({
            fillL: 0.9,
            parentFillL: 0.98,
            border: [0.5, 0.5, 0.5, 0.5],
            shadow: shadowFromLayers([{ y: 1, blur: 3, alpha: 0.1 }]),
            isSurface: true,
          }),
          makeBox({
            isControl: true,
            fillL: 0.9,
            parentFillL: 0.98,
            border: [1, 1, 1, 1],
            shadow: shadowFromLayers([{ y: 4, blur: 8, alpha: 0.1 }]),
            height: 40,
            isSurface: true,
          }),
          makeBox({
            isCheckbox: true,
            fillL: 0.9,
            parentFillL: 0.98,
            border: [1, 1, 1, 1],
            shadow: shadowFromLayers([{ y: 4, blur: 8, alpha: 0.1 }]),
            width: 16,
            height: 16,
            radius: [4, 4, 4, 4],
            isSurface: true,
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("layered shadows", () => {
    const layeredShadow = shadowFromLayers([
      { y: 1, blur: 2, alpha: 0.06 },
      { y: 4, blur: 8, alpha: 0.06 },
      { y: 12, blur: 24, alpha: 0.08 },
    ]);

    it("summarizes the dominant layer and ignores rings", () => {
      const shadow = shadowFromLayers([
        { spread: 1, alpha: 0.5 },
        { y: 1, blur: 2 },
        { y: 12, blur: 24 },
      ]);
      expect(shadow.blur).toBe(24);
      expect(shadow.layers).toHaveLength(3);
    });

    it("lets a hairline border sit with a fill step and layered shadow", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({ text: "Faint", fillL: 1, parentFillL: 0.96, border: [1, 1, 1, 1], borderAlpha: 0.1, borderL: 0, shadow: layeredShadow, isSurface: true }),
          makeBox({ text: "Close", fillL: 1, parentFillL: 0.96, border: [1, 1, 1, 1], borderL: 0.94, shadow: layeredShadow, isSurface: true }),
        ],
      });
      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });

    it("still errors on a distinct border, ring or thick hairline", () => {
      const ringed = shadowFromLayers([{ spread: 1, alpha: 0.4 }, ...layeredShadow.layers]);
      const findings = makeFindings({
        boxes: [
          makeBox({ text: "Solid", fillL: 1, parentFillL: 0.96, border: [1, 1, 1, 1], borderL: 0.8, shadow: layeredShadow, isSurface: true }),
          makeBox({ text: "Ring", fillL: 1, parentFillL: 0.96, shadow: ringed, isSurface: true }),
          makeBox({ text: "Thick", fillL: 1, parentFillL: 0.96, border: [2, 2, 2, 2], borderAlpha: 0.1, shadow: layeredShadow, isSurface: true }),
        ],
      });
      const issues = surfaceIssues(findings, BASE_CTX).filter((i) => i.rule === "srf-depth-stack");
      expect(issues.map((i) => i.severity)).toEqual(["error", "error", "error"]);
    });

    it("warns on one large soft shadow on a light background", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({ text: "Muddy", parentFillL: 0.98, shadow: shadowFromLayers([{ y: 10, blur: 30, alpha: 0.15 }]), isSurface: true }),
          makeBox({ text: "Layered", parentFillL: 0.98, shadow: layeredShadow, isSurface: true }),
          makeBox({ text: "Small", parentFillL: 0.98, shadow: shadowFromLayers([{ y: 2, blur: 6 }]), isSurface: true }),
          makeBox({ text: "Dark", parentFillL: 0.18, shadow: shadowFromLayers([{ y: 10, blur: 30 }]), isSurface: true }),
        ],
      });
      const issues = surfaceIssues(findings, BASE_CTX).filter((i) => i.rule === "srf-shadow-single");
      expect(issues).toHaveLength(1);
      expect(issues[0]?.message).toMatch(/"Muddy" casts one 30px blur shadow/);
      expect(issues[0]?.fix).toMatch(/oklch\(/);
    });
  });

  describe("srf-z-index", () => {
    it("warns on zIndex above 100 in absolute value or above 10 not divisible by 10", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({ text: "Modal", zIndex: 101 }),
          makeBox({ text: "Backdrop", zIndex: -150 }),
          makeBox({ text: "Floating Tip", zIndex: 15 }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(3);
      for (const issue of issues) {
        expect(issue.rule).toBe("srf-z-index");
        expect(issue.severity).toBe("warning");
        expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
        expect(issue.fix).toContain("z-index");
        expect(issue.fix).toContain("base, dropdown, sticky, overlay, toast, tooltip");
      }
    });

    it("allows null, <= 10, negative >= -100, and multiples of 10 up to 100", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({ zIndex: null }),
          makeBox({ zIndex: 0 }),
          makeBox({ zIndex: 1 }),
          makeBox({ zIndex: 10 }),
          makeBox({ zIndex: 20 }),
          makeBox({ zIndex: 100 }),
          makeBox({ zIndex: -15 }),
          makeBox({ zIndex: -100 }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("srf-clipped-overlay", () => {
    it("emits an error for each clippedOverlays entry", () => {
      const findings = makeFindings({
        clippedOverlays: [{ text: "Account menu" }, { text: "" }],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(2);
      expect(issues[0]!.rule).toBe("srf-clipped-overlay");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Account menu"');
      expect(issues[0]!.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issues[0]!.fix).toContain("portal");
      expect(issues[1]!.message).not.toContain('""');
      expect(issues[1]!.message.endsWith(BASE_CTX.where)).toBe(true);
    });

    it("emits nothing when clippedOverlays is empty", () => {
      expect(
        surfaceIssues(makeFindings({ clippedOverlays: [] }), BASE_CTX)
      ).toEqual([]);
    });
  });

  describe("srf-checkbox-radius", () => {
    it("emits error when smallest radius >= 0.45 * minSide and warning when > 0.30 * minSide", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            tag: "input",
            text: "Accept terms",
            isCheckbox: true,
            width: 20,
            height: 20,
            radius: [9, 9, 9, 9],
          }),
          makeBox({
            tag: "input",
            text: "",
            isCheckbox: true,
            width: 20,
            height: 20,
            radius: [7, 7, 7, 7],
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(2);
      expect(issues[0]!.rule).toBe("srf-checkbox-radius");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Accept terms"');
      expect(issues[0]!.message).toContain("radio");
      expect(issues[0]!.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issues[0]!.fix).toContain("border-radius");

      expect(issues[1]!.rule).toBe("srf-checkbox-radius");
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain("<input>");
      expect(issues[1]!.message.endsWith(BASE_CTX.where)).toBe(true);
    });

    it("passes when smallest radius <= 0.30 * minSide or box is not a checkbox", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            isCheckbox: true,
            width: 20,
            height: 20,
            radius: [6, 6, 6, 6],
          }),
          makeBox({
            isCheckbox: true,
            width: 20,
            height: 20,
            radius: [4, 12, 12, 12],
          }),
          makeBox({
            isCheckbox: false,
            width: 20,
            height: 20,
            radius: [9999, 9999, 9999, 9999],
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("srf-card-pill and srf-card-radius", () => {
    it("emits srf-card-pill error and skips srf-card-radius for pill-rounded non-square surfaces > 80px tall", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            text: "Hero Feature Card",
            isSurface: true,
            width: 320,
            height: 100,
            radius: [50, 50, 50, 50],
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("srf-card-pill");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Hero Feature Card"');
      expect(issues[0]!.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issues[0]!.fix).toContain("border-radius");
    });

    it("emits srf-card-radius warning when maxRadius / minSide > 0.25 or maxRadius > 32", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            text: "Rounded Tile",
            isSurface: true,
            width: 100,
            height: 100,
            radius: [26, 26, 26, 26],
          }),
          makeBox({
            text: "Wide Panel",
            isSurface: true,
            width: 400,
            height: 200,
            radius: [36, 36, 36, 36],
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(2);
      for (const issue of issues) {
        expect(issue.rule).toBe("srf-card-radius");
        expect(issue.severity).toBe("warning");
        expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
        expect(issue.fix).toContain("border-radius");
      }
    });

    it("allows square 9999px circles, proportional card radii, and small surfaces < 80px", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            isSurface: true,
            width: 100,
            height: 100,
            radius: [9999, 9999, 9999, 9999],
          }),
          makeBox({
            isSurface: true,
            width: 100,
            height: 100,
            radius: [25, 25, 25, 25],
          }),
          makeBox({
            isSurface: true,
            width: 300,
            height: 200,
            radius: [32, 32, 32, 32],
          }),
          makeBox({
            isSurface: true,
            width: 200,
            height: 60,
            radius: [30, 30, 30, 30],
          }),
          makeBox({
            isSurface: false,
            width: 320,
            height: 120,
            radius: [60, 60, 60, 60],
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("srf-radius-mix", () => {
    it("emits one warning per parent when sibling controls mix top-left radii", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            parent: 10,
            isControl: true,
            text: "Save",
            width: 100,
            height: 40,
            radius: [6, 6, 6, 6],
          }),
          makeBox({
            parent: 10,
            isControl: true,
            text: "Cancel",
            width: 100,
            height: 40,
            radius: [12, 12, 12, 12],
          }),
          makeBox({
            parent: 10,
            isControl: true,
            text: "Reset",
            width: 100,
            height: 40,
            radius: [9999, 9999, 9999, 9999],
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("srf-radius-mix");
      expect(issue.severity).toBe("warning");
      expect(issue.message).toContain('"Save"');
      expect(issue.message).toContain('"Cancel"');
      expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issue.fix).toContain("border-radius");
    });

    it("treats 9999 and >= height/2 as the single pill value, respects 0.5px tolerance, and ignores distinct parents", () => {
      const findings = makeFindings({
        boxes: [
          // Parent 1: both count as pill
          makeBox({
            parent: 1,
            isControl: true,
            height: 36,
            radius: [9999, 9999, 9999, 9999],
          }),
          makeBox({
            parent: 1,
            isControl: true,
            height: 40,
            radius: [20, 20, 20, 20],
          }),
          // Parent 2: within 0.5px tolerance
          makeBox({
            parent: 2,
            isControl: true,
            height: 40,
            radius: [8, 8, 8, 8],
          }),
          makeBox({
            parent: 2,
            isControl: true,
            height: 40,
            radius: [8.5, 8.5, 8.5, 8.5],
          }),
          // Parent 3 & 4: single control per parent
          makeBox({
            parent: 3,
            isControl: true,
            height: 40,
            radius: [4, 4, 4, 4],
          }),
          makeBox({
            parent: 4,
            isControl: true,
            height: 40,
            radius: [16, 16, 16, 16],
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("srf-floating-rows", () => {
    it("warns on 4+ consecutive sibling surfaces with border or shadow, widths within 4px, stacked vertically", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({
            parent: 99,
            y: 0,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
            text: "Profile",
          }),
          makeBox({
            parent: 99,
            y: 64,
            width: 402,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
            text: "Security",
          }),
          makeBox({
            parent: 99,
            y: 128,
            width: 404,
            height: 56,
            isSurface: true,
            shadow: shadowFromLayers([{ y: 3, blur: 6, alpha: 0.08 }]),
            text: "Billing",
          }),
          makeBox({
            parent: 99,
            y: 192,
            width: 401,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
            text: "Notifications",
          }),
        ],
      });

      const issues = surfaceIssues(findings, BASE_CTX);
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("srf-floating-rows");
      expect(issue.severity).toBe("warning");
      expect(issue.message).toContain('"Profile"');
      expect(issue.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issue.fix).toContain("one panel with divided rows");
    });

    it("does not warn for <4 consecutive rows, fill-only surfaces, >4px width spread, or 2-column grids", () => {
      const findings = makeFindings({
        boxes: [
          // Parent 1: interrupted after 2 rows
          makeBox({
            parent: 1,
            y: 0,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 1,
            y: 64,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 1,
            y: 128,
            width: 400,
            height: 24,
            isSurface: false,
          }),
          makeBox({
            parent: 1,
            y: 160,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 1,
            y: 224,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),

          // Parent 2: 4 fill-only surfaces without border or shadow
          makeBox({
            parent: 2,
            y: 0,
            width: 400,
            height: 56,
            isSurface: true,
            fillL: 0.94,
            parentFillL: 0.98,
          }),
          makeBox({
            parent: 2,
            y: 64,
            width: 400,
            height: 56,
            isSurface: true,
            fillL: 0.94,
            parentFillL: 0.98,
          }),
          makeBox({
            parent: 2,
            y: 128,
            width: 400,
            height: 56,
            isSurface: true,
            fillL: 0.94,
            parentFillL: 0.98,
          }),
          makeBox({
            parent: 2,
            y: 192,
            width: 400,
            height: 56,
            isSurface: true,
            fillL: 0.94,
            parentFillL: 0.98,
          }),

          // Parent 3: width diff > 4px
          makeBox({
            parent: 3,
            y: 0,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 3,
            y: 64,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 3,
            y: 128,
            width: 400,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 3,
            y: 192,
            width: 405,
            height: 56,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),

          // Parent 4: 2x2 grid (pairs share same y)
          makeBox({
            parent: 4,
            x: 0,
            y: 0,
            width: 200,
            height: 100,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 4,
            x: 220,
            y: 0,
            width: 200,
            height: 100,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 4,
            x: 0,
            y: 120,
            width: 200,
            height: 100,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
          makeBox({
            parent: 4,
            x: 220,
            y: 120,
            width: 200,
            height: 100,
            isSurface: true,
            border: [1, 1, 1, 1],
          }),
        ],
      });

      expect(surfaceIssues(findings, BASE_CTX)).toEqual([]);
    });
  });

  describe("capping and formatting", () => {
    it("caps each rule at MAX_CRAFT_ISSUES_PER_RULE and appends (and N more) before ctx.where", () => {
      const boxes: CraftBox[] = [];
      for (let i = 0; i < MAX_CRAFT_ISSUES_PER_RULE + 2; i++) {
        boxes.push(
          makeBox({
            text: `Layer ${i + 1}`,
            zIndex: 11 + i,
          })
        );
      }

      const issues = surfaceIssues(makeFindings({ boxes }), BASE_CTX);
      expect(issues).toHaveLength(MAX_CRAFT_ISSUES_PER_RULE);
      const last = issues[issues.length - 1]!;
      expect(last.message).toContain("(and 2 more)");
      expect(last.message.endsWith(BASE_CTX.where)).toBe(true);
      expect(issues[0]!.message).not.toContain("(and");
    });

    it("handles empty ctx.where without trailing whitespace", () => {
      const ctx: CraftContext = {
        ...BASE_CTX,
        where: "",
      };
      const issues = surfaceIssues(
        makeFindings({
          boxes: [makeBox({ text: "Modal", zIndex: 999 })],
        }),
        ctx
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.message.endsWith(" ")).toBe(false);
    });
  });
});
