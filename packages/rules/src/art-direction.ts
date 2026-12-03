import { z } from "zod";
import type {
  GuardrailsColor,
  GuardrailsFile,
  GuardrailsFonts,
  GuardrailsForbidEntry,
  GuardrailsLayout,
  GuardrailsRadius,
} from "./guardrails.js";
import {
  LANDING_PART_NAMES,
  partOptions,
  type LandingPartName,
} from "./landing-parts.js";
import type { BriefKind } from "./schema.js";

export const ART_DIRECTION_POSTURES = [
  "classical_swiss",
  "editorial_print",
  "expressive_consumer",
  "utilitarian_dense",
  "controlled_antidesign",
] as const;

export const ArtDirectionPostureSchema = z.enum(ART_DIRECTION_POSTURES);
export type ArtDirectionPosture = z.infer<typeof ArtDirectionPostureSchema>;
export const ArtDirectionPosture = ArtDirectionPostureSchema;

export const ArtDirectionMetaSchema = z.object({
  posture: ArtDirectionPostureSchema,
  metaphor: z.string().optional(),
  mayaNoveltyBudget: z.number().min(0.15).max(0.7).optional(),
});
export type ArtDirectionMeta = z.infer<typeof ArtDirectionMetaSchema>;
export const ArtDirectionMeta = ArtDirectionMetaSchema;

export const SpatialCompositionSchema = z.object({
  gridProgramme: z
    .enum(["12col_web", "16col_2x_carbon", "24col_gerstner", "modular_6x4"])
    .optional(),
  baseUnitPx: z.union([z.literal(4), z.literal(8)]).optional(),
  gutterMode: z.enum(["wide_32", "narrow_16", "condensed_1_2"]).optional(),
  figureGround: z
    .enum(["ground_dominant_open", "balanced_50_50", "figure_dominant_dense"])
    .optional(),
  balanceStrategy: z
    .enum([
      "bilateral_symmetric",
      "asymmetric_strong_axis",
      "dynamic_moment_equilibrium",
    ])
    .optional(),
  vmeBalanceRange: z
    .tuple([z.number().min(0).max(1), z.number().min(0).max(1)])
    .optional(),
  activeNegativeSpaceMin: z.number().min(0.25).max(0.65).optional(),
  emptyFieldPolicy: z
    .enum(["forbidden", "optional", "required_min_1_per_spread"])
    .optional(),
  gridBreakBudget: z.number().int().min(0).max(2).optional(),
});
export type SpatialComposition = z.infer<typeof SpatialCompositionSchema>;
export const SpatialComposition = SpatialCompositionSchema;

export const TypographicProgrammeSchema = z.object({
  maxTypeFamilies: z.union([z.literal(1), z.literal(2)]).optional(),
  pairingArchetype: z
    .enum([
      "single_family_grotesk",
      "single_family_humanist",
      "serif_display_sans_ui",
      "mono_technical_sans_body",
    ])
    .optional(),
  hierarchyLever: z
    .enum([
      "scale_jump_2x",
      "weight_and_spacing_first",
      "family_and_case_contrast",
    ])
    .optional(),
  h1ToBodyMinRatio: z.number().min(1.5).max(4).optional(),
  adjacentScaleMinRatio: z.number().min(1.2).max(1.5).optional(),
  bodyMeasureCh: z
    .tuple([
      z.number().int().min(45).max(60),
      z.number().int().min(65).max(78),
    ])
    .optional(),
  labelCase: z
    .enum([
      "sentence_case_muted",
      "uppercase_tracked_8pct",
      "small_caps_true",
    ])
    .optional(),
  tabularNumsOnData: z.boolean().optional(),
  opticalSizingAuto: z.boolean().optional(),
  textBoxTrim: z.boolean().optional(),
});
export type TypographicProgramme = z.infer<typeof TypographicProgrammeSchema>;
export const TypographicProgramme = TypographicProgrammeSchema;

export const NeutralTintSchema = z.object({
  mode: z
    .enum(["pure_achromatic", "brand_tinted", "complementary_tinted"])
    .optional(),
  chromaRange: z
    .tuple([z.number().min(0).max(0.02), z.number().min(0).max(0.02)])
    .optional(),
  hueDeg: z.number().min(0).max(360).optional(),
});
export type NeutralTint = z.infer<typeof NeutralTintSchema>;
export const NeutralTint = NeutralTintSchema;

export const ChromaticArchitectureSchema = z.object({
  polarity: z
    .enum(["high_key_light", "low_key_dark", "section_alternating"])
    .optional(),
  neutralTint: NeutralTintSchema.optional(),
  accentStrategy: z
    .enum(["monochrome_plus_one", "analogous_pair", "high_chroma_tension"])
    .optional(),
  accentAreaCapPct: z.number().min(3).max(15).optional(),
  colorfulnessMax: z.number().min(25).max(82).optional(),
});
export type ChromaticArchitecture = z.infer<typeof ChromaticArchitectureSchema>;
export const ChromaticArchitecture = ChromaticArchitectureSchema;

