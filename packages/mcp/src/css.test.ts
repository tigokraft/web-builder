import { describe, expect, it } from "vitest";
import type { TokensFile } from "@design-agent/rules";
import { parseCssColor, toSrgbHex } from "@design-agent/rules";
import { formatCssValue, tokensToCss } from "./css.js";

describe("tokensToCss", () => {
  it("formats dimension-like groups with px and leaves weight and lineHeight unitless", () => {
    expect(formatCssValue("space.4", 16)).toBe("16px");
    expect(formatCssValue("radius.md", 8)).toBe("8px");
    expect(formatCssValue("size.control", 44)).toBe("44px");
    expect(formatCssValue("font.size.body", 16)).toBe("16px");
    expect(formatCssValue("font.weight.bold", 700)).toBe("700");
    expect(formatCssValue("font.lineHeight.body", 1.5)).toBe("1.5");
    expect(formatCssValue("color.text.primary", "#111111")).toBe("#111111");
    expect(formatCssValue("token.object", { nested: "val" })).toBeNull();
  });

  it("css output contains --color-text-primary with light value and the dark block", () => {
    const sampleTokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "#111111",
            $type: "color",
            $extensions: {
              "design-agent": {
                modes: {
                  dark: "#f5f5f5",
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
    expect(css).toContain("--color-text-primary: #111111;");
    expect(css).toContain("--space-4: 16px;");
    expect(css).toContain("--radius-md: 8px;");
    expect(css).toContain("--font-size-body: 16px;");
    expect(css).toContain("--font-weight-bold: 700;");
    expect(css).toContain("--font-lineHeight-body: 1.5;");

    // Dark block
    expect(css).toContain(":root[data-theme=dark] {");
    expect(css).toContain("--color-text-primary: #f5f5f5;");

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
          $value: "#0055ff",
        },
      },
    };

    const css = tokensToCss(tokensWithObject);
    expect(css).toContain("--color-brand: #0055ff;");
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
          $value: "#123456",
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
    expect(css).toContain("--color-primary: #123456;");

    expect(css).not.toContain("--motion-easing-badArray");
    expect(css).not.toContain("--other-skippedArray");
  });

  it("produces byte-identical output with no @supports block for hex and rgb tokens", () => {
    const hexTokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "#111111",
            $type: "color",
            $extensions: {
              "design-agent": {
                modes: {
                  dark: "#f5f5f5",
                },
              },
            },
          },
        },
        accent: {
          $value: "rgb(0, 102, 204)",
          $type: "color",
        },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
    };

    expect(tokensToCss(hexTokens)).toBe(
      [
        ":root {",
        "  --color-text-primary: #111111;",
        "  --color-accent: rgb(0, 102, 204);",
        "  --space-4: 16px;",
        "}",
        "",
        ":root[data-theme=dark] {",
        "  --color-text-primary: #f5f5f5;",
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root:not([data-theme=light]) {",
        "    --color-text-primary: #f5f5f5;",
        "  }",
        "}",
        "",
      ].join("\n")
    );
  });

  it("emits sRGB hex fallbacks in normal blocks and original oklch values in @supports for light and dark", () => {
    const tokens: TokensFile = {
      color: {
        bg: {
          $value: "oklch(1 0 0)",
          $type: "color",
          $extensions: {
            "design-agent": {
              modes: {
                dark: "oklch(0 0 0)",
              },
            },
          },
        },
        text: {
          $value: "#111111",
          $type: "color",
        },
      },
    };

    expect(tokensToCss(tokens)).toBe(
      [
        ":root {",
        "  --color-bg: #ffffff;",
        "  --color-text: #111111;",
        "}",
        "",
        ":root[data-theme=dark] {",
        "  --color-bg: #000000;",
        "}",
        "",
        "@media (prefers-color-scheme: dark) {",
        "  :root:not([data-theme=light]) {",
        "    --color-bg: #000000;",
        "  }",
        "}",
        "",
        "@supports (color: oklch(0 0 0)) {",
        "  :root {",
        "    --color-bg: oklch(1 0 0);",
        "  }",
        "",
        "  :root[data-theme=dark] {",
        "    --color-bg: oklch(0 0 0);",
        "  }",
        "",
        "  @media (prefers-color-scheme: dark) {",
        "    :root:not([data-theme=light]) {",
        "      --color-bg: oklch(0 0 0);",
        "    }",
        "  }",
        "}",
        "",
      ].join("\n")
    );
  });

  it("gamut-maps out-of-gamut oklch and oklab tokens with alpha and case-insensitivity", () => {
    const lightOklch = "OKLCH(0.7 0.4 150)";
    const darkOklchAlpha = "oklch(0.6 0.15 250 / 0.5)";
    const lightOklab = "OKLab(0.628 0.225 0.126 / 75%)";

    const parsedLight = parseCssColor(lightOklch);
    const parsedDark = parseCssColor(darkOklchAlpha);
    const parsedOklab = parseCssColor(lightOklab);
    expect(parsedLight).not.toBeNull();
    expect(parsedDark).not.toBeNull();
    expect(parsedOklab).not.toBeNull();

    const expectedLightHex = toSrgbHex(parsedLight!.oklch, parsedLight!.alpha);
    const expectedDarkHex = toSrgbHex(parsedDark!.oklch, parsedDark!.alpha);
    const expectedOklabHex = toSrgbHex(parsedOklab!.oklch, parsedOklab!.alpha);

    expect(expectedLightHex).toMatch(/^#[0-9a-f]{6}$/);
    expect(expectedDarkHex).toMatch(/^#[0-9a-f]{6}80$/);
    expect(expectedOklabHex).toMatch(/^#[0-9a-f]{6}bf$/);

    const tokens: TokensFile = {
      color: {
        accent: {
          $value: lightOklch,
          $type: "color",
          $extensions: {
            "design-agent": {
              modes: {
                dark: darkOklchAlpha,
              },
            },
          },
        },
        warning: {
          $value: lightOklab,
          $type: "color",
        },
      },
    };

    const css = tokensToCss(tokens);
    const supportsIdx = css.indexOf("@supports (color: oklch(0 0 0))");
    expect(supportsIdx).toBeGreaterThan(0);

    const normalSection = css.slice(0, supportsIdx);
    const supportsSection = css.slice(supportsIdx);

    expect(normalSection).toContain(`--color-accent: ${expectedLightHex};`);
    expect(normalSection).toContain(`--color-warning: ${expectedOklabHex};`);
    expect(normalSection).toContain(`--color-accent: ${expectedDarkHex};`);
    expect(normalSection).not.toContain("OKLCH(");
    expect(normalSection).not.toContain("oklch(");
    expect(normalSection).not.toContain("OKLab(");

    expect(supportsSection).toContain(`--color-accent: ${lightOklch};`);
    expect(supportsSection).toContain(`--color-warning: ${lightOklab};`);
    expect(supportsSection).toContain(`--color-accent: ${darkOklchAlpha};`);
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
