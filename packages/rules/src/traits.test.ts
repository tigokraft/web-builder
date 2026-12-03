import { describe, expect, it } from "vitest";
import type { TokensFile } from "./schema.js";
import {
  TRAIT_SETS,
  diversityGate,
  pickTraitSets,
  splitTokensByTrait,
  symmetricEigenvalues,
  traitDistance,
  traitSetOf,
  traitVector,
  vendiScore,
} from "./traits.js";

function makeFullTokens(overrides?: {
  accent?: string;
  bg?: string;
  bodySize?: string;
  displaySize?: string;
  headingWeight?: number;
  lineHeight?: number;
  headingFamily?: string;
  bodyFamily?: string;
  radius?: string;
  shadow?: string;
  border?: string;
  duration?: string;
  easing?: string;
}): TokensFile {
  return {
    color: {
      bg: { canvas: { $value: overrides?.bg ?? "#fafaf9" } },
      accent: {
        100: { $value: "#dbeafe" },
        500: { $value: overrides?.accent ?? "oklch(0.6 0.2 250)" },
        900: { $value: "#1e3a8a" },
      },
    },
    font: {
      family: {
        heading: { $value: overrides?.headingFamily ?? "Playfair Display" },
        body: { $value: overrides?.bodyFamily ?? "Inter" },
      },
      size: {
        body: { $value: overrides?.bodySize ?? "16px" },
        display: { $value: overrides?.displaySize ?? "48px" },
      },
      weight: {
        regular: { $value: 400 },
        bold: { $value: overrides?.headingWeight ?? 700 },
      },
      lineHeight: {
        body: { $value: overrides?.lineHeight ?? 1.5 },
      },
    },
    space: {
      xs: { $value: "4px" },
      xl: { $value: "32px" },
    },
    radius: {
      md: { $value: overrides?.radius ?? "8px" },
    },
    shadow: {
      card: { $value: overrides?.shadow ?? "0 4px 12px rgba(0, 0, 0, 0.1)" },
    },
    border: {
      thin: { $value: overrides?.border ?? "1px" },
    },
    motion: {
      duration: {
        normal: { $value: overrides?.duration ?? "200ms" },
      },
      easing: {
        standard: {
          $value: overrides?.easing ?? "cubic-bezier(0.4, 0, 0.2, 1)",
        },
      },
    },
  };
}

describe("traitSetOf", () => {
  it("maps every documented prefix to its TraitSet and returns null otherwise", () => {
    expect(traitSetOf("color.accent.500")).toBe("color");

    expect(traitSetOf("font.family.body")).toBe("typography");
    expect(traitSetOf("typography.scale.lg")).toBe("typography");
    expect(traitSetOf("text.heading")).toBe("typography");
    expect(traitSetOf("letterSpacing.tight")).toBe("typography");

    expect(traitSetOf("space.4")).toBe("spacing_grid");
    expect(traitSetOf("spacing.md")).toBe("spacing_grid");
    expect(traitSetOf("size.control.md")).toBe("spacing_grid");
    expect(traitSetOf("grid.columns")).toBe("spacing_grid");
    expect(traitSetOf("layout.maxWidth")).toBe("spacing_grid");
    expect(traitSetOf("breakpoint.md")).toBe("spacing_grid");

    expect(traitSetOf("radius.md")).toBe("surface_shape");
    expect(traitSetOf("shadow.sm")).toBe("surface_shape");
    expect(traitSetOf("elevation.1")).toBe("surface_shape");
    expect(traitSetOf("border.thin")).toBe("surface_shape");
    expect(traitSetOf("opacity.muted")).toBe("surface_shape");
    expect(traitSetOf("blur.glass")).toBe("surface_shape");

    expect(traitSetOf("motion.duration.fast")).toBe("motion");
    expect(traitSetOf("duration.short")).toBe("motion");
    expect(traitSetOf("easing.spring")).toBe("motion");

    expect(traitSetOf("zIndex.modal")).toBeNull();
    expect(traitSetOf("custom.brand")).toBeNull();
    expect(traitSetOf("colors.primary")).toBeNull();
    expect(traitSetOf("")).toBeNull();
  });
});

