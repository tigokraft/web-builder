import { describe, expect, it } from "vitest";
import type { TokensFile } from "@design-agent/rules";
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
});
