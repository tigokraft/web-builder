import { describe, expect, it } from "vitest";
import { flattenTokens, type FlattenedToken, type TokensFile } from "../schema.js";
import { parseCssColor } from "./oklch.js";
import { deltaEOK } from "./oklch.js";
import { semanticColorIssues, simulateVision, statusRoleOf } from "./semantic.js";

function run(tokens: TokensFile) {
  const flattened = flattenTokens(tokens);
  const tokenMap = new Map<string, FlattenedToken>(flattened.map((t) => [t.path, t]));
  return semanticColorIssues(flattened, tokenMap);
}

const dark = (value: string) => ({ "design-agent": { modes: { dark: value } } });

function oklch(value: string) {
  const parsed = parseCssColor(value);
  if (!parsed) throw new Error(value);
  return parsed.oklch;
}

describe("statusRoleOf", () => {
  it("maps status words in any segment", () => {
    expect(statusRoleOf("color.status.danger")).toBe("danger");
    expect(statusRoleOf("color.error-500")).toBe("danger");
    expect(statusRoleOf("color.feedback.warn")).toBe("warning");
    expect(statusRoleOf("color.success")).toBe("success");
    expect(statusRoleOf("color.info.bg")).toBe("info");
    expect(statusRoleOf("color.accent")).toBeNull();
  });
});

describe("simulateVision", () => {
  it("leaves normal vision unchanged", () => {
    const c = oklch("oklch(0.6 0.15 250)");
    const normal = simulateVision(c, "normal");
    expect(normal.L).toBeCloseTo(0.6, 3);
  });

  it("collapses a red and green of equal lightness under deuteranopia", () => {
    const red = oklch("oklch(0.6 0.15 30)");
    const green = oklch("oklch(0.6 0.15 140)");
    const normal = deltaEOK(simulateVision(red, "normal"), simulateVision(green, "normal"));
    const deutan = deltaEOK(simulateVision(red, "deuteranopia"), simulateVision(green, "deuteranopia"));
    expect(normal).toBeGreaterThan(0.2);
    expect(deutan).toBeLessThan(normal / 3);
  });
});

describe("color-cvd", () => {
  it("warns when danger and success share lightness", () => {
    const issues = run({
      color: {
        danger: { $value: "oklch(0.6 0.15 30)" },
        success: { $value: "oklch(0.6 0.15 140)" },
      },
    }).filter((i) => i.rule === "color-cvd");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.message).toMatch(/danger color\.danger and success color\.success/);
  });

  it("passes when status colors differ in lightness", () => {
    const issues = run({
      color: {
        danger: { $value: "oklch(0.5 0.19 27)" },
        success: { $value: "oklch(0.72 0.17 150)" },
        warning: { $value: "oklch(0.85 0.16 85)" },
      },
    }).filter((i) => i.rule === "color-cvd");
    expect(issues).toEqual([]);
  });

  it("checks dark values separately", () => {
    const issues = run({
      color: {
        danger: { $value: "oklch(0.5 0.19 27)", $extensions: dark("oklch(0.7 0.15 27)") },
        success: { $value: "oklch(0.72 0.17 150)", $extensions: dark("oklch(0.7 0.15 140)") },
      },
    }).filter((i) => i.rule === "color-cvd");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toMatch(/in dark mode/);
  });

  it("ignores tints, containers and foregrounds", () => {
    const issues = run({
      color: {
        danger: { base: { $value: "oklch(0.5 0.19 27)" }, subtle: { $value: "oklch(0.95 0.03 140)" } },
        success: { base: { $value: "oklch(0.72 0.17 150)" }, bg: { $value: "oklch(0.95 0.03 30)" } },
      },
    }).filter((i) => i.rule === "color-cvd");
    expect(issues).toEqual([]);
  });
});

describe("color-status-hue", () => {
  it("warns when warning and danger hues are under 30 degrees apart", () => {
    const issues = run({
      color: {
        danger: { $value: "oklch(0.55 0.2 30)" },
        warning: { $value: "oklch(0.75 0.17 50)" },
      },
    }).filter((i) => i.rule === "color-status-hue");
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toMatch(/20\.0° apart/);
  });

  it("passes conventional status hues", () => {
    const issues = run({
      color: {
        danger: { $value: "oklch(0.55 0.2 27)" },
        warning: { $value: "oklch(0.8 0.16 80)" },
        success: { $value: "oklch(0.65 0.17 150)" },
      },
    }).filter((i) => i.rule === "color-status-hue");
    expect(issues).toEqual([]);
  });
});

describe("color-neutral-chroma", () => {
  it("warns on colorful surfaces and gray ramps", () => {
    const issues = run({
      color: {
        surface: { base: { $value: "oklch(0.97 0.05 250)" } },
        gray: { 500: { $value: "oklch(0.55 0.01 250)", $extensions: dark("oklch(0.5 0.06 250)") } },
      },
    }).filter((i) => i.rule === "color-neutral-chroma");
    expect(issues.map((i) => i.path)).toEqual(["color.surface.base", "color.gray.500"]);
    expect(issues[1]?.message).toMatch(/dark value/);
    expect(issues[0]?.fix).toMatch(/oklch\(0\.97 0\.02 250\)/);
  });

  it("passes tinted neutrals and skips accents and status", () => {
    const issues = run({
      color: {
        surface: { base: { $value: "oklch(0.98 0.01 250)" } },
        text: { primary: { $value: "oklch(0.2 0.02 250)" }, link: { $value: "oklch(0.5 0.18 250)" } },
        border: { danger: { $value: "oklch(0.6 0.18 27)" } },
        bg: { accent: { $value: "oklch(0.6 0.18 250)" } },
      },
    }).filter((i) => i.rule === "color-neutral-chroma");
    expect(issues).toEqual([]);
  });
});
