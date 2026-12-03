import { describe, it, expect } from "vitest";
import { resolveArtDirection } from "../art-direction.js";
import {
  EMPTY_CRAFT_FINDINGS,
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftDivider,
  type CraftFindings,
  type CraftText,
} from "./types.js";
import { typeIssues } from "./type.js";

function makeBox(overrides: Partial<CraftBox> = {}): CraftBox {
  return {
    id: 1,
    parent: null,
    surfaceDepth: 0,
    tag: "div",
    role: "",
    text: "",
    x: 0,
    y: 0,
    width: 100,
    height: 40,
    padding: [0, 0, 0, 0],
    rowGap: 0,
    columnGap: 0,
    display: "block",
    flexDirection: "row",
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
    lineCount: 1,
    font: null,
    icon: null,
    iconGap: null,
    ...overrides,
  };
}

function makeText(overrides: Partial<CraftText> = {}): CraftText {
  return {
    boxId: 1,
    family: "Inter",
    size: 16,
    lineHeight: 24,
    weight: 400,
    letterSpacingEm: 0,
    transform: "none",
    numeric: "normal",
    opticalSizing: "auto",
    textBoxTrim: "",
    text: "Sample body copy",
    x: 24,
    y: 100,
    width: 400,
    chars: 50,
    lines: 2,
    align: "left",
    isData: false,
    isNumeric: false,
    ...overrides,
  };
}

function makeDivider(overrides: Partial<CraftDivider> = {}): CraftDivider {
  return {
    x: 24,
    y: 120,
    width: 300,
    containerX: 0,
    containerWidth: 324,
    textStartX: 24,
    inHomogeneousList: true,
    ...overrides,
  };
}

function makeFindings(overrides: Partial<CraftFindings> = {}): CraftFindings {
  return {
    ...EMPTY_CRAFT_FINDINGS,
    ...overrides,
  };
}

function makeCtx(overrides: Partial<CraftContext> = {}): CraftContext {
  return {
    path: "screens.landing",
    where: "at desktop light",
    isScreen: true,
    fontMetrics: {},
    ...overrides,
  };
}