export const OrnamentBudgetSchema = z.object({
  allowGradients: z.boolean().optional(),
  allowDropShadows: z.boolean().optional(),
  allowEyebrowNumbers: z.boolean().optional(),
  maxHairlineWeights: z.union([z.literal(1), z.literal(2)]).optional(),
});
export type OrnamentBudget = z.infer<typeof OrnamentBudgetSchema>;
export const OrnamentBudget = OrnamentBudgetSchema;

export const SurfaceAndShapeSchema = z.object({
  depthGrammar: z
    .enum([
      "flat_hairline",
      "tonal_stepped_surfaces",
      "subtle_elevation",
      "translucent_glass",
    ])
    .optional(),
  maxDepthCuesPerSurface: z.union([z.literal(1), z.literal(2)]).optional(),
  shapePosture: z
    .enum([
      "sharp_architectural",
      "structured_moderate",
      "soft_concentric_pill",
      "contrasting_shape_tension",
    ])
    .optional(),
  radiusScalePx: z.array(z.number().min(0)).optional(),
  ornament: OrnamentBudgetSchema.optional(),
});
export type SurfaceAndShape = z.infer<typeof SurfaceAndShapeSchema>;
export const SurfaceAndShape = SurfaceAndShapeSchema;

export const PacingSchema = z.object({
  densityProfile: z
    .enum(["compact_utility", "balanced", "spacious_editorial"])
    .optional(),
  densityAlternationMinCv: z.number().min(0).max(0.25).optional(),
  scanPattern: z
    .enum(["layer_cake_headings", "z_focal_anchor", "committed_longform"])
    .optional(),
  maxPrimaryCtasPerViewport: z.number().int().min(1).max(2).optional(),
});
export type Pacing = z.infer<typeof PacingSchema>;
export const Pacing = PacingSchema;

export const MotionCharacterSchema = z.object({
  physicsFamily: z
    .enum([
      "carbon_productive_bezier",
      "carbon_expressive_bezier",
      "m3_standard_spring",
      "m3_expressive_spring",
      "apple_smooth_spring",
      "apple_snappy_spring",
    ])
    .optional(),
  spatialDampingRange: z
    .tuple([z.number().min(0.6).max(1), z.number().min(0.6).max(1)])
    .optional(),
  expressiveMomentsMax: z.number().int().min(0).max(2).optional(),
  pathGeometry: z
    .enum([
      "grid_orthogonal_staggered",
      "shared_container_transform",
      "free_organic",
    ])
    .optional(),
  exitToEnterRatio: z
    .tuple([z.number().min(0.5).max(0.75), z.number().min(0.5).max(0.75)])
    .optional(),
});
export type MotionCharacter = z.infer<typeof MotionCharacterSchema>;
export const MotionCharacter = MotionCharacterSchema;

export const SLOP_PATTERN_IDS = [
  "side-tab-stripe",
  "glow-shadow",
  "gradient-text",
  "eyebrow-number",
  "monotonous-spacing",
  "repeated-3col-cards",
] as const;

export const SlopPatternIdSchema = z.enum(SLOP_PATTERN_IDS);
export type SlopPatternId = z.infer<typeof SlopPatternIdSchema>;
export const SlopPatternId = SlopPatternIdSchema;

export const AntiDriftLocksSchema = z.object({
  bannedPatterns: z.array(SlopPatternIdSchema).default([]),
  exceptionBudget: z.number().int().min(0).max(2).optional(),
});
export type AntiDriftLocks = z.infer<typeof AntiDriftLocksSchema>;
export const AntiDriftLocks = AntiDriftLocksSchema;

export const ArtDirectionFileSchema = z.object({
  version: z.literal(1),
  meta: ArtDirectionMetaSchema,
  spatial: SpatialCompositionSchema.optional(),
  typography: TypographicProgrammeSchema.optional(),
  color: ChromaticArchitectureSchema.optional(),
  surface: SurfaceAndShapeSchema.optional(),
  pacing: PacingSchema.optional(),
  motion: MotionCharacterSchema.optional(),
  antiDrift: AntiDriftLocksSchema.optional(),
  notes: z.array(z.string()).optional(),
});
export type ArtDirectionFile = z.infer<typeof ArtDirectionFileSchema>;
export const ArtDirectionFile = ArtDirectionFileSchema;

export interface ResolvedArtDirectionMeta {
  posture: ArtDirectionPosture;
  metaphor: string;
  mayaNoveltyBudget: number;
}

export interface ResolvedSpatialComposition {
  gridProgramme:
    | "12col_web"
    | "16col_2x_carbon"
    | "24col_gerstner"
    | "modular_6x4";
  baseUnitPx: 4 | 8;
  gutterMode: "wide_32" | "narrow_16" | "condensed_1_2";
  figureGround:
    | "ground_dominant_open"
    | "balanced_50_50"
    | "figure_dominant_dense";
  balanceStrategy:
    | "bilateral_symmetric"
    | "asymmetric_strong_axis"
    | "dynamic_moment_equilibrium";
  vmeBalanceRange: [number, number];
  activeNegativeSpaceMin: number;
  emptyFieldPolicy: "forbidden" | "optional" | "required_min_1_per_spread";
  gridBreakBudget: number;
}