describe("splitTokensByTrait", () => {
  it("preserves tree shape, deep-copies tokens, and puts unknown paths in other", () => {
    const tokens: TokensFile = {
      color: {
        $type: "color",
        accent: {
          500: { $value: "#3b82f6" },
        },
      },
      font: {
        size: {
          body: { $value: "16px" },
        },
      },
      space: {
        sm: { $value: "8px" },
      },
      radius: {
        md: { $value: "8px" },
      },
      motion: {
        duration: {
          fast: { $value: "150ms" },
        },
      },
      zIndex: {
        modal: { $value: 50 },
      },
    };

    const split = splitTokensByTrait(tokens);

    expect(split.color).toEqual({
      color: {
        $type: "color",
        accent: { 500: { $value: "#3b82f6" } },
      },
    });
    expect(split.typography).toEqual({
      font: { size: { body: { $value: "16px" } } },
    });
    expect(split.spacing_grid).toEqual({ space: { sm: { $value: "8px" } } });
    expect(split.surface_shape).toEqual({ radius: { md: { $value: "8px" } } });
    expect(split.motion).toEqual({
      motion: { duration: { fast: { $value: "150ms" } } },
    });
    expect(split.other).toEqual({ zIndex: { modal: { $value: 50 } } });

    // Deep-copy check: mutating split output does not mutate input
    const splitAccent = (
      (split.color.color as Record<string, unknown>).accent as Record<
        string,
        { $value: string }
      >
    )["500"];
    expect(splitAccent).toBeDefined();
    splitAccent!.$value = "#000000";

    const origAccent = (
      (tokens.color as Record<string, unknown>).accent as Record<
        string,
        { $value: string }
      >
    )["500"];
    expect(origAccent?.$value).toBe("#3b82f6");
  });
});

describe("pickTraitSets", () => {
  it("replaces only chosen trait sets without mutating inputs or touching other sets", () => {
    const base: TokensFile = {
      $schema: "https://design-tokens.github.io/format",
      color: {
        bg: { canvas: { $value: "#ffffff" } },
        accent: { 500: { $value: "#2563eb" } },
      },
      font: {
        size: { body: { $value: "16px" } },
      },
      radius: {
        md: { $value: "4px" },
      },
      shadow: {
        card: { $value: "0 2px 4px rgba(0,0,0,0.1)" },
      },
      custom: {
        brand: { $value: "acme" },
      },
    };

    const colorSource: TokensFile = {
      color: {
        bg: { canvas: { $value: "#09090b" } },
      },
      font: {
        size: { body: { $value: "22px" } },
      },
    };

    const surfaceSource: TokensFile = {
      radius: {
        lg: { $value: "16px" },
      },
    };

    const result = pickTraitSets(base, {
      color: colorSource,
      surface_shape: surfaceSource,
    });

    expect(result.$schema).toBe("https://design-tokens.github.io/format");
    expect(result.color).toEqual({
      bg: { canvas: { $value: "#09090b" } },
    });
    // Typography came from base, ignoring colorSource.font
    expect(result.font).toEqual({
      size: { body: { $value: "16px" } },
    });
    // Both radius and old shadow belonged to surface_shape and were replaced by surfaceSource
    expect(result.radius).toEqual({ lg: { $value: "16px" } });
    expect(result.shadow).toBeUndefined();
    expect(result.custom).toEqual({ brand: { $value: "acme" } });

    // Original base untouched
    expect((base.radius as Record<string, { $value: string }>).md?.$value).toBe(
      "4px"
    );
    expect(base.shadow).toBeDefined();
  });
});

