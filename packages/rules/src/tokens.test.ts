import { describe, it, expect } from "vitest";
import {
  validateTokens,
  contrastRatio,
  relativeLuminance,
  parseColor,
  parsePx,
  countAccentTokens,
} from "./tokens.js";
import { flattenTokens } from "./schema.js";
import type { TokensFile } from "./schema.js";

describe("tokens validator", () => {
  describe("color contrast calculation & relative luminance", () => {
    it("calculates black on white as exactly 21.00", () => {
      const ratio = contrastRatio("#000000", "#ffffff");
      expect(ratio).not.toBeNull();
      expect(ratio!.toFixed(2)).toBe("21.00");
    });

    it("fails 4.5 for #777777 on white", () => {
      const ratio = contrastRatio("#777777", "#ffffff");
      expect(ratio).not.toBeNull();
      expect(ratio!).toBeLessThan(4.5);
      expect(ratio!.toFixed(2)).toBe("4.48");
    });
  });

  describe("parseColor", () => {
    it("parses hex, rgb, hsl, oklch, oklab, percentages, and slash alpha", () => {
      expect(parseColor("#ff0000")).toEqual({ r: 255, g: 0, b: 0 });
      expect(parseColor("rgb(10, 20, 30)")).toEqual({ r: 10, g: 20, b: 30 });
      expect(parseColor("rgb(100%, 0%, 50%)")).toEqual({ r: 255, g: 0, b: 128 });
      expect(parseColor("rgb(255 0 128 / 0.4)")).toEqual({ r: 255, g: 0, b: 128 });
      expect(parseColor("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0 });
      expect(parseColor("hsl(120deg 100% 50% / 0.5)")).toEqual({ r: 0, g: 255, b: 0 });
      expect(parseColor("oklch(0 0 0)")).toEqual({ r: 0, g: 0, b: 0 });
      expect(parseColor("oklch(1 0 0)")).toEqual({ r: 255, g: 255, b: 255 });
      expect(parseColor("oklab(0 0 0)")).toEqual({ r: 0, g: 0, b: 0 });

      const mapped = parseColor("oklch(0.7 0.4 150)");
      expect(mapped).not.toBeNull();
      expect(mapped!.r).toBeGreaterThanOrEqual(0);
      expect(mapped!.r).toBeLessThanOrEqual(255);
      expect(mapped!.g).toBeGreaterThanOrEqual(0);
      expect(mapped!.g).toBeLessThanOrEqual(255);
      expect(mapped!.b).toBeGreaterThanOrEqual(0);
      expect(mapped!.b).toBeLessThanOrEqual(255);
    });

    it("returns null for unparseable or fully transparent colors", () => {
      expect(parseColor("transparent")).toBeNull();
      expect(parseColor("rgba(0, 0, 0, 0)")).toBeNull();
      expect(parseColor("rgb(255 0 0 / 0)")).toBeNull();
      expect(parseColor("oklch(0.5 0.1 200 / 0)")).toBeNull();
      expect(parseColor("#00000000")).toBeNull();
      expect(parseColor("not-a-color")).toBeNull();
    });
  });

  describe("parsePx", () => {
    it("parses numbers, px, and rem values", () => {
      expect(parsePx(16)).toBe(16);
      expect(parsePx("16px")).toBe(16);
      expect(parsePx("1rem")).toBe(16);
      expect(parsePx("1.5rem")).toBe(24);
      expect(parsePx("0")).toBe(0);
      expect(parsePx("full")).toBeNull();
    });
  });

  describe("rule: spacing-grid", () => {
    it("passes when all space tokens are 0, 1, 2, or a multiple of 4", () => {
      const tokens: TokensFile = {
        space: {
          none: { $value: 0 },
          hairline: { $value: "1px" },
          thin: { $value: 2 },
          xs: { $value: "4px" },
          sm: { $value: "8px" },
          md: { $value: "16px" },
          lg: { $value: "1.5rem" }, // 24px
        },
      };
      const result = validateTokens(tokens);
      const spaceIssues = result.issues.filter(
        (i) => i.rule === "spacing-grid"
      );
      expect(spaceIssues).toHaveLength(0);
    });

    it("fails when a space token is not 0, 1, 2, or multiple of 4, and suggests nearest multiple of 4", () => {
      const tokens: TokensFile = {
        space: {
          bad: { $value: "6px" },
          odd: { $value: 3 },
        },
      };
      const result = validateTokens(tokens);
      const spaceIssues = result.issues.filter(
        (i) => i.rule === "spacing-grid"
      );
      expect(spaceIssues).toHaveLength(2);
      expect(spaceIssues[0].severity).toBe("error");
      expect(spaceIssues[0].path).toBe("space.bad");
      expect(spaceIssues[0].fix).toBe("8px");
      expect(spaceIssues[1].path).toBe("space.odd");
      expect(spaceIssues[1].fix).toBe("4px");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: radius-scale", () => {
    it("passes when radius tokens are multiples of 2, strictly increasing, or full/9999", () => {
      const tokens: TokensFile = {
        radius: {
          none: { $value: 0 },
          sm: { $value: "2px" },
          md: { $value: 4 },
          lg: { $value: "8px" },
          pill: { $value: "full" },
          circle: { $value: 9999 },
        },
      };
      const result = validateTokens(tokens);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "radius-scale"
      );
      expect(radiusIssues).toHaveLength(0);
    });

    it("fails when a radius token is not a multiple of 2", () => {
      const tokens: TokensFile = {
        radius: {
          odd: { $value: "3px" },
        },
      };
      const result = validateTokens(tokens);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "radius-scale"
      );
      expect(radiusIssues.length).toBeGreaterThan(0);
      expect(radiusIssues[0].severity).toBe("error");
      expect(radiusIssues[0].message).toContain("multiple of 2");
      expect(result.ok).toBe(false);
    });

    it("fails when radius values are not strictly increasing in declaration order", () => {
      const tokens: TokensFile = {
        radius: {
          sm: { $value: "4px" },
          md: { $value: "4px" }, // Not strictly increasing
        },
      };
      const result = validateTokens(tokens);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "radius-scale"
      );
      expect(radiusIssues.length).toBeGreaterThan(0);
      expect(radiusIssues[0].severity).toBe("error");
      expect(radiusIssues[0].path).toBe("radius.md");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: contrast-text", () => {
    it("passes when text colors meet 4.5 contrast against surface and bg colors", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            primary: {
              $value: "#000000",
              $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
          bg: {
            app: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues).toHaveLength(0);
    });

    it("fails when text color fails 4.5 contrast in light mode (e.g. #777777 on white)", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            muted: {
              $value: "#777777",
              $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues.length).toBeGreaterThan(0);
      expect(contrastIssues[0].severity).toBe("error");
      expect(contrastIssues[0].message).toContain("4.48");
      expect(result.ok).toBe(false);
    });

    it("fails when text color fails 4.5 contrast in dark mode", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            primary: {
              $value: "#000000",
              $extensions: { "design-agent": { modes: { dark: "#222222" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#111111" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues.length).toBeGreaterThan(0);
      expect(contrastIssues[0].message).toContain("Dark mode");
      expect(result.ok).toBe(false);
    });

    it("exempts low-contrast color.text.disabled from contrast-text checks in light and dark", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            disabled: {
              $value: "#aaaaaa",
              $extensions: { "design-agent": { modes: { dark: "#444444" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues).toHaveLength(0);
    });

    it("exempts low-contrast color.text.disabled.* tokens from contrast-text checks", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            disabled: {
              subtle: {
                $value: "#aaaaaa",
                $extensions: { "design-agent": { modes: { dark: "#444444" } } },
              },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues).toHaveLength(0);
    });

    it("fails when color.text.secondary at the same value has contrast below 4.5 against surface", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            secondary: {
              $value: "#aaaaaa",
              $extensions: { "design-agent": { modes: { dark: "#444444" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const contrastIssues = result.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(contrastIssues.length).toBeGreaterThan(0);
      expect(contrastIssues[0].severity).toBe("error");
      expect(contrastIssues[0].path).toBe("color.text.secondary");
      expect(result.ok).toBe(false);
    });

    it("checks contrast-text for oklch and hsl text and surface tokens", () => {
      const passing: TokensFile = {
        color: {
          text: {
            primary: { $value: "oklch(0.2 0 0)" },
          },
          surface: {
            base: { $value: "hsl(0, 0%, 100%)" },
          },
        },
      };
      const passIssues = validateTokens(passing).issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(passIssues).toHaveLength(0);

      const failingOklch: TokensFile = {
        color: {
          text: {
            primary: { $value: "oklch(0.65 0 0)" },
          },
          surface: {
            base: { $value: "hsl(0, 0%, 100%)" },
          },
        },
      };
      const oklchResult = validateTokens(failingOklch);
      const oklchIssues = oklchResult.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(oklchIssues).toHaveLength(1);
      expect(oklchIssues[0]?.severity).toBe("error");
      expect(oklchResult.ok).toBe(false);

      const failingHsl: TokensFile = {
        color: {
          text: {
            secondary: { $value: "hsl(0, 0%, 60%)" },
          },
          surface: {
            base: { $value: "oklch(1 0 0)" },
          },
        },
      };
      const hslResult = validateTokens(failingHsl);
      const hslIssues = hslResult.issues.filter(
        (i) => i.rule === "contrast-text"
      );
      expect(hslIssues).toHaveLength(1);
      expect(hslIssues[0]?.severity).toBe("error");
      expect(hslResult.ok).toBe(false);
    });
  });

  describe("rule: contrast-ui", () => {
    it("passes when border and focus meet 3.0 contrast against surfaces", () => {
      const tokens: TokensFile = {
        color: {
          border: {
            default: {
              $value: "#000000",
              $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const uiIssues = result.issues.filter((i) => i.rule === "contrast-ui");
      expect(uiIssues).toHaveLength(0);
    });

    it("fails when border color has contrast below 3.0 against surface", () => {
      const tokens: TokensFile = {
        color: {
          border: {
            subtle: {
              $value: "#e5edf5",
              $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const uiIssues = result.issues.filter((i) => i.rule === "contrast-ui");
      expect(uiIssues.length).toBeGreaterThan(0);
      expect(uiIssues[0].severity).toBe("error");
      expect(uiIssues[0].fix).toBeDefined();
      expect(uiIssues[0].fix).toContain("color.divider");
      expect(result.ok).toBe(false);
    });

    it("exempts low-contrast color.divider.subtle from contrast-ui checks", () => {
      const tokens: TokensFile = {
        color: {
          divider: {
            subtle: {
              $value: "#e5edf5",
              $extensions: { "design-agent": { modes: { dark: "#1a202c" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const uiIssues = result.issues.filter((i) => i.rule === "contrast-ui");
      expect(uiIssues).toHaveLength(0);
    });
  });

  describe("rule: contrast-on", () => {
    it("passes when color.on.X has at least 4.5 contrast with color.X", () => {
      const tokens: TokensFile = {
        color: {
          primary: {
            $value: "#000000",
            $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
          },
          on: {
            primary: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const onIssues = result.issues.filter((i) => i.rule === "contrast-on");
      expect(onIssues).toHaveLength(0);
    });

    it("fails when color.on.X has contrast below 4.5 with color.X", () => {
      const tokens: TokensFile = {
        color: {
          primary: {
            $value: "#ffffff",
            $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
          },
          on: {
            primary: {
              $value: "#e5e5e5",
              $extensions: { "design-agent": { modes: { dark: "#000000" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const onIssues = result.issues.filter((i) => i.rule === "contrast-on");
      expect(onIssues.length).toBeGreaterThan(0);
      expect(onIssues[0].severity).toBe("error");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: dark-mode", () => {
    it("passes when target color tokens have dark mode values", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            primary: {
              $value: "#000000",
              $extensions: { "design-agent": { modes: { dark: "#ffffff" } } },
            },
          },
        },
      };
      const result = validateTokens(tokens);
      const darkIssues = result.issues.filter((i) => i.rule === "dark-mode");
      expect(darkIssues).toHaveLength(0);
    });

    it("warns when a color token under text/surface/bg/border/focus/on lacks dark mode", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            secondary: { $value: "#444444" },
          },
        },
      };
      const result = validateTokens(tokens);
      const darkIssues = result.issues.filter((i) => i.rule === "dark-mode");
      expect(darkIssues.length).toBeGreaterThan(0);
      expect(darkIssues[0].severity).toBe("warning");
      expect(darkIssues[0].path).toBe("color.text.secondary");
    });

    it("warns when a divider token lacks dark mode value", () => {
      const tokens: TokensFile = {
        color: {
          divider: {
            subtle: { $value: "#e5edf5" },
          },
        },
      };
      const result = validateTokens(tokens);
      const darkIssues = result.issues.filter((i) => i.rule === "dark-mode");
      expect(darkIssues.length).toBeGreaterThan(0);
      expect(darkIssues[0].severity).toBe("warning");
      expect(darkIssues[0].path).toBe("color.divider.subtle");
    });

    it("warns when a disabled text token lacks dark mode value", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            disabled: { $value: "#aaaaaa" },
          },
        },
      };
      const result = validateTokens(tokens);
      const darkIssues = result.issues.filter((i) => i.rule === "dark-mode");
      expect(darkIssues.length).toBeGreaterThan(0);
      expect(darkIssues[0].severity).toBe("warning");
      expect(darkIssues[0].path).toBe("color.text.disabled");
    });
  });

  describe("rule: type-scale", () => {
    it("passes when font.size ratios are within 0.08 of their median ratio", () => {
      const tokens: TokensFile = {
        font: {
          size: {
            sm: { $value: 12 },
            base: { $value: 14.4 }, // 1.2
            lg: { $value: 17.28 }, // 1.2
            xl: { $value: 20.74 }, // 1.2
          },
        },
      };
      const result = validateTokens(tokens);
      const typeIssues = result.issues.filter((i) => i.rule === "type-scale");
      expect(typeIssues).toHaveLength(0);
    });

    it("warns when font.size ratios deviate significantly from the median ratio", () => {
      const tokens: TokensFile = {
        font: {
          size: {
            xs: { $value: 12 },
            sm: { $value: 16 }, // ratio 1.33
            md: { $value: 18 }, // ratio 1.125
            display: { $value: 36 }, // ratio 2.0 -> deviates > 0.08
          },
        },
      };
      const result = validateTokens(tokens);
      const typeIssues = result.issues.filter((i) => i.rule === "type-scale");
      expect(typeIssues.length).toBeGreaterThan(0);
      expect(typeIssues[0].severity).toBe("warning");
    });
  });

  describe("rule: body-size", () => {
    it("passes when font.size.body meets strictest minBodySize", () => {
      const tokens: TokensFile = {
        font: {
          size: {
            body: { $value: "16px" },
          },
        },
      };
      // For web, minBodySize is 16
      const result = validateTokens(tokens, ["web"]);
      const bodyIssues = result.issues.filter((i) => i.rule === "body-size");
      expect(bodyIssues).toHaveLength(0);
    });

    it("fails when font.size.body is below strictest minBodySize", () => {
      const tokens: TokensFile = {
        font: {
          size: {
            body: { $value: "14px" },
          },
        },
      };
      // For ios, minBodySize is 17
      const result = validateTokens(tokens, ["ios"]);
      const bodyIssues = result.issues.filter((i) => i.rule === "body-size");
      expect(bodyIssues).toHaveLength(1);
      expect(bodyIssues[0].severity).toBe("error");
      expect(bodyIssues[0].fix).toBe("17px");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: body-size base fallback", () => {
    it("checks font.size.base when font.size.body is absent", () => {
      const result = validateTokens({
        font: { size: { base: { $value: "14px" } } },
      } as TokensFile);
      const issues = result.issues.filter((i) => i.rule === "body-size");
      expect(issues).toHaveLength(1);
      expect(issues[0].path).toBe("font.size.base");
      expect(issues[0].message).toContain("font.size.base");
      expect(issues[0].severity).toBe("error");
    });

    it("passes when font.size.base meets the minimum", () => {
      const result = validateTokens({
        font: { size: { base: { $value: "16px" } } },
      } as TokensFile);
      expect(result.issues.filter((i) => i.rule === "body-size")).toHaveLength(
        0
      );
    });
  });

  describe("rule: font-size-min", () => {
    const run = (size: Record<string, { $value: string | number }>) =>
      validateTokens({ font: { size } } as TokensFile).issues.filter(
        (i) => i.rule === "font-size-min"
      );

    it("errors on 11px", () => {
      const issues = run({ caption: { $value: "11px" } });
      expect(issues).toHaveLength(1);
      expect(issues[0].severity).toBe("error");
      expect(issues[0].path).toBe("font.size.caption");
      expect(issues[0].fix).toBe("12px");
    });

    it("passes on 12px", () => {
      expect(run({ caption: { $value: "12px" } })).toHaveLength(0);
    });

    it("resolves rem values at a 16px root", () => {
      expect(run({ caption: { $value: "0.7rem" } })).toHaveLength(1);
      expect(run({ caption: { $value: "0.75rem" } })).toHaveLength(0);
    });
  });

  describe("rule: font-weights", () => {
    it("passes when 3 or fewer distinct font weights are declared", () => {
      const tokens: TokensFile = {
        font: {
          weight: {
            regular: { $value: 400 },
            medium: { $value: 500 },
            bold: { $value: 700 },
          },
        },
      };
      const result = validateTokens(tokens);
      const weightIssues = result.issues.filter(
        (i) => i.rule === "font-weights"
      );
      expect(weightIssues).toHaveLength(0);
    });

    it("warns when more than 3 distinct font weights are declared", () => {
      const tokens: TokensFile = {
        font: {
          weight: {
            light: { $value: 300 },
            regular: { $value: 400 },
            medium: { $value: 500 },
            bold: { $value: 700 },
          },
        },
      };
      const result = validateTokens(tokens);
      const weightIssues = result.issues.filter(
        (i) => i.rule === "font-weights"
      );
      expect(weightIssues).toHaveLength(1);
      expect(weightIssues[0].severity).toBe("warning");
    });
  });

  describe("rule: line-height", () => {
    const lhIssues = (lineHeight: Record<string, { $value: number | string }>) =>
      validateTokens({ font: { lineHeight } } as TokensFile).issues.filter(
        (i) => i.rule === "line-height"
      );

    it("passes when font.lineHeight.body is 1.5", () => {
      expect(lhIssues({ body: { $value: 1.5 } })).toHaveLength(0);
    });

    it("errors when font.lineHeight.body is 1.3", () => {
      const issues = lhIssues({ body: { $value: 1.3 } });
      expect(issues).toHaveLength(1);
      expect(issues[0].severity).toBe("error");
      expect(issues[0].fix).toBe("1.5");
      expect(issues[0].message).toContain("1.4 to 1.6");
    });

    it("errors when font.lineHeight.body is 1.7", () => {
      const issues = lhIssues({ body: { $value: 1.7 } });
      expect(issues).toHaveLength(1);
      expect(issues[0].severity).toBe("error");
    });

    it("falls back to font.lineHeight.base", () => {
      const issues = lhIssues({ base: { $value: 1.2 } });
      expect(issues).toHaveLength(1);
      expect(issues[0].path).toBe("font.lineHeight.base");
      expect(lhIssues({ base: { $value: 1.5 } })).toHaveLength(0);
    });

    it("prefers font.lineHeight.body over base", () => {
      const issues = lhIssues({
        body: { $value: 1.5 },
        base: { $value: 1.2 },
      });
      expect(issues).toHaveLength(0);
    });

    it("leaves other lineHeight tokens unchecked", () => {
      expect(lhIssues({ tight: { $value: 1.1 } })).toHaveLength(0);
    });
  });

  describe("rule: hit-target", () => {
    it("passes when hit target meets recommended and minimum target", () => {
      const tokens: TokensFile = {
        size: {
          control: {
            button: { $value: "48px" },
          },
        },
      };
      // On android, minTarget is 48, recommended is 48
      const result = validateTokens(tokens, ["android"]);
      const hitIssues = result.issues.filter((i) => i.rule === "hit-target");
      expect(hitIssues).toHaveLength(0);
    });

    it("errors when hit target is below strictest minTarget", () => {
      const tokens: TokensFile = {
        size: {
          control: {
            button: { $value: "20px" },
          },
        },
      };
      // On web, minTarget is 24
      const result = validateTokens(tokens, ["web"]);
      const hitIssues = result.issues.filter((i) => i.rule === "hit-target");
      expect(hitIssues).toHaveLength(1);
      expect(hitIssues[0].severity).toBe("error");
      expect(hitIssues[0].fix).toBe("24px");
      expect(result.ok).toBe(false);
    });

    it("warns when hit target meets minTarget but is below recommendedTarget", () => {
      const tokens: TokensFile = {
        size: {
          target: {
            link: { $value: "32px" },
          },
        },
      };
      // On web, minTarget is 24, recommended is 44
      const result = validateTokens(tokens, ["web"]);
      const hitIssues = result.issues.filter((i) => i.rule === "hit-target");
      expect(hitIssues).toHaveLength(1);
      expect(hitIssues[0].severity).toBe("warning");
      expect(hitIssues[0].fix).toBe("44px");
      expect(result.issues.filter((i) => i.severity === "error" && i.rule !== "tokens-incomplete")).toHaveLength(0);
    });
  });

  describe("rule: accent-count", () => {
    it("passes with at most 2 main accents (excluding hover, pressed, subtle, muted)", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            primary: { $value: "#0066cc" },
            secondary: { $value: "#9900cc" },
            primaryHover: { $value: "#0055bb" }, // excluded
            subtle: { $value: "#eef6ff" }, // excluded
          },
        },
      };
      const result = validateTokens(tokens);
      const accentIssues = result.issues.filter(
        (i) => i.rule === "accent-count"
      );
      expect(accentIssues).toHaveLength(0);
    });

    it("warns with more than 2 distinct accent colors", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            one: { $value: "#ff0000" },
            two: { $value: "#00ff00" },
            three: { $value: "#0000ff" },
          },
        },
      };
      const result = validateTokens(tokens);
      const accentIssues = result.issues.filter(
        (i) => i.rule === "accent-count"
      );
      expect(accentIssues).toHaveLength(1);
      expect(accentIssues[0].severity).toBe("warning");
    });

    it("counts base plus hover, pressed, subtle, disabled, focus and on-base as 1 accent", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            base: { $value: "#0066cc" },
            hover: { $value: "#0055bb" },
            pressed: { $value: "#004499" },
            subtle: { $value: "#eef6ff" },
            disabled: { $value: "#cccccc" },
            focus: { $value: "#0077dd" },
            "on-base": { $value: "#ffffff" },
          },
        },
      };
      expect(countAccentTokens(tokens)).toBe(1);
    });

    it("counts base plus secondary as 2 accents", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            base: { $value: "#0066cc" },
            secondary: { $value: "#9900cc" },
          },
        },
      };
      expect(countAccentTokens(tokens)).toBe(2);
    });

    it("counts a token named online as an accent", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            base: { $value: "#0066cc" },
            online: { $value: "#00cc66" },
          },
        },
      };
      expect(countAccentTokens(tokens)).toBe(2);
    });
  });

  describe("rule: alias", () => {
    it("passes when DTCG aliases resolve cleanly", () => {
      const tokens: TokensFile = {
        color: {
          blue: {
            500: { $value: "#0066cc" },
          },
          brand: {
            primary: { $value: "{color.blue.500}" },
          },
        },
      };
      const flattened = flattenTokens(tokens);
      const brandToken = flattened.find((t) => t.path === "color.brand.primary");
      expect(brandToken?.resolvedValue).toBe("#0066cc");

      const result = validateTokens(tokens);
      const aliasIssues = result.issues.filter((i) => i.rule === "alias");
      expect(aliasIssues).toHaveLength(0);
    });

    it("errors when an alias cannot be resolved", () => {
      const tokens: TokensFile = {
        color: {
          broken: { $value: "{color.missing}" },
        },
      };
      const result = validateTokens(tokens);
      const aliasIssues = result.issues.filter((i) => i.rule === "alias");
      expect(aliasIssues).toHaveLength(1);
      expect(aliasIssues[0].severity).toBe("error");
      expect(aliasIssues[0].message).toContain("Unresolved alias");
      expect(result.ok).toBe(false);
    });

    it("errors when an alias cycle is detected", () => {
      const tokens: TokensFile = {
        tokenA: { $value: "{tokenB}" },
        tokenB: { $value: "{tokenA}" },
      };
      const result = validateTokens(tokens);
      const aliasIssues = result.issues.filter((i) => i.rule === "alias");
      expect(aliasIssues.length).toBeGreaterThan(0);
      expect(aliasIssues[0].severity).toBe("error");
      expect(aliasIssues[0].message).toContain("Alias cycle detected");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: tokens-incomplete", () => {
    const complete: TokensFile = {
      color: {
        text: { primary: { $value: "#111111" } },
        surface: { default: { $value: "#ffffff" } },
      },
      font: {
        family: { body: { $value: "Inter" } },
        size: { body: { $value: "16px" } },
      },
      space: { "4": { $value: "16px" } },
      radius: { md: { $value: "8px" } },
    };

    it("passes a set with every required group", () => {
      const result = validateTokens(complete);
      expect(result.issues.filter((i) => i.rule === "tokens-incomplete")).toHaveLength(0);
    });

    it("accepts color.bg instead of color.surface and spacing instead of space", () => {
      const tokens: TokensFile = {
        ...complete,
        color: {
          text: { primary: { $value: "#111111" } },
          bg: { page: { $value: "#ffffff" } },
        },
        space: undefined,
        spacing: { md: { $value: "16px" } },
      } as TokensFile;
      const result = validateTokens(tokens);
      expect(result.issues.filter((i) => i.rule === "tokens-incomplete")).toHaveLength(0);
    });

    it("errors on a file holding only font sizes and names every missing group", () => {
      const tokens: TokensFile = {
        font: { size: { body: { $value: "16px" }, h1: { $value: "32px" } } },
      };
      const result = validateTokens(tokens);
      const issues = result.issues.filter((i) => i.rule === "tokens-incomplete");
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("error");
      expect(issues[0]?.message).toContain("color.text");
      expect(issues[0]?.message).toContain("color.surface or color.bg");
      expect(issues[0]?.message).toContain("font.family");
      expect(issues[0]?.message).toContain("space or spacing");
      expect(issues[0]?.message).toContain("radius");
      expect(issues[0]?.message).not.toContain("font.size");
      expect(issues[0]?.fix).toContain("tokens_set");
      expect(result.ok).toBe(false);
    });

    it("errors on an empty token set", () => {
      const result = validateTokens({});
      expect(result.issues.some((i) => i.rule === "tokens-incomplete")).toBe(true);
      expect(result.ok).toBe(false);
    });

    it("accepts spring easing objects under motion.easing.*", () => {
      const tokens: TokensFile = {
        ...complete,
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
      const result = validateTokens(tokens);
      expect(
        result.issues.filter((i) => i.path.startsWith("motion.easing"))
      ).toHaveLength(0);
      expect(
        result.issues.filter((i) => i.rule === "tokens-incomplete")
      ).toHaveLength(0);
    });
  });
});
