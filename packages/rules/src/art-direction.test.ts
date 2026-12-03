import { describe, it, expect } from "vitest";
import {
  ART_DIRECTION_POSTURES,
  ArtDirectionFileSchema,
  AntiDriftLocksSchema,
  POSTURE_PRESETS,
  POSTURE_PART_EXCLUSIONS,
  SHAPE_PART_EXCLUSIONS,
  SLOP_PATTERN_IDS,
  resolveArtDirection,
  compileArtDirectionToGuardrails,
  allowedLandingOptions,
  type ArtDirectionFile,
} from "./art-direction.js";
import type { GuardrailsFile } from "./guardrails.js";
import { LANDING_PART_NAMES, partOptions } from "./landing-parts.js";

describe("art direction schema and resolution", () => {
  it("parses a minimal file with only version and meta.posture and resolves to the preset", () => {
    const raw = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    const parsed = ArtDirectionFileSchema.parse(raw);
    const resolved = resolveArtDirection(parsed);

    expect(resolved).toEqual({
      version: 1,
      meta: {
        posture: "classical_swiss",
        metaphor: "",
        mayaNoveltyBudget: 0.2,
      },
      ...POSTURE_PRESETS.classical_swiss,
    });
  });

  it("lets typography.maxTypeFamilies override win over the preset", () => {
    const file = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
      typography: { maxTypeFamilies: 2 },
    });
    const resolved = resolveArtDirection(file);

    expect(resolved.typography.maxTypeFamilies).toBe(2);
    expect(resolved.typography.pairingArchetype).toBe(
      POSTURE_PRESETS.classical_swiss.typography.pairingArchetype
    );
  });

  it("merges ornament and neutralTint overrides field by field", () => {
    const file = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
      color: {
        neutralTint: { hueDeg: 215 },
      },
      surface: {
        ornament: { allowGradients: true },
      },
    });
    const resolved = resolveArtDirection(file);

    expect(resolved.surface.ornament).toEqual({
      allowGradients: true,
      allowDropShadows: false,
      allowEyebrowNumbers: false,
      maxHairlineWeights: 1,
    });
    expect(resolved.color.neutralTint).toEqual({
      mode: "pure_achromatic",
      chromaRange: [0, 0.005],
      hueDeg: 215,
    });
  });

  it("rejects an invalid posture and out-of-range fields", () => {
    expect(
      ArtDirectionFileSchema.safeParse({
        version: 1,
        meta: { posture: "brutalist_neon" },
      }).success
    ).toBe(false);

    expect(
      ArtDirectionFileSchema.safeParse({
        version: 1,
        meta: { posture: "classical_swiss", mayaNoveltyBudget: 0.9 },
      }).success
    ).toBe(false);

    expect(
      ArtDirectionFileSchema.safeParse({
        version: 1,
        meta: { posture: "classical_swiss" },
        spatial: { baseUnitPx: 6 },
      }).success
    ).toBe(false);
  });

  it("defaults AntiDriftLocksSchema.bannedPatterns to empty array", () => {
    expect(AntiDriftLocksSchema.parse({})).toEqual({
      bannedPatterns: [],
    });
    expect(SLOP_PATTERN_IDS).toHaveLength(6);
  });

  it("validates and resolves every posture preset when wrapped as a file", () => {
    for (const posture of ART_DIRECTION_POSTURES) {
      const preset = POSTURE_PRESETS[posture];
      const wrapped: ArtDirectionFile = {
        version: 1,
        meta: { posture },
        ...preset,
      };
      const parsed = ArtDirectionFileSchema.safeParse(wrapped);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        const resolved = resolveArtDirection(parsed.data);
        expect(resolved.meta.posture).toBe(posture);
        expect(resolved.spatial).toEqual(preset.spatial);
        expect(resolved.typography).toEqual(preset.typography);
        expect(resolved.color).toEqual(preset.color);
        expect(resolved.surface).toEqual(preset.surface);
        expect(resolved.pacing).toEqual(preset.pacing);
        expect(resolved.motion).toEqual(preset.motion);
        expect(resolved.antiDrift).toEqual(preset.antiDrift);
      }
    }
  });
});

