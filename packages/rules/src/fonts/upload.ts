import { z } from "zod";
import { DetectedLicenseIdSchema } from "./custom.js";
import {
  FontAxisSchema,
  FontClassSchema,
  FontMetricsSchema,
  FontRoleSchema,
  FontStyleSchema,
  FontVoiceSchema,
} from "./schema.js";
import type { FontRecord } from "./schema.js";

export const UPLOAD_ID_PREFIX = "upload:";

export const UploadFormatSchema = z.enum(["ttf", "otf", "woff2"]);
export type UploadFormat = z.infer<typeof UploadFormatSchema>;

export const UploadFileSchema = z.object({
  /** Repo-relative WOFF2 served to pages. */
  path: z.string().min(1),
  /** Repo-relative copy of the file as uploaded. */
  original: z.string().min(1),
  format: UploadFormatSchema,
  style: z.enum(["normal", "italic"]),
  /** CSS font-weight: "400", or "100 900" for a variable wght axis. */
  weight: z.string().min(1),
  /** glyf (TrueType) or cff outlines. */
  outlines: z.enum(["truetype", "cff"]),
});
export type UploadFile = z.infer<typeof UploadFileSchema>;

export const UploadLicenseSchema = z.object({
  id: DetectedLicenseIdSchema,
  rfn: z.array(z.string()),
  evidence: z.array(z.string()),
  modifiable: z.boolean(),
  embeddable: z.boolean(),
  fsType: z.number().int(),
  warnings: z.array(z.string()),
  /** Repo-relative license text written from the name table. */
  file: z.string().min(1),
});
export type UploadLicense = z.infer<typeof UploadLicenseSchema>;

export const UploadMetaSchema = z.object({
  class: FontClassSchema,
  roles: z.array(FontRoleSchema).min(1),
  voice: z.array(FontVoiceSchema).min(1),
  notes: z.string(),
});
export type UploadMeta = z.infer<typeof UploadMetaSchema>;

export const UploadMeasuredSchema = z.object({
  designer: z.string(),
  version: z.string(),
  axes: z.array(FontAxisSchema),
  styles: z.array(FontStyleSchema),
  weightRange: z.tuple([z.number(), z.number()]),
  hasItalic: z.boolean(),
  metrics: FontMetricsSchema,
  features: z.array(z.string()),
  subsets: z.array(z.string()),
});
export type UploadMeasured = z.infer<typeof UploadMeasuredSchema>;

export const UploadRecordSchema = z.object({
  /** "upload:<slug>" */
  id: z.string().startsWith(UPLOAD_ID_PREFIX),
  family: z.string().min(1),
  dir: z.string().min(1),
  files: z.array(UploadFileSchema).min(1),
  license: UploadLicenseSchema,
  /** Class, roles and voice, set by the agent; null until then. */
  meta: UploadMetaSchema.nullable(),
  measured: UploadMeasuredSchema,
  via: z.enum(["tool", "canvas"]),
  uploadedAt: z.string(),
});
export type UploadRecord = z.infer<typeof UploadRecordSchema>;

export const UploadsFileSchema = z.object({
  version: z.literal(1),
  uploads: z.array(UploadRecordSchema),
});
export type UploadsFile = z.infer<typeof UploadsFileSchema>;

/** Fields pairing reads; catalog records and described uploads both have them. */
export type PairingFont = Pick<
  FontRecord,
  | "id"
  | "family"
  | "class"
  | "roles"
  | "voice"
  | "designer"
  | "axes"
  | "styles"
  | "weightRange"
  | "hasItalic"
  | "metrics"
  | "features"
  | "subsets"
>;

/** Pairing view of an upload; null until the agent described it. */
export function uploadPairingFont(upload: UploadRecord): PairingFont | null {
  if (!upload.meta) return null;
  return {
    id: upload.id,
    family: upload.family,
    class: upload.meta.class,
    roles: upload.meta.roles,
    voice: upload.meta.voice,
    designer: upload.measured.designer,
    axes: upload.measured.axes,
    styles: upload.measured.styles,
    weightRange: upload.measured.weightRange,
    hasItalic: upload.measured.hasItalic,
    metrics: upload.measured.metrics,
    features: upload.measured.features,
    subsets: upload.measured.subsets,
  };
}

/** Why an upload cannot be used as-is on the web, or null when it can. */
export function uploadUseBlocker(
  upload: UploadRecord,
  licenseConfirmed: boolean
): string | null {
  if (!upload.license.embeddable) {
    return `${upload.family}: the font's fsType forbids web embedding.`;
  }
  if (upload.license.modifiable) return null;
  if (!licenseConfirmed) {
    return `${upload.family}: license is ${upload.license.id}. Ask the user to confirm they hold a web-font license, then pass licenseConfirmed: true.`;
  }
  return null;
}