describe("traitVector", () => {
  it("uses 0.5 for missing data across all trait sets", () => {
    const vec = traitVector({});
    for (const trait of TRAIT_SETS) {
      expect(vec[trait].length).toBeGreaterThan(0);
      for (const val of vec[trait]) {
        expect(val).toBe(0.5);
      }
    }
  });

  it("keeps all features within 0..1 and distinguishes typography families, pill radii, and spring easings", () => {
    const standard = makeFullTokens({
      headingFamily: "'Inter', sans-serif",
      bodyFamily: "Inter",
      radius: "0px",
      shadow: "none",
      easing: "cubic-bezier(0.4, 0, 0.2, 1)",
    });
    const expressive = makeFullTokens({
      headingFamily: "Fraunces",
      bodyFamily: "Space Grotesk",
      radius: "9999px",
      shadow: "0 12px 32px rgba(0, 0, 0, 0.2)",
      easing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
    });

    const vStd = traitVector(standard);
    const vExp = traitVector(expressive);

    for (const vec of [vStd, vExp]) {
      for (const trait of TRAIT_SETS) {
        for (const val of vec[trait]) {
          expect(val).toBeGreaterThanOrEqual(0);
          expect(val).toBeLessThanOrEqual(1);
        }
      }
    }

    // Pill 9999px maps to 32 -> 1.0; 0px -> 0.0; shadow none -> 0.0 vs non-none -> 1.0
    expect(vStd.surface_shape[0]).toBe(0);
    expect(vExp.surface_shape[0]).toBe(1);
    expect(vStd.surface_shape[1]).toBe(0);
    expect(vExp.surface_shape[1]).toBe(1);

    // Overshooting bezier -> 1.0 vs standard -> 0.0
    expect(vStd.motion[1]).toBe(0);
    expect(vExp.motion[1]).toBe(1);

    // Same lowercase primary family produces same hash; different families differ
    expect(vStd.typography[4]).toBe(vStd.typography[5]);
    expect(vStd.typography[4]).not.toBe(vExp.typography[4]);
    expect(vStd.typography[5]).not.toBe(vExp.typography[5]);

    // linear() easing list also counts as spring-like / overshooting
    const linearSpring = makeFullTokens({
      easing: "linear(0, 0.7 40%, 1.12 75%, 1)",
    });
    expect(traitVector(linearSpring).motion[1]).toBe(1);
  });
});

describe("traitDistance", () => {
  it("computes zero for identical vectors and RMS distances in 0..1", () => {
    const a = traitVector(makeFullTokens());
    const b = traitVector(
      makeFullTokens({
        accent: "oklch(0.6 0.2 30)",
        displaySize: "80px",
        radius: "full",
      })
    );

    const same = traitDistance(a, a);
    expect(same.overall).toBe(0);
    for (const trait of TRAIT_SETS) {
      expect(same[trait]).toBe(0);
    }

    const diff = traitDistance(a, b);
    expect(diff.overall).toBeGreaterThan(0);
    expect(diff.overall).toBeLessThanOrEqual(1);
    expect(diff.spacing_grid).toBe(0);
    expect(diff.motion).toBe(0);
    expect(diff.color).toBeGreaterThan(0);
    expect(diff.typography).toBeGreaterThan(0);
    expect(diff.surface_shape).toBeGreaterThan(0);
  });
});

describe("symmetricEigenvalues", () => {
  it("computes exact eigenvalues for a known 3x3 symmetric matrix", () => {
    // Tridiagonal matrix with eigenvalues 2 + sqrt(2), 2, 2 - sqrt(2)
    const matrix = [
      [2, -1, 0],
      [-1, 2, -1],
      [0, -1, 2],
    ];
    const evals = symmetricEigenvalues(matrix);
    expect(evals).toHaveLength(3);
    expect(evals[0]).toBeCloseTo(2 + Math.SQRT2, 10);
    expect(evals[1]).toBeCloseTo(2, 10);
    expect(evals[2]).toBeCloseTo(2 - Math.SQRT2, 10);
  });
});