export interface ResolvedTypographicProgramme {
  maxTypeFamilies: 1 | 2;
  pairingArchetype:
    | "single_family_grotesk"
    | "single_family_humanist"
    | "serif_display_sans_ui"
    | "mono_technical_sans_body";
  hierarchyLever:
    | "scale_jump_2x"
    | "weight_and_spacing_first"
    | "family_and_case_contrast";
  h1ToBodyMinRatio: number;
  adjacentScaleMinRatio: number;
  bodyMeasureCh: [number, number];
  labelCase:
    | "sentence_case_muted"
    | "uppercase_tracked_8pct"
    | "small_caps_true";
  tabularNumsOnData: boolean;
  opticalSizingAuto: boolean;
  textBoxTrim: boolean;
}

export interface ResolvedNeutralTint {
  mode: "pure_achromatic" | "brand_tinted" | "complementary_tinted";
  chromaRange: [number, number];
  hueDeg?: number;
}

export interface ResolvedChromaticArchitecture {
  polarity: "high_key_light" | "low_key_dark" | "section_alternating";
  neutralTint: ResolvedNeutralTint;
  accentStrategy:
    | "monochrome_plus_one"
    | "analogous_pair"
    | "high_chroma_tension";
  accentAreaCapPct: number;
  colorfulnessMax: number;
}

export interface ResolvedOrnament {
  allowGradients: boolean;
  allowDropShadows: boolean;
  allowEyebrowNumbers: boolean;
  maxHairlineWeights: 1 | 2;
}

export interface ResolvedSurfaceAndShape {
  depthGrammar:
    | "flat_hairline"
    | "tonal_stepped_surfaces"
    | "subtle_elevation"
    | "translucent_glass";
  maxDepthCuesPerSurface: 1 | 2;
  shapePosture:
    | "sharp_architectural"
    | "structured_moderate"
    | "soft_concentric_pill"
    | "contrasting_shape_tension";
  radiusScalePx: number[];
  ornament: ResolvedOrnament;
}

export interface ResolvedPacing {
  densityProfile: "compact_utility" | "balanced" | "spacious_editorial";
  densityAlternationMinCv: number;
  scanPattern:
    | "layer_cake_headings"
    | "z_focal_anchor"
    | "committed_longform";
  maxPrimaryCtasPerViewport: number;
}

export interface ResolvedMotionCharacter {
  physicsFamily:
    | "carbon_productive_bezier"
    | "carbon_expressive_bezier"
    | "m3_standard_spring"
    | "m3_expressive_spring"
    | "apple_smooth_spring"
    | "apple_snappy_spring";
  spatialDampingRange: [number, number];
  expressiveMomentsMax: number;
  pathGeometry:
    | "grid_orthogonal_staggered"
    | "shared_container_transform"
    | "free_organic";
  exitToEnterRatio: [number, number];
}

export interface ResolvedAntiDriftLocks {
  bannedPatterns: SlopPatternId[];
  exceptionBudget: number;
}

export interface ResolvedArtDirection {
  version: 1;
  meta: ResolvedArtDirectionMeta;
  spatial: ResolvedSpatialComposition;
  typography: ResolvedTypographicProgramme;
  color: ResolvedChromaticArchitecture;
  surface: ResolvedSurfaceAndShape;
  pacing: ResolvedPacing;
  motion: ResolvedMotionCharacter;
  antiDrift: ResolvedAntiDriftLocks;
  notes?: string[];
}

export type ArtDirectionPreset = Omit<
  ResolvedArtDirection,
  "version" | "meta" | "notes"
>;

