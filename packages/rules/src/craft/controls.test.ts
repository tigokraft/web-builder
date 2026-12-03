import { describe, expect, it } from "vitest";
import { controlIssues } from "./controls.js";
import {
  EMPTY_CRAFT_FINDINGS,
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
  type CraftFont,
} from "./types.js";

function makeFont(overrides: Partial<CraftFont> = {}): CraftFont {
  return {
    family: "Inter",
    size: 14,
    lineHeight: 20,
    weight: 500,
    letterSpacingEm: 0,
    transform: "none",
    numeric: "normal",
    opticalSizing: "auto",
    textBoxTrim: "",
    ...overrides,
  };
}

function makeBox(overrides: Partial<CraftBox> = {}): CraftBox {
  return {
    id: 1,
    parent: null,
    surfaceDepth: 0,
    tag: "button",
    role: "button",
    text: "Save",
    x: 0,
    y: 0,
    width: 100,
    height: 36,
    padding: [8, 16, 8, 16],
    rowGap: 0,
    columnGap: 0,
    display: "inline-flex",
    flexDirection: "row",
    childCount: 0,
    childSpacing: null,
    childrenAreSurfaces: false,
    radius: [6, 6, 6, 6],
    border: [0, 0, 0, 0],
    borderL: null,
    borderChroma: 0,
    borderAlpha: 1,
    fillL: 0.95,
    parentFillL: 1,
    shadow: null,
    isSurface: true,
    position: "relative",
    zIndex: null,
    clipsOverflow: false,
    isControl: true,
    isCheckbox: false,
    isListItem: false,
    lineCount: 1,
    font: makeFont(),
    icon: null,
    iconGap: null,
    ...overrides,
  };
}

function makeFindings(boxes: CraftBox[]): CraftFindings {
  return {
    ...EMPTY_CRAFT_FINDINGS,
    viewport: { width: 1440, height: 900 },
    boxes,
  };
}

const baseCtx: CraftContext = {
  path: "screens.checkout",
  where: "at desktop light",
  isScreen: true,
  fontMetrics: {
    Inter: {
      capHeightRatio: 0.7275,
      xHeightRatio: 0.545,
      hasOpsz: true,
    },
  },
};