describe("vendiScore", () => {
  it("returns 0 for empty input, 1 for three identical vectors, and approaches N for very different vectors", () => {
    expect(vendiScore([])).toBe(0);

    const baseVec = traitVector(makeFullTokens());
    expect(vendiScore([baseVec, baseVec, baseVec])).toBeCloseTo(1, 6);

    const v1 = traitVector(
      makeFullTokens({
        accent: "oklch(0.55 0.35 20)",
        bg: "#09090b",
        bodySize: "12px",
        displaySize: "18px",
        headingWeight: 300,
        lineHeight: 1.2,
        headingFamily: "Fraunces",
        bodyFamily: "Inter",
        radius: "0px",
        shadow: "none",
        border: "0px",
        duration: "50ms",
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
      })
    );
    const v2 = traitVector(
      makeFullTokens({
        accent: "oklch(0.65 0.25 145)",
        bg: "#ffffff",
        bodySize: "17px",
        displaySize: "51px",
        headingWeight: 600,
        lineHeight: 1.5,
        headingFamily: "Space Grotesk",
        bodyFamily: "IBM Plex Sans",
        radius: "8px",
        shadow: "0 2px 8px rgba(0,0,0,0.1)",
        border: "2px",
        duration: "350ms",
        easing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
      })
    );
    const v3 = traitVector(
      makeFullTokens({
        accent: "oklch(0.58 0.32 270)",
        bg: "#fef3c7",
        bodySize: "22px",
        displaySize: "120px",
        headingWeight: 900,
        lineHeight: 1.8,
        headingFamily: "Syne",
        bodyFamily: "JetBrains Mono",
        radius: "32px",
        shadow: "0 16px 40px rgba(0,0,0,0.25)",
        border: "4px",
        duration: "800ms",
        easing: "linear(0, 1.1 70%, 1)",
      })
    );

    const score = vendiScore([v1, v2, v3]);
    expect(score).toBeGreaterThan(2.95);
    expect(score).toBeLessThanOrEqual(3);
  });
});

describe("diversityGate", () => {
  it("refuses three directions differing only slightly in accent hue", () => {
    const result = diversityGate([
      { id: "dir-a", tokens: makeFullTokens({ accent: "oklch(0.6 0.2 250)" }) },
      { id: "dir-b", tokens: makeFullTokens({ accent: "oklch(0.6 0.2 255)" }) },
      { id: "dir-c", tokens: makeFullTokens({ accent: "oklch(0.6 0.2 260)" }) },
    ]);

    expect(result.threshold).toBeCloseTo(2.1, 10);
    expect(result.ok).toBe(false);
    expect(result.score).toBeLessThan(result.threshold);
    expect(Object.keys(result.vectors)).toEqual(["dir-a", "dir-b", "dir-c"]);
    expect(result.pairs).toHaveLength(3);
    expect(result.pairs[0]!.kernel).toBeGreaterThanOrEqual(
      result.pairs[1]!.kernel
    );
    expect(result.pairs[1]!.kernel).toBeGreaterThanOrEqual(
      result.pairs[2]!.kernel
    );
  });

  it("accepts three directions differing in color, typography scale, and radius with sorted pairs and closestTraits", () => {
    const result = diversityGate([
      {
        id: "sharp-warm",
        tokens: makeFullTokens({
          accent: "oklch(0.58 0.24 25)",
          displaySize: "24px",
          radius: "0px",
        }),
      },
      {
        id: "balanced-green",
        tokens: makeFullTokens({
          accent: "oklch(0.62 0.24 145)",
          displaySize: "48px",
          radius: "8px",
        }),
      },
      {
        id: "pill-indigo",
        tokens: makeFullTokens({
          accent: "oklch(0.55 0.24 265)",
          displaySize: "88px",
          radius: "9999px",
        }),
      },
    ]);

    expect(result.ok).toBe(true);
    expect(result.score).toBeGreaterThanOrEqual(result.threshold);
    expect(result.pairs).toHaveLength(3);

    for (let i = 0; i < result.pairs.length - 1; i++) {
      expect(result.pairs[i]!.kernel).toBeGreaterThanOrEqual(
        result.pairs[i + 1]!.kernel
      );
    }

    for (const pair of result.pairs) {
      expect(pair.closestTraits).toHaveLength(2);
      expect(new Set(pair.closestTraits)).toEqual(
        new Set(["spacing_grid", "motion"])
      );
    }
  });
});