describe("compileArtDirectionToGuardrails", () => {
  it("fills maxFamilies, allowedPx, maxPx, maxAccents, layout, forbids, and note on an empty guardrails file", () => {
    const emptyGuardrails: GuardrailsFile = { version: 1 };
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
    });

    const compiled = compileArtDirectionToGuardrails(emptyGuardrails, direction);

    expect(compiled.fonts?.maxFamilies).toBe(1);
    expect(compiled.radius?.allowedPx).toEqual([0, 2, 4]);
    expect(compiled.radius?.maxPx).toBe(4);
    expect(compiled.color?.maxAccents).toBe(1);
    expect(compiled.layout?.minWhitespaceRatio).toBe(0.4);
    expect(compiled.forbid).toEqual([
      {
        id: "gradient",
        description: "Art direction forbids gradients.",
        severity: "error",
      },
      {
        id: "box-shadow",
        description: "Art direction forbids drop shadows.",
        pattern: "box-shadow\\s*:\\s*(?!none)[^;]*\\d",
        severity: "warning",
      },
    ]);
    expect(compiled.notes).toEqual([
      "Compiled from art direction posture classical_swiss.",
    ]);
  });

  it("keeps explicit guardrails values and avoids duplicating existing forbid entries or notes", () => {
    const existing: GuardrailsFile = {
      version: 1,
      fonts: { maxFamilies: 3, allowedFamilies: ["Inter"] },
      radius: { maxPx: 12, allowedPx: [0, 6, 12] },
      color: { maxAccents: 2 },
      layout: { minWhitespaceRatio: 0.25 },
      forbid: [
        {
          id: "gradient",
          description: "Custom gradient forbid",
          severity: "warning",
        },
      ],
      notes: [
        "Existing note",
        "Compiled from art direction posture classical_swiss.",
      ],
    };
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
    });

    const compiled = compileArtDirectionToGuardrails(existing, direction);

    expect(compiled.fonts?.maxFamilies).toBe(3);
    expect(compiled.fonts?.allowedFamilies).toEqual(["Inter"]);
    expect(compiled.radius?.maxPx).toBe(12);
    expect(compiled.radius?.allowedPx).toEqual([0, 6, 12]);
    expect(compiled.color?.maxAccents).toBe(2);
    expect(compiled.layout?.minWhitespaceRatio).toBe(0.25);

    const gradientForbids =
      compiled.forbid?.filter((entry) => entry.id === "gradient") ?? [];
    expect(gradientForbids).toHaveLength(1);
    expect(gradientForbids[0]?.description).toBe("Custom gradient forbid");
    expect(
      compiled.forbid?.some((entry) => entry.id === "box-shadow")
    ).toBe(true);
    expect(compiled.notes).toEqual([
      "Existing note",
      "Compiled from art direction posture classical_swiss.",
    ]);
  });

  it("skips setting radius.maxPx and omits 9999 from allowedPx when all radiusScalePx values are 9999 or higher", () => {
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "expressive_consumer" },
      surface: { radiusScalePx: [9999] },
    });

    const compiled = compileArtDirectionToGuardrails(
      { version: 1 },
      direction
    );

    expect(compiled.radius?.allowedPx).toEqual([]);
    expect(compiled.radius?.maxPx).toBeUndefined();
    expect(compiled.forbid).toBeUndefined();
  });

  it("compiles expressive_consumer to radius.maxPx 24 and allowedPx without 9999", () => {
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "expressive_consumer" },
    });

    const compiled = compileArtDirectionToGuardrails(
      { version: 1 },
      direction
    );

    expect(compiled.radius?.maxPx).toBe(24);
    expect(compiled.radius?.allowedPx).toEqual([8, 16, 24]);
    expect(compiled.radius?.allowedPx).not.toContain(9999);
  });

  it("does not mutate its input guardrails object or nested arrays", () => {
    const originalForbid = [
      { id: "emoji", description: "No emoji", severity: "error" as const },
    ];
    const originalNotes = ["Keep clean"];
    const originalAllowed = ["Inter"];
    const guardrails: GuardrailsFile = {
      version: 1,
      fonts: { allowedFamilies: originalAllowed },
      forbid: originalForbid,
      notes: originalNotes,
    };
    const snapshot = structuredClone(guardrails);
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "utilitarian_dense" },
    });

    const compiled = compileArtDirectionToGuardrails(guardrails, direction);

    expect(guardrails).toEqual(snapshot);
    expect(compiled.forbid).not.toBe(originalForbid);
    expect(compiled.notes).not.toBe(originalNotes);
    expect(compiled.fonts?.allowedFamilies).not.toBe(originalAllowed);
  });

  it("compiles direction-locked color limits for editorial_print, complementary_tinted, and classical_swiss", () => {
    const editorial = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "editorial_print" },
    });
    const compiledEditorial = compileArtDirectionToGuardrails(
      { version: 1 },
      editorial
    );
    expect(compiledEditorial.color?.neutralChroma).toEqual([0.004, 0.012]);
    expect(compiledEditorial.color?.neutralHueDeg).toBeUndefined();
    expect(compiledEditorial.color?.forbidPureBlackWhite).toBe(true);
    expect(compiledEditorial.color?.maxVividAreaPct).toBe(6);
    expect(compiledEditorial.color?.maxColorfulness).toBe(35);

    const editorialWithHue = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "editorial_print" },
      color: { neutralTint: { hueDeg: 42 } },
    });
    const compiledEditorialWithHue = compileArtDirectionToGuardrails(
      { version: 1 },
      editorialWithHue
    );
    expect(compiledEditorialWithHue.color?.neutralHueDeg).toBe(42);

    const complementary = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "controlled_antidesign" },
      color: { neutralTint: { hueDeg: 210 } },
    });
    const compiledComplementary = compileArtDirectionToGuardrails(
      { version: 1 },
      complementary
    );
    expect(compiledComplementary.color?.neutralChroma).toEqual([0.006, 0.02]);
    expect(compiledComplementary.color?.neutralHueDeg).toBe(30);
    expect(compiledComplementary.color?.forbidPureBlackWhite).toBe(true);
    expect(compiledComplementary.color?.maxVividAreaPct).toBe(12);
    expect(compiledComplementary.color?.maxColorfulness).toBe(82);

    const swiss = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
    });
    const compiledSwiss = compileArtDirectionToGuardrails(
      { version: 1 },
      swiss
    );
    expect(compiledSwiss.color?.neutralChroma).toBeUndefined();
    expect(compiledSwiss.color?.neutralHueDeg).toBeUndefined();
    expect(compiledSwiss.color?.forbidPureBlackWhite).toBeUndefined();
    expect(compiledSwiss.color?.maxVividAreaPct).toBe(5);
    expect(compiledSwiss.color?.maxColorfulness).toBe(30);
  });

  it("preserves explicit guardrails color limits over compiled art direction values", () => {
    const explicitNeutralChroma: [number, number] = [0.002, 0.009];
    const existing: GuardrailsFile = {
      version: 1,
      color: {
        neutralChroma: explicitNeutralChroma,
        neutralHueDeg: 180,
        forbidPureBlackWhite: false,
        maxVividAreaPct: 10,
        maxColorfulness: 48,
      },
    };
    const editorial = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "editorial_print" },
      color: { neutralTint: { hueDeg: 42 } },
    });

    const compiled = compileArtDirectionToGuardrails(existing, editorial);

    expect(compiled.color?.neutralChroma).toEqual([0.002, 0.009]);
    expect(compiled.color?.neutralChroma).not.toBe(explicitNeutralChroma);
    expect(compiled.color?.neutralHueDeg).toBe(180);
    expect(compiled.color?.forbidPureBlackWhite).toBe(false);
    expect(compiled.color?.maxVividAreaPct).toBe(10);
    expect(compiled.color?.maxColorfulness).toBe(48);
  });
});

