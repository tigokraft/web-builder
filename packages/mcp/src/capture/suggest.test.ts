import { toOklchCss } from "@design-agent/rules";
import { describe, it, expect } from "vitest";
import { contrastRatio, parsePx } from "@design-agent/rules";
import type { ElementSample, PageSample, ViewportName } from "./types.js";
import { measure } from "./analyze.js";
import { suggestTokens } from "./suggest.js";

function makeElement(overrides: Partial<ElementSample> = {}): ElementSample {
  return {
    tag: "div",
    role: null,
    kind: "container",
    width: 100,
    height: 100,
    textLength: 0,
    fontFamily: "Inter, sans-serif",
    fontSize: 16,
    fontWeight: 400,
    lineHeight: 24,
    letterSpacing: 0,
    color: "rgb(24, 24, 27)",
    backgroundColor: "rgb(255, 255, 255)",
    hasBackgroundImage: false,
    borderRadius: [0, 0, 0, 0],
    borderWidth: 0,
    borderColor: "rgb(228, 228, 231)",
    boxShadow: null,
    padding: [0, 0, 0, 0],
    marginTop: 0,
    marginBottom: 0,
    gap: null,
    opacity: 1,
    ...overrides,
  };
}

function makePage(
  elements: ElementSample[],
  overrides: Partial<PageSample> = {}
): PageSample {
  return {
    url: "https://example.com",
    viewport: {
      name: "desktop" as ViewportName,
      width: 1440,
      height: 900,
    },
    title: "Example Test Page",
    rootVars: {},
    elements,
    links: [],
    ...overrides,
  };
}

