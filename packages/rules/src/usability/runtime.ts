import type { Issue } from "../schema.js";
import {
  emitUsability,
  type UsabilityContext,
  type UsabilityFindings,
  type UsabilityOffender,
} from "./types.js";

/** Below this many elements the style ratios say nothing. */
export const STYLE_RATIO_MIN_ELEMENTS = 50;
/** Starting points from the evaluation report's maintainability tier; calibrate before blocking. */
export const INLINE_STYLE_MAX_RATIO = 0.2;
export const ABSOLUTE_POSITION_MAX_RATIO = 0.4;

function sampleSrc(src: string): string {
  if (src.startsWith("data:")) return `data URI (${src.length} chars)`;
  return src.length <= 80 ? src : `${src.slice(0, 79)}…`;
}

function percent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

export function runtimeIssues(
  findings: UsabilityFindings,
  ctx: UsabilityContext
): Issue[] {
  const out: Issue[] = [];

  emitUsability(
    "rt-broken-image",
    findings.brokenImages.map(
      (src): UsabilityOffender => ({
        severity: "warning",
        message: `Image ${sampleSrc(src)} failed to load`,
        fix: "Point src at a file that exists in the project, or remove the image; give every image a width and height so a failure does not collapse the layout.",
      })
    ),
    ctx,
    out
  );

  emitUsability(
    "rt-error",
    findings.runtimeErrors.map(
      (message): UsabilityOffender => ({
        severity: "warning",
        message: `Page reported an error: ${message.length <= 160 ? message : `${message.slice(0, 159)}…`}`,
        fix: "Fix the script or the missing resource; a design should render with an empty console.",
      })
    ),
    ctx,
    out
  );

  if (ctx.isScreen && findings.elementCount >= STYLE_RATIO_MIN_ELEMENTS) {
    const inline = findings.inlineStyleCount / findings.elementCount;
    if (inline > INLINE_STYLE_MAX_RATIO) {
      emitUsability(
        "css-inline-style",
        [
          {
            severity: "warning",
            message: `${percent(inline)} of elements (${findings.inlineStyleCount} of ${findings.elementCount}) carry inline style attributes (target <= ${percent(INLINE_STYLE_MAX_RATIO)})`,
            fix: "Move repeated inline styles into classes that read design tokens; keep style attributes for one-off custom properties.",
          },
        ],
        ctx,
        out
      );
    }
    const absolute = findings.absoluteCount / findings.elementCount;
    if (absolute > ABSOLUTE_POSITION_MAX_RATIO) {
      emitUsability(
        "css-absolute-position",
        [
          {
            severity: "warning",
            message: `${percent(absolute)} of elements (${findings.absoluteCount} of ${findings.elementCount}) are absolutely positioned (target <= ${percent(ABSOLUTE_POSITION_MAX_RATIO)}), so the layout will not reflow`,
            fix: "Lay the screen out with flex and grid; keep position: absolute for overlays, badges and decoration.",
          },
        ],
        ctx,
        out
      );
    }
  }

  return out;
}