describe("landing part filtering", () => {
  it("filters classical_swiss software options by dropping solid-pill and centred", () => {
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "classical_swiss" },
    });
    const allowed = allowedLandingOptions(direction, "software");

    expect(allowed.button).not.toContain("solid-pill");
    expect(allowed.button).not.toContain("text-arrow");
    expect(allowed.button).toEqual(["solid-square", "outline"]);

    expect(allowed.rhythm).not.toContain("centred");
    expect(allowed.rhythm).not.toContain("bands");
    expect(allowed.rhythm).toEqual(["alternating", "editorial"]);

    expect(allowed.nav).not.toContain("bar-split");
    expect(allowed.hero).toEqual(
      partOptions("hero", "software").map((o) => o.id)
    );
  });

  it("applies SHAPE_PART_EXCLUSIONS from surface.shapePosture overrides", () => {
    const direction = ArtDirectionFileSchema.parse({
      version: 1,
      meta: { posture: "expressive_consumer" },
      surface: { shapePosture: "soft_concentric_pill" },
    });
    const allowed = allowedLandingOptions(direction, "software");

    expect(allowed.button).not.toContain("solid-square");
    expect(allowed.nav).not.toContain("rail");
    expect(allowed.rhythm).not.toContain("editorial");
  });

  it("ensures every POSTURE_PART_EXCLUSIONS and SHAPE_PART_EXCLUSIONS id exists in partOptions", () => {
    for (const posture of ART_DIRECTION_POSTURES) {
      const exclusions = POSTURE_PART_EXCLUSIONS[posture];
      for (const part of LANDING_PART_NAMES) {
        const excludedIds = exclusions[part] ?? [];
        const validIds = new Set(partOptions(part, "software").map((o) => o.id));
        for (const id of excludedIds) {
          expect(validIds.has(id)).toBe(true);
        }
      }
    }

    for (const shape of Object.keys(
      SHAPE_PART_EXCLUSIONS
    ) as (keyof typeof SHAPE_PART_EXCLUSIONS)[]) {
      const exclusions = SHAPE_PART_EXCLUSIONS[shape];
      for (const part of LANDING_PART_NAMES) {
        const excludedIds = exclusions[part] ?? [];
        const validIds = new Set(partOptions(part, "software").map((o) => o.id));
        for (const id of excludedIds) {
          expect(validIds.has(id)).toBe(true);
        }
      }
    }
  });
});
