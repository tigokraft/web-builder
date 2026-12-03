import type { Issue } from "../schema.js";
import { controlIssues } from "./controls.js";
import { spacingIssues } from "./spacing.js";
import { surfaceIssues } from "./surface.js";
import { typeIssues } from "./type.js";
import type { CraftContext, CraftFindings } from "./types.js";

export * from "./types.js";
export * from "./spacing.js";
export * from "./controls.js";
export * from "./type.js";
export * from "./surface.js";
export * from "./shadow.js";
export * from "./composition.js";

/**
 * Evaluates all Wave 2 craft rules (spacing, controls, typography, and surfaces)
 * on a single rendered viewport's craft findings.
 */
export function craftIssues(
  findings: CraftFindings,
  ctx: CraftContext
): Issue[] {
  return [
    ...spacingIssues(findings, ctx),
    ...controlIssues(findings, ctx),
    ...typeIssues(findings, ctx),
    ...surfaceIssues(findings, ctx),
  ];
}
