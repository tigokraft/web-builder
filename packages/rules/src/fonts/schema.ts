import { z } from "zod";
import { CustomizeOperationSchema } from "./custom.js";

export const FontClassSchema = z.enum([
  "humanist-sans",
  "geometric-sans",
  "neo-grotesque",
  "grotesque",
  "transitional-serif",
  "old-style-serif",
  "didone",
  "slab-serif",
  "glyphic",
  "mono",
  "display",
  "script",
]);
export type FontClass = z.infer<typeof FontClassSchema>;

export const FontRoleSchema = z.enum(["text", "ui", "display", "mono", "data"]);
export type FontRole = z.infer<typeof FontRoleSchema>;

export const FontVoiceSchema = z.enum([
  "neutral",
  "technical",
  "friendly",
  "editorial",
  "elegant",
  "warm",
  "playful",
  "authoritative",
  "calm",
  "bold",
  "retro",
  "literary",
  "geometric",
  "humanist",
]);
export type FontVoice = z.infer<typeof FontVoiceSchema>;

export const CuratedFontSchema = z.object({
  id: z.string().min(1),
  family: z.string().min(1),
  dir: z.string().min(1),
  class: FontClassSchema,
  roles: z.array(FontRoleSchema).min(1),
  voice: z.array(FontVoiceSchema).min(1),
  notes: z.string(),
});
export type CuratedFont = z.infer<typeof CuratedFontSchema>;

export const CuratedFileSchema = z.object({
  version: z.literal(1),
  families: z.array(CuratedFontSchema),
});
export type CuratedFile = z.infer<typeof CuratedFileSchema>;

export const FontLicenseSchema = z.object({
  id: z.enum(["OFL-1.1", "Apache-2.0", "UFL-1.0"]),
  rfn: z.array(z.string()),
});
export type FontLicense = z.infer<typeof FontLicenseSchema>;

export const FontAxisSchema = z.object({
  tag: z.string().min(1),
  min: z.number(),
  default: z.number(),
  max: z.number(),
});
export type FontAxis = z.infer<typeof FontAxisSchema>;

export const FontStyleSchema = z.object({
  weight: z.number(),
  italic: z.boolean(),
});
export type FontStyle = z.infer<typeof FontStyleSchema>;

export const FontMetricsSchema = z.object({
  unitsPerEm: z.number().positive(),
  xHeightRatio: z.number().positive(),
  capHeightRatio: z.number().positive(),
  avgCharWidthRatio: z.number().positive(),
  widthClass: z.number(),
});
export type FontMetrics = z.infer<typeof FontMetricsSchema>;

export const FontFileSchema = z.object({
  filename: z.string().min(1),
  style: z.string(),
  weight: z.number(),
  italic: z.boolean(),
});
export type FontFile = z.infer<typeof FontFileSchema>;

export const FontProvenanceSchema = z.object({
  commit: z.string(),
  fetchedAt: z.string(),
});
export type FontProvenance = z.infer<typeof FontProvenanceSchema>;

export const FontRecordSchema = CuratedFontSchema.extend({
  license: FontLicenseSchema,
  designer: z.string(),
  category: z.string(),
  axes: z.array(FontAxisSchema),
  styles: z.array(FontStyleSchema),
  weightRange: z.tuple([z.number(), z.number()]),
  hasItalic: z.boolean(),
  metrics: FontMetricsSchema,
  features: z.array(z.string()),
  subsets: z.array(z.string()),
  files: z.array(FontFileSchema),
  provenance: FontProvenanceSchema,
});
export type FontRecord = z.infer<typeof FontRecordSchema>;

export const CatalogFileSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string(),
  families: z.array(FontRecordSchema),
});
export type CatalogFile = z.infer<typeof CatalogFileSchema>;

export const FontPickFileSchema = z.object({
  path: z.string().min(1),
  style: z.enum(["normal", "italic"]),
  weight: z.string().min(1),
  unicodeRange: z.string().optional(),
});
export type FontPickFile = z.infer<typeof FontPickFileSchema>;

export const FontCustomizationSchema = z.object({
  /** The pick this family was derived from. */
  from: z.object({
    id: z.string().min(1),
    family: z.string().min(1),
    source: z.enum(["catalog", "upload"]),
    files: z.array(FontPickFileSchema),
  }),
  /** Operations in the order they ran. */
  operations: z.array(CustomizeOperationSchema).min(1),
  changesFile: z.string().min(1),
  provenanceFile: z.string().min(1),
  customizedAt: z.string(),
});
export type FontCustomization = z.infer<typeof FontCustomizationSchema>;

export const FontPickSchema = z.object({
  id: z.string().min(1),
  family: z.string().min(1),
  fallback: z.string().min(1),
  files: z.array(FontPickFileSchema),
  license: z.object({
    id: z.string().min(1),
    file: z.string().min(1),
  }),
  /** Absent means catalog. */
  source: z.enum(["catalog", "upload", "custom"]).optional(),
  customized: FontCustomizationSchema.optional(),
  /** Set for uploads whose license is not OFL, Apache or UFL. */
  licenseWarning: z.string().optional(),
  /** The user confirmed a web-font license for a proprietary or unknown upload. */
  licenseConfirmed: z.boolean().optional(),
});
export type FontPick = z.infer<typeof FontPickSchema>;

export const FontsFileSchema = z.object({
  version: z.literal(1),
  selection: z.object({
    heading: FontPickSchema,
    body: FontPickSchema,
    mono: FontPickSchema.optional(),
  }),
  pairing: z.object({
    score: z.number(),
    verdict: z.enum(["accept", "warn", "reject"]),
    reasons: z.array(z.string()),
    sizeAdjust: z.number().optional(),
  }),
  rationale: z.string(),
  setAt: z.string(),
});
export type FontsFile = z.infer<typeof FontsFileSchema>;
