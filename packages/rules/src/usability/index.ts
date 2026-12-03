import type { Issue } from "../schema.js";
import { actionIssues } from "./actions.js";
import { formIssues } from "./forms.js";
import { runtimeIssues } from "./runtime.js";
import { textIssues } from "./text.js";
import type { UsabilityContext, UsabilityFindings } from "./types.js";

export * from "./types.js";
export * from "./forms.js";
export * from "./text.js";
export * from "./actions.js";
export * from "./runtime.js";

/** Evaluates rendered usability rules (forms, text, actions, runtime) on one viewport's findings. */
export function usabilityIssues(
  findings: UsabilityFindings,
  ctx: UsabilityContext
): Issue[] {
  return [
    ...formIssues(findings, ctx),
    ...textIssues(findings, ctx),
    ...actionIssues(findings, ctx),
    ...runtimeIssues(findings, ctx),
  ];
}
