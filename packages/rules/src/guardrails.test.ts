import { describe, it, expect } from "vitest";
import {
  GuardrailsFileSchema,
  BUILTIN_FORBID_PATTERNS,
  validateGuardrails,
  extractPrimaryFamily,
} from "./guardrails.js";
import type { GuardrailsFile } from "./guardrails.js";
import type { TokensFile, ComponentsFile } from "./schema.js";

describe("guardrails schema", () => {
  it("accepts valid guardrails file with version 1", () => {
    const file: GuardrailsFile = {
      version: 1,
      fonts: {
        maxFamilies: 2,
        allowedFamilies: ["Inter", "Roboto"],
        severity: "error",
      },
      radius: {
        maxPx: 16,
        allowedPx: [0, 4, 8, 16],
        severity: "warning",
      },
      color: {
        maxAccents: 2,
        neutralChroma: [0.004, 0.015],
        neutralHueDeg: 215,
        forbidPureBlackWhite: true,
        maxVividAreaPct: 10,
        maxColorfulness: 50,
        severity: "error",
      },
      layout: {
        profile: "marketing",
        minWhitespaceRatio: 0.3,
        firstViewportMinWhitespaceRatio: 0.25,
        maxWhitespaceRatio: 0.95,
        maxDistinctFontSizes: 5,
        maxAlignmentEdges: 8,
        maxDistinctColors: 6,
        severity: "warning",
      },
      forbid: [
        {
          id: "gradient",
          description: "No gradients in minimal theme",
          severity: "error",
        },
      ],
      notes: ["Keep design consistent and clean"],
    };
    const parsed = GuardrailsFileSchema.safeParse(file);
    expect(parsed.success).toBe(true);
  });

  it("rejects schema with version 2", () => {
    const result = GuardrailsFileSchema.safeParse({ version: 2 });
    expect(result.success).toBe(false);
  });

  it("rejects invalid layout values outside bounds", () => {
    const overOne = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { minWhitespaceRatio: 1.5 },
    });
    expect(overOne.success).toBe(false);

    const negative = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { minWhitespaceRatio: -0.2 },
    });
    expect(negative.success).toBe(false);

    const floatFontSizes = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { maxDistinctFontSizes: 3.5 },
    });
    expect(floatFontSizes.success).toBe(false);

    const invalidProfile = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { profile: "unknown" },
    });
    expect(invalidProfile.success).toBe(false);

    const overOneFirstViewport = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { firstViewportMinWhitespaceRatio: 1.2 },
    });
    expect(overOneFirstViewport.success).toBe(false);

    const negativeMaxWhitespace = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: { maxWhitespaceRatio: -0.1 },
    });
    expect(negativeMaxWhitespace.success).toBe(false);

    // New layout threshold bounds: ratios between 0 and 5, imbalance non-negative integer
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { maxSectionHeightRatio: 5.1 },
      }).success
    ).toBe(false);
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { maxSectionHeightRatio: -0.1 },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { minSectionHeightRatio: 5.5 },
      }).success
    ).toBe(false);
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { minSectionHeightRatio: -0.2 },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { heroFoldRatio: 5.01 },
      }).success
    ).toBe(false);
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { heroFoldRatio: -1 },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { maxEdgeImbalancePx: -1 },
      }).success
    ).toBe(false);
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: { maxEdgeImbalancePx: 16.5 },
      }).success
    ).toBe(false);
  });

  it("accepts layout with section metrics thresholds", () => {
    const file: GuardrailsFile = {
      version: 1,
      layout: {
        profile: "marketing",
        maxSectionHeightRatio: 1.2,
        minSectionHeightRatio: 0.5,
        heroFoldRatio: 0.85,
        maxEdgeImbalancePx: 20,
        profiles: {
          marketing: {
            maxSectionHeightRatio: 1.15,
            minSectionHeightRatio: 0.6,
            heroFoldRatio: 0.9,
            maxEdgeImbalancePx: 16,
          },
        },
      },
    };
    const parsed = GuardrailsFileSchema.safeParse(file);
    expect(parsed.success).toBe(true);
  });

  it("accepts layout with per-profile overrides", () => {
    const file: GuardrailsFile = {
      version: 1,
      layout: {
        profile: "dashboard",
        minWhitespaceRatio: 0.35,
        profiles: {
          marketing: {
            minWhitespaceRatio: 0.45,
            firstViewportMinWhitespaceRatio: 0.3,
            maxWhitespaceRatio: 0.9,
            maxDistinctFontSizes: 5,
            maxAlignmentEdges: 8,
            maxDistinctColors: 4,
            severity: "warning",
          },
          dashboard: {
            maxDistinctFontSizes: 10,
          },
          mobile: {
            maxAlignmentEdges: 6,
            severity: "error",
          },
        },
      },
    };
    const parsed = GuardrailsFileSchema.safeParse(file);
    expect(parsed.success).toBe(true);
  });

  it("rejects invalid layout profile override values outside bounds", () => {
    const overOne = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: {
        profiles: {
          marketing: { minWhitespaceRatio: 1.5 },
        },
      },
    });
    expect(overOne.success).toBe(false);

    const negative = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: {
        profiles: {
          mobile: { minWhitespaceRatio: -0.2 },
        },
      },
    });
    expect(negative.success).toBe(false);

    const floatFontSizes = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: {
        profiles: {
          dashboard: { maxDistinctFontSizes: 3.5 },
        },
      },
    });
    expect(floatFontSizes.success).toBe(false);

    const invalidSeverity = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: {
        profiles: {
          marketing: { severity: "fatal" },
        },
      },
    });
    expect(invalidSeverity.success).toBe(false);

    const overOneFirstViewport = GuardrailsFileSchema.safeParse({
      version: 1,
      layout: {
        profiles: {
          marketing: { firstViewportMinWhitespaceRatio: 1.1 },
        },
      },
    });
    expect(overOneFirstViewport.success).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: {
          profiles: {
            marketing: { maxSectionHeightRatio: 5.5 },
          },
        },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: {
          profiles: {
            marketing: { minSectionHeightRatio: -0.1 },
          },
        },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: {
          profiles: {
            marketing: { heroFoldRatio: 6 },
          },
        },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: {
          profiles: {
            marketing: { maxEdgeImbalancePx: -1 },
          },
        },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        layout: {
          profiles: {
            marketing: { maxEdgeImbalancePx: 8.5 },
          },
        },
      }).success
    ).toBe(false);
  });

  it("rejects invalid color guardrail values outside bounds", () => {
    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        color: { neutralChroma: [0.004, 0.06] },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        color: { neutralChroma: [-0.001, 0.01] },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        color: { neutralHueDeg: 361 },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        color: { maxVividAreaPct: 101 },
      }).success
    ).toBe(false);

    expect(
      GuardrailsFileSchema.safeParse({
        version: 1,
        color: { maxColorfulness: 151 },
      }).success
    ).toBe(false);
  });
});

