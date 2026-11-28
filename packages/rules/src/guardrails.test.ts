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