export const POSTURE_PRESETS: Record<ArtDirectionPosture, ArtDirectionPreset> =
  {
    classical_swiss: {
      spatial: {
        gridProgramme: "12col_web",
        baseUnitPx: 8,
        gutterMode: "wide_32",
        figureGround: "ground_dominant_open",
        balanceStrategy: "asymmetric_strong_axis",
        vmeBalanceRange: [0.55, 0.8],
        activeNegativeSpaceMin: 0.45,
        emptyFieldPolicy: "optional",
        gridBreakBudget: 0,
      },
      typography: {
        maxTypeFamilies: 1,
        pairingArchetype: "single_family_grotesk",
        hierarchyLever: "weight_and_spacing_first",
        h1ToBodyMinRatio: 2.5,
        adjacentScaleMinRatio: 1.25,
        bodyMeasureCh: [55, 72],
        labelCase: "sentence_case_muted",
        tabularNumsOnData: true,
        opticalSizingAuto: true,
        textBoxTrim: true,
      },
      color: {
        polarity: "high_key_light",
        neutralTint: {
          mode: "pure_achromatic",
          chromaRange: [0, 0.005],
        },
        accentStrategy: "monochrome_plus_one",
        accentAreaCapPct: 5,
        colorfulnessMax: 30,
      },
      surface: {
        depthGrammar: "flat_hairline",
        maxDepthCuesPerSurface: 1,
        shapePosture: "sharp_architectural",
        radiusScalePx: [0, 2, 4],
        ornament: {
          allowGradients: false,
          allowDropShadows: false,
          allowEyebrowNumbers: false,
          maxHairlineWeights: 1,
        },
      },
      pacing: {
        densityProfile: "balanced",
        densityAlternationMinCv: 0.1,
        scanPattern: "layer_cake_headings",
        maxPrimaryCtasPerViewport: 1,
      },
      motion: {
        physicsFamily: "carbon_productive_bezier",
        spatialDampingRange: [0.9, 1],
        expressiveMomentsMax: 0,
        pathGeometry: "grid_orthogonal_staggered",
        exitToEnterRatio: [0.5, 0.7],
      },
      antiDrift: {
        bannedPatterns: [...SLOP_PATTERN_IDS],
        exceptionBudget: 1,
      },
    },

    editorial_print: {
      spatial: {
        gridProgramme: "12col_web",
        baseUnitPx: 8,
        gutterMode: "wide_32",
        figureGround: "ground_dominant_open",
        balanceStrategy: "asymmetric_strong_axis",
        vmeBalanceRange: [0.5, 0.8],
        activeNegativeSpaceMin: 0.5,
        emptyFieldPolicy: "required_min_1_per_spread",
        gridBreakBudget: 2,
      },
      typography: {
        maxTypeFamilies: 2,
        pairingArchetype: "serif_display_sans_ui",
        hierarchyLever: "family_and_case_contrast",
        h1ToBodyMinRatio: 3,
        adjacentScaleMinRatio: 1.333,
        bodyMeasureCh: [60, 75],
        labelCase: "small_caps_true",
        tabularNumsOnData: true,
        opticalSizingAuto: true,
        textBoxTrim: true,
      },
      color: {
        polarity: "high_key_light",
        neutralTint: {
          mode: "brand_tinted",
          chromaRange: [0.004, 0.012],
        },
        accentStrategy: "monochrome_plus_one",
        accentAreaCapPct: 6,
        colorfulnessMax: 35,
      },
      surface: {
        depthGrammar: "flat_hairline",
        maxDepthCuesPerSurface: 1,
        shapePosture: "sharp_architectural",
        radiusScalePx: [0, 2],
        ornament: {
          allowGradients: false,
          allowDropShadows: false,
          allowEyebrowNumbers: false,
          maxHairlineWeights: 2,
        },
      },
      pacing: {
        densityProfile: "spacious_editorial",
        densityAlternationMinCv: 0.2,
        scanPattern: "committed_longform",
        maxPrimaryCtasPerViewport: 1,
      },
      motion: {
        physicsFamily: "carbon_expressive_bezier",
        spatialDampingRange: [0.85, 1],
        expressiveMomentsMax: 1,
        pathGeometry: "shared_container_transform",
        exitToEnterRatio: [0.5, 0.75],
      },
      antiDrift: {
        bannedPatterns: [
          "side-tab-stripe",
          "glow-shadow",
          "gradient-text",
          "monotonous-spacing",
          "repeated-3col-cards",
        ],
        exceptionBudget: 2,
      },
    },

    expressive_consumer: {
      spatial: {
        gridProgramme: "12col_web",
        baseUnitPx: 8,
        gutterMode: "wide_32",
        figureGround: "balanced_50_50",
        balanceStrategy: "dynamic_moment_equilibrium",
        vmeBalanceRange: [0.4, 0.75],
        activeNegativeSpaceMin: 0.35,
        emptyFieldPolicy: "optional",
        gridBreakBudget: 2,
      },
      typography: {
        maxTypeFamilies: 2,
        pairingArchetype: "serif_display_sans_ui",
        hierarchyLever: "scale_jump_2x",
        h1ToBodyMinRatio: 3.5,
        adjacentScaleMinRatio: 1.333,
        bodyMeasureCh: [50, 70],
        labelCase: "sentence_case_muted",
        tabularNumsOnData: false,
        opticalSizingAuto: true,
        textBoxTrim: false,
      },
      color: {
        polarity: "section_alternating",
        neutralTint: {
          mode: "brand_tinted",
          chromaRange: [0.008, 0.02],
        },
        accentStrategy: "high_chroma_tension",
        accentAreaCapPct: 15,
        colorfulnessMax: 70,
      },
      surface: {
        depthGrammar: "tonal_stepped_surfaces",
        maxDepthCuesPerSurface: 2,
        shapePosture: "soft_concentric_pill",
        radiusScalePx: [8, 16, 24, 9999],
        ornament: {
          allowGradients: true,
          allowDropShadows: true,
          allowEyebrowNumbers: false,
          maxHairlineWeights: 1,
        },
      },
      pacing: {
        densityProfile: "balanced",
        densityAlternationMinCv: 0.25,
        scanPattern: "z_focal_anchor",
        maxPrimaryCtasPerViewport: 1,
      },
      motion: {
        physicsFamily: "m3_expressive_spring",
        spatialDampingRange: [0.6, 0.85],
        expressiveMomentsMax: 2,
        pathGeometry: "free_organic",
        exitToEnterRatio: [0.5, 0.75],
      },
      antiDrift: {
        bannedPatterns: [
          "side-tab-stripe",
          "glow-shadow",
          "repeated-3col-cards",
        ],
        exceptionBudget: 2,
      },
    },

    utilitarian_dense: {
      spatial: {
        gridProgramme: "16col_2x_carbon",
        baseUnitPx: 4,
        gutterMode: "narrow_16",
        figureGround: "figure_dominant_dense",
        balanceStrategy: "bilateral_symmetric",
        vmeBalanceRange: [0.7, 0.95],
        activeNegativeSpaceMin: 0.25,
        emptyFieldPolicy: "forbidden",
        gridBreakBudget: 0,
      },
      typography: {
        maxTypeFamilies: 2,
        pairingArchetype: "mono_technical_sans_body",
        hierarchyLever: "weight_and_spacing_first",
        h1ToBodyMinRatio: 1.6,
        adjacentScaleMinRatio: 1.2,
        bodyMeasureCh: [45, 70],
        labelCase: "uppercase_tracked_8pct",
        tabularNumsOnData: true,
        opticalSizingAuto: true,
        textBoxTrim: true,
      },
      color: {
        polarity: "high_key_light",
        neutralTint: {
          mode: "pure_achromatic",
          chromaRange: [0, 0.005],
        },
        accentStrategy: "monochrome_plus_one",
        accentAreaCapPct: 4,
        colorfulnessMax: 25,
      },
      surface: {
        depthGrammar: "tonal_stepped_surfaces",
        maxDepthCuesPerSurface: 1,
        shapePosture: "structured_moderate",
        radiusScalePx: [2, 4, 6],
        ornament: {
          allowGradients: false,
          allowDropShadows: false,
          allowEyebrowNumbers: false,
          maxHairlineWeights: 1,
        },
      },
      pacing: {
        densityProfile: "compact_utility",
        densityAlternationMinCv: 0,
        scanPattern: "layer_cake_headings",
        maxPrimaryCtasPerViewport: 1,
      },
      motion: {
        physicsFamily: "carbon_productive_bezier",
        spatialDampingRange: [0.95, 1],
        expressiveMomentsMax: 0,
        pathGeometry: "grid_orthogonal_staggered",
        exitToEnterRatio: [0.5, 0.6],
      },
      antiDrift: {
        bannedPatterns: [...SLOP_PATTERN_IDS],
        exceptionBudget: 0,
      },
    },

    controlled_antidesign: {
      spatial: {
        gridProgramme: "24col_gerstner",
        baseUnitPx: 4,
        gutterMode: "condensed_1_2",
        figureGround: "figure_dominant_dense",
        balanceStrategy: "dynamic_moment_equilibrium",
        vmeBalanceRange: [0.2, 0.7],
        activeNegativeSpaceMin: 0.3,
        emptyFieldPolicy: "optional",
        gridBreakBudget: 2,
      },
      typography: {
        maxTypeFamilies: 2,
        pairingArchetype: "mono_technical_sans_body",
        hierarchyLever: "family_and_case_contrast",
        h1ToBodyMinRatio: 4,
        adjacentScaleMinRatio: 1.5,
        bodyMeasureCh: [45, 65],
        labelCase: "uppercase_tracked_8pct",
        tabularNumsOnData: true,
        opticalSizingAuto: false,
        textBoxTrim: false,
      },
      color: {
        polarity: "low_key_dark",
        neutralTint: {
          mode: "complementary_tinted",
          chromaRange: [0.006, 0.02],
        },
        accentStrategy: "high_chroma_tension",
        accentAreaCapPct: 12,
        colorfulnessMax: 82,
      },
      surface: {
        depthGrammar: "flat_hairline",
        maxDepthCuesPerSurface: 1,
        shapePosture: "contrasting_shape_tension",
        radiusScalePx: [0, 9999],
        ornament: {
          allowGradients: false,
          allowDropShadows: false,
          allowEyebrowNumbers: true,
          maxHairlineWeights: 2,
        },
      },
      pacing: {
        densityProfile: "spacious_editorial",
        densityAlternationMinCv: 0.25,
        scanPattern: "z_focal_anchor",
        maxPrimaryCtasPerViewport: 2,
      },
      motion: {
        physicsFamily: "apple_snappy_spring",
        spatialDampingRange: [0.6, 0.9],
        expressiveMomentsMax: 2,
        pathGeometry: "free_organic",
        exitToEnterRatio: [0.5, 0.75],
      },
      antiDrift: {
        bannedPatterns: [
          "glow-shadow",
          "gradient-text",
          "repeated-3col-cards",
        ],
        exceptionBudget: 2,
      },
    },
  };

