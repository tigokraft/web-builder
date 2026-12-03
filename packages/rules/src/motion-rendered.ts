import type { Issue } from "./schema.js";

/** One animation found running in the rendered page with `document.getAnimations()`. */
export interface RenderedAnimation {
  kind: "css-animation" | "css-transition" | "script";
  /** `animation-name`, transitioned property, or the script animation id. */
  name: string;
  /** Element label: text sample, aria-label or tag. */
  target: string;
  width: number;
  height: number;
  durationMs: number;
  delayMs: number;
  /** `null` when the animation repeats forever. */
  iterations: number | null;
  easing: string;
  /** Animated CSS properties, kebab-case. */
  properties: string[];
  /** The target is an icon: an `<svg>` of at most 64px, or a shape inside one. */
  icon?: boolean;
  /** Inside a loading context: role="progressbar", aria-busy, or spin/loading names. */
  loading?: boolean;
  /** A shape inside an `<svg>` (not the `<svg>` itself). */
  svgChild?: boolean;
  /** Computed `transform-box` and `transform-origin` of an SVG child. */
  transformBox?: string;
  transformOrigin?: string;
}

export interface MotionFindings {
  animations: RenderedAnimation[];
  /** Animations still running with `prefers-reduced-motion: reduce`; `null` when that pass did not run. */
  reduced: RenderedAnimation[] | null;
}

export const EMPTY_MOTION_FINDINGS: MotionFindings = { animations: [], reduced: null };

export interface MotionRenderContext {
  path: string;
  where: string;
}

/** WCAG 2.2.2: moving content that starts automatically and lasts longer than this needs a pause control. */
export const AUTOPLAY_MAX_MS = 5000;
/** Elements this small or smaller (spinners, live dots) are status indicators: their loops are essential. */
export const INDICATOR_MAX_PX = 64;
const SCRIPT_MAX_DURATION_MS = 1000;
const MAX_PER_RULE = 3;

const SPATIAL_RE =
  /^(transform|translate|rotate|scale|offset(-.*)?|top|left|right|bottom|inset(-.*)?|margin(-.*)?|background-position(-[xy])?|motion(-.*)?)$/;
const LAYOUT_RE =
  /^(width|height|min-width|min-height|max-width|max-height|top|left|right|bottom|inset(-.*)?|margin(-.*)?|padding(-.*)?|font-size|line-height|border(-.*)?-width|flex(-basis|-grow|-shrink)?|grid-template-(columns|rows))$/;

/** Animates position, transform or another property that moves content. */
export function movesContent(a: RenderedAnimation): boolean {
  return a.properties.some((p) => SPATIAL_RE.test(p));
}

function isStatusIndicator(a: RenderedAnimation): boolean {
  return a.width <= INDICATOR_MAX_PX && a.height <= INDICATOR_MAX_PX;
}

function label(a: RenderedAnimation): string {
  const name = a.name ? ` ${a.name}` : "";
  return `${a.kind}${name} on ${a.target}`;
}

function totalMs(a: RenderedAnimation): number {
  return a.iterations === null ? Infinity : a.delayMs + a.durationMs * a.iterations;
}

function push(
  out: Issue[],
  counts: Map<string, number>,
  ctx: MotionRenderContext,
  issue: Omit<Issue, "path">
): void {
  const n = counts.get(issue.rule) ?? 0;
  counts.set(issue.rule, n + 1);
  if (n >= MAX_PER_RULE) return;
  out.push({ ...issue, path: ctx.path, message: `${issue.message} ${ctx.where}.` });
}

/**
 * Checks animations seen running in the rendered page: endless or long
 * autoplaying movement (`mot-loop`), script animations that animate layout
 * or run long (`mot-layout-property`, `mot-duration`), and movement that keeps
 * running with `prefers-reduced-motion: reduce` (`mot-reduced-motion-ignored`).
 * CSS animations and transitions are already covered by the static checks.
 */
export function renderedMotionIssues(findings: MotionFindings, ctx: MotionRenderContext): Issue[] {
  const out: Issue[] = [];
  const counts = new Map<string, number>();

  for (const a of findings.animations) {
    const isIndicator = isStatusIndicator(a);
    const moving = movesContent(a) || a.properties.includes("opacity");
    if (moving && !isIndicator && totalMs(a) > AUTOPLAY_MAX_MS) {
      const length = a.iterations === null ? "repeats forever" : `runs ${(totalMs(a) / 1000).toFixed(1)}s`;
      push(out, counts, ctx, {
        rule: "mot-loop",
        severity: "warning",
        message: `${label(a)} (${Math.round(a.width)}x${Math.round(a.height)}px) ${length} and starts on its own`,
        fix: "Stop it within 5s, run it once, or add a visible pause control (WCAG 2.2.2); loops are fine only on small status indicators.",
      });
    }

    if (a.icon && a.iterations === null && !a.loading) {
      push(out, counts, ctx, {
        rule: "icon-anim-loop",
        severity: "warning",
        message: `Icon ${label(a)} repeats forever outside a loading state`,
        fix: "Run attention cues 3 cycles at most and let the icon settle; loop only loading indicators inside role=\"progressbar\" or aria-busy=\"true\".",
      });
    }
    if (
      a.svgChild &&
      a.properties.some((p) => /^(transform|rotate|scale)$/.test(p)) &&
      a.transformBox === "view-box" &&
      /^0(px)? 0(px)?/.test(a.transformOrigin ?? "")
    ) {
      push(out, counts, ctx, {
        rule: "icon-anim-origin",
        severity: "warning",
        message: `${label(a)} rotates or scales around the top-left corner of its viewBox`,
        fix: "Set transform-box: fill-box and transform-origin: center (or the pivot you want) on the animated shape.",
      });
    }

    if (a.kind !== "script") continue;
    const layout = a.properties.filter((p) => LAYOUT_RE.test(p));
    if (layout.length > 0) {
      push(out, counts, ctx, {
        rule: "mot-layout-property",
        severity: "error",
        message: `Script animation on ${a.target} animates ${layout.join(", ")}, which re-runs layout every frame`,
        fix: "Animate transform and opacity instead (translate for position, scale for size).",
      });
    }
    if (a.iterations !== null && a.durationMs > SCRIPT_MAX_DURATION_MS) {
      push(out, counts, ctx, {
        rule: "mot-duration",
        severity: "warning",
        message: `Script animation on ${a.target} lasts ${Math.round(a.durationMs)}ms (target <= ${SCRIPT_MAX_DURATION_MS}ms)`,
        fix: "Shorten it to 100–400ms for UI feedback and at most 1000ms for entrances.",
      });
    }
  }

  for (const a of findings.reduced ?? []) {
    if (!movesContent(a) || isStatusIndicator(a) || a.durationMs <= 1) continue;
    push(out, counts, ctx, {
      rule: "mot-reduced-motion-ignored",
      severity: "warning",
      message: `${label(a)} still moves (${a.properties.filter((p) => SPATIAL_RE.test(p)).join(", ")}) with prefers-reduced-motion: reduce`,
      fix:
        a.kind === "script"
          ? "Check matchMedia('(prefers-reduced-motion: reduce)') before starting it and skip or crossfade instead."
          : "In @media (prefers-reduced-motion: reduce), replace the movement with a 150–200ms opacity crossfade or set animation: none.",
    });
  }

  return out;
}
