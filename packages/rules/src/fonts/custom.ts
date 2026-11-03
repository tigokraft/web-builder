import { z } from "zod";

const AXIS_TAG = /^[A-Za-z0-9]{4}$/;
const FEATURE_TAG = /^[a-z0-9]{4}$/;

export const AxisRangeSchema = z
  .object({
    min: z.number(),
    max: z.number(),
    default: z.number().optional(),
  })
  .refine((r) => r.min <= r.max, { message: "min must not exceed max" })
  .refine(
    (r) => r.default === undefined || (r.min <= r.default && r.default <= r.max),
    { message: "default must lie between min and max" }
  );
export type AxisRange = z.infer<typeof AxisRangeSchema>;

/** A number pins the axis; a range narrows it. */
export const AxisSettingSchema = z.union([z.number(), AxisRangeSchema]);
export type AxisSetting = z.infer<typeof AxisSettingSchema>;

export const InstanceOperationSchema = z.object({
  op: z.literal("instance"),
  axes: z
    .record(
      z.string().regex(AXIS_TAG, "axis tags are 4 letters or digits, e.g. wght"),
      AxisSettingSchema
    )
    .refine((a) => Object.keys(a).length > 0, { message: "name at least one axis" }),
});
export type InstanceOperation = z.infer<typeof InstanceOperationSchema>;

export const FreezeOperationSchema = z.object({
  op: z.literal("freeze"),
  features: z
    .array(z.string().regex(FEATURE_TAG, "feature tags are 4 lowercase letters or digits, e.g. tnum"))
    .min(1),
  script: z.string().regex(/^[a-zA-Z0-9 ]{4}$/).optional(),
  language: z.string().regex(/^[a-zA-Z0-9 ]{4}$/).optional(),
});
export type FreezeOperation = z.infer<typeof FreezeOperationSchema>;

export const SubsetOperationSchema = z
  .object({
    op: z.literal("subset"),
    subsets: z.array(z.string().min(1)).optional(),
    unicodeRanges: z.array(z.string().min(1)).optional(),
    text: z.string().optional(),
  })
  .refine(
    (s) =>
      (s.subsets?.length ?? 0) > 0 ||
      (s.unicodeRanges?.length ?? 0) > 0 ||
      (s.text ?? "").length > 0,
    { message: "subset needs subsets, unicodeRanges or text" }
  );
export type SubsetOperation = z.infer<typeof SubsetOperationSchema>;

/** Sidebearing deltas in thousandths of an em. */
export const SidebearingSchema = z.object({
  left: z.number().int().min(-500).max(500).optional(),
  right: z.number().int().min(-500).max(500).optional(),
});
export type Sidebearing = z.infer<typeof SidebearingSchema>;

export const SpacingOperationSchema = z
  .object({
    op: z.literal("spacing"),
    /** Thousandths of an em added per glyph, split over both sidebearings. */
    tracking: z.number().int().min(-200).max(500).optional(),
    sidebearings: z
      .record(
        z.string().refine((c) => [...c].length === 1, {
          message: "sidebearing keys are single characters",
        }),
        SidebearingSchema
      )
      .optional(),
  })
  .refine(
    (s) =>
      (s.tracking !== undefined && s.tracking !== 0) ||
      Object.keys(s.sidebearings ?? {}).length > 0,
    { message: "spacing needs a non-zero tracking or sidebearings" }
  );
export type SpacingOperation = z.infer<typeof SpacingOperationSchema>;

export const CustomizeOperationSchema = z.discriminatedUnion("op", [
  InstanceOperationSchema,
  FreezeOperationSchema,
  SubsetOperationSchema,
  SpacingOperationSchema,
]);
export type CustomizeOperation = z.infer<typeof CustomizeOperationSchema>;

/** The order the pipeline runs operations in, whatever order they are given. */
export const OPERATION_ORDER: readonly CustomizeOperation["op"][] = [
  "instance",
  "freeze",
  "subset",
  "spacing",
];

export const CustomizeOperationsSchema = z
  .array(CustomizeOperationSchema)
  .min(1)
  .refine((ops) => new Set(ops.map((o) => o.op)).size === ops.length, {
    message: "each operation may appear once",
  });

/** Operations sorted into pipeline order. */
export function orderOperations(ops: CustomizeOperation[]): CustomizeOperation[] {
  return [...ops].sort((a, b) => OPERATION_ORDER.indexOf(a.op) - OPERATION_ORDER.indexOf(b.op));
}

/** Licenses that allow modification and web embedding. */
export const OPEN_FONT_LICENSES = ["OFL-1.1", "Apache-2.0", "UFL-1.0"] as const;
export type OpenFontLicense = (typeof OPEN_FONT_LICENSES)[number];

export const DetectedLicenseIdSchema = z.enum([
  ...OPEN_FONT_LICENSES,
  "proprietary",
  "unknown",
]);
export type DetectedLicenseId = z.infer<typeof DetectedLicenseIdSchema>;

export function isOpenLicense(id: string): id is OpenFontLicense {
  return (OPEN_FONT_LICENSES as readonly string[]).includes(id);
}

/** One-line description of an operation for badges and change notes. */
export function describeOperation(op: CustomizeOperation): string {
  switch (op.op) {
    case "instance":
      return `instance ${Object.entries(op.axes)
        .map(([tag, v]) =>
          typeof v === "number"
            ? `${tag}=${v}`
            : `${tag}=${v.min}..${v.max}${v.default !== undefined ? ` (default ${v.default})` : ""}`
        )
        .join(", ")}`;
    case "freeze":
      return `freeze ${op.features.join(", ")}${op.script ? ` (script ${op.script.trim()}${op.language ? `, language ${op.language.trim()}` : ""})` : ""}`;
    case "subset": {
      const parts = [
        ...(op.subsets?.length ? [`subsets ${op.subsets.join(", ")}`] : []),
        ...(op.unicodeRanges?.length ? [`ranges ${op.unicodeRanges.join(", ")}`] : []),
        ...(op.text ? [`text (${[...new Set(op.text)].length} characters)`] : []),
      ];
      return `subset ${parts.join("; ")}`;
    }
    case "spacing": {
      const parts = [
        ...(op.tracking ? [`tracking ${op.tracking > 0 ? "+" : ""}${op.tracking}/1000 em`] : []),
        ...Object.entries(op.sidebearings ?? {}).map(
          ([ch, sb]) => `"${ch}" left ${sb.left ?? 0} right ${sb.right ?? 0}`
        ),
      ];
      return `spacing ${parts.join("; ")}`;
    }
  }
}