describe("suggestTokens", () => {
  it("produces a radius scale in ascending order that passes the radius-scale rule", () => {
    const el1 = makeElement({ kind: "control", borderRadius: [4, 4, 4, 4] });
    const el2 = makeElement({ kind: "container", borderRadius: [8, 8, 8, 8] });
    const el3 = makeElement({
      kind: "container",
      borderRadius: [12, 12, 12, 12],
    });
    const pill = makeElement({
      kind: "control",
      width: 60,
      height: 24,
      borderRadius: [12, 12, 12, 12], // pill since 12 >= 24/2 - 1 = 11
    });

    const page = makePage([el1, el2, el3, pill]);
    const measured = measure([page]);
    const { tokens, validation } = suggestTokens(measured, ["web"]);

    // Check radius-scale rule in validation issues
    const radiusIssues = validation.issues.filter(
      (i) => i.rule === "radius-scale"
    );
    expect(radiusIssues).toEqual([]);

    // Check that radius tokens are in ascending order
    const radiusObj = tokens["radius"] as Record<
      string,
      { $value: number | string }
    >;
    expect(radiusObj).toBeDefined();

    const nonFullValues: number[] = [];
    for (const [key, val] of Object.entries(radiusObj)) {
      if (key !== "full" && val.$value !== 9999) {
        const px = parsePx(val.$value);
        expect(px).not.toBeNull();
        if (px !== null) {
          nonFullValues.push(px);
        }
      }
    }

    for (let i = 0; i < nonFullValues.length - 1; i++) {
      const curr = nonFullValues[i];
      const next = nonFullValues[i + 1];
      expect(curr).toBeDefined();
      expect(next).toBeDefined();
      if (curr !== undefined && next !== undefined) {
        expect(curr).toBeLessThan(next);
      }
    }

    expect(radiusObj["full"]?.$value).toBe(9999);
  });

  it("space values are all multiples of 4", () => {
    const el = makeElement({
      kind: "container",
      padding: [4, 8, 12, 16],
      gap: 24,
    });

    const page = makePage([el]);
    const measured = measure([page]);
    const { tokens, validation } = suggestTokens(measured, ["web"]);

    const spaceIssues = validation.issues.filter(
      (i) => i.rule === "spacing-grid"
    );
    expect(spaceIssues).toEqual([]);

    const spaceObj = tokens["space"] as Record<string, { $value: string }>;
    expect(spaceObj).toBeDefined();

    for (const [, val] of Object.entries(spaceObj)) {
      const px = parsePx(val.$value);
      expect(px).not.toBeNull();
      if (px !== null) {
        expect(px % 4 === 0 || px === 0 || px === 1 || px === 2).toBe(true);
      }
    }
  });

  it("size.control.md is at least 44 for ios", () => {
    // Control with small height, e.g. 32px
    const button = makeElement({
      kind: "control",
      width: 100,
      height: 32,
      backgroundColor: "rgb(94, 106, 210)",
    });

    const page = makePage([button]);
    const measured = measure([page]);

    const { tokens: tokensIos } = suggestTokens(measured, ["ios"]);
    const sizeIos = tokensIos["size"] as {
      control: { md: { $value: string } };
    };
    const pxIos = parsePx(sizeIos.control.md.$value);
    expect(pxIos).toBeGreaterThanOrEqual(44);

    const { tokens: tokensWeb } = suggestTokens(measured, ["web"]);
    const sizeWeb = tokensWeb["size"] as {
      control: { md: { $value: string } };
    };
    const pxWeb = parsePx(sizeWeb.control.md.$value);
    expect(pxWeb).toBe(32); // 32 rounded to 4 is 32, which is >= 24 (web min)
  });

  it("color.on.accent has contrast at least 4.5 against the accent", () => {
    // Accent #5e6ad2 (rgb(94, 106, 210))
    const button = makeElement({
      kind: "control",
      width: 100,
      height: 36,
      backgroundColor: "rgb(94, 106, 210)",
    });

    const page = makePage([button]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      accent: { base: { $value: string } };
      on: { accent: { $value: string } };
    };

    const accentVal = colorTokens.accent.base.$value;
    const onAccentVal = colorTokens.on.accent.$value;

    expect(accentVal).toBe(toOklchCss("#5e6ad2"));
    expect(onAccentVal).toBe(toOklchCss("#ffffff"));

    const ratio = contrastRatio(onAccentVal, accentVal);
    expect(ratio).not.toBeNull();
    if (ratio !== null) {
      expect(ratio).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("regression: dark site (Linear) selects light text and omits low-distance border", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    const lightText = makeElement({
      kind: "text",
      color: "rgb(247, 248, 248)", // #f7f8f8
      textLength: 100,
      fontSize: 14,
    });

    // Dark-on-dark border (rgb(10, 11, 12) differs from rgb(8, 9, 10) by OKLab distance < 0.03)
    const card = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(10, 11, 12)",
    });

    const page = makePage([body, lightText, card]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      surface: { base: { $value: string } };
      text: { primary: { $value: string } };
      divider?: { default?: { $value: string } };
      border?: { default?: { $value: string }; subtle?: { $value: string } };
    };

    expect(colorTokens.surface.base.$value).toBe(toOklchCss("#08090a"));
    expect(colorTokens.text.primary.$value).toBe(toOklchCss("#f7f8f8"));
    // Border differing by < 0.03 from surface must be omitted
    expect(colorTokens.border).toBeUndefined();
  });

  it("prefers highest-contrast text candidate among heavily used text colors", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "#08090a",
    });

    const grayText = makeElement({
      kind: "text",
      color: "#8a8f98",
      textLength: 100,
      fontSize: 14,
    });

    const bodyText = makeElement({
      kind: "text",
      color: "#d0d6e0",
      textLength: 70,
      fontSize: 14,
    });

    const page = makePage([body, grayText, bodyText]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      surface: { base: { $value: string } };
      text: {
        primary: { $value: string };
        secondary?: { $value: string };
      };
    };

    expect(colorTokens.surface.base.$value).toBe(toOklchCss("#08090a"));
    expect(colorTokens.text.primary.$value).toBe(toOklchCss("#d0d6e0"));
    expect(colorTokens.text.secondary?.$value).toBe(toOklchCss("#8a8f98"));
  });

  it("keeps heavier text candidate as primary when higher-contrast candidate is below 25% weight", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "#08090a",
    });

    const grayText = makeElement({
      kind: "text",
      color: "#8a8f98",
      textLength: 100,
      fontSize: 14,
    });

    const bodyText = makeElement({
      kind: "text",
      color: "#d0d6e0",
      textLength: 20,
      fontSize: 14,
    });

    const page = makePage([body, grayText, bodyText]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      surface: { base: { $value: string } };
      text: {
        primary: { $value: string };
        secondary?: { $value: string };
      };
    };

    expect(colorTokens.surface.base.$value).toBe(toOklchCss("#08090a"));
    expect(colorTokens.text.primary.$value).toBe(toOklchCss("#8a8f98"));
  });

  it("selects highest-contrast white over gray from live capture fixture with 25% weight window", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "#08090a",
    });

    const grayText = makeElement({
      kind: "text",
      color: "#8a8f98",
      textLength: 93,
      fontSize: 14,
    });

    const bodyText = makeElement({
      kind: "text",
      color: "#d0d6e0",
      textLength: 42,
      fontSize: 14,
    });

    const whiteText = makeElement({
      kind: "text",
      color: "#ffffff",
      textLength: 30,
      fontSize: 14,
    });

    const darkGrayText = makeElement({
      kind: "text",
      color: "#62666d",
      textLength: 19,
      fontSize: 14,
    });

    const accentText = makeElement({
      kind: "text",
      color: "#f7bf8b",
      textLength: 2,
      fontSize: 14,
    });

    const page = makePage([
      body,
      grayText,
      bodyText,
      whiteText,
      darkGrayText,
      accentText,
    ]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      surface: { base: { $value: string } };
      text: {
        primary: { $value: string };
        secondary?: { $value: string };
      };
    };

    expect(colorTokens.surface.base.$value).toBe(toOklchCss("#08090a"));
    expect(colorTokens.text.primary.$value).toBe(toOklchCss("#ffffff"));
    expect(colorTokens.text.secondary?.$value).toBe(toOklchCss("#8a8f98"));
  });

  it("splits border tokens: divider.default for decorative borders and border.default for 3:1 control borders", () => {
    // Linear-like fixture: divider #202122 on #08090a, no 3:1 border
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    const lightText = makeElement({
      kind: "text",
      color: "rgb(247, 248, 248)", // #f7f8f8
      textLength: 100,
      fontSize: 14,
    });

    const card = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(32, 33, 34)", // #202122 (OKLab dist >= 0.03, contrast < 3:1)
    });

    const pageLinear = makePage([body, lightText, card]);
    const measuredLinear = measure([pageLinear]);
    const { tokens: tokensLinear, validation: validationLinear } = suggestTokens(
      measuredLinear,
      ["web"]
    );

    const colorTokensLinear = tokensLinear["color"] as {
      divider?: { default?: { $value: string; $description?: string } };
      border?: { default?: { $value: string } };
    };

    expect(colorTokensLinear.divider?.default?.$value).toBe(toOklchCss("#202122"));
    expect(colorTokensLinear.divider?.default?.$description).toContain(
      "decorative separator"
    );
    expect(colorTokensLinear.border).toBeUndefined();

    const contrastUiIssues = validationLinear.issues.filter(
      (i) => i.rule === "contrast-ui"
    );
    expect(contrastUiIssues).toEqual([]);

    // Fixture with a 3:1 control border gives border.default
    const button = makeElement({
      kind: "control",
      width: 120,
      height: 36,
      borderWidth: 1,
      borderColor: "rgb(113, 113, 122)", // #71717a (contrast ~4.1:1 >= 3 against #08090a)
    });

    const pageWithControl = makePage([body, lightText, card, button]);
    const measuredWithControl = measure([pageWithControl]);
    const { tokens: tokensWithControl } = suggestTokens(
      measuredWithControl,
      ["web"]
    );

    const colorTokensWithControl = tokensWithControl["color"] as {
      divider?: { default?: { $value: string } };
      border?: { default?: { $value: string } };
    };

    expect(colorTokensWithControl.divider?.default?.$value).toBe(toOklchCss("#202122"));
    expect(colorTokensWithControl.border?.default?.$value).toBe(toOklchCss("#71717a"));
  });

  it("chooses neutral gray 3:1 border over heavier saturated green 3:1 border", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    // Saturated green border (#27a644, rgb(39, 166, 68), contrast ~6.3:1 against #08090a, chroma ~0.16 > 0.04)
    // Larger weight: container 400x200 -> weight (400+200)*2*1 = 1200
    const greenContainer = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(39, 166, 68)", // #27a644
    });

    // Neutral gray border (#71717a, rgb(113, 113, 122), contrast ~4.1:1 against #08090a, chroma ~0.01 <= 0.04)
    // Smaller weight: control 100x32 -> weight (100+32)*2*1 = 264
    const grayButton = makeElement({
      kind: "control",
      width: 100,
      height: 32,
      borderWidth: 1,
      borderColor: "rgb(113, 113, 122)", // #71717a
    });

    const page = makePage([body, greenContainer, grayButton]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      divider?: { default?: { $value: string } };
      border?: { default?: { $value: string } };
    };

    // Divider gets the most weighted border (#27a644)
    expect(colorTokens.divider?.default?.$value).toBe(toOklchCss("#27a644"));
    // Border default must be neutral (chroma <= 0.04), so #71717a is chosen over heavier #27a644
    expect(colorTokens.border?.default?.$value).toBe(toOklchCss("#71717a"));
  });

  it("omits border.default when only saturated green 3:1 border exists", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    // Only saturated green border exists (#27a644, contrast ~6.3:1, chroma > 0.04)
    const greenContainer = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(39, 166, 68)", // #27a644
    });

    const page = makePage([body, greenContainer]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      divider?: { default?: { $value: string } };
      border?: { default?: { $value: string } };
    };

    expect(colorTokens.divider?.default?.$value).toBe(toOklchCss("#27a644"));
    // border.default omitted because no 3:1 border has chroma <= 0.04
    expect(colorTokens.border).toBeUndefined();
  });

  it("regression: white page with large white hero heading on image (Stripe) selects dark text", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(255, 255, 255)", // #ffffff
    });

    const heroContainer = makeElement({
      kind: "container",
      hasBackgroundImage: true,
      width: 1440,
      height: 400,
    });

    const heroHeading = makeElement({
      kind: "text",
      fontSize: 32, // Large heading >= 1.5 * 16
      color: "rgb(255, 255, 255)",
      textLength: 60,
    });

    const bodyText = makeElement({
      kind: "text",
      fontSize: 16,
      color: "rgb(24, 24, 27)", // #18181b
      textLength: 120,
    });

    const page = makePage([body, heroContainer, heroHeading, bodyText]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const colorTokens = tokens["color"] as {
      surface: { base: { $value: string } };
      text: { primary: { $value: string } };
    };

    expect(colorTokens.surface.base.$value).toBe(toOklchCss("#ffffff"));
    expect(colorTokens.text.primary.$value).toBe(toOklchCss("#18181b"));
  });

  it("regression: size shares 13 dominant plus 12, 14, 15, 24, 48 maps correctly with description note", () => {
    const el13 = makeElement({ kind: "text", fontSize: 13, textLength: 1000 });
    const el12 = makeElement({ kind: "text", fontSize: 12, textLength: 50 });
    const el14 = makeElement({ kind: "text", fontSize: 14, textLength: 80 });
    const el15 = makeElement({ kind: "text", fontSize: 15, textLength: 60 });
    const el24 = makeElement({ kind: "text", fontSize: 24, textLength: 70 });
    const el48 = makeElement({ kind: "text", fontSize: 48, textLength: 40 });

    const page = makePage([el13, el12, el14, el15, el24, el48]);
    const measured = measure([page]);
    const { tokens, validation } = suggestTokens(measured, ["web"]);

    const fontTokens = tokens["font"] as {
      size: {
        caption?: { $value: string };
        body: { $value: string; $description?: string };
        title?: { $value: string };
        headline?: { $value: string };
        display?: { $value: string };
      };
    };

    expect(fontTokens.size.caption?.$value).toBe("12px");
    expect(fontTokens.size.body.$value).toBe("13px");
    expect(fontTokens.size.title?.$value).toBe("14px");
    expect(fontTokens.size.headline?.$value).toBe("24px"); // closest to sqrt(14 * 48) ≈ 25.92
    expect(fontTokens.size.display?.$value).toBe("48px");

    // Description note about measured body below platform minimum of 16px (for web)
    expect(fontTokens.size.body.$description).toContain(
      "measured body below platform minimum of 16px"
    );

    // Validation flags the body-size issue
    const bodySizeIssue = validation.issues.find(
      (i) => i.rule === "body-size"
    );
    expect(bodySizeIssue).toBeDefined();
  });

  it("regression: radius scale drops values under 1.5 and never emits below 2px", () => {
    const el1 = makeElement({
      kind: "control",
      borderRadius: [1, 1, 1, 1], // dropped since 1 < 1.5
    });
    const el2 = makeElement({
      kind: "control",
      borderRadius: [2, 2, 2, 2],
    });
    const el3 = makeElement({
      kind: "container",
      borderRadius: [6, 6, 6, 6],
    });

    const page = makePage([el1, el2, el3]);
    const measured = measure([page]);
    const { tokens } = suggestTokens(measured, ["web"]);

    const radiusTokens = tokens["radius"] as Record<
      string,
      { $value: string | number }
    >;
    expect(radiusTokens["sm"]?.$value).toBe("2px");
    expect(radiusTokens["md"]?.$value).toBe("6px");

    // No radius token has value 0px
    for (const [, val] of Object.entries(radiusTokens)) {
      if (val.$value !== 9999) {
        const px = parsePx(val.$value);
        expect(px).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
