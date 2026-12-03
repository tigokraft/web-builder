import { describe, expect, it } from "vitest";
import type { FlattenedToken, TokensFile } from "./schema.js";
import { flattenTokens } from "./schema.js";
import { colorTokenIssues } from "./color/token-checks.js";
import { parseCssColor } from "./color/oklch.js";
import { mergeBranchTraits, recoupleTokens } from "./branch-merge.js";

function getTokenValue(tokens: TokensFile, path: string): unknown {
  const flat = flattenTokens(tokens);
  return flat.find((t) => t.path === path)?.token.$value;
}

function getColorIssues(tokens: TokensFile) {
  const flattened = flattenTokens(tokens);
  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }
  return colorTokenIssues(flattened, tokenMap);
}

describe("mergeBranchTraits", () => {
  it("merges only the picked trait sets from two branches and preserves base for unpicked traits", () => {
    const base: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#111111" } },
      },
      font: {
        size: { body: { $value: "16px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      space: {
        xs: { $value: "4px" },
        card: { $value: "8px" },
      },
      radius: {
        card: { $value: "12px" },
        button: { $value: "4px" },
      },
      motion: {
        duration: { normal: { $value: "200ms" } },
      },
      custom: {
        brand: { $value: "keep-me" },
      },
    };

    const branchA: TokensFile = {
      color: {
        bg: { canvas: { $value: "#f8fafc" } },
        text: { primary: { $value: "#0f172a" } },
      },
      font: {
        size: { body: { $value: "22px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
    };

    const branchB: TokensFile = {
      color: {
        bg: { canvas: { $value: "#000000" } },
        text: { primary: { $value: "#ffffff" } },
      },
      font: {
        size: { body: { $value: "16px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      motion: {
        duration: { normal: { $value: "350ms" } },
      },
    };

    const result = mergeBranchTraits({
      base,
      branches: { "branch-a": branchA, "branch-b": branchB },
      picks: {
        color: "branch-a",
        motion: "branch-b",
      },
    });

    expect(getTokenValue(result.tokens, "color.bg.canvas")).toBe("#f8fafc");
    expect(getTokenValue(result.tokens, "color.text.primary")).toBe("#0f172a");
    expect(getTokenValue(result.tokens, "motion.duration.normal")).toBe("350ms");
    expect(getTokenValue(result.tokens, "font.size.body")).toBe("16px");
    expect(getTokenValue(result.tokens, "space.card")).toBe("8px");
    expect(getTokenValue(result.tokens, "radius.card")).toBe("12px");
    expect(getTokenValue(result.tokens, "custom.brand")).toBe("keep-me");
    expect(result.report.sources).toEqual({
      typography: "base",
      color: "branch-a",
      spacing_grid: "base",
      surface_shape: "base",
      motion: "branch-b",
    });
  });

  it("throws an Error naming unknown branch ids", () => {
    const base: TokensFile = {
      color: { bg: { canvas: { $value: "#ffffff" } } },
    };

    expect(() =>
      mergeBranchTraits({
        base,
        branches: { alpha: base },
        picks: { color: "ghost-branch" },
      })
    ).toThrow(/ghost-branch/);
  });

  it("returns an empty recoupling report for single-source merges (all base or all one branch)", () => {
    const base: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#cccccc" } },
      },
      font: {
        size: { body: { $value: "17px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      space: { xs: { $value: "4px" }, card: { $value: "12px" } },
      radius: { card: { $value: "16px" }, button: { $value: "12px" } },
      motion: { duration: { normal: { $value: "200ms" } } },
    };

    const branchA: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#bbbbbb" } },
      },
      font: {
        size: { body: { $value: "17px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      space: { xs: { $value: "4px" }, card: { $value: "12px" } },
      radius: { card: { $value: "16px" }, button: { $value: "12px" } },
      motion: { duration: { normal: { $value: "150ms" } } },
    };

    const allBase = mergeBranchTraits({
      base,
      branches: { a: branchA },
      picks: {},
    });
    expect(allBase.report.adjustments).toEqual([]);
    expect(allBase.report.unresolved).toEqual([]);
    expect(getTokenValue(allBase.tokens, "font.lineHeight.body")).toBe(1.5);
    expect(getTokenValue(allBase.tokens, "radius.button")).toBe("12px");

    const allBranchA = mergeBranchTraits({
      base,
      branches: { a: branchA },
      picks: {
        typography: "a",
        color: "a",
        spacing_grid: "a",
        surface_shape: "a",
        motion: "a",
      },
    });
    expect(allBranchA.report.adjustments).toEqual([]);
    expect(allBranchA.report.unresolved).toEqual([]);
    expect(allBranchA.report.sources).toEqual({
      typography: "a",
      color: "a",
      spacing_grid: "a",
      surface_shape: "a",
      motion: "a",
    });
    expect(getTokenValue(allBranchA.tokens, "font.lineHeight.body")).toBe(1.5);
  });

  it("does not mutate base or branch inputs", () => {
    const base: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#111111" } },
      },
      font: {
        size: { body: { $value: "17px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      space: { xs: { $value: "4px" }, card: { $value: "12px" } },
      radius: { card: { $value: "16px" }, button: { $value: "12px" } },
    };
    const branchColor: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#b0b0b0" } },
      },
    };

    const baseSnapshot = structuredClone(base);
    const branchSnapshot = structuredClone(branchColor);

    const res = mergeBranchTraits({
      base,
      branches: { c: branchColor },
      picks: { color: "c" },
    });

    expect(res.report.adjustments.length).toBeGreaterThan(0);
    expect(base).toEqual(baseSnapshot);
    expect(branchColor).toEqual(branchSnapshot);
  });
});

describe("recoupleTokens - baselineSnap", () => {
  it("snaps body 17px with 1.5 lineHeight (25.5px) on 4px grid to 24px (1.412) within 1.4..1.6", () => {
    const tokens: TokensFile = {
      space: { xs: { $value: "4px" } },
      font: {
        size: { body: { $value: "17px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
    };

    const { tokens: out, report } = recoupleTokens(tokens);
    expect(getTokenValue(out, "font.lineHeight.body")).toBe(1.412);
    expect(report.adjustments).toEqual([
      expect.objectContaining({
        step: "baseline-snap",
        path: "font.lineHeight.body",
        from: "1.5",
        to: "1.412",
      }),
    ]);
  });

  it("picks nearest multiple of 4px within range when both 24px and 28px are valid, and uses 8px grid when smallest space is 8px", () => {
    const fourPxTokens: TokensFile = {
      space: { sm: { $value: "4px" } },
      font: {
        size: { heading: { $value: "20px" } },
        lineHeight: { heading: { $value: 1.33 } }, // 26.6px -> 28px (1.4) is 1.4px away vs 24px (1.2) 2.6px away
      },
    };
    const res4 = recoupleTokens(fourPxTokens);
    expect(getTokenValue(res4.tokens, "font.lineHeight.heading")).toBe(1.4);

    const eightPxTokens: TokensFile = {
      space: { sm: { $value: "8px" }, lg: { $value: "24px" } },
      font: {
        size: {
          body: { $value: "1.0625rem" }, // 17px -> 17 * 1.5 = 25.5px -> 24px (1.412) on 8px grid
          heading: { $value: "20px" },
        },
        lineHeight: {
          body: { $value: 1.5 },
          heading: { $value: 1.3 }, // 26px -> 24px (1.2) is 2px away vs 32px (1.6) 6px away
        },
      },
    };
    const res8 = recoupleTokens(eightPxTokens);
    expect(getTokenValue(res8.tokens, "font.lineHeight.body")).toBe(1.412);
    expect(getTokenValue(res8.tokens, "font.lineHeight.heading")).toBe(1.2);
  });

  it("snaps shared line-height token for body (or base) and reports other off-grid sizes as unresolved", () => {
    const tokens: TokensFile = {
      space: { xs: { $value: "4px" } },
      font: {
        size: {
          sm: { $value: "14px" },
          body: { $value: "17px" },
          lg: { $value: "20px" },
        },
        lineHeight: {
          body: { $value: 1.5 },
        },
      },
    };

    const { tokens: out, report } = recoupleTokens(tokens);
    expect(getTokenValue(out, "font.lineHeight.body")).toBe(1.412);
    expect(report.adjustments).toHaveLength(1);
    expect(report.adjustments[0]?.path).toBe("font.lineHeight.body");

    const unresolvedPaths = report.unresolved
      .filter((u) => u.step === "baseline-snap")
      .map((u) => u.path);
    expect(unresolvedPaths).toContain("font.size.sm");
    expect(unresolvedPaths).toContain("font.size.lg");
    expect(unresolvedPaths).not.toContain("font.size.body");
  });
});

describe("recoupleTokens - concentricRadii", () => {
  it("clamps inner radius using $extensions design-agent concentric pair", () => {
    const tokens: TokensFile = {
      space: { pad: { $value: "8px" } },
      radius: {
        outer: { $value: "14px" },
        inner: {
          $value: "10px",
          $extensions: {
            "design-agent": {
              concentric: { outer: "radius.outer", inset: "space.pad" },
            },
          },
        },
      },
    };

    const { tokens: out, report } = recoupleTokens(tokens);
    expect(getTokenValue(out, "radius.inner")).toBe("6px");
    expect(report.adjustments).toEqual([
      expect.objectContaining({
        step: "concentric-radius",
        path: "radius.inner",
        from: "10px",
        to: "6px",
      }),
    ]);
  });

  it("clamps inner radius via conventional names and leaves pill outer untouched", () => {
    const conventional: TokensFile = {
      space: { card: { $value: "12px" } },
      radius: {
        card: { $value: "16px" },
        button: { $value: "10px" },
      },
    };

    const resConv = recoupleTokens(conventional);
    expect(getTokenValue(resConv.tokens, "radius.button")).toBe("4px");
    expect(resConv.report.adjustments).toEqual([
      expect.objectContaining({
        step: "concentric-radius",
        path: "radius.button",
        from: "10px",
        to: "4px",
      }),
    ]);

    const pillOuter: TokensFile = {
      space: { card: { $value: "12px" } },
      radius: {
        card: { $value: "9999px" },
        button: { $value: "10px" },
      },
    };

    const resPill = recoupleTokens(pillOuter);
    expect(getTokenValue(resPill.tokens, "radius.button")).toBe("10px");
    expect(resPill.report.adjustments).toEqual([]);
  });
});

describe("recoupleTokens - apcaRecheck", () => {
  it("fixes too-light text colors against a light canvas and preserves oklch syntax", () => {
    const combined: TokensFile = {
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: {
          primary: { $value: "#b5b5b5" },
          secondary: { $value: "oklch(0.78 0.08 250)" },
        },
        border: {
          default: { $value: "#e2e8f0" },
        },
      },
    };

    const originalSnapshot = structuredClone(combined);
    const { tokens: fixed, report } = recoupleTokens(combined);

    // Input not mutated
    expect(combined).toEqual(originalSnapshot);

    const primaryVal = String(getTokenValue(fixed, "color.text.primary"));
    const secondaryVal = String(getTokenValue(fixed, "color.text.secondary"));
    expect(primaryVal).toMatch(/^#[0-9a-f]{6}$/);
    expect(secondaryVal).toMatch(/^oklch\(/);

    const secondaryParsed = parseCssColor(secondaryVal);
    expect(secondaryParsed).not.toBeNull();
    expect(secondaryParsed!.oklch.L).toBeLessThan(0.78);
    expect(secondaryParsed!.oklch.h).toBeCloseTo(250, 0);

    // APCA text issues are cleared
    const remainingApcaText = getColorIssues(fixed).filter(
      (i) => i.rule === "apca-text"
    );
    expect(remainingApcaText).toEqual([]);

    // apca-ui border error is reported as unresolved and left untouched
    expect(getTokenValue(fixed, "color.border.default")).toBe("#e2e8f0");
    expect(report.unresolved).toEqual([
      expect.objectContaining({
        step: "apca-recheck",
        path: "color.border.default",
      }),
    ]);

    expect(
      report.adjustments.filter((a) => a.step === "apca-recheck").map((a) => a.path)
    ).toEqual(["color.text.primary", "color.text.secondary"]);
  });

  it("re-checks APCA contrast after merging branches (including dark canvas -> lighter text)", () => {
    const base: TokensFile = {
      font: {
        size: { body: { $value: "16px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      space: { xs: { $value: "4px" } },
    };

    const darkBranch: TokensFile = {
      color: {
        bg: { canvas: { $value: "#09090b" } },
        text: {
          primary: { $value: "#555555" },
          secondary: { $value: "oklch(0.45 0.08 250)" },
        },
      },
    };

    const merged = mergeBranchTraits({
      base,
      branches: { dark: darkBranch },
      picks: { color: "dark" },
    });

    const primaryVal = String(getTokenValue(merged.tokens, "color.text.primary"));
    const secondaryVal = String(
      getTokenValue(merged.tokens, "color.text.secondary")
    );
    expect(primaryVal).toMatch(/^#[0-9a-f]{6}$/);
    expect(secondaryVal).toMatch(/^oklch\(/);
    const secondaryParsed = parseCssColor(secondaryVal);
    expect(secondaryParsed).not.toBeNull();
    expect(secondaryParsed!.oklch.L).toBeGreaterThan(0.45);
    expect(
      getColorIssues(merged.tokens).filter((i) => i.rule === "apca-text")
    ).toEqual([]);
  });

  it("orders adjustments deterministically by step (baseline-snap, concentric-radius, apca-recheck)", () => {
    const tokens: TokensFile = {
      space: {
        xs: { $value: "4px" },
        card: { $value: "12px" },
      },
      font: {
        size: { body: { $value: "17px" } },
        lineHeight: { body: { $value: 1.5 } },
      },
      radius: {
        card: { $value: "16px" },
        button: { $value: "10px" },
      },
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        text: { primary: { $value: "#aaaaaa" } },
      },
    };

    const run1 = recoupleTokens(tokens);
    const run2 = recoupleTokens(tokens);

    expect(run1).toEqual(run2);
    expect(run1.report.adjustments.map((a) => a.step)).toEqual([
      "baseline-snap",
      "concentric-radius",
      "apca-recheck",
    ]);
  });
});