const MAYA_NOVELTY_DEFAULTS: Record<ArtDirectionPosture, number> = {
  classical_swiss: 0.2,
  editorial_print: 0.4,
  expressive_consumer: 0.6,
  utilitarian_dense: 0.15,
  controlled_antidesign: 0.7,
};

/**
 * Resolves an ArtDirectionFile by deep-merging overrides over the posture preset.
 */
export function resolveArtDirection(
  file: ArtDirectionFile
): ResolvedArtDirection {
  const posture = file.meta.posture;
  const preset = POSTURE_PRESETS[posture];

  const s = file.spatial;
  const ps = preset.spatial;
  const spatial: ResolvedSpatialComposition = {
    gridProgramme: s?.gridProgramme ?? ps.gridProgramme,
    baseUnitPx: s?.baseUnitPx ?? ps.baseUnitPx,
    gutterMode: s?.gutterMode ?? ps.gutterMode,
    figureGround: s?.figureGround ?? ps.figureGround,
    balanceStrategy: s?.balanceStrategy ?? ps.balanceStrategy,
    vmeBalanceRange: s?.vmeBalanceRange
      ? [s.vmeBalanceRange[0], s.vmeBalanceRange[1]]
      : [ps.vmeBalanceRange[0], ps.vmeBalanceRange[1]],
    activeNegativeSpaceMin:
      s?.activeNegativeSpaceMin ?? ps.activeNegativeSpaceMin,
    emptyFieldPolicy: s?.emptyFieldPolicy ?? ps.emptyFieldPolicy,
    gridBreakBudget: s?.gridBreakBudget ?? ps.gridBreakBudget,
  };

  const t = file.typography;
  const pt = preset.typography;
  const typography: ResolvedTypographicProgramme = {
    maxTypeFamilies: t?.maxTypeFamilies ?? pt.maxTypeFamilies,
    pairingArchetype: t?.pairingArchetype ?? pt.pairingArchetype,
    hierarchyLever: t?.hierarchyLever ?? pt.hierarchyLever,
    h1ToBodyMinRatio: t?.h1ToBodyMinRatio ?? pt.h1ToBodyMinRatio,
    adjacentScaleMinRatio: t?.adjacentScaleMinRatio ?? pt.adjacentScaleMinRatio,
    bodyMeasureCh: t?.bodyMeasureCh
      ? [t.bodyMeasureCh[0], t.bodyMeasureCh[1]]
      : [pt.bodyMeasureCh[0], pt.bodyMeasureCh[1]],
    labelCase: t?.labelCase ?? pt.labelCase,
    tabularNumsOnData: t?.tabularNumsOnData ?? pt.tabularNumsOnData,
    opticalSizingAuto: t?.opticalSizingAuto ?? pt.opticalSizingAuto,
    textBoxTrim: t?.textBoxTrim ?? pt.textBoxTrim,
  };

  const c = file.color;
  const pc = preset.color;
  const nt = c?.neutralTint;
  const pnt = pc.neutralTint;
  const hueDeg = nt?.hueDeg ?? pnt.hueDeg;
  const neutralTint: ResolvedNeutralTint = {
    mode: nt?.mode ?? pnt.mode,
    chromaRange: nt?.chromaRange
      ? [nt.chromaRange[0], nt.chromaRange[1]]
      : [pnt.chromaRange[0], pnt.chromaRange[1]],
    ...(hueDeg !== undefined ? { hueDeg } : {}),
  };
  const color: ResolvedChromaticArchitecture = {
    polarity: c?.polarity ?? pc.polarity,
    neutralTint,
    accentStrategy: c?.accentStrategy ?? pc.accentStrategy,
    accentAreaCapPct: c?.accentAreaCapPct ?? pc.accentAreaCapPct,
    colorfulnessMax: c?.colorfulnessMax ?? pc.colorfulnessMax,
  };

  const sf = file.surface;
  const psf = preset.surface;
  const orn = sf?.ornament;
  const porn = psf.ornament;
  const surface: ResolvedSurfaceAndShape = {
    depthGrammar: sf?.depthGrammar ?? psf.depthGrammar,
    maxDepthCuesPerSurface:
      sf?.maxDepthCuesPerSurface ?? psf.maxDepthCuesPerSurface,
    shapePosture: sf?.shapePosture ?? psf.shapePosture,
    radiusScalePx: sf?.radiusScalePx
      ? [...sf.radiusScalePx]
      : [...psf.radiusScalePx],
    ornament: {
      allowGradients: orn?.allowGradients ?? porn.allowGradients,
      allowDropShadows: orn?.allowDropShadows ?? porn.allowDropShadows,
      allowEyebrowNumbers: orn?.allowEyebrowNumbers ?? porn.allowEyebrowNumbers,
      maxHairlineWeights: orn?.maxHairlineWeights ?? porn.maxHairlineWeights,
    },
  };

  const p = file.pacing;
  const pp = preset.pacing;
  const pacing: ResolvedPacing = {
    densityProfile: p?.densityProfile ?? pp.densityProfile,
    densityAlternationMinCv:
      p?.densityAlternationMinCv ?? pp.densityAlternationMinCv,
    scanPattern: p?.scanPattern ?? pp.scanPattern,
    maxPrimaryCtasPerViewport:
      p?.maxPrimaryCtasPerViewport ?? pp.maxPrimaryCtasPerViewport,
  };

  const m = file.motion;
  const pm = preset.motion;
  const motion: ResolvedMotionCharacter = {
    physicsFamily: m?.physicsFamily ?? pm.physicsFamily,
    spatialDampingRange: m?.spatialDampingRange
      ? [m.spatialDampingRange[0], m.spatialDampingRange[1]]
      : [pm.spatialDampingRange[0], pm.spatialDampingRange[1]],
    expressiveMomentsMax: m?.expressiveMomentsMax ?? pm.expressiveMomentsMax,
    pathGeometry: m?.pathGeometry ?? pm.pathGeometry,
    exitToEnterRatio: m?.exitToEnterRatio
      ? [m.exitToEnterRatio[0], m.exitToEnterRatio[1]]
      : [pm.exitToEnterRatio[0], pm.exitToEnterRatio[1]],
  };

  const ad = file.antiDrift;
  const pad = preset.antiDrift;
  const antiDrift: ResolvedAntiDriftLocks = {
    bannedPatterns: ad?.bannedPatterns
      ? [...ad.bannedPatterns]
      : [...pad.bannedPatterns],
    exceptionBudget: ad?.exceptionBudget ?? pad.exceptionBudget,
  };

  return {
    version: 1,
    meta: {
      posture,
      metaphor: file.meta.metaphor ?? "",
      mayaNoveltyBudget:
        file.meta.mayaNoveltyBudget ?? MAYA_NOVELTY_DEFAULTS[posture],
    },
    spatial,
    typography,
    color,
    surface,
    pacing,
    motion,
    antiDrift,
    ...(file.notes !== undefined ? { notes: [...file.notes] } : {}),
  };
}

