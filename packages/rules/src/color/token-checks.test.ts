import { describe, it, expect } from "vitest";
import { flattenTokens } from "../schema.js";
import type { FlattenedToken, TokensFile } from "../schema.js";
import { validateTokens } from "../tokens.js";
import { colorTokenIssues } from "./token-checks.js";

function runColorChecks(tokens: TokensFile) {
  const flattened = flattenTokens(tokens);
  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }
  return colorTokenIssues(flattened, tokenMap);
}

describe("colorTokenIssues", () => {
  describe("rule: color-ramp-lightness", () => {
    it("passes strictly decreasing and strictly increasing ramps with >= 0.025 L steps", () => {
      const tokens: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.95 0.04 250)" },
            200: { $value: "oklch(0.85 0.08 250)" },
            300: { $value: "oklch(0.70 0.12 250)" },
            400: { $value: "oklch(0.55 0.14 250)" },
            500: { $value: "oklch(0.40 0.12 250)" },
          },
          darkScale: {
            100: { $value: "oklch(0.25 0.05 250)" },
            200: { $value: "oklch(0.45 0.08 250)" },
            300: { $value: "oklch(0.65 0.10 250)" },
            400: { $value: "oklch(0.85 0.05 250)" },
          },
        },
      };
      const issues = runColorChecks(tokens).filter(
        (i) => i.rule === "color-ramp-lightness"
      );
      expect(issues).toHaveLength(0);
    });

    it("errors when ramp lightness is non-monotonic or flat", () => {
      const tokens: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.95 0.04 250)" },
            200: { $value: "oklch(0.85 0.08 250)" },
            300: { $value: "oklch(0.88 0.10 250)" },
            400: { $value: "oklch(0.55 0.12 250)" },
          },
          gray: {
            100: { $value: "oklch(0.90 0 0)" },
            200: { $value: "oklch(0.90 0 0)" },
            300: { $value: "oklch(0.60 0 0)" },
          },
        },
      };
      const issues = runColorChecks(tokens).filter(
        (i) => i.rule === "color-ramp-lightness"
      );
      expect(issues).toHaveLength(2);
      expect(issues[0]?.severity).toBe("error");
      expect(issues[0]?.path).toBe("color.blue.300");
      expect(issues[0]?.fix).toBeDefined();
      expect(issues[1]?.severity).toBe("error");
      expect(issues[1]?.path).toBe("color.gray.200");
    });

    it("warns when adjacent ramp steps differ by less than 0.025 L", () => {
      const tokens: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.95 0.04 250)" },
            200: { $value: "oklch(0.935 0.05 250)" },
            300: { $value: "oklch(0.70 0.10 250)" },
          },
        },
      };
      const issues = runColorChecks(tokens).filter(
        (i) => i.rule === "color-ramp-lightness"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("warning");
      expect(issues[0]?.path).toBe("color.blue.200");
      expect(issues[0]?.fix).toBeDefined();
    });
  });

  describe("rule: color-ramp-hue", () => {
    it("passes within 5 deg of base and skips low-chroma neutral ramps", () => {
      const tokens: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.90 0.05 243)" },
            200: { $value: "oklch(0.70 0.12 240)" },
            300: { $value: "oklch(0.50 0.10 237)" },
          },
          neutral: {
            100: { $value: "oklch(0.95 0.01 20)" },
            200: { $value: "oklch(0.60 0.01 200)" },
            300: { $value: "oklch(0.25 0.01 300)" },
          },
        },
      };
      const issues = runColorChecks(tokens).filter(
        (i) => i.rule === "color-ramp-hue"
      );
      expect(issues).toHaveLength(0);
    });

    it("warns when hue drifts > 5 deg without hueShift, and allows up to 15 deg with hueShift", () => {
      const drifted: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.90 0.05 250)" },
            200: { $value: "oklch(0.70 0.12 240)" },
            300: { $value: "oklch(0.50 0.10 240)" },
          },
        },
      };
      const driftIssues = runColorChecks(drifted).filter(
        (i) => i.rule === "color-ramp-hue"
      );
      expect(driftIssues).toHaveLength(1);
      expect(driftIssues[0]?.severity).toBe("warning");
      expect(driftIssues[0]?.path).toBe("color.blue.100");
      expect(driftIssues[0]?.fix).toBeDefined();

      const withBaseHueShift: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.90 0.05 252)" },
            200: {
              $value: "oklch(0.70 0.12 240)",
              $extensions: { "design-agent": { hueShift: true } },
            },
            300: { $value: "oklch(0.50 0.10 222)" },
          },
        },
      };
      const shiftIssues = runColorChecks(withBaseHueShift).filter(
        (i) => i.rule === "color-ramp-hue"
      );
      expect(shiftIssues).toHaveLength(1);
      expect(shiftIssues[0]?.path).toBe("color.blue.300");

      const flattened = flattenTokens(drifted);
      const mapWithGroup = new Map<string, FlattenedToken>();
      for (const f of flattened) {
        mapWithGroup.set(f.path, f);
      }
      mapWithGroup.set("color.blue", {
        path: "color.blue",
        token: {
          $value: "",
          $extensions: { "design-agent": { hueShift: true } },
        },
        resolvedValue: "",
        resolved: "",
      });
      const groupShiftIssues = colorTokenIssues(flattened, mapWithGroup).filter(
        (i) => i.rule === "color-ramp-hue"
      );
      expect(groupShiftIssues).toHaveLength(0);
    });
  });

  describe("rule: color-ramp-alignment", () => {
    it("passes aligned ramps and warns when equivalent step lightness spread > 0.04", () => {
      const aligned: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.90 0.05 250)" },
            200: { $value: "oklch(0.70 0.12 250)" },
            300: { $value: "oklch(0.45 0.12 250)" },
          },
          red: {
            100: { $value: "oklch(0.92 0.05 25)" },
            200: { $value: "oklch(0.68 0.12 25)" },
            300: { $value: "oklch(0.43 0.12 25)" },
          },
        },
      };
      expect(
        runColorChecks(aligned).filter((i) => i.rule === "color-ramp-alignment")
      ).toHaveLength(0);

      const misaligned: TokensFile = {
        color: {
          blue: {
            100: { $value: "oklch(0.90 0.05 250)" },
            200: { $value: "oklch(0.70 0.12 250)" },
            300: { $value: "oklch(0.45 0.12 250)" },
          },
          yellow: {
            100: { $value: "oklch(0.91 0.05 90)" },
            200: { $value: "oklch(0.82 0.12 90)" },
            300: { $value: "oklch(0.46 0.12 90)" },
          },
        },
      };
      const issues = runColorChecks(misaligned).filter(
        (i) => i.rule === "color-ramp-alignment"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("warning");
      expect(issues[0]?.message).toContain("0.120");
      expect(issues[0]?.fix).toBeDefined();
    });
  });

  describe("rule: color-gamut", () => {
    it("passes in-gamut colors, warns for non-critical or small hue shift, errors for critical > 4 deg hue shift", () => {
      const passing: TokensFile = {
        color: {
          accent: {
            primary: { $value: "oklch(0.60 0.12 250)" },
          },
        },
      };
      expect(
        runColorChecks(passing).filter((i) => i.rule === "color-gamut")
      ).toHaveLength(0);

      const nonCriticalOutOfGamut: TokensFile = {
        color: {
          palette: {
            vivid: { $value: "oklch(0.65 0.35 260)" },
          },
        },
      };
      const warnIssues = runColorChecks(nonCriticalOutOfGamut).filter(
        (i) => i.rule === "color-gamut"
      );
      expect(warnIssues).toHaveLength(1);
      expect(warnIssues[0]?.severity).toBe("warning");
      expect(warnIssues[0]?.message).toMatch(/oklch\(0\.\d+ 0\.\d+ \d+(\.\d+)?\)/);
      expect(warnIssues[0]?.fix).toBeDefined();

      const smallHueShiftOnAccent: TokensFile = {
        color: {
          accent: {
            red: { $value: "oklch(0.628 0.265 29.23)" },
          },
        },
      };
      const smallShiftIssues = runColorChecks(smallHueShiftOnAccent).filter(
        (i) => i.rule === "color-gamut"
      );
      expect(smallShiftIssues).toHaveLength(1);
      expect(smallShiftIssues[0]?.severity).toBe("warning");

      const criticalBigHueShift: TokensFile = {
        color: {
          accent: {
            primary: {
              $value: "#1d4ed8",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.6 0.3 200)" } },
              },
            },
          },
        },
      };
      const errorIssues = runColorChecks(criticalBigHueShift).filter(
        (i) => i.rule === "color-gamut"
      );
      expect(errorIssues).toHaveLength(1);
      expect(errorIssues[0]?.severity).toBe("error");
      expect(errorIssues[0]?.path).toBe("color.accent.primary");
      expect(errorIssues[0]?.message).toContain("Dark mode");
      expect(errorIssues[0]?.fix).toContain("mapped");
    });
  });

  describe("rule: apca-text", () => {
    it("enforces body (75 / 85 dark near-white) and ui-text (60) tiers and exempts disabled", () => {
      const passing: TokensFile = {
        color: {
          text: {
            primary: {
              $value: "#111111",
              $extensions: { "design-agent": { modes: { dark: "#eeeeee" } } },
            },
            secondary: {
              $value: "#888888", // ~63.1 Lc on white >= 60 (ui-text)
              $extensions: { "design-agent": { modes: { dark: "#bbbbbb" } } },
            },
            disabled: {
              $value: "#dddddd",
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
      expect(
        runColorChecks(passing).filter((i) => i.rule === "apca-text")
      ).toHaveLength(0);

      const failing: TokensFile = {
        color: {
          text: {
            primary: {
              $value: "#888888", // ~63.1 Lc on white < 75 (body)
              $extensions: { "design-agent": { modes: { dark: "#eeeeee" } } }, // ~ -79.6 Lc on #555555 < 85 (boosted body)
            },
            muted: {
              $value: "#aaaaaa", // ui-text < 60
              $extensions: { "design-agent": { modes: { dark: "#666666" } } },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: { "design-agent": { modes: { dark: "#555555" } } },
            },
          },
        },
      };
      const result = validateTokens(failing);
      const apcaIssues = result.issues.filter((i) => i.rule === "apca-text");
      expect(apcaIssues.length).toBeGreaterThanOrEqual(3);
      expect(apcaIssues.every((i) => i.severity === "error")).toBe(true);
      const primaryLight = apcaIssues.find(
        (i) => i.path === "color.text.primary" && i.message.includes("light")
      );
      expect(primaryLight).toBeDefined();
      expect(primaryLight?.message).toMatch(/\d+\.\d/);
      expect(primaryLight?.message).toContain("75");

      const primaryDark = apcaIssues.find(
        (i) => i.path === "color.text.primary" && i.message.includes("dark")
      );
      expect(primaryDark).toBeDefined();
      expect(primaryDark?.message).toContain("85");
      expect(result.ok).toBe(false);
    });
  });

  describe("rule: apca-ui", () => {
    it("errors below 30 on border/focus and warns below 15 on divider/subtle border", () => {
      const passing: TokensFile = {
        color: {
          border: {
            default: { $value: "#777777" },
            subtle: { $value: "#cccccc" }, // ~27.4 Lc >= 15
            divider: { $value: "#cccccc" }, // excluded from 30 error
          },
          focus: {
            ring: { $value: "#1d4ed8" },
          },
          divider: {
            default: { $value: "#cccccc" },
          },
          surface: {
            base: { $value: "#ffffff" },
          },
        },
      };
      expect(
        runColorChecks(passing).filter((i) => i.rule === "apca-ui")
      ).toHaveLength(0);

      const failing: TokensFile = {
        color: {
          border: {
            default: { $value: "#cccccc" }, // ~27.4 Lc < 30 -> error
            subtle: { $value: "#f5f5f5" }, // < 15 -> warning
          },
          focus: {
            ring: { $value: "#d5d5d5" }, // < 30 -> error
          },
          divider: {
            hairline: { $value: "#f5f5f5" }, // < 15 -> warning
          },
          surface: {
            base: { $value: "#ffffff" },
          },
        },
      };
      const issues = runColorChecks(failing).filter(
        (i) => i.rule === "apca-ui"
      );
      const errors = issues.filter((i) => i.severity === "error");
      const warnings = issues.filter((i) => i.severity === "warning");
      expect(errors.map((e) => e.path).sort()).toEqual([
        "color.border.default",
        "color.focus.ring",
      ]);
      expect(warnings.map((w) => w.path).sort()).toEqual([
        "color.border.subtle",
        "color.divider.hairline",
      ]);
    });
  });

  describe("rule: dark-elevation", () => {
    it("passes increasing dark surfaces <= 0.08 L per step and skips light-only dark values", () => {
      const passing: TokensFile = {
        color: {
          bg: {
            canvas: {
              $value: "#f8fafc",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.14 0.01 250)" } },
              },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.17 0.01 250)" } },
              },
            },
            raised: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.21 0.01 250)" } },
              },
            },
            overlay: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.25 0.01 250)" } },
              },
            },
          },
        },
      };
      expect(
        runColorChecks(passing).filter((i) => i.rule === "dark-elevation")
      ).toHaveLength(0);
    });

    it("errors when dark surface L is <= previous and warns when step > 0.08 L", () => {
      const badElevation: TokensFile = {
        color: {
          bg: {
            canvas: {
              $value: "#f8fafc",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.16 0.01 250)" } },
              },
            },
          },
          surface: {
            base: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.15 0.01 250)" } },
              },
            },
            raised: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.28 0.01 250)" } },
              },
            },
          },
        },
      };
      const issues = runColorChecks(badElevation).filter(
        (i) => i.rule === "dark-elevation"
      );
      expect(issues).toHaveLength(2);
      expect(issues[0]?.severity).toBe("error");
      expect(issues[0]?.path).toBe("color.surface.base");
      expect(issues[0]?.fix).toBeDefined();
      expect(issues[1]?.severity).toBe("warning");
      expect(issues[1]?.path).toBe("color.surface.raised");
      expect(issues[1]?.fix).toBeDefined();
    });
  });

  describe("rule: dark-chroma", () => {
    it("passes attenuated dark chroma and excludes color.on-accent", () => {
      const passing: TokensFile = {
        color: {
          bg: {
            canvas: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.14 0.01 250)" } },
              },
            },
          },
          accent: {
            primary: {
              $value: "oklch(0.55 0.16 250)",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.75 0.12 250)" } },
              },
            },
          },
          "on-accent": {
            $value: "oklch(0.98 0.02 250)",
            $extensions: {
              "design-agent": { modes: { dark: "oklch(0.15 0.22 250)" } },
            },
          },
        },
      };
      expect(
        runColorChecks(passing).filter((i) => i.rule === "dark-chroma")
      ).toHaveLength(0);
    });

    it("warns when dark chroma exceeds 0.85x light chroma or 0.20", () => {
      const failing: TokensFile = {
        color: {
          bg: {
            canvas: {
              $value: "#ffffff",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.14 0.01 250)" } },
              },
            },
          },
          accent: {
            default: {
              $value: "oklch(0.55 0.16 250)",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.75 0.15 250)" } },
              },
            },
          },
          brand: {
            vivid: {
              $value: "oklch(0.55 0.26 150)",
              $extensions: {
                "design-agent": { modes: { dark: "oklch(0.75 0.21 150)" } },
              },
            },
          },
        },
      };
      const issues = runColorChecks(failing).filter(
        (i) => i.rule === "dark-chroma"
      );
      expect(issues).toHaveLength(2);
      expect(issues.every((i) => i.severity === "warning")).toBe(true);
      expect(issues.map((i) => i.path).sort()).toEqual([
        "color.accent.default",
        "color.brand.vivid",
      ]);
      expect(issues[0]?.fix).toBeDefined();
    });
  });
});