describe("extractPrimaryFamily", () => {
  it("extracts and strips quotes from font stacks", () => {
    expect(extractPrimaryFamily('"Inter", sans-serif')).toBe("Inter");
    expect(extractPrimaryFamily("'Roboto Slab', serif")).toBe("Roboto Slab");
    expect(extractPrimaryFamily("Fira Code, monospace")).toBe("Fira Code");
    expect(extractPrimaryFamily("'Playfair Display'")).toBe("Playfair Display");
  });
});

describe("validateGuardrails", () => {
  const emptyComponents: ComponentsFile = { components: [] };

  describe("guardrail-fonts", () => {
    it("passes when distinct primary families <= maxFamilies and all in allowedFamilies", () => {
      const tokens: TokensFile = {
        font: {
          family: {
            sans: { $value: '"Inter", sans-serif' },
            body: { $value: "Inter, system-ui" },
            mono: { $value: "'Fira Code', monospace" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        fonts: {
          maxFamilies: 2,
          allowedFamilies: ["Inter", "Fira Code"],
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const fontIssues = result.issues.filter((i) => i.rule === "guardrail-fonts");
      expect(fontIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails when distinct primary families exceed maxFamilies", () => {
      const tokens: TokensFile = {
        font: {
          family: {
            sans: { $value: '"Inter", sans-serif' },
            serif: { $value: "'Merriweather', serif" },
            mono: { $value: "Fira Code, monospace" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        fonts: {
          maxFamilies: 2,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const fontIssues = result.issues.filter((i) => i.rule === "guardrail-fonts");
      expect(fontIssues).toHaveLength(1);
      expect(fontIssues[0]!.severity).toBe("error");
      expect(fontIssues[0]!.path).toBe("font.family");
      expect(fontIssues[0]!.message).toContain("3 distinct font families");
      expect(fontIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("treats font families case-insensitively and strips quotes for maxFamilies", () => {
      const tokens: TokensFile = {
        font: {
          family: {
            one: { $value: '"inter", sans-serif' },
            two: { $value: "'INTER', system-ui" },
            three: { $value: "Inter, Arial" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        fonts: {
          maxFamilies: 1,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const fontIssues = result.issues.filter((i) => i.rule === "guardrail-fonts");
      expect(fontIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails when a primary family is not in allowedFamilies", () => {
      const tokens: TokensFile = {
        font: {
          family: {
            sans: { $value: '"Inter", sans-serif' },
            serif: { $value: '"Comic Sans MS", cursive' },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        fonts: {
          allowedFamilies: ["Inter"],
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const fontIssues = result.issues.filter((i) => i.rule === "guardrail-fonts");
      expect(fontIssues).toHaveLength(1);
      expect(fontIssues[0]!.severity).toBe("error");
      expect(fontIssues[0]!.path).toBe("font.family.serif");
      expect(fontIssues[0]!.message).toContain("Comic Sans MS");
      expect(fontIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("allows overriding fonts severity to warning", () => {
      const tokens: TokensFile = {
        font: {
          family: {
            sans: { $value: "Helvetica, Arial" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        fonts: {
          allowedFamilies: ["Inter"],
          severity: "warning",
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const fontIssues = result.issues.filter((i) => i.rule === "guardrail-fonts");
      expect(fontIssues).toHaveLength(1);
      expect(fontIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });

  describe("guardrail-radius", () => {
    it("passes when radius tokens are within maxPx and in allowedPx", () => {
      const tokens: TokensFile = {
        radius: {
          sm: { $value: "4px" },
          md: { $value: 8 },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        radius: {
          maxPx: 12,
          allowedPx: [4, 8],
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "guardrail-radius"
      );
      expect(radiusIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails when a radius token exceeds maxPx", () => {
      const tokens: TokensFile = {
        radius: {
          lg: { $value: "16px" },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        radius: {
          maxPx: 12,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "guardrail-radius"
      );
      expect(radiusIssues).toHaveLength(1);
      expect(radiusIssues[0]!.severity).toBe("error");
      expect(radiusIssues[0]!.path).toBe("radius.lg");
      expect(radiusIssues[0]!.message).toContain("16px");
      expect(radiusIssues[0]!.message).toContain("maxPx of 12px");
      expect(radiusIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("fails when a radius token is not in allowedPx", () => {
      const tokens: TokensFile = {
        radius: {
          odd: { $value: "6px" },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        radius: {
          allowedPx: [0, 4, 8, 12],
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "guardrail-radius"
      );
      expect(radiusIssues).toHaveLength(1);
      expect(radiusIssues[0]!.severity).toBe("error");
      expect(radiusIssues[0]!.path).toBe("radius.odd");
      expect(radiusIssues[0]!.message).toContain("not in allowedPx");
      expect(radiusIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("ignores full, 9999, and values >= 9999", () => {
      const tokens: TokensFile = {
        radius: {
          pill: { $value: "full" },
          circle: { $value: 9999 },
          infinite: { $value: "10000px" },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        radius: {
          maxPx: 16,
          allowedPx: [4, 8],
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "guardrail-radius"
      );
      expect(radiusIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("allows overriding radius severity to warning", () => {
      const tokens: TokensFile = {
        radius: {
          bad: { $value: "20px" },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        radius: {
          maxPx: 12,
          severity: "warning",
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const radiusIssues = result.issues.filter(
        (i) => i.rule === "guardrail-radius"
      );
      expect(radiusIssues).toHaveLength(1);
      expect(radiusIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });

  describe("guardrail-accents", () => {
    it("passes when accent count <= maxAccents", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            primary: { $value: "#0066cc" },
            primaryHover: { $value: "#0055bb" }, // excluded
            subtle: { $value: "#eef6ff" }, // excluded
            muted: { $value: "#88aacc" }, // excluded
            pressed: { $value: "#004499" }, // excluded
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          maxAccents: 1,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const accentIssues = result.issues.filter(
        (i) => i.rule === "guardrail-accents"
      );
      expect(accentIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails when accent count exceeds maxAccents", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            one: { $value: "#ff0000" },
            two: { $value: "#00ff00" },
            three: { $value: "#0000ff" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          maxAccents: 2,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const accentIssues = result.issues.filter(
        (i) => i.rule === "guardrail-accents"
      );
      expect(accentIssues).toHaveLength(1);
      expect(accentIssues[0]!.severity).toBe("error");
      expect(accentIssues[0]!.path).toBe("color.accent");
      expect(accentIssues[0]!.message).toContain("3 accent colors");
      expect(accentIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("allows overriding color severity to warning", () => {
      const tokens: TokensFile = {
        color: {
          accent: {
            one: { $value: "#ff0000" },
            two: { $value: "#00ff00" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          maxAccents: 1,
          severity: "warning",
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const accentIssues = result.issues.filter(
        (i) => i.rule === "guardrail-accents"
      );
      expect(accentIssues).toHaveLength(1);
      expect(accentIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });

  describe("guardrail-neutral-tint", () => {
    it("passes when neutral tokens in light and dark values stay within chroma and hue bounds", () => {
      const tokens: TokensFile = {
        color: {
          surface: {
            primary: {
              $value: "oklch(0.98 0.008 215)",
              $extensions: {
                "design-agent": {
                  modes: { dark: "oklch(0.16 0.009 220)" },
                },
              },
            },
          },
          bg: {
            canvas: { $value: "oklch(0.96 0.006 210)" },
          },
          text: {
            primary: { $value: "oklch(0.2 0.01 205)" },
            brand: { $value: "oklch(0.55 0.18 30)" }, // C > 0.05 skipped as non-neutral
          },
          border: {
            subtle: { $value: "oklch(0.85 0.005 225)" },
          },
          divider: {
            hairline: { $value: "oklch(0.9 0.005 215)" },
          },
          slate: {
            "100": { $value: "oklch(0.93 0.007 212)" },
          },
          accent: {
            primary: { $value: "oklch(0.55 0.03 30)" }, // non-neutral path ignored
          },
        },
        gray: {
          "500": { $value: "oklch(0.55 0.008 218)" },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          neutralChroma: [0.004, 0.012],
          neutralHueDeg: 215,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const tintIssues = result.issues.filter(
        (i) => i.rule === "guardrail-neutral-tint"
      );
      expect(tintIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails when neutral tokens are untinted, exceed chroma max, or drift in hue", () => {
      const tokens: TokensFile = {
        color: {
          surface: {
            untinted: { $value: "#fafafa" },
            darkBad: {
              $value: "oklch(0.97 0.008 215)",
              $extensions: {
                "design-agent": {
                  modes: { dark: "#111111" },
                },
              },
            },
          },
          sand: {
            "200": { $value: "oklch(0.9 0.025 215)" }, // C > 0.012 and <= 0.05
          },
          text: {
            wrongHue: { $value: "oklch(0.2 0.008 40)" }, // hue diff > 15 deg
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          neutralChroma: [0.004, 0.012],
          neutralHueDeg: 215,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const tintIssues = result.issues.filter(
        (i) => i.rule === "guardrail-neutral-tint"
      );
      expect(tintIssues).toHaveLength(4);
      expect(
        tintIssues.find((i) => i.path === "color.surface.untinted")?.message
      ).toContain("untinted");
      expect(
        tintIssues.find((i) => i.path === "color.surface.darkBad")?.message
      ).toContain("Dark mode");
      expect(
        tintIssues.find((i) => i.path === "color.sand.200")
      ).toBeDefined();
      expect(
        tintIssues.find((i) => i.path === "color.text.wrongHue")?.message
      ).toContain("differs by");
      expect(result.ok).toBe(false);
    });

    it("skips hue check when C is below 0.004 and handles hue wrap-around", () => {
      const tokens: TokensFile = {
        color: {
          surface: {
            lowChroma: { $value: "oklch(0.97 0.003 180)" }, // C < 0.004 -> hue ignored
            wrapOk: { $value: "oklch(0.95 0.008 355)" }, // 10 deg from 5 deg
            wrapFail: { $value: "oklch(0.95 0.008 345)" }, // 20 deg from 5 deg
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          neutralChroma: [0.002, 0.012],
          neutralHueDeg: 5,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const tintIssues = result.issues.filter(
        (i) => i.rule === "guardrail-neutral-tint"
      );
      expect(tintIssues).toHaveLength(1);
      expect(tintIssues[0]!.path).toBe("color.surface.wrapFail");
    });

    it("respects color.severity override for guardrail-neutral-tint", () => {
      const tokens: TokensFile = {
        color: {
          bg: {
            canvas: { $value: "#f5f5f5" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          neutralChroma: [0.004, 0.012],
          severity: "warning",
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const tintIssues = result.issues.filter(
        (i) => i.rule === "guardrail-neutral-tint"
      );
      expect(tintIssues).toHaveLength(1);
      expect(tintIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });

  describe("guardrail-pure-black-white", () => {
    it("passes when surface, bg, and text tokens avoid pure black and white", () => {
      const tokens: TokensFile = {
        color: {
          surface: {
            primary: {
              $value: "#fcfbf9",
              $extensions: { "design-agent": { modes: { dark: "#121316" } } },
            },
          },
          bg: {
            canvas: { $value: "oklch(0.98 0.005 80)" },
          },
          text: {
            primary: { $value: "#141518" },
          },
          border: {
            strong: { $value: "#000000" }, // border is not surface, bg, or text
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          forbidPureBlackWhite: true,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const pbwIssues = result.issues.filter(
        (i) => i.rule === "guardrail-pure-black-white"
      );
      expect(pbwIssues).toHaveLength(0);
      expect(result.ok).toBe(true);
    });

    it("fails for oklch pure black and white", () => {
      const tokens: TokensFile = {
        color: {
          surface: { base: { $value: "oklch(1 0 0)" } },
          text: {
            primary: {
              $value: "oklch(0.2 0.01 250)",
              $extensions: { "design-agent": { modes: { dark: "oklch(0 0 0)" } } },
            },
          },
        },
      };
      const result = validateGuardrails(
        { version: 1, color: { forbidPureBlackWhite: true } },
        tokens,
        emptyComponents
      );
      expect(
        result.issues
          .filter((i) => i.rule === "guardrail-pure-black-white")
          .map((i) => i.path)
      ).toEqual(["color.surface.base", "color.text.primary"]);
    });

    it("fails for #000, #000000, #fff, #ffffff, black, and white case-insensitively across light and dark modes", () => {
      const tokens: TokensFile = {
        color: {
          neutral: {
            zero: { $value: "#FFFFFF" },
          },
          surface: {
            shortWhite: { $value: "#fff" },
            namedWhite: { $value: "WHITE" },
            aliasedWhite: { $value: "{color.neutral.zero}" },
            darkBlack: {
              $value: "#faf9f6",
              $extensions: { "design-agent": { modes: { dark: "#000" } } },
            },
          },
          bg: {
            longBlack: { $value: "#000000" },
          },
          text: {
            namedBlack: { $value: "Black" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          forbidPureBlackWhite: true,
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const pbwIssues = result.issues.filter(
        (i) => i.rule === "guardrail-pure-black-white"
      );
      expect(pbwIssues).toHaveLength(6);
      expect(pbwIssues.every((i) => i.severity === "error")).toBe(true);
      expect(result.ok).toBe(false);
    });

    it("respects color.severity override for guardrail-pure-black-white", () => {
      const tokens: TokensFile = {
        color: {
          text: {
            primary: { $value: "#000" },
          },
        },
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        color: {
          forbidPureBlackWhite: true,
          severity: "warning",
        },
      };
      const result = validateGuardrails(guardrails, tokens, emptyComponents);
      const pbwIssues = result.issues.filter(
        (i) => i.rule === "guardrail-pure-black-white"
      );
      expect(pbwIssues).toHaveLength(1);
      expect(pbwIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });

  describe("guardrail-forbid", () => {
    const emptyTokens: TokensFile = {};

    it("detects builtin gradient patterns (linear, radial, conic, repeating variants)", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "hero",
            name: "Hero",
            description: "Hero",
            variants: [],
            states: [],
            tokens: [],
            html: '<div style="background: linear-gradient(90deg, red, blue)"></div>',
          },
          {
            id: "card",
            name: "Card",
            description: "Card",
            variants: [],
            states: [],
            tokens: [],
            html: '<div style="background: repeating-radial-gradient(red, blue)"></div>',
          },
        ],
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [
          {
            id: "gradient",
            description: "No CSS gradients",
          },
        ],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(2);
      expect(forbidIssues[0]!.path).toBe("components.hero.html");
      expect(forbidIssues[0]!.message).toContain("linear-gradient");
      expect(forbidIssues[1]!.path).toBe("components.card.html");
      expect(forbidIssues[1]!.message).toContain("repeating-radial-gradient");
      expect(result.ok).toBe(false);
    });

    it("detects builtin text-shadow, important, emoji, and inline-font-family patterns", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "title",
            name: "Title",
            description: "Title",
            variants: [],
            states: [],
            tokens: [],
            html: '<h1 style="text-shadow: 1px 1px 2px #000">Heading</h1>',
          },
          {
            id: "btn",
            name: "Button",
            description: "Button",
            variants: [],
            states: [],
            tokens: [],
            html: '<button style="color: red !important">Click</button>',
          },
          {
            id: "badge",
            name: "Badge",
            description: "Badge",
            variants: [],
            states: [],
            tokens: [],
            html: "<span>Status: Active 🚀</span>",
          },
          {
            id: "text",
            name: "Text",
            description: "Text",
            variants: [],
            states: [],
            tokens: [],
            html: '<p style="font-family: Arial, sans-serif">Text</p>',
          },
        ],
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [
          { id: "text-shadow", description: "No text shadow" },
          { id: "important", description: "No !important" },
          { id: "emoji", description: "No emoji in UI" },
          { id: "inline-font-family", description: "No inline font family" },
        ],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(4);
      expect(forbidIssues.find((i) => i.path === "components.title.html")).toBeDefined();
      expect(forbidIssues.find((i) => i.path === "components.btn.html")).toBeDefined();
      expect(forbidIssues.find((i) => i.path === "components.badge.html")).toBeDefined();
      expect(forbidIssues.find((i) => i.path === "components.text.html")).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("inline-font-family forbids literal families like Inter or \"Inter\" but permits var() token usage", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "token-usage",
            name: "Token Usage",
            description: "Using token variable",
            variants: [],
            states: [],
            tokens: [],
            html: '<p style="font-family: var(--font-family-sans)">Text</p>',
          },
          {
            id: "literal-inter",
            name: "Literal Inter",
            description: "Using literal family Inter",
            variants: [],
            states: [],
            tokens: [],
            html: '<p style="font-family: Inter">Text</p>',
          },
          {
            id: "literal-quoted-inter",
            name: "Literal Quoted Inter",
            description: 'Using literal family "Inter"',
            variants: [],
            states: [],
            tokens: [],
            html: '<p style=\'font-family:"Inter"\'>Text</p>',
          },
        ],
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [{ id: "inline-font-family", description: "No inline font family" }],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues.find((i) => i.path === "components.token-usage.html")).toBeUndefined();
      expect(forbidIssues.find((i) => i.path === "components.literal-inter.html")).toBeDefined();
      expect(forbidIssues.find((i) => i.path === "components.literal-quoted-inter.html")).toBeDefined();
    });

    it("matches forbid patterns against screens with path screens.ID.html", () => {
      const screens = [
        {
          id: "dashboard",
          html: '<main><div style="text-shadow: 0 0 4px #fff">Screen</div></main>',
        },
      ];
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [{ id: "text-shadow", description: "No text shadow" }],
      };
      const result = validateGuardrails(
        guardrails,
        emptyTokens,
        emptyComponents,
        screens
      );
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(1);
      expect(forbidIssues[0]!.path).toBe("screens.dashboard.html");
      expect(forbidIssues[0]!.message).toContain("text-shadow");
      expect(forbidIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(false);
    });

    it("emits only one issue per (entry, component or screen)", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "btn",
            name: "Button",
            description: "Button",
            variants: [],
            states: [],
            tokens: [],
            html: '<button style="color: red !important; background: blue !important;">Click</button>',
          },
        ],
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [{ id: "important", description: "No !important" }],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(1);
    });

    it("uses custom pattern when provided, even overriding a builtin pattern id", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "box1",
            name: "Box1",
            description: "Box1",
            variants: [],
            states: [],
            tokens: [],
            html: '<div style="background: linear-gradient(red, blue)"></div>',
          },
          {
            id: "box2",
            name: "Box2",
            description: "Box2",
            variants: [],
            states: [],
            tokens: [],
            html: '<div style="background: conic-gradient(red, blue)"></div>',
          },
        ],
      };
      // Custom pattern only forbids conic-gradient
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [
          {
            id: "gradient",
            description: "Only conic gradient forbidden",
            pattern: "conic-gradient",
          },
        ],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(1);
      expect(forbidIssues[0]!.path).toBe("components.box2.html");
      expect(forbidIssues[0]!.message).toContain("conic-gradient");
    });

    it("reports guardrail-invalid warning for forbid entry without pattern and without builtin id", () => {
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [
          {
            id: "custom-no-pattern",
            description: "Missing pattern definition",
          },
        ],
      };
      const result = validateGuardrails(guardrails, emptyTokens, emptyComponents);
      const invalidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-invalid"
      );
      expect(invalidIssues).toHaveLength(1);
      expect(invalidIssues[0]!.severity).toBe("warning");
      expect(invalidIssues[0]!.path).toBe("forbid.custom-no-pattern");
      expect(invalidIssues[0]!.message).toContain("custom-no-pattern");
      expect(invalidIssues[0]!.fix).toBeDefined();
      expect(result.ok).toBe(true); // Warnings do not cause ok = false
    });

    it("allows overriding forbid entry severity to warning", () => {
      const components: ComponentsFile = {
        components: [
          {
            id: "hero",
            name: "Hero",
            description: "Hero",
            variants: [],
            states: [],
            tokens: [],
            html: '<div style="text-shadow: 1px 1px #000"></div>',
          },
        ],
      };
      const guardrails: GuardrailsFile = {
        version: 1,
        forbid: [
          {
            id: "text-shadow",
            description: "Discourage text shadow",
            severity: "warning",
          },
        ],
      };
      const result = validateGuardrails(guardrails, emptyTokens, components);
      const forbidIssues = result.issues.filter(
        (i) => i.rule === "guardrail-forbid"
      );
      expect(forbidIssues).toHaveLength(1);
      expect(forbidIssues[0]!.severity).toBe("warning");
      expect(result.ok).toBe(true);
    });
  });
});
