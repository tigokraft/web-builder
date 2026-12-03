import { describe, expect, it } from "vitest";
import { flattenTokens } from "../schema.js";
import {
  colorFormatHtmlIssues,
  colorFormatTokenIssues,
  findNonOklchColors,
  formatOklch,
  toOklchCss,
} from "./format.js";

describe("formatOklch / toOklchCss", () => {
  it("converts other syntaxes to oklch", () => {
    expect(toOklchCss("#ffffff")).toBe("oklch(1 0 0)");
    expect(toOklchCss("black")).toBe("oklch(0 0 0)");
    expect(toOklchCss("#2563eb")).toMatch(/^oklch\(0\.5\d+ 0\.2\d+ 26\d\.\d+\)$/);
    expect(toOklchCss("rgb(0 0 0 / 0.5)")).toBe("oklch(0 0 0 / 0.5)");
    expect(toOklchCss("nonsense")).toBeNull();
  });

  it("drops hue on neutrals", () => {
    expect(formatOklch({ L: 0.5, C: 0.0001, h: 120 })).toBe("oklch(0.5 0.0001 0)");
  });
});

describe("findNonOklchColors", () => {
  it("finds hex, legacy functions, named colors and srgb interpolation", () => {
    const html = `<style>
      .a { color: #333; background: rgb(255 0 0); border: 1px solid red; }
      .b { background: linear-gradient(in srgb, oklch(0.5 0.1 200), oklch(0.7 0.1 200)); }
      .c { color: oklch(0.4 0.02 260); background: var(--color-red); fill: currentColor; }
      .d { --font-display: "Gold Sans"; background: url(#tan); }
    </style>
    <p style="color: hsl(0 0% 20%)">x</p>
    <svg><path fill="#ff0000" stroke="none"/><rect fill="url(#g)"/></svg>`;
    expect(findNonOklchColors(html).map((l) => l.literal)).toEqual([
      "#333",
      "rgb(255 0 0)",
      "red",
      "in srgb",
      "hsl(0 0% 20%)",
      "#ff0000",
    ]);
  });

  it("passes oklch-only markup", () => {
    expect(
      colorFormatHtmlIssues(
        "screens.a",
        `<style>.a{color:oklch(0.3 0.02 250);background:transparent;box-shadow:0 1px 2px oklch(0 0 0 / 0.1)}</style><svg fill="currentColor"></svg>`
      )
    ).toEqual([]);
  });

  it("reports one error with conversions", () => {
    const [issue] = colorFormatHtmlIssues("screens.a", `<style>.a{color:#fff}</style>`);
    expect(issue?.rule).toBe("color-format");
    expect(issue?.severity).toBe("error");
    expect(issue?.fix).toContain("#fff → oklch(1 0 0)");
  });
});

describe("colorFormatTokenIssues", () => {
  it("flags hex light and dark values and passes oklch and aliases", () => {
    const flat = flattenTokens({
      color: {
        text: {
          primary: {
            $type: "color",
            $value: "#111111",
            $extensions: { "design-agent": { modes: { dark: "oklch(0.95 0.01 250)" } } },
          },
          inverse: { $type: "color", $value: "{color.text.primary}" },
        },
        surface: {
          base: {
            $type: "color",
            $value: "oklch(0.99 0.005 250)",
            $extensions: { "design-agent": { modes: { dark: "#0b0b0c" } } },
          },
        },
      },
    });
    const issues = colorFormatTokenIssues(flat);
    expect(issues.map((i) => [i.path, i.message.startsWith("Dark")])).toEqual([
      ["color.text.primary", false],
      ["color.surface.base", true],
    ]);
    expect(issues[0]?.fix).toMatch(/^Use oklch\(/);
  });
});
