import { z } from "zod";
import { FontVoiceSchema } from "../fonts/schema.js";

/** Curated libraries, scored by default; any other id is an Iconify prefix. */
export const CURATED_ICON_LIBRARY_IDS = ["neat", "lucide", "phosphor", "hugeicons", "iconoir", "tabler", "lineicons"] as const;

/** A curated library id or an Iconify collection prefix (lowercase words and digits joined by hyphens). */
export const IconLibraryIdSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "lowercase words joined by hyphens");
export type IconLibraryId = z.infer<typeof IconLibraryIdSchema>;

/** Where a library comes from: the curated catalog, an Iconify collection, files the user uploaded, or icons drawn for the product. */
export const IconLibraryOriginSchema = z.enum(["curated", "iconify", "upload", "custom"]);
export type IconLibraryOrigin = z.infer<typeof IconLibraryOriginSchema>;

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
  /** Corners measured from outlines rather than read from stroke caps and joins. */
  cornersEstimated: z.boolean().optional(),
  /** Sharp styles that use one line end only; absent allows butt or square. */
  caps: z.enum(["butt", "square"]).optional(),
});
export type IconStyle = z.infer<typeof IconStyleSchema>;

export const IconLibrarySchema = z.object({
  id: IconLibraryIdSchema,
  /** Absent for curated libraries. */
  origin: IconLibraryOriginSchema.optional(),
  name: z.string().min(1),
  homepage: z.string().url(),
  license: z.object({
    id: z.string().min(1),
    /** Free for commercial use in a product. */
    commercial: z.boolean(),
    notes: z.string(),
    url: z.string().optional(),
  }),
  source: z.object({
    package: z.string().min(1),
    version: z.string().min(1),
    tarball: z.string().url(),
    integrity: z.string().startsWith("sha512-"),
  }),
  grid: z.number().int().positive(),
  styles: z.array(IconStyleSchema).min(1),
  /** Curated libraries carry voice tags; measured Iconify sets have none. */
  voice: z.array(FontVoiceSchema),
  packages: z.partialRecord(IconFrameworkSchema, z.string().min(1)),
  notes: z.string(),
});
export type IconLibrary = z.infer<typeof IconLibrarySchema>;

export const IconEntrySchema = z.object({
  name: z.string().min(1),
  style: z.string().min(1),
  /** Secondary set the icon comes from; absent for the primary library and custom icons. */
  set: IconLibraryIdSchema.optional(),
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

/** Identifies an entry across sets and styles: "name|style", or "set:name|style" for a secondary set. */
export function iconEntryKey(entry: Pick<IconEntry, "name" | "style" | "set">): string {
  return `${entry.set ? `${entry.set}:` : ""}${entry.name}|${entry.style}`;
}

/** What a chosen style draws like, kept in icons.json so checks work without the library. */
export const IconStyleSnapshotSchema = IconStyleSchema.pick({
  kind: true,
  corners: true,
  strokeWidth: true,
  strokeAdjustable: true,
  cornersEstimated: true,
  caps: true,
});
export type IconStyleSnapshot = z.infer<typeof IconStyleSnapshotSchema>;

export const IconLicenseStatusSchema = z.enum(["allowed", "attribution", "approved"]);
export type IconLicenseStatus = z.infer<typeof IconLicenseStatusSchema>;

/** A set used beside the primary library for icons it lacks, accepted because its measured style matches. */
export const IconSecondarySetSchema = z.object({
  library: IconLibraryIdSchema,
  origin: IconLibraryOriginSchema.optional(),
  name: z.string().optional(),
  style: z.string().min(1),
  /** Line weight its icons are rendered at: the primary's when the stroke is adjustable, else its own. */
  strokeWidth: z.number().positive(),
  source: z.object({
    package: z.string(),
    version: z.string(),
    tarball: z.string().url().optional(),
    integrity: z.string().startsWith("sha512-").optional(),
  }),
  styles: z.record(z.string(), IconStyleSnapshotSchema).optional(),
  license: z.string(),
  licenseStatus: IconLicenseStatusSchema.optional(),
  licenseUrl: z.string().optional(),
  obligations: z.array(z.string()).optional(),
  /** Each measurement compared with the primary style when the set was accepted. */
  match: z.array(z.string()),
});
export type IconSecondarySet = z.infer<typeof IconSecondarySetSchema>;

export const IconsFileSchema = z.object({
  version: z.literal(1),
  library: IconLibraryIdSchema,
  origin: IconLibraryOriginSchema.optional(),
  /** Display name of the library. */
  name: z.string().optional(),
  /** Default style for every icon. */
  style: z.string().min(1),
  /** Style for selected or active states (filled tab bar icons), when the product needs one. */
  activeStyle: z.string().min(1).optional(),
  strokeWidth: z.number().positive(),
  sizes: z.array(z.number().int().positive()).min(1),
  /** Iconify sets are pinned by tarball and integrity when chosen and checked on every load. */
  source: z.object({
    package: z.string(),
    version: z.string(),
    tarball: z.string().url().optional(),
    integrity: z.string().startsWith("sha512-").optional(),
  }),
  /** The default and active styles as measured or catalogued when chosen. */
  styles: z.record(z.string(), IconStyleSnapshotSchema).optional(),
  license: z.string(),
  licenseStatus: IconLicenseStatusSchema.optional(),
  licenseUrl: z.string().optional(),
  /** What the license asks of the product, such as credits. */
  obligations: z.array(z.string()).optional(),
  score: z.number(),
  verdict: z.enum(["accept", "warn", "reject"]),
  reasons: z.array(z.string()),
  rationale: z.string().min(1),
  /** Sets whose icons fill gaps in the primary library; each matched its measured style. */
  secondary: z.array(IconSecondarySetSchema).optional(),
  icons: z.array(IconEntrySchema),
  setAt: z.string(),
});
export type IconsFile = z.infer<typeof IconsFileSchema>;

/** A license that needs the user's approval before icons_set uses the set. */
export const IconLicenseRequestSchema = z.object({
  library: IconLibraryIdSchema,
  name: z.string(),
  package: z.string(),
  version: z.string(),
  license: z.string(),
  licenseUrl: z.string().optional(),
  reason: z.string(),
  obligations: z.array(z.string()),
  requestedAt: z.string(),
});
export type IconLicenseRequest = z.infer<typeof IconLicenseRequestSchema>;
