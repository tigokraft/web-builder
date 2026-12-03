import { parseMotionDeclarations } from "../motion-physics.js";
import type { Issue } from "../schema.js";
import { ICON_TIMING } from "./animate.js";

/** Selectors that target an icon: svg, data-icon, icon classes, or SVG shape tags. */
const ICON_SELECTOR_RE =
  /(?:^|[\s>+~(,])(?:svg|path|line|polyline|polygon|circle|ellipse|rect|g)(?=$|[\s.:#[>+~),])|\[data-icon\b|\.(?:[\w-]*-)?icon(?:-[\w-]+)?\b/i;
const LOADING_RE = /spin|load|progress|busy|pending|refresh|sync|live|record/i;
/** Icon animations faster than this are not seen; slower ones make the control feel late. */
const ICON_MIN_MS = 100;
const ICON_MAX_MS = 400;
/** Loop cycles outside this read as frantic or stalled. */
const LOOP_MIN_MS = 600;
const LOOP_MAX_MS = 3000;
const MAX_PER_RULE = 3;

export function isIconSelector(selector: string): boolean {
  return ICON_SELECTOR_RE.test(selector);
}

/**
 * Checks CSS animations and transitions aimed at icons: loops only on
 * loading indicators (`icon-anim-loop`), icon-sized timing
 * (`icon-anim-duration`), and no path morphing (`icon-anim-morph`).
 */
export function iconAnimationIssues(input: { path: string; css: string }): Issue[] {
  const parsed = parseMotionDeclarations(input.css);
  const out: Issue[] = [];
  const counts = new Map<string, number>();
  const push = (issue: Omit<Issue, "path">) => {
    const n = counts.get(issue.rule) ?? 0;
    counts.set(issue.rule, n + 1);
    if (n < MAX_PER_RULE) out.push({ ...issue, path: input.path });
  };

  for (const a of parsed.animations) {
    if (!isIconSelector(a.selector)) continue;
    const loading = LOADING_RE.test(a.selector) || LOADING_RE.test(a.name);
    if (a.iterationInfinite) {
      if (!loading) {
        push({
          rule: "icon-anim-loop",
          severity: "warning",
          message: `Icon animation "${a.name}" on ${a.selector} repeats forever.`,
          fix: `Run attention cues ${ICON_TIMING.maxCueCycles} cycles at most and let the icon settle; loop only loading indicators (name them spin or loading and mark the container aria-busy).`,
        });
      } else if (a.durationMs > 0 && (a.durationMs < LOOP_MIN_MS || a.durationMs > LOOP_MAX_MS)) {
        push({
          rule: "icon-anim-duration",
          severity: "warning",
          message: `Loading icon "${a.name}" on ${a.selector} cycles every ${Math.round(a.durationMs)}ms.`,
          fix: `Cycle loading icons every ${ICON_TIMING.loop.min}–${ICON_TIMING.loop.max}ms.`,
        });
      }
    } else if (a.durationMs > 0 && (a.durationMs < ICON_MIN_MS || a.durationMs > ICON_MAX_MS) && !/wiggle|bounce|shake|ring/i.test(a.name)) {
      push({
        rule: "icon-anim-duration",
        severity: "warning",
        message: `Icon animation "${a.name}" on ${a.selector} lasts ${Math.round(a.durationMs)}ms.`,
        fix: `Keep icon feedback at ${ICON_TIMING.feedback.min}–${ICON_TIMING.feedback.max}ms and state changes at ${ICON_TIMING.state.min}–${ICON_TIMING.state.max}ms.`,
      });
    }
    if (a.properties.includes("d")) {
      push({
        rule: "icon-anim-morph",
        severity: "warning",
        message: `Icon animation "${a.name}" on ${a.selector} morphs path data.`,
        fix: "Move or rotate separate shapes with transforms, draw strokes with stroke-dashoffset, or crossfade two icons; morphed paths lose their stroke weight and pixel alignment mid-way.",
      });
    }
  }

  for (const t of parsed.transitions) {
    if (!isIconSelector(t.selector)) continue;
    if (t.properties.includes("d")) {
      push({
        rule: "icon-anim-morph",
        severity: "warning",
        message: `Transition on ${t.selector} morphs path data.`,
        fix: "Move or rotate separate shapes with transforms, or crossfade two icons.",
      });
    }
    if (t.durationMs > ICON_MAX_MS) {
      push({
        rule: "icon-anim-duration",
        severity: "warning",
        message: `Icon transition on ${t.selector} lasts ${Math.round(t.durationMs)}ms.`,
        fix: `Keep icon state changes at ${ICON_TIMING.state.min}–${ICON_TIMING.state.max}ms.`,
      });
    }
  }
  return out;
}