describe("controlIssues", () => {
  it("returns no issues for empty findings", () => {
    expect(controlIssues(EMPTY_CRAFT_FINDINGS, baseCtx)).toEqual([]);
  });

  describe("spa-control-padding", () => {
    it("passes the spec worked example (14px/20px Inter, padding 8 16, R_opt ~ 1.24)", () => {
      const btn = makeBox({
        text: "Continue",
        padding: [8, 16, 8, 16],
        font: makeFont({ family: "Inter", size: 14, lineHeight: 20 }),
      });

      const issues = controlIssues(makeFindings([btn]), baseCtx);
      expect(issues).toEqual([]);
    });

    it("fails the spec worked example (16px/24px Inter, padding 12 12)", () => {
      const btn = makeBox({
        text: "Submit",
        height: 48,
        padding: [12, 12, 12, 12],
        font: makeFont({ family: "Inter", size: 16, lineHeight: 24 }),
      });

      const issues = controlIssues(makeFindings([btn]), baseCtx);
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("spa-control-padding");
      expect(issue.severity).toBe("error");
      expect(issue.path).toBe(baseCtx.path);
      expect(issue.message).toContain('"Submit"');
      expect(issue.message).toContain("0.66");
      expect(issue.message.endsWith(baseCtx.where)).toBe(true);
      expect(issue.fix).toContain("padding-inline");
    });

    it("errors when untrimmed px/py < 1.35 even if R_opt >= 1.0", () => {
      // dv = (14 - 14 * 0.7275) / 2 = 1.9075; R_opt = 13 / 11.9075 = 1.09; px/py = 1.30
      const btn = makeBox({
        text: "Apply",
        padding: [10, 13, 10, 13],
        font: makeFont({ family: "inter", size: 14, lineHeight: 14 }),
      });

      const issues = controlIssues(makeFindings([btn]), baseCtx);
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("spa-control-padding");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("1.30");
    });

    it("treats textBoxTrim with both or start+end as trimmed (unless none)", () => {
      const trimmedBoth = makeBox({
        id: 1,
        text: "Trimmed Both",
        padding: [10, 12, 10, 12],
        font: makeFont({ size: 16, lineHeight: 24, textBoxTrim: "trim-both" }),
      });
      const trimmedStartEnd = makeBox({
        id: 2,
        text: "Trimmed Edges",
        padding: [10, 12, 10, 12],
        font: makeFont({
          size: 16,
          lineHeight: 24,
          textBoxTrim: "trim-start trim-end",
        }),
      });
      const untrimmedNone = makeBox({
        id: 3,
        text: "Untrimmed",
        padding: [10, 12, 10, 12],
        font: makeFont({ size: 16, lineHeight: 24, textBoxTrim: "none" }),
      });

      expect(
        controlIssues(makeFindings([trimmedBoth, trimmedStartEnd]), baseCtx)
      ).toEqual([]);

      const noneIssues = controlIssues(makeFindings([untrimmedNone]), baseCtx);
      expect(noneIssues).toHaveLength(1);
      expect(noneIssues[0]!.rule).toBe("spa-control-padding");
      expect(noneIssues[0]!.severity).toBe("error");
    });

    it("warns when R_opt exceeds 1.85 and uses fallback font metrics when unknown", () => {
      // Unknown font falls back to capHeightRatio 0.7 -> dv = (16 - 14*0.7)/2 = 3.1
      // opticalPy = 4 + 3.1 = 7.1 -> R_opt = 24 / 7.1 = 3.38 > 1.85
      const wideBtn = makeBox({
        text: "Wide Action",
        width: 140,
        padding: [4, 24, 4, 24],
        font: makeFont({ family: "UnknownSans", size: 14, lineHeight: 16 }),
      });

      const issues = controlIssues(makeFindings([wideBtn]), baseCtx);
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("spa-control-padding");
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.message).toContain("3.38");
      expect(issues[0]!.fix).toContain("padding-inline");
    });

    it("skips pills, multiline controls, non-controls, empty text, and zero padding", () => {
      const skipped = [
        makeBox({ id: 1, isControl: false, padding: [12, 12, 12, 12] }),
        makeBox({ id: 2, lineCount: 2, padding: [12, 12, 12, 12] }),
        makeBox({ id: 3, text: "   ", padding: [12, 12, 12, 12] }),
        makeBox({ id: 4, font: null, padding: [12, 12, 12, 12] }),
        makeBox({ id: 5, padding: [0, 0, 0, 0] }),
        makeBox({
          id: 6,
          width: 120,
          height: 40,
          radius: [20, 20, 20, 20],
          padding: [10, 20, 10, 20],
        }),
      ];

      expect(controlIssues(makeFindings(skipped), baseCtx)).toEqual([]);
    });
  });

  describe("spa-pill-padding", () => {
    it("passes when horizontal text-side padding is at least 0.45 * height", () => {
      const pill = makeBox({
        text: "Upgrade",
        width: 120,
        height: 40,
        radius: [20, 20, 20, 20],
        padding: [8, 18, 8, 18],
      });
      const pillWithIcon = makeBox({
        id: 2,
        text: "Add",
        width: 120,
        height: 40,
        radius: [9999, 9999, 9999, 9999],
        padding: [8, 18, 8, 12],
        icon: { width: 16, height: 16, insetRatio: 0.1, side: "leading" },
        iconGap: 8,
      });

      expect(controlIssues(makeFindings([pill, pillWithIcon]), baseCtx)).toEqual(
        []
      );
    });

    it("errors below 0.38 * height and warns below 0.45 * height with ceil(0.45 * height) in fix", () => {
      const errPill = makeBox({
        id: 1,
        text: "Too Tight",
        width: 120,
        height: 40,
        radius: [19, 19, 19, 19],
        padding: [8, 22, 8, 15], // no icon -> min(15, 22) = 15 < 15.2
      });
      const warnPill = makeBox({
        id: 2,
        text: "Slightly Tight",
        width: 120,
        height: 44,
        radius: [22, 22, 22, 22],
        padding: [8, 18, 8, 12], // icon -> max(12, 18) = 18 >= 16.72 and < 19.8
        icon: { width: 16, height: 16, insetRatio: 0.08, side: "leading" },
        iconGap: 8,
      });

      const issues = controlIssues(makeFindings([errPill, warnPill]), baseCtx);
      expect(issues).toHaveLength(2);

      expect(issues[0]!.rule).toBe("spa-pill-padding");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Too Tight"');
      expect(issues[0]!.fix).toContain("18px");

      expect(issues[1]!.rule).toBe("spa-pill-padding");
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Slightly Tight"');
      expect(issues[1]!.fix).toContain("20px");
    });

    it("requires width > 1.2 * height to classify as pill", () => {
      const squareRoundBtn = makeBox({
        text: "OK",
        width: 48,
        height: 40, // 48 <= 1.2 * 40 (48)
        radius: [20, 20, 20, 20],
        padding: [8, 12, 8, 12],
      });

      const issues = controlIssues(makeFindings([squareRoundBtn]), baseCtx);
      expect(issues.some((i) => i.rule === "spa-pill-padding")).toBe(false);
    });
  });

  describe("spa-pill-multiline", () => {
    it("passes single-line pills at height <= 56", () => {
      const okPill = makeBox({
        isControl: false,
        text: "Beta release",
        width: 160,
        height: 56,
        radius: [28, 28, 28, 28],
        padding: [8, 26, 8, 26],
        lineCount: 1,
      });

      expect(controlIssues(makeFindings([okPill]), baseCtx)).toEqual([]);
    });

    it("errors on any box with non-empty text, pill radius, and lineCount > 1 or height > 56", () => {
      const wrappedBox = makeBox({
        id: 1,
        isControl: false,
        tag: "div",
        text: "Two line pill banner",
        width: 160,
        height: 48,
        radius: [24, 24, 24, 24],
        padding: [8, 24, 8, 24],
        lineCount: 2,
      });
      const tallPill = makeBox({
        id: 2,
        isControl: true,
        text: "Tall Pill",
        width: 200,
        height: 60,
        radius: [30, 30, 30, 30],
        padding: [12, 28, 12, 28],
        lineCount: 1,
      });

      const issues = controlIssues(makeFindings([wrappedBox, tallPill]), baseCtx);
      expect(issues).toHaveLength(2);
      for (const issue of issues) {
        expect(issue.rule).toBe("spa-pill-multiline");
        expect(issue.severity).toBe("error");
        expect(issue.message.endsWith(baseCtx.where)).toBe(true);
        expect(issue.fix).toContain("border-radius");
      }
    });
  });

  describe("spa-icon-padding", () => {
    it("passes optically trimmed leading and trailing icon buttons", () => {
      const leading = makeBox({
        id: 1,
        text: "Export",
        padding: [8, 16, 8, 12],
        icon: { width: 16, height: 16, insetRatio: 0.16, side: "leading" },
        iconGap: 8,
      });
      const trailing = makeBox({
        id: 2,
        text: "Next",
        padding: [8, 12, 8, 16],
        icon: { width: 16, height: 16, insetRatio: 0.16, side: "trailing" },
        iconGap: 8,
      });

      expect(controlIssues(makeFindings([leading, trailing]), baseCtx)).toEqual(
        []
      );
    });

    it("errors when pIcon > pText + 0.5 on leading or trailing icon", () => {
      const leadingFat = makeBox({
        id: 1,
        text: "Filter",
        padding: [8, 14, 8, 20],
        icon: { width: 16, height: 16, insetRatio: 0.1, side: "leading" },
        iconGap: 8,
      });
      const trailingFat = makeBox({
        id: 2,
        text: "More",
        padding: [8, 20, 8, 14],
        icon: { width: 16, height: 16, insetRatio: 0.1, side: "trailing" },
        iconGap: 8,
      });

      const issues = controlIssues(
        makeFindings([leadingFat, trailingFat]),
        baseCtx
      );
      expect(issues).toHaveLength(2);
      expect(issues[0]!.rule).toBe("spa-icon-padding");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.fix).toContain("padding-inline-start");
      expect(issues[1]!.rule).toBe("spa-icon-padding");
      expect(issues[1]!.severity).toBe("error");
      expect(issues[1]!.fix).toContain("padding-inline-end");
    });

    it("errors when iconGap > pIcon + 0.5 with pIcon > 0", () => {
      const wideGap = makeBox({
        text: "Share",
        padding: [8, 16, 8, 10],
        icon: { width: 16, height: 16, insetRatio: 0.05, side: "leading" },
        iconGap: 14,
      });

      const issues = controlIssues(makeFindings([wideGap]), baseCtx);
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("spa-icon-padding");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("14px");
    });

    it("warns when icon and text padding match within 0.5, pText >= 16, and insetRatio >= 0.12", () => {
      const equalLoose = makeBox({
        id: 1,
        text: "Download",
        padding: [8, 16, 8, 16],
        icon: { width: 20, height: 20, insetRatio: 0.15, side: "leading" },
        iconGap: 8,
      });
      const tightIcon = makeBox({
        id: 2,
        text: "Tight",
        padding: [8, 16, 8, 16],
        icon: { width: 20, height: 20, insetRatio: 0.08, side: "leading" },
        iconGap: 8,
      });

      const issues = controlIssues(
        makeFindings([equalLoose, tightIcon]),
        baseCtx
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("spa-icon-padding");
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.fix).toContain("2 to 4px");
    });
  });

  describe("spa-concentric-radius", () => {
    it("passes when inner radius matches outer radius minus gap within 2px or gap > 24", () => {
      const card = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        x: 0,
        y: 0,
        width: 300,
        height: 200,
        radius: [16, 16, 16, 16],
        border: [2, 2, 2, 2],
        font: null,
      });
      const concentricChild = makeBox({
        id: 2,
        parent: 1,
        text: "Nested",
        x: 10, // gx = 10 - 0 - 2 = 8
        y: 10, // gy = 10 - 0 - 2 = 8
        width: 280,
        height: 40,
        radius: [8, 8, 8, 8], // target = 16 - 8 = 8
        padding: [8, 16, 8, 16],
      });
      const farChild = makeBox({
        id: 3,
        parent: 1,
        text: "Far",
        x: 40, // gx = 38 > 24
        y: 40, // gy = 38 > 24
        width: 100,
        height: 40,
        radius: [16, 16, 16, 16],
        padding: [8, 16, 8, 16],
      });

      expect(
        controlIssues(makeFindings([card, concentricChild, farChild]), baseCtx)
      ).toEqual([]);
    });

    it("errors on non-concentric top-left corner through a non-surface wrapper", () => {
      const card = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        x: 0,
        y: 0,
        width: 320,
        height: 200,
        radius: [20, 20, 20, 20],
        border: [2, 2, 2, 2],
        font: null,
      });
      const wrapper = makeBox({
        id: 2,
        parent: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: false,
        x: 10,
        y: 10,
        width: 300,
        height: 180,
        radius: [0, 0, 0, 0],
        font: null,
      });
      const child = makeBox({
        id: 3,
        parent: 2,
        text: "Inner Card",
        x: 10, // gx = 10 - 0 - 2 = 8
        y: 12, // gy = 12 - 0 - 2 = 10 -> gap = 8, target = 12
        width: 160,
        height: 44,
        radius: [20, 0, 0, 0], // diff = |20 - 12| = 8 > 2
        padding: [8, 16, 8, 16],
      });

      const issues = controlIssues(
        makeFindings([card, wrapper, child]),
        baseCtx
      );
      expect(issues).toHaveLength(1);
      const issue = issues[0]!;
      expect(issue.rule).toBe("spa-concentric-radius");
      expect(issue.severity).toBe("error");
      expect(issue.message).toContain("20px");
      expect(issue.message).toContain("8px");
      expect(issue.message).toContain("12px");
      expect(issue.fix).toContain("border-top-left-radius");
    });

    it("errors on non-concentric bottom-right corner using radius index 2", () => {
      const card = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        x: 0,
        y: 0,
        width: 300,
        height: 200,
        radius: [0, 0, 20, 0],
        border: [0, 2, 2, 0],
        font: null,
      });
      const footerBtn = makeBox({
        id: 2,
        parent: 1,
        text: "Confirm",
        x: 190, // right gap = 300 - 2 - 190 - 100 = 8
        y: 150, // bottom gap = 200 - 2 - 150 - 40 = 8
        width: 100,
        height: 40,
        radius: [0, 0, 18, 0], // target = 20 - 8 = 12; |18 - 12| = 6 > 2
        padding: [8, 16, 8, 16],
      });

      const issues = controlIssues(makeFindings([card, footerBtn]), baseCtx);
      expect(issues).toHaveLength(1);
      expect(issues[0]!.rule).toBe("spa-concentric-radius");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("18px");
      expect(issues[0]!.message).toContain("12px");
      expect(issues[0]!.fix).toContain("border-bottom-right-radius");
    });
  });

  describe("spa-corner-clip", () => {
    it("passes when concentric child has outer radius 20, gap 8, inner radius 12 without overflow clipping", () => {
      const card = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        clipsOverflow: false,
        x: 0,
        y: 0,
        width: 300,
        height: 200,
        radius: [20, 20, 20, 20],
        border: [0, 0, 0, 0],
        font: null,
      });
      const concentricInner = makeBox({
        id: 2,
        parent: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        x: 8,
        y: 8,
        width: 284,
        height: 184,
        radius: [12, 12, 12, 12],
        font: null,
      });

      expect(
        controlIssues(makeFindings([card, concentricInner]), baseCtx)
      ).toEqual([]);
    });

    it("passes when container clips overflow or rectangular inset >= 0.45 * R", () => {
      const clippedCard = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        clipsOverflow: true,
        x: 0,
        y: 0,
        width: 200,
        height: 200,
        radius: [16, 16, 16, 16],
        font: null,
      });
      const flushImg = makeBox({
        id: 2,
        parent: 1,
        tag: "img",
        text: "",
        isControl: false,
        isSurface: false,
        x: 0,
        y: 0,
        width: 200,
        height: 120,
        radius: [0, 0, 0, 0],
        font: null,
      });

      const openCard = makeBox({
        id: 3,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        clipsOverflow: false,
        x: 300,
        y: 0,
        width: 200,
        height: 200,
        radius: [16, 16, 16, 16],
        font: null,
      });
      const safeImg = makeBox({
        id: 4,
        parent: 3,
        tag: "img",
        text: "",
        isControl: false,
        isSurface: false,
        x: 308, // gx = 8 >= 0.45 * 16 (7.2)
        y: 8,
        width: 184,
        height: 184,
        radius: [0, 0, 0, 0],
        font: null,
      });

      expect(
        controlIssues(
          makeFindings([clippedCard, flushImg, openCard, safeImg]),
          baseCtx
        )
      ).toEqual([]);
    });

    it("errors when inset p < 0.293 * R and warns when 0.293 * R <= p < 0.45 * R", () => {
      const card = makeBox({
        id: 1,
        tag: "div",
        text: "",
        isControl: false,
        isSurface: true,
        clipsOverflow: false,
        x: 0,
        y: 0,
        width: 300,
        height: 300,
        radius: [16, 16, 16, 16],
        font: null,
      });
      const clippedImg = makeBox({
        id: 2,
        parent: 1,
        tag: "img",
        text: "",
        isControl: false,
        isSurface: false,
        x: 4, // p = 4 < 0.293 * 16 = 4.688
        y: 4,
        width: 100,
        height: 100,
        radius: [0, 0, 0, 0],
        font: null,
      });
      const tightVideo = makeBox({
        id: 3,
        parent: 1,
        tag: "video",
        text: "",
        isControl: false,
        isSurface: false,
        x: 194, // bottom-right gx = 300 - 194 - 100 = 6
        y: 194, // bottom-right gy = 6 -> 4.688 <= 6 < 7.2
        width: 100,
        height: 100,
        radius: [0, 0, 0, 0],
        font: null,
      });

      const issues = controlIssues(
        makeFindings([card, clippedImg, tightVideo]),
        baseCtx
      );
      expect(issues).toHaveLength(2);

      expect(issues[0]!.rule).toBe("spa-corner-clip");
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("<img>");
      expect(issues[0]!.fix).toContain("8px");
      expect(issues[0]!.fix).toContain("overflow: hidden");

      expect(issues[1]!.rule).toBe("spa-corner-clip");
      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain("<video>");
      expect(issues[1]!.fix).toContain("8px");
      expect(issues[1]!.fix).toContain("overflow: hidden");
    });
  });

  describe("capping and formatting", () => {
    it("caps each rule at MAX_CRAFT_ISSUES_PER_RULE and appends (and N more) before ctx.where", () => {
      const boxes: CraftBox[] = [];
      for (let i = 1; i <= MAX_CRAFT_ISSUES_PER_RULE + 2; i++) {
        boxes.push(
          makeBox({
            id: i,
            text: `Pill ${i}`,
            width: 160,
            height: 64,
            radius: [32, 32, 32, 32],
            padding: [12, 32, 12, 32],
            lineCount: 1,
          })
        );
      }

      const issues = controlIssues(makeFindings(boxes), baseCtx);
      expect(issues).toHaveLength(MAX_CRAFT_ISSUES_PER_RULE);
      for (const issue of issues) {
        expect(issue.rule).toBe("spa-pill-multiline");
        expect(issue.path).toBe(baseCtx.path);
        expect(issue.message.endsWith(baseCtx.where)).toBe(true);
      }
      expect(issues[MAX_CRAFT_ISSUES_PER_RULE - 1]!.message).toContain(
        "(and 2 more)"
      );
    });
  });
});
