import { z } from "zod";
import { FontVoiceSchema } from "../fonts/schema.js";

export const IconLibraryIdSchema = z.enum([
  "neat",
  "lucide",
  "phosphor",
  "hugeicons",
  "iconoir",
  "tabler",
  "lineicons",
]);
export type IconLibraryId = z.infer<typeof IconLibraryIdSchema>;

/** How a style draws: open strokes, solid fills, two tones, or a bulk (tinted fill with a solid detail). */
export const IconStyleKindSchema = z.enum(["stroke", "fill", "duotone", "bulk"]);
export type IconStyleKind = z.infer<typeof IconStyleKindSchema>;

export const IconCornersSchema = z.enum(["rounded", "sharp"]);
export type IconCorners = z.infer<typeof IconCornersSchema>;

export const IconFrameworkSchema = z.enum([
  "react",
  "vue",
  "svelte",
  "react-native",
  "static",
]);
export type IconFramework = z.infer<typeof IconFrameworkSchema>;

export const IconStyleSchema = z.object({
  id: z.string().min(1),
  kind: IconStyleKindSchema,
  corners: IconCornersSchema,
  /** Stroke width in px at the 24px grid. Fill styles carry the equivalent visual line weight. */
  strokeWidth: z.number().positive(),
  /** Whether the stroke width can be changed without redrawing (true SVG strokes). */
  strokeAdjustable: z.boolean(),
  count: z.number().int().nonnegative(),
});
export type IconStyle = z.infer<typeof IconStyleSchema>;

export const IconLibrarySchema = z.object({
  id: IconLibraryIdSchema,
  name: z.string().min(1),
  homepage: z.string().url(),
  license: z.object({
    id: z.string().min(1),
    /** Free for commercial use in a product. */
    commercial: z.boolean(),
    notes: z.string(),
  }),
  source: z.object({
    package: z.string().min(1),
    version: z.string().min(1),
    tarball: z.string().url(),
    integrity: z.string().startsWith("sha512-"),
  }),
  grid: z.number().int().positive(),
  styles: z.array(IconStyleSchema).min(1),
  voice: z.array(FontVoiceSchema).min(1),
  packages: z.partialRecord(IconFrameworkSchema, z.string().min(1)),
  notes: z.string(),
});
export type IconLibrary = z.infer<typeof IconLibrarySchema>;

export const IconEntrySchema = z.object({
  name: z.string().min(1),
  style: z.string().min(1),
  /** Path from the project root, e.g. design/icons/outline/house.svg. */
  file: z.string().min(1),
  usage: z.string().optional(),
  /** Set for icons drawn with icons_create instead of taken from the library. */
  custom: z
    .object({
      description: z.string().min(1),
      /** Searches run in the library that found no fitting icon. */
      queries: z.array(z.string().min(1)).min(1),
      basedOn: z.string().optional(),
      createdAt: z.string(),
      /** Measured when created, with the library's range where known. */
      metrics: z
        .object({
          extent: z.number(),
          coverage: z.number(),
          balance: z.tuple([z.number(), z.number()]).nullable(),
          minGap: z.number().nullable(),
          library: z
            .object({
              extent: z.number(),
              coverage: z.tuple([z.number(), z.number()]).optional(),
            })
            .optional(),
        })
        .optional(),
    })
    .optional(),
});
export type IconEntry = z.infer<typeof IconEntrySchema>;

export const IconsFileSchema = z.object({
  version: z.literal(1),
  library: IconLibraryIdSchema,
  /** Default style for every icon. */
  style: z.string().min(1),
  /** Style for selected or active states (filled tab bar icons), when the product needs one. */
  activeStyle: z.string().min(1).optional(),
  strokeWidth: z.number().positive(),
  sizes: z.array(z.number().int().positive()).min(1),
  source: z.object({ package: z.string(), version: z.string() }),
  license: z.string(),
  score: z.number(),
  verdict: z.enum(["accept", "warn", "reject"]),
  reasons: z.array(z.string()),
  rationale: z.string().min(1),
  icons: z.array(IconEntrySchema),
  setAt: z.string(),
});
export type IconsFile = z.infer<typeof IconsFileSchema>;