describe("typeIssues", () => {
  it("returns no issues for empty findings or well-formed typography", () => {
    expect(typeIssues(EMPTY_CRAFT_FINDINGS, makeCtx())).toEqual([]);

    const clean = makeFindings({
      texts: [
        makeText({
          text: "Hero Headline",
          size: 40,
          lineHeight: 44,
          weight: 700,
          letterSpacingEm: -0.02,
          chars: 13,
          lines: 1,
        }),
        makeText({
          text: "Section Heading",
          size: 24,
          lineHeight: 28,
          weight: 600,
          letterSpacingEm: -0.01,
          chars: 15,
          lines: 1,
        }),
        makeText({
          text: "Readable body paragraph for interface layout.",
          size: 16,
          lineHeight: 24,
          weight: 400,
          letterSpacingEm: 0,
          chars: 140,
          lines: 3,
        }),
      ],
      dividers: [makeDivider({ x: 24, textStartX: 24, containerX: 0 })],
    });

    expect(typeIssues(clean, makeCtx())).toEqual([]);
  });

  describe("typ-scale-step", () => {
    it("emits error below 1.125 and warning below 1.25 when weight and transform match", () => {
      const findings = makeFindings({
        texts: [
          makeText({ text: "Base", size: 16, weight: 400, chars: 100 }),
          makeText({ text: "Too Close", size: 17, weight: 400, chars: 20 }),
          makeText({ text: "Borderline", size: 20, weight: 400, chars: 20 }),
          makeText({ text: "Hero", size: 36, weight: 700, chars: 10 }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-scale-step"
      );

      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Base"');
      expect(issues[0]!.message).toContain('"Too Close"');
      expect(issues[0]!.message.endsWith("at desktop light")).toBe(true);
      expect(issues[0]!.fix).toContain("font-size");

      expect(issues[1]!.severity).toBe("warning");
      expect(issues[1]!.message).toContain('"Too Close"');
      expect(issues[1]!.message).toContain('"Borderline"');
    });

    it("skips pairs separated by weight or transform and rounds sizes to 0.5px", () => {
      const findings = makeFindings({
        texts: [
          makeText({ text: "Body A", size: 16.1, weight: 400, chars: 100 }),
          makeText({ text: "Body B", size: 16.2, weight: 400, chars: 20 }),
          makeText({ text: "Bold 17", size: 17, weight: 600, chars: 20 }),
          makeText({
            text: "Upper 18",
            size: 18,
            weight: 600,
            transform: "uppercase",
            letterSpacingEm: 0.06,
            chars: 20,
          }),
          makeText({ text: "Hero", size: 32, weight: 700, chars: 10 }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-scale-step"
      );
      expect(issues).toEqual([]);
    });

    it("emits one issue per adjacent pair even with multiple texts at each size", () => {
      const findings = makeFindings({
        texts: [
          makeText({ text: "One", size: 16, weight: 400, chars: 60 }),
          makeText({ text: "Two", size: 16, weight: 400, chars: 40 }),
          makeText({ text: "Three", size: 17, weight: 400, chars: 20 }),
          makeText({ text: "Four", size: 17, weight: 400, chars: 20 }),
          makeText({ text: "Hero", size: 36, weight: 700, chars: 10 }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-scale-step"
      );
      expect(issues).toHaveLength(1);
    });
  });

  describe("typ-body-min", () => {
    it("flags bodySize below 12px as error and passes at 12px+", () => {
      const small = makeFindings({
        texts: [
          makeText({ text: "Tiny prose", size: 11, chars: 300 }),
          makeText({ text: "Heading", size: 24, weight: 700, chars: 20 }),
        ],
      });
      const err = typeIssues(small, makeCtx()).filter(
        (i) => i.rule === "typ-body-min"
      );
      expect(err).toHaveLength(1);
      expect(err[0]!.severity).toBe("error");
      expect(err[0]!.message).toContain('"Tiny prose"');
      expect(err[0]!.message).toContain("11px");
      expect(err[0]!.fix).toContain("font-size");

      const ok = makeFindings({
        texts: [
          makeText({ text: "Twelve px", size: 12, chars: 300 }),
          makeText({ text: "Heading", size: 24, weight: 700, chars: 20 }),
        ],
      });
      expect(
        typeIssues(ok, makeCtx()).filter((i) => i.rule === "typ-body-min")
      ).toEqual([]);
    });
  });

  describe("typ-hero-ratio", () => {
    it("warns on screens without resolved art direction when largest/body < 1.5", () => {
      const findings = makeFindings({
        texts: [
          makeText({ text: "Body copy", size: 16, weight: 400, chars: 200 }),
          makeText({
            text: "Small Hero",
            size: 22,
            weight: 700,
            chars: 20,
            lines: 1,
          }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-hero-ratio"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.message).toContain('"Small Hero"');
      expect(issues[0]!.fix).toContain("font-size");
    });

    it("passes at 1.5x and skips on non-screens or when ctx.resolved is set", () => {
      const passing = makeFindings({
        texts: [
          makeText({ text: "Body", size: 16, weight: 400, chars: 200 }),
          makeText({ text: "Hero", size: 24, weight: 700, chars: 20, lines: 1 }),
        ],
      });
      expect(
        typeIssues(passing, makeCtx()).filter(
          (i) => i.rule === "typ-hero-ratio"
        )
      ).toEqual([]);

      const flat = makeFindings({
        texts: [
          makeText({ text: "Body", size: 16, weight: 400, chars: 200 }),
          makeText({ text: "Flat Hero", size: 20, weight: 700, chars: 20 }),
        ],
      });

      expect(
        typeIssues(flat, makeCtx({ isScreen: false })).filter(
          (i) => i.rule === "typ-hero-ratio"
        )
      ).toEqual([]);

      const resolved = resolveArtDirection({
        version: 1,
        meta: { posture: "classical_swiss" },
      });
      expect(
        typeIssues(flat, makeCtx({ resolved })).filter(
          (i) => i.rule === "typ-hero-ratio"
        )
      ).toEqual([]);
    });
  });

  describe("typ-tracking", () => {
    it("flags positive display tracking, loose body tracking, and tight uppercase tracking", () => {
      const findings = makeFindings({
        texts: [
          makeText({
            text: "Display Loose",
            size: 36,
            lineHeight: 40,
            weight: 700,
            letterSpacingEm: 0.02,
            chars: 13,
            lines: 1,
          }),
          makeText({
            text: "Body Loose Copy",
            size: 16,
            lineHeight: 24,
            transform: "none",
            chars: 45,
            letterSpacingEm: 0.06,
          }),
          makeText({
            text: "EYEBROW",
            size: 12,
            lineHeight: 16,
            weight: 600,
            transform: "uppercase",
            letterSpacingEm: 0.01,
            chars: 7,
            lines: 1,
          }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-tracking"
      );
      expect(issues).toHaveLength(3);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Display Loose"');
      expect(issues[1]!.severity).toBe("error");
      expect(issues[1]!.message).toContain('"Body Loose Copy"');
      expect(issues[2]!.severity).toBe("warning");
      expect(issues[2]!.message).toContain('"EYEBROW"');
      expect(issues[0]!.fix).toContain("letter-spacing");
    });

    it("passes compliant tracking values", () => {
      const findings = makeFindings({
        texts: [
          makeText({
            text: "Display Tight",
            size: 40,
            lineHeight: 44,
            weight: 700,
            letterSpacingEm: -0.02,
            chars: 13,
            lines: 1,
          }),
          makeText({
            text: "Short body",
            size: 16,
            letterSpacingEm: 0.06,
            chars: 40,
          }),
          makeText({
            text: "Normal body",
            size: 16,
            letterSpacingEm: 0.05,
            chars: 80,
          }),
          makeText({
            text: "GOOD EYEBROW",
            size: 12,
            weight: 600,
            transform: "uppercase",
            letterSpacingEm: 0.04,
            chars: 12,
            lines: 1,
          }),
        ],
      });

      expect(
        typeIssues(findings, makeCtx()).filter((i) => i.rule === "typ-tracking")
      ).toEqual([]);
    });
  });

  describe("typ-leading", () => {
    it("flags tight/loose body leading as error and loose display leading as warning on multi-line texts", () => {
      const findings = makeFindings({
        texts: [
          makeText({
            text: "Tight body",
            size: 16,
            lineHeight: 19,
            lines: 3,
            chars: 80,
          }),
          makeText({
            text: "Loose body",
            size: 14,
            lineHeight: 28,
            lines: 2,
            chars: 80,
          }),
          makeText({
            text: "Loose display",
            size: 40,
            lineHeight: 54,
            weight: 700,
            lines: 2,
            chars: 20,
          }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-leading"
      );
      expect(issues).toHaveLength(3);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Tight body"');
      expect(issues[1]!.severity).toBe("error");
      expect(issues[1]!.message).toContain('"Loose body"');
      expect(issues[2]!.severity).toBe("warning");
      expect(issues[2]!.message).toContain('"Loose display"');
      expect(issues[0]!.fix).toContain("line-height");
    });

    it("ignores single-line texts and passes boundary ratios", () => {
      const findings = makeFindings({
        texts: [
          makeText({
            text: "Single line button",
            size: 16,
            lineHeight: 16,
            lines: 1,
            chars: 18,
          }),
          makeText({
            text: "Body lower bound",
            size: 16,
            lineHeight: 20.8,
            lines: 2,
            chars: 60,
          }),
          makeText({
            text: "Body upper bound",
            size: 16,
            lineHeight: 29.6,
            lines: 2,
            chars: 60,
          }),
          makeText({
            text: "Display bound",
            size: 40,
            lineHeight: 50,
            weight: 700,
            lines: 2,
            chars: 20,
          }),
        ],
      });

      expect(
        typeIssues(findings, makeCtx()).filter((i) => i.rule === "typ-leading")
      ).toEqual([]);
    });
  });

  describe("typ-caps-body and typ-justify", () => {
    it("flags uppercase and justified copy above 120 chars and allows <= 120 chars", () => {
      const failing = makeFindings({
        texts: [
          makeText({
            text: "LONG UPPERCASE PARAGRAPH",
            transform: "uppercase",
            letterSpacingEm: 0.06,
            chars: 121,
          }),
          makeText({
            text: "Long justified paragraph",
            align: "justify",
            chars: 150,
          }),
        ],
      });

      const issues = typeIssues(failing, makeCtx());
      const caps = issues.filter((i) => i.rule === "typ-caps-body");
      const justify = issues.filter((i) => i.rule === "typ-justify");

      expect(caps).toHaveLength(1);
      expect(caps[0]!.severity).toBe("error");
      expect(caps[0]!.message).toContain('"LONG UPPERCASE PARAGRAPH"');
      expect(caps[0]!.fix).toContain("text-transform");

      expect(justify).toHaveLength(1);
      expect(justify[0]!.severity).toBe("error");
      expect(justify[0]!.message).toContain('"Long justified paragraph"');
      expect(justify[0]!.fix).toContain("text-align");

      const passing = makeFindings({
        texts: [
          makeText({
            text: "SHORT UPPERCASE",
            transform: "uppercase",
            letterSpacingEm: 0.06,
            chars: 120,
          }),
          makeText({
            text: "Short justified",
            align: "justify",
            chars: 120,
          }),
        ],
      });
      const passIssues = typeIssues(passing, makeCtx());
      expect(passIssues.filter((i) => i.rule === "typ-caps-body")).toEqual([]);
      expect(passIssues.filter((i) => i.rule === "typ-justify")).toEqual([]);
    });
  });

  describe("typ-tabular-nums", () => {
    it("errors on non-mono numeric data without tabular-nums and passes mono or tabular-nums", () => {
      const failing = makeFindings({
        texts: [
          makeText({
            text: "$1,240.00",
            family: "Inter",
            isData: true,
            isNumeric: true,
            numeric: "normal",
            chars: 9,
            lines: 1,
          }),
        ],
      });

      const issues = typeIssues(failing, makeCtx()).filter(
        (i) => i.rule === "typ-tabular-nums"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"$1,240.00"');
      expect(issues[0]!.fix).toContain("tabular-nums");

      const passing = makeFindings({
        texts: [
          makeText({
            text: "$1,240.00",
            family: "Inter",
            isData: true,
            isNumeric: true,
            numeric: "lining-nums tabular-nums",
            chars: 9,
            lines: 1,
          }),
          makeText({
            text: "42ms",
            family: "JetBrains Mono",
            isData: true,
            isNumeric: true,
            numeric: "normal",
            chars: 4,
            lines: 1,
          }),
          makeText({
            text: "Revenue",
            family: "Inter",
            isData: true,
            isNumeric: false,
            numeric: "normal",
            chars: 7,
            lines: 1,
          }),
        ],
      });

      expect(
        typeIssues(passing, makeCtx()).filter(
          (i) => i.rule === "typ-tabular-nums"
        )
      ).toEqual([]);
    });
  });

  describe("typ-families", () => {
    it("errors when more than 2 non-mono families exist while ignoring mono/code/courier", () => {
      const failing = makeFindings({
        texts: [
          makeText({ text: "Head", family: "Fraunces", size: 36, chars: 20, lines: 1 }),
          makeText({ text: "Body", family: "Inter", size: 16, chars: 120 }),
          makeText({ text: "Accent", family: "DM Sans", size: 14, chars: 30 }),
        ],
      });
      const issues = typeIssues(failing, makeCtx()).filter(
        (i) => i.rule === "typ-families"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.fix).toContain("font-family");

      const passing = makeFindings({
        texts: [
          makeText({ text: "Head", family: "Fraunces", size: 36, chars: 20, lines: 1 }),
          makeText({ text: "Body", family: "Inter", size: 16, chars: 120 }),
          makeText({ text: "Code 1", family: "JetBrains Mono", size: 14, chars: 20 }),
          makeText({ text: "Code 2", family: "Fira Code", size: 14, chars: 20 }),
          makeText({ text: "Code 3", family: "Courier New", size: 14, chars: 20 }),
        ],
      });
      expect(
        typeIssues(passing, makeCtx()).filter((i) => i.rule === "typ-families")
      ).toEqual([]);
    });

    it("notes control-only extra families and suggests font: inherit on form controls", () => {
      const findings = makeFindings({
        boxes: [
          makeBox({ id: 1, tag: "h1", isControl: false }),
          makeBox({ id: 2, tag: "p", isControl: false }),
          makeBox({ id: 3, tag: "button", isControl: true }),
        ],
        texts: [
          makeText({ boxId: 1, text: "Head", family: "Georgia", size: 36, chars: 20, lines: 1 }),
          makeText({ boxId: 2, text: "Body", family: "Inter", size: 16, chars: 120 }),
          makeText({ boxId: 3, text: "Submit", family: "Arial", size: 16, chars: 6, lines: 1 }),
        ],
      });

      const issues = typeIssues(findings, makeCtx()).filter(
        (i) => i.rule === "typ-families"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain("Arial");
      expect(issues[0]!.message).toContain("control");
      expect(issues[0]!.fix).toBe(
        "Set font: inherit on button, input, select and textarea"
      );
    });
  });

  describe("typ-xheight-pair", () => {
    it("warns when top two non-mono families by chars differ in xHeightRatio by > 0.08", () => {
      const ctx = makeCtx({
        fontMetrics: {
          Inter: { capHeightRatio: 0.73, xHeightRatio: 0.55, hasOpsz: true },
          Playfair: { capHeightRatio: 0.71, xHeightRatio: 0.45, hasOpsz: true },
          Courier: { capHeightRatio: 0.65, xHeightRatio: 0.42, hasOpsz: false },
        },
      });

      const failing = makeFindings({
        texts: [
          makeText({ text: "Body", family: "Inter", size: 16, chars: 200 }),
          makeText({ text: "Title", family: "Playfair", size: 36, chars: 40, lines: 1 }),
          makeText({ text: "Code", family: "Courier", size: 14, chars: 500 }),
        ],
      });
      const issues = typeIssues(failing, ctx).filter(
        (i) => i.rule === "typ-xheight-pair"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.fix).toContain("font-size-adjust");

      const boundaryCtx = makeCtx({
        fontMetrics: {
          Inter: { capHeightRatio: 0.73, xHeightRatio: 0.58, hasOpsz: false },
          Georgia: { capHeightRatio: 0.7, xHeightRatio: 0.5, hasOpsz: false },
        },
      });
      const passing = makeFindings({
        texts: [
          makeText({ text: "Body", family: "Inter", size: 16, chars: 200 }),
          makeText({ text: "Title", family: "Georgia", size: 36, chars: 40, lines: 1 }),
        ],
      });
      expect(
        typeIssues(passing, boundaryCtx).filter(
          (i) => i.rule === "typ-xheight-pair"
        )
      ).toEqual([]);
    });
  });

  describe("typ-optical-sizing", () => {
    it("warns once per family when hasOpsz is true and opticalSizing is none", () => {
      const ctx = makeCtx({
        fontMetrics: {
          Fraunces: { capHeightRatio: 0.7, xHeightRatio: 0.5, hasOpsz: true },
          Roboto: { capHeightRatio: 0.71, xHeightRatio: 0.52, hasOpsz: false },
        },
      });

      const findings = makeFindings({
        texts: [
          makeText({
            text: "Hero One",
            family: "Fraunces",
            size: 40,
            opticalSizing: "none",
            chars: 10,
            lines: 1,
          }),
          makeText({
            text: "Hero Two",
            family: "Fraunces",
            size: 32,
            opticalSizing: "none",
            chars: 10,
            lines: 1,
          }),
          makeText({
            text: "Roboto Text",
            family: "Roboto",
            size: 16,
            opticalSizing: "none",
            chars: 100,
          }),
        ],
      });

      const issues = typeIssues(findings, ctx).filter(
        (i) => i.rule === "typ-optical-sizing"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("warning");
      expect(issues[0]!.message).toContain('"Hero One"');
      expect(issues[0]!.fix).toContain("font-optical-sizing");

      const passing = makeFindings({
        texts: [
          makeText({
            text: "Auto Opsz",
            family: "Fraunces",
            size: 40,
            opticalSizing: "auto",
            chars: 10,
            lines: 1,
          }),
        ],
      });
      expect(
        typeIssues(passing, ctx).filter((i) => i.rule === "typ-optical-sizing")
      ).toEqual([]);
    });
  });

  describe("typ-high-contrast-body", () => {
    it("errors when high strokeContrast family is used below 18px with > 40 chars", () => {
      const ctx = makeCtx({
        fontMetrics: {
          Bodoni: {
            capHeightRatio: 0.7,
            xHeightRatio: 0.48,
            hasOpsz: false,
            strokeContrast: "high",
          },
        },
      });

      const failing = makeFindings({
        texts: [
          makeText({
            text: "Fragile hairlines in body prose",
            family: "Bodoni",
            size: 16,
            chars: 45,
          }),
        ],
      });
      const issues = typeIssues(failing, ctx).filter(
        (i) => i.rule === "typ-high-contrast-body"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.message).toContain('"Fragile hairlines in body prose"');
      expect(issues[0]!.fix).toContain("font-family");

      const passing = makeFindings({
        texts: [
          makeText({
            text: "Short label",
            family: "Bodoni",
            size: 16,
            chars: 40,
          }),
          makeText({
            text: "Subhead at eighteen pixels",
            family: "Bodoni",
            size: 18,
            chars: 80,
          }),
        ],
      });
      expect(
        typeIssues(passing, ctx).filter(
          (i) => i.rule === "typ-high-contrast-body"
        )
      ).toEqual([]);
    });
  });

  describe("spa-divider-inset", () => {
    it("errors when inset divider in homogeneous list misses textStartX by 3..12px", () => {
      const failing = makeFindings({
        dividers: [
          makeDivider({ x: 27, containerX: 0, textStartX: 24, inHomogeneousList: true }),
          makeDivider({ x: 12, containerX: 0, textStartX: 24, inHomogeneousList: true }),
        ],
      });

      const issues = typeIssues(failing, makeCtx()).filter(
        (i) => i.rule === "spa-divider-inset"
      );
      expect(issues).toHaveLength(2);
      expect(issues[0]!.severity).toBe("error");
      expect(issues[0]!.fix).toBe(
        "Align the divider start (margin-inline-start) with the text start, or make it full-bleed (margin-inline: 0) for section boundaries."
      );

      const passing = makeFindings({
        dividers: [
          makeDivider({ x: 26, containerX: 0, textStartX: 24, inHomogeneousList: true }),
          makeDivider({ x: 1, containerX: 0, textStartX: 24, inHomogeneousList: true }),
          makeDivider({ x: 56, containerX: 0, textStartX: 24, inHomogeneousList: true }),
          makeDivider({ x: 28, containerX: 0, textStartX: 24, inHomogeneousList: false }),
          makeDivider({ x: 28, containerX: 0, textStartX: null, inHomogeneousList: true }),
        ],
      });

      expect(
        typeIssues(passing, makeCtx()).filter(
          (i) => i.rule === "spa-divider-inset"
        )
      ).toEqual([]);
    });
  });

  describe("issue capping and formatting", () => {
    it("caps each rule at MAX_CRAFT_ISSUES_PER_RULE and appends (and N more) before ctx.where", () => {
      const texts: CraftText[] = [];
      for (let i = 0; i < MAX_CRAFT_ISSUES_PER_RULE + 3; i++) {
        texts.push(
          makeText({
            text: `Caps item ${i + 1}`,
            transform: "uppercase",
            letterSpacingEm: 0.06,
            chars: 140,
          })
        );
      }

      const issues = typeIssues(
        makeFindings({ texts }),
        makeCtx({ path: "components.list", where: "in kit light" })
      ).filter((i) => i.rule === "typ-caps-body");

      expect(issues).toHaveLength(MAX_CRAFT_ISSUES_PER_RULE);
      for (const issue of issues) {
        expect(issue.path).toBe("components.list");
        expect(issue.message.endsWith("in kit light")).toBe(true);
      }
      expect(issues[MAX_CRAFT_ISSUES_PER_RULE - 1]!.message).toContain(
        "(and 3 more)"
      );
    });
  });

  describe("typ-centered-long", () => {
    const centered = (overrides: Partial<CraftText>) =>
      typeIssues(
        makeFindings({ texts: [makeText({ align: "center", ...overrides })] }),
        makeCtx()
      ).filter((i) => i.rule === "typ-centered-long");

    it("warns on centered body text over 3 lines", () => {
      const issues = centered({ lines: 4, chars: 180 });
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("warning");
      expect(issues[0]?.message).toContain("4 lines");
    });

    it("warns on centered body text over 200 characters", () => {
      expect(centered({ lines: 3, chars: 240 })).toHaveLength(1);
    });

    it("allows short centered subheads", () => {
      expect(centered({ lines: 3, chars: 160 })).toHaveLength(0);
    });

    it("ignores display sizes and start-aligned text", () => {
      expect(centered({ lines: 5, chars: 300, size: 28 })).toHaveLength(0);
      expect(
        typeIssues(
          makeFindings({ texts: [makeText({ lines: 6, chars: 400 })] }),
          makeCtx()
        ).filter((i) => i.rule === "typ-centered-long")
      ).toHaveLength(0);
    });
  });
});
