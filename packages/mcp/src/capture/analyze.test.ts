import { describe, it, expect } from "vitest";
import type { ElementSample, PageSample, ViewportName } from "./types.js";
import {
  measure,
  traitsFrom,
  parseCssColor,
  rgbToOklab,
  oklabDistance,
} from "./analyze.js";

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
    rootVars: {
      "--color-primary": "#5e6ad2",
      "--radius-base": "6px",
      "--space-unit": "4px",
    },
    elements,
    links: ["https://example.com/about"],
    ...overrides,
  };
}

describe("analyze", () => {
  it("finds the accent from a blue button background and blue links", () => {
    const blueButton = makeElement({
      tag: "button",
      role: "button",
      kind: "control",
      width: 120,
      height: 36,
      backgroundColor: "rgb(94, 106, 210)", // #5e6ad2 indigo/blue
      color: "rgb(255, 255, 255)",
      textLength: 6,
    });

    const blueLink = makeElement({
      tag: "a",
      role: "link",
      kind: "text",
      width: 80,
      height: 20,
      color: "rgb(94, 106, 210)",
      backgroundColor: "rgba(0, 0, 0, 0)",
      textLength: 10,
    });

    const page = makePage([blueButton, blueLink]);
    const measured = measure([page]);

    const accent = measured.colors.find((c) =>
      c.roles.some((r) => r.role === "accent")
    );
    expect(accent).toBeDefined();
    expect(accent?.hex).toBe("#5e6ad2");
    expect(accent?.chroma).toBeGreaterThan(0.07);
  });

  it("clustering merges #18181b and #19191c", () => {
    // Both are very close dark grays: rgb(24, 24, 27) and rgb(25, 25, 28)
    const rgb1 = parseCssColor("rgb(24, 24, 27)");
    const rgb2 = parseCssColor("rgb(25, 25, 28)");
    expect(rgb1).not.toBeNull();
    expect(rgb2).not.toBeNull();
    if (!rgb1 || !rgb2) throw new Error("Unreachable");
    const c1 = rgbToOklab(rgb1);
    const c2 = rgbToOklab(rgb2);
    const dist = oklabDistance(c1, c2);
    expect(dist).toBeLessThan(0.035);

    const el1 = makeElement({
      kind: "text",
      textLength: 100,
      color: "rgb(24, 24, 27)", // #18181b
    });
    const el2 = makeElement({
      kind: "text",
      textLength: 50,
      color: "rgb(25, 25, 28)", // #19191c
    });

    const page = makePage([el1, el2]);
    const measured = measure([page]);

    // Should be clustered into 1 color cluster with rep #18181b (higher weight 100 vs 50)
    const textColors = measured.colors.filter((c) =>
      c.roles.some((r) => r.role === "text")
    );
    expect(textColors.length).toBe(1);
    expect(textColors[0]?.hex).toBe("#18181b");
  });

  it("pill detection for a 32px tall element with 16px radius", () => {
    const pillElement = makeElement({
      kind: "control",
      width: 100,
      height: 32,
      borderRadius: [16, 16, 16, 16],
    });

    const page = makePage([pillElement]);
    const measured = measure([page]);

    expect(measured.radii.length).toBe(1);
    expect(measured.radii[0]?.value).toBe("full");
    expect(measured.radii[0]?.on).toContain("control");
  });

  it("onGridShare for paddings 8, 16, 13", () => {
    const el = makeElement({
      kind: "container",
      padding: [8, 16, 13, 0], // 8 and 16 are divisible by 4, 13 is not, 0 is ignored
    });

    const page = makePage([el]);
    const measured = measure([page]);

    expect(measured.spacing.histogram[8]).toBe(1);
    expect(measured.spacing.histogram[16]).toBe(1);
    expect(measured.spacing.histogram[13]).toBe(1);

    // 2 out of 3 on grid
    expect(measured.spacing.onGridShare).toBeCloseTo(2 / 3, 2);
  });

  it("traitsFrom output contains no banned adjective and every sentence starts with a known label", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(255, 255, 255)",
    });

    const heading = makeElement({
      kind: "text",
      fontFamily: "Inter Display, sans-serif",
      fontSize: 32,
      fontWeight: 700,
      textLength: 30,
      color: "rgb(24, 24, 27)",
      lineHeight: 40,
    });

    const text = makeElement({
      kind: "text",
      fontFamily: "Inter, sans-serif",
      fontSize: 14,
      fontWeight: 400,
      textLength: 150,
      color: "rgb(24, 24, 27)",
      lineHeight: 21,
    });

    const button = makeElement({
      kind: "control",
      width: 120,
      height: 32,
      fontFamily: "Inter, sans-serif",
      fontSize: 14,
      fontWeight: 500,
      backgroundColor: "rgb(94, 106, 210)",
      color: "rgb(255, 255, 255)",
      borderRadius: [6, 6, 6, 6],
      padding: [8, 16, 8, 16],
      boxShadow: "0 1px 2px rgba(0, 0, 0, 0.05)",
    });

    const pageDesktop = makePage([body, heading, text, button], {
      viewport: { name: "desktop" as ViewportName, width: 1440, height: 900 },
    });
    const pageMobile = makePage([body, text], {
      viewport: { name: "mobile" as ViewportName, width: 390, height: 844 },
    });

    const measured = measure([pageDesktop, pageMobile]);
    const traits = traitsFrom(measured);

    expect(traits.length).toBeGreaterThanOrEqual(4);
    expect(traits.length).toBeLessThanOrEqual(8);

    const validLabels = [
      "Type:",
      "Sizes:",
      "Color:",
      "Borders:",
      "Radii:",
      "Spacing:",
      "Density:",
      "Depth:",
      "Variables:",
    ];

    const bannedWords = [
      "clean",
      "modern",
      "sleek",
      "minimal",
      "bold",
      "elegant",
      "beautiful",
      "stunning",
    ];

    for (const trait of traits) {
      const startsWithLabel = validLabels.some((label) =>
        trait.startsWith(label)
      );
      expect(
        startsWithLabel,
        `Trait does not start with valid label: ${trait}`
      ).toBe(true);

      for (const banned of bannedWords) {
        const regex = new RegExp(`\\b${banned}\\b`, "i");
        expect(
          regex.test(trait),
          `Trait contains banned word "${banned}": ${trait}`
        ).toBe(false);
      }
    }
  });

  it("regression: dark site (Linear) never prints a color on itself", () => {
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

    // Dark-on-dark border
    const card = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(10, 11, 12)", // #0a0b0c
    });

    const page = makePage([body, lightText, card]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const colorTrait = traits.find((t) => t.startsWith("Color:"));
    expect(colorTrait).toBeDefined();
    expect(colorTrait).not.toContain("#08090a on #08090a");
    expect(colorTrait).toContain("#f7f8f8 on #08090a");
  });

  it("regression: white page with large white hero heading on image (Stripe) selects dark body text", () => {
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
      fontSize: 32, // Large heading (median is 16, 32 >= 1.5 * 16)
      color: "rgb(255, 255, 255)", // #ffffff text on image
      textLength: 60,
    });

    const bodyText = makeElement({
      kind: "text",
      fontSize: 16,
      color: "rgb(24, 24, 27)", // #18181b dark body text
      textLength: 120,
    });

    const page = makePage([body, heroContainer, heroHeading, bodyText]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const colorTrait = traits.find((t) => t.startsWith("Color:"));
    expect(colorTrait).toBeDefined();
    expect(colorTrait).not.toContain("#ffffff on #ffffff");
    expect(colorTrait).toContain("#18181b on #ffffff");
  });

  it("shares of the text role sum to 1 within 0.001 across colors", () => {
    const text1 = makeElement({
      kind: "text",
      color: "rgb(24, 24, 27)",
      textLength: 100,
    });
    const text2 = makeElement({
      kind: "text",
      color: "rgb(94, 106, 210)",
      textLength: 50,
    });
    const text3 = makeElement({
      kind: "text",
      color: "rgb(239, 68, 68)",
      textLength: 25,
    });

    const page = makePage([text1, text2, text3]);
    const measured = measure([page]);

    const textShares: number[] = [];
    for (const color of measured.colors) {
      const textRole = color.roles.find((r) => r.role === "text");
      if (textRole) {
        textShares.push(textRole.share);
        expect(textRole.weight).toBeGreaterThan(0);
      }
    }

    expect(textShares.length).toBeGreaterThan(1);
    const sum = textShares.reduce((acc, s) => acc + s, 0);
    expect(sum).toBeCloseTo(1, 3);
  });

  it("describes borders and dividers in traitsFrom", () => {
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
      borderColor: "rgb(32, 33, 34)", // #202122
    });

    const button = makeElement({
      kind: "control",
      width: 120,
      height: 36,
      borderWidth: 1,
      borderColor: "rgb(113, 113, 122)", // #71717a (contrast 4.1:1 against #08090a)
    });

    const page = makePage([body, lightText, card, button]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const borderTrait = traits.find((t) => t.startsWith("Borders:"));
    expect(borderTrait).toBeDefined();
    expect(borderTrait).toBe(
      "Borders: 1px dividers #202122; control borders #71717a (4.1:1)."
    );
  });

  it("describes only dividers in traitsFrom when no 3:1 border exists", () => {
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
      borderColor: "rgb(32, 33, 34)", // #202122 (contrast < 3:1)
    });

    const page = makePage([body, lightText, card]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const borderTrait = traits.find((t) => t.startsWith("Borders:"));
    expect(borderTrait).toBeDefined();
    expect(borderTrait).toBe("Borders: 1px dividers #202122.");
  });

  it("traitsFrom chooses neutral gray 3:1 border over heavier saturated green 3:1 border", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    const greenCard = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(39, 166, 68)", // #27a644 (chroma > 0.04)
    });

    const grayButton = makeElement({
      kind: "control",
      width: 100,
      height: 32,
      borderWidth: 1,
      borderColor: "rgb(113, 113, 122)", // #71717a (chroma <= 0.04, 4.1:1)
    });

    const page = makePage([body, greenCard, grayButton]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const borderTrait = traits.find((t) => t.startsWith("Borders:"));
    expect(borderTrait).toBeDefined();
    expect(borderTrait).toContain("dividers #27a644");
    expect(borderTrait).toContain("control borders #71717a (4.1:1)");
    expect(borderTrait).not.toContain("control borders #27a644");
  });

  it("traitsFrom omits control borders when only saturated green 3:1 border exists", () => {
    const body = makeElement({
      tag: "body",
      kind: "container",
      width: 1440,
      height: 900,
      backgroundColor: "rgb(8, 9, 10)", // #08090a
    });

    const greenCard = makeElement({
      kind: "container",
      width: 400,
      height: 200,
      borderWidth: 1,
      borderColor: "rgb(39, 166, 68)", // #27a644
    });

    const page = makePage([body, greenCard]);
    const measured = measure([page]);
    const traits = traitsFrom(measured);

    const borderTrait = traits.find((t) => t.startsWith("Borders:"));
    expect(borderTrait).toBeDefined();
    expect(borderTrait).toBe("Borders: 1px dividers #27a644.");
  });
});
