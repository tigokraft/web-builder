import { describe, expect, it } from "vitest";
import type { TokensFile } from "@design-agent/rules";
import { toOklchCss } from "@design-agent/rules";
import { formatCssValue, tokensToCss } from "./css.js";

describe("tokensToCss", () => {
  it("formats dimension-like groups with px and leaves weight and lineHeight unitless", () => {
    expect(formatCssValue("space.4", 16)).toBe("16px");
    expect(formatCssValue("radius.md", 8)).toBe("8px");
    expect(formatCssValue("size.control", 44)).toBe("44px");
    expect(formatCssValue("font.size.body", 16)).toBe("16px");
    expect(formatCssValue("font.weight.bold", 700)).toBe("700");
    expect(formatCssValue("font.lineHeight.body", 1.5)).toBe("1.5");
    expect(formatCssValue("color.text.primary", "oklch(0.1776 0 0)")).toBe("oklch(0.1776 0 0)");
    expect(formatCssValue("token.object", { nested: "val" })).toBeNull();
  });

  it("css output contains --color-text-primary with light value and the dark block", () => {
    const sampleTokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "oklch(0.1776 0 0)",
            $type: "color",
            $extensions: {
              "design-agent": {
                modes: {
                  dark: "oklch(0.9702 0 0)",
                },
              },
            },
          },
        },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
      radius: {
        md: {
          $value: 8,
        },
      },
      font: {
        size: {
          body: {
            $value: 16,
          },
        },
        weight: {
          bold: {
            $value: 700,
          },
        },
        lineHeight: {
          body: {
            $value: 1.5,
          },
        },
      },
    };

    const css = tokensToCss(sampleTokens);

    // Light block
    expect(css).toContain(":root {");
    expect(css).toContain("--color-text-primary: oklch(0.1776 0 0);");
    expect(css).toContain("--space-4: 16px;");
    expect(css).toContain("--radius-md: 8px;");
    expect(css).toContain("--font-size-body: 16px;");
    expect(css).toContain("--font-weight-bold: 700;");
    expect(css).toContain("--font-lineHeight-body: 1.5;");

    // Dark block
    expect(css).toContain(":root[data-theme=dark] {");
    expect(css).toContain("--color-text-primary: oklch(0.9702 0 0);");

    // Media query
    expect(css).toContain("@media (prefers-color-scheme: dark) {");
    expect(css).toContain(":root:not([data-theme=light]) {");
  });

  it("skips tokens whose resolved value is an object", () => {
    const tokensWithObject: TokensFile = {
      composite: {
        shadow: {
          $value: { x: 0, y: 4, blur: 6 } as unknown as string,
        },
      },
      color: {
        brand: {
          $value: "oklch(0.5332 0.2596 262.64)",
        },
      },
    };

    const css = tokensToCss(tokensWithObject);
    expect(css).toContain("--color-brand: oklch(0.5332 0.2596 262.64);");
    expect(css).not.toContain("--composite-shadow");
  });

  it("formats motion duration tokens (numbers to ms, strings with ms/s kept)", () => {
    expect(formatCssValue("motion.duration.fast", 200)).toBe("200ms");
    expect(formatCssValue("motion.duration.instant", 0)).toBe("0ms");
    expect(formatCssValue("motion.duration.moderate", "300ms")).toBe("300ms");
    expect(formatCssValue("motion.duration.slow", "0.5s")).toBe("0.5s");
    expect(formatCssValue("motion.duration.numericStr", "150")).toBe("150ms");
    expect(formatCssValue("custom.time", 400, "duration")).toBe("400ms");
    expect(formatCssValue("custom.time", "250ms", "duration")).toBe("250ms");
    expect(formatCssValue("custom.time", "1.2s", "duration")).toBe("1.2s");
  });

  it("formats motion easing tokens (four-number array to cubic-bezier, keywords kept)", () => {
    expect(formatCssValue("motion.easing.standard", [0.2, 0, 0, 1])).toBe(
      "cubic-bezier(0.2, 0, 0, 1)"
    );
    expect(
      formatCssValue("motion.easing.bounce", [0.68, -0.55, 0.265, 1.55])
    ).toBe("cubic-bezier(0.68, -0.55, 0.265, 1.55)");
    expect(formatCssValue("motion.easing.linear", "linear")).toBe("linear");
    expect(formatCssValue("motion.easing.easeOut", "ease-out")).toBe("ease-out");
    expect(
      formatCssValue("custom.ease", [0, 0, 0.2, 1], "cubicBezier")
    ).toBe("cubic-bezier(0, 0, 0.2, 1)");
    expect(formatCssValue("custom.ease", "ease-in", "cubicBezier")).toBe(
      "ease-in"
    );
  });

  it("skips non-cubicBezier arrays and invalid motion arrays", () => {
    expect(formatCssValue("other.array", [1, 2, 3])).toBeNull();
    expect(formatCssValue("space.four", [1, 2, 3, 4])).toBeNull();
    expect(formatCssValue("motion.easing.invalidLength", [0.2, 0, 1])).toBeNull();
    expect(
      formatCssValue("motion.easing.invalidLengthLong", [1, 2, 3, 4, 5])
    ).toBeNull();
    expect(
      formatCssValue("motion.easing.invalidType", [0.2, "0", 0, 1])
    ).toBeNull();
    expect(formatCssValue("motion.duration.array", [100, 200])).toBeNull();
    expect(formatCssValue("motion.easing.number", 123)).toBeNull();
  });

  it("tokensToCss emits motion variables and skips other arrays", () => {
    const tokens: TokensFile = {
      motion: {
        duration: {
          fast: {
            $value: 200,
            $type: "duration",
          },
          moderate: {
            $value: "300ms",
            $type: "duration",
          },
          slow: {
            $value: "0.5s",
            $type: "duration",
          },
        },
        easing: {
          standard: {
            $value: [0.2, 0, 0, 1] as unknown as number[],
            $type: "cubicBezier",
          },
          linear: {
            $value: "linear",
          },
          easeOut: {
            $value: "ease-out",
            $type: "cubicBezier",
          },
          badArray: {
            $value: [1, 2, 3] as unknown as number[],
            $type: "cubicBezier",
          },
        },
      },
      other: {
        skippedArray: {
          $value: [1, 2, 3, 4] as unknown as number[],
        },
      },
      color: {
        primary: {
          $value: "oklch(0.3192 0.0725 251.17)",
        },
      },
    };

    const css = tokensToCss(tokens);

    expect(css).toContain("--motion-duration-fast: 200ms;");
    expect(css).toContain("--motion-duration-moderate: 300ms;");
    expect(css).toContain("--motion-duration-slow: 0.5s;");
    expect(css).toContain(
      "--motion-easing-standard: cubic-bezier(0.2, 0, 0, 1);"
    );
    expect(css).toContain("--motion-easing-linear: linear;");
    expect(css).toContain("--motion-easing-easeOut: ease-out;");
    expect(css).toContain("--color-primary: oklch(0.3192 0.0725 251.17);");

    expect(css).not.toContain("--motion-easing-badArray");
    expect(css).not.toContain("--other-skippedArray");
  });

  it("converts hex and rgb tokens to oklch with no fallback block", () => {
    const legacyTokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "#111111",
            $type: "color",
            $extensions: { "design-agent": { modes: { dark: "#f5f5f5" } } },
          },
        },
        accent: { $value: "rgb(0, 102, 204)", $type: "color" },
      },
      space: { "4": { $value: 16 } },
    };
    const text = toOklchCss("#111111");
    const dark = toOklchCss("#f5f5f5");
    const accent = toOklchCss("rgb(0, 102, 204)");

    expect(tokensToCss(legacyTokens)).toBe(
      [
        ":root {",
        `  --color-text-primary: ${text};`,
        `  --color-accent: ${accent};`,
        "  --space-4: 16px;",
        "}",
        "",
        ":root[data-theme=dark] {",
        `  --color-text-primary: ${dark};`,
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root:not([data-theme=light]) {",
        `    --color-text-primary: ${dark};`,
        "  }",
        "}",
        "",
      ].join("\n")
    );
  });

  it("writes oklch tokens unchanged, converts oklab, and never emits sRGB fallbacks", () => {
    const tokens: TokensFile = {
      color: {
        accent: {
          $value: "OKLCH(0.7 0.4 150)",
          $type: "color",
          $extensions: { "design-agent": { modes: { dark: "oklch(0.6 0.15 250 / 0.5)" } } },
        },
        warning: { $value: "OKLab(0.628 0.225 0.126 / 75%)", $type: "color" },
      },
    };

    const css = tokensToCss(tokens);
    expect(css).toContain("--color-accent: OKLCH(0.7 0.4 150);");
    expect(css).toContain("--color-accent: oklch(0.6 0.15 250 / 0.5);");
    expect(css).toMatch(/--color-warning: oklch\(0\.\d+ 0\.\d+ [\d.]+ \/ 0\.75\);/);
    expect(css).not.toContain("@supports");
    expect(css).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it("formats spring easing tokens under motion.easing.* as linear() CSS", () => {
    const snappyCss = formatCssValue("motion.easing.snappy", {
      type: "spring",
      duration: 0.5,
      bounce: 0.15,
    });
    expect(snappyCss).not.toBeNull();
    expect(snappyCss).toMatch(/^linear\(0, .*, 1\)$/);

    expect(
      formatCssValue("motion.easing.invalid", {
        type: "spring",
        duration: -1,
        bounce: 0.15,
      })
    ).toBeNull();

    const tokens: TokensFile = {
      motion: {
        easing: {
          snappy: {
            $value: { type: "spring", duration: 0.5, bounce: 0.15 },
          },
          expressive: {
            $value: { type: "spring", stiffness: 1400, zeta: 0.6 },
          },
        },
      },
    };

    const css = tokensToCss(tokens);
    expect(css).toContain(`--motion-easing-snappy: ${snappyCss};`);
    expect(css).toMatch(/--motion-easing-expressive: linear\(0, .*, 1\);/);
  });
});