const ACCENT_STRATEGY_MAX: Record<
  ResolvedChromaticArchitecture["accentStrategy"],
  number
> = {
  monochrome_plus_one: 1,
  analogous_pair: 2,
  high_chroma_tension: 3,
};

const DENSITY_MIN_WHITESPACE: Record<ResolvedPacing["densityProfile"], number> =
  {
    compact_utility: 0.3,
    balanced: 0.4,
    spacious_editorial: 0.5,
  };

/**
 * Compiles resolved art direction constraints into unset fields of a GuardrailsFile.
 * Explicit guardrails values always take precedence; input is never mutated.
 */
export function compileArtDirectionToGuardrails(
  guardrails: GuardrailsFile,
  file: ArtDirectionFile
): GuardrailsFile {
  const resolved = resolveArtDirection(file);

  const fonts: GuardrailsFonts = {
    ...(guardrails.fonts ?? {}),
    ...(guardrails.fonts?.allowedFamilies !== undefined
      ? { allowedFamilies: [...guardrails.fonts.allowedFamilies] }
      : {}),
    maxFamilies:
      guardrails.fonts?.maxFamilies !== undefined
        ? guardrails.fonts.maxFamilies
        : resolved.typography.maxTypeFamilies,
  };

  const nonPillRadii = resolved.surface.radiusScalePx.filter((v) => v < 9999);

  const allowedPx =
    guardrails.radius?.allowedPx !== undefined
      ? [...guardrails.radius.allowedPx]
      : nonPillRadii;

  let maxPx = guardrails.radius?.maxPx;
  if (maxPx === undefined && nonPillRadii.length > 0) {
    maxPx = Math.max(...nonPillRadii);
  }

  const radius: GuardrailsRadius = {
    ...(guardrails.radius ?? {}),
    allowedPx,
    ...(maxPx !== undefined ? { maxPx } : {}),
  };

  const nt = resolved.color.neutralTint;
  const isTinted =
    nt.mode === "brand_tinted" || nt.mode === "complementary_tinted";

  const neutralChroma =
    guardrails.color?.neutralChroma !== undefined
      ? ([
          guardrails.color.neutralChroma[0],
          guardrails.color.neutralChroma[1],
        ] as [number, number])
      : isTinted
        ? ([nt.chromaRange[0], nt.chromaRange[1]] as [number, number])
        : undefined;

  let neutralHueDeg = guardrails.color?.neutralHueDeg;
  if (neutralHueDeg === undefined && isTinted && nt.hueDeg !== undefined) {
    neutralHueDeg =
      nt.mode === "complementary_tinted"
        ? (nt.hueDeg + 180) % 360
        : nt.hueDeg;
  }

  const forbidPureBlackWhite =
    guardrails.color?.forbidPureBlackWhite !== undefined
      ? guardrails.color.forbidPureBlackWhite
      : isTinted
        ? true
        : undefined;

  const maxVividAreaPct =
    guardrails.color?.maxVividAreaPct !== undefined
      ? guardrails.color.maxVividAreaPct
      : resolved.color.accentAreaCapPct;

  const maxColorfulness =
    guardrails.color?.maxColorfulness !== undefined
      ? guardrails.color.maxColorfulness
      : resolved.color.colorfulnessMax;

  const color: GuardrailsColor = {
    ...(guardrails.color ?? {}),
    maxAccents:
      guardrails.color?.maxAccents !== undefined
        ? guardrails.color.maxAccents
        : ACCENT_STRATEGY_MAX[resolved.color.accentStrategy],
    ...(neutralChroma !== undefined ? { neutralChroma } : {}),
    ...(neutralHueDeg !== undefined ? { neutralHueDeg } : {}),
    ...(forbidPureBlackWhite !== undefined ? { forbidPureBlackWhite } : {}),
    maxVividAreaPct,
    maxColorfulness,
  };

  const layout: GuardrailsLayout = {
    ...(guardrails.layout ?? {}),
    ...(guardrails.layout?.profiles !== undefined
      ? {
          profiles: {
            ...(guardrails.layout.profiles.marketing !== undefined
              ? { marketing: { ...guardrails.layout.profiles.marketing } }
              : {}),
            ...(guardrails.layout.profiles.dashboard !== undefined
              ? { dashboard: { ...guardrails.layout.profiles.dashboard } }
              : {}),
            ...(guardrails.layout.profiles.mobile !== undefined
              ? { mobile: { ...guardrails.layout.profiles.mobile } }
              : {}),
          },
        }
      : {}),
    minWhitespaceRatio:
      guardrails.layout?.minWhitespaceRatio !== undefined
        ? guardrails.layout.minWhitespaceRatio
        : DENSITY_MIN_WHITESPACE[resolved.pacing.densityProfile],
  };

  const forbid: GuardrailsForbidEntry[] = guardrails.forbid
    ? guardrails.forbid.map((entry) => ({ ...entry }))
    : [];

  if (
    !resolved.surface.ornament.allowGradients &&
    !forbid.some((entry) => entry.id === "gradient")
  ) {
    forbid.push({
      id: "gradient",
      description: "Art direction forbids gradients.",
      severity: "error",
    });
  }

  if (
    !resolved.surface.ornament.allowDropShadows &&
    !forbid.some((entry) => entry.id === "box-shadow")
  ) {
    forbid.push({
      id: "box-shadow",
      description: "Art direction forbids drop shadows.",
      pattern: "box-shadow\\s*:\\s*(?!none)[^;]*\\d",
      severity: "warning",
    });
  }

  const compiledNote = `Compiled from art direction posture ${resolved.meta.posture}.`;
  const notes = guardrails.notes ? [...guardrails.notes] : [];
  if (!notes.includes(compiledNote)) {
    notes.push(compiledNote);
  }

  return {
    version: guardrails.version,
    fonts,
    radius,
    color,
    layout,
    ...(forbid.length > 0 || guardrails.forbid !== undefined
      ? { forbid }
      : {}),
    notes,
  };
}