describe("rule: dark-accent-lightness", () => {
  const darkCanvas = {
    surface: {
      base: {
        $value: "oklch(0.99 0 0)",
        $extensions: { "design-agent": { modes: { dark: "oklch(0.16 0.01 250)" } } },
      },
    },
  };

  it("warns when the light accent is reused on a dark canvas", () => {
    const issues = runColorChecks({
      color: { ...darkCanvas, accent: { $value: "oklch(0.35 0.12 260)" } },
    }).filter((i) => i.rule === "dark-accent-lightness");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.fix).toMatch(/oklch\(0\.\d+ 0\.12 260\)/);
  });

  it("holds link and text accents to |Lc| 60", () => {
    const tokens: TokensFile = {
      color: {
        ...darkCanvas,
        accent: {
          base: {
            $value: "oklch(0.5 0.15 260)",
            $extensions: { "design-agent": { modes: { dark: "oklch(0.6 0.15 260)" } } },
          },
          text: {
            $value: "oklch(0.45 0.15 260)",
            $extensions: { "design-agent": { modes: { dark: "oklch(0.6 0.15 260)" } } },
          },
        },
      },
    };
    const issues = runColorChecks(tokens).filter((i) => i.rule === "dark-accent-lightness");
    expect(issues.map((i) => i.path)).toEqual(["color.accent.text"]);
  });

  it("skips on-accent and subtle fills", () => {
    const issues = runColorChecks({
      color: {
        ...darkCanvas,
        accent: {
          base: { $value: "oklch(0.75 0.14 260)" },
          subtle: { $value: "oklch(0.25 0.05 260)" },
        },
        "on-accent": { $value: "oklch(0.15 0 0)" },
      },
    }).filter((i) => i.rule === "dark-accent-lightness");
    expect(issues).toEqual([]);
  });
});