export const POSTURE_PART_EXCLUSIONS: Record<
  ArtDirectionPosture,
  Partial<Record<LandingPartName, readonly string[]>>
> = {
  classical_swiss: {
    nav: ["bar-split"],
    rhythm: ["centred", "bands"],
    button: ["solid-pill", "text-arrow"],
  },
  editorial_print: {
    rhythm: ["alternating", "bands"],
    button: ["solid-pill"],
  },
  expressive_consumer: {
    nav: ["rail"],
    rhythm: ["editorial"],
  },
  utilitarian_dense: {
    footer: ["wordmark"],
    rhythm: ["alternating", "bands"],
    button: ["solid-pill"],
  },
  controlled_antidesign: {
    rhythm: ["centred", "alternating"],
    button: ["solid-pill", "solid-square"],
  },
};

export const SHAPE_PART_EXCLUSIONS: Record<
  ResolvedSurfaceAndShape["shapePosture"],
  Partial<Record<LandingPartName, readonly string[]>>
> = {
  sharp_architectural: {
    button: ["solid-pill"],
  },
  structured_moderate: {},
  soft_concentric_pill: {
    button: ["solid-square"],
  },
  contrasting_shape_tension: {},
};

/**
 * Returns the landing part option IDs compatible with the art direction's posture and shape posture.
 * Falls back to the full option list for any part whose exclusions would leave zero options.
 */
export function allowedLandingOptions(
  file: ArtDirectionFile,
  kind: BriefKind
): Record<LandingPartName, string[]> {
  const resolved = resolveArtDirection(file);
  const postureExclusions = POSTURE_PART_EXCLUSIONS[resolved.meta.posture];
  const shapeExclusions = SHAPE_PART_EXCLUSIONS[resolved.surface.shapePosture];

  const allowed = {} as Record<LandingPartName, string[]>;
  for (const part of LANDING_PART_NAMES) {
    const allIds = partOptions(part, kind).map((opt) => opt.id);
    const excluded = new Set<string>([
      ...(postureExclusions[part] ?? []),
      ...(shapeExclusions[part] ?? []),
    ]);
    const filtered = allIds.filter((id) => !excluded.has(id));
    allowed[part] = filtered.length > 0 ? filtered : allIds;
  }

  return allowed;
}
