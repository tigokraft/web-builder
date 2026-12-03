import { z } from "zod";
import { findReferenceCurve, referenceCurveCss } from "../motion-curves.js";

export const ICON_ANIMATION_PATTERNS = [
  "draw",
  "pop",
  "spin",
  "pulse",
  "bounce",
  "wiggle",
  "toggle-rotate",
  "swap",
  "menu-close",
] as const;

export type IconAnimationPattern = (typeof ICON_ANIMATION_PATTERNS)[number];

export const IconAnimationInputSchema = z.object({
  pattern: z.enum(ICON_ANIMATION_PATTERNS),
  selector: z.string().min(1).optional().describe("CSS selector of the icon's <svg>; defaults to .icon-<pattern>"),
});

export type IconAnimationInput = z.infer<typeof IconAnimationInputSchema>;

export interface IconAnimation {
  pattern: IconAnimationPattern;
  /** What the pattern is for. */
  use: string;
  /** Ready CSS, including the prefers-reduced-motion block. */
  css: string;
  /** Markup the CSS expects. */
  markup: string[];
  /** How the animation starts. */
  trigger: string;
  durationMs: number;
  /** `null` when it loops: allowed only for loading indicators. */
  iterations: number | null;
  easing: string;
  /** Reference curve id from the motion library. */
  curve: string;
}

/** Icon timing: feedback 150–250ms, state changes 200–300ms, loops 1000–2000ms per cycle. */
export const ICON_TIMING = {
  feedback: { min: 150, max: 250 },
  state: { min: 200, max: 300 },
  loop: { min: 1000, max: 2000 },
  /** Attention cues settle after this many cycles. */
  maxCueCycles: 3,
} as const;

function curve(id: string): string {
  const found = findReferenceCurve(id);
  if (!found) throw new Error(`Unknown reference curve ${id}`);
  return referenceCurveCss(found);
}

/** SVG children rotate and scale around their own box, not the viewBox's top-left corner. */
const OWN_BOX = "transform-box: fill-box; transform-origin: center;";

function reduced(body: string): string {
  return `@media (prefers-reduced-motion: reduce) {\n${body}\n}`;
}

/**
 * CSS for a common icon animation. Every pattern animates transform, opacity
 * or stroke-dashoffset only, keeps scale uniform so strokes keep their weight,
 * and ships its own prefers-reduced-motion block.
 */
export function iconAnimation(input: IconAnimationInput): IconAnimation {
  const sel = input.selector ?? `.icon-${input.pattern}`;
  const name = `icon-${input.pattern}`;
  const standard = curve("material-3.standard");
  const decelerate = curve("material-3.emphasized-decelerate");

  switch (input.pattern) {
    case "draw":
      return {
        pattern: "draw",
        use: "Confirm an action by drawing the icon's strokes, such as a check after copy or save.",
        css: [
          `${sel}.is-active :is(path, line, polyline, polygon, circle, rect) {`,
          "  stroke-dasharray: 1;",
          "  stroke-dashoffset: 1;",
          `  animation: ${name} 250ms ${decelerate} forwards;`,
          "}",
          `@keyframes ${name} { to { stroke-dashoffset: 0; } }`,
          reduced(`  ${sel}.is-active :is(path, line, polyline, polygon, circle, rect) { animation: none; stroke-dashoffset: 0; }`),
        ].join("\n"),
        markup: ['Add pathLength="1" to every shape of the inlined icon so the dash covers each stroke exactly.', "Stroke icons only; fills have nothing to draw."],
        trigger: "Add the is-active class when the action succeeds.",
        durationMs: 250,
        iterations: 1,
        easing: decelerate,
        curve: "material-3.emphasized-decelerate",
      };
    case "pop":
      return {
        pattern: "pop",
        use: "Tactile feedback on a toggle such as like or bookmark.",
        css: [
          `${sel}.is-active { animation: ${name} 200ms ${standard}; ${OWN_BOX} }`,
          `@keyframes ${name} { 50% { scale: 1.15; } }`,
          reduced(`  ${sel}.is-active { animation: none; }`),
        ].join("\n"),
        markup: ["Swap to the filled or active style in the same frame as the class change."],
        trigger: "Add the is-active class on press; remove it after the animation ends.",
        durationMs: 200,
        iterations: 1,
        easing: standard,
        curve: "material-3.standard",
      };
    case "spin":
      return {
        pattern: "spin",
        use: "Indeterminate loading only.",
        css: [
          `${sel} { animation: ${name} 1000ms linear infinite; ${OWN_BOX} }`,
          `@keyframes ${name} { to { rotate: 360deg; } }`,
          reduced(`  ${sel} { animation: icon-spin-fade 2000ms ease-in-out infinite; }\n  @keyframes icon-spin-fade { 50% { opacity: 0.4; } }`),
        ].join("\n"),
        markup: ['Put role="progressbar" or aria-busy="true" on the container and give it an accessible name, such as aria-label="Loading".'],
        trigger: "Runs while loading; remove the element when done.",
        durationMs: 1000,
        iterations: null,
        easing: "linear",
        curve: "fluent-2.curveLinear",
      };
    case "pulse":
      return {
        pattern: "pulse",
        use: "A live or recording status, or a soft loading cue.",
        css: [
          `${sel} { animation: icon-live-pulse 1200ms ease-in-out infinite; }`,
          "@keyframes icon-live-pulse { 50% { opacity: 0.4; } }",
          reduced(`  ${sel} { animation: none; }`),
        ].join("\n"),
        markup: ['Loops only while loading or live: mark the container aria-busy="true" or role="status".'],
        trigger: "Runs while the state lasts.",
        durationMs: 1200,
        iterations: null,
        easing: "ease-in-out",
        curve: "fluent-2.curveEasyEase",
      };
    case "bounce":
      return {
        pattern: "bounce",
        use: "Draw the eye once, such as a download arrow toward its tray.",
        css: [
          `${sel}.is-active { animation: ${name} 500ms ${standard} 2; ${OWN_BOX} }`,
          `@keyframes ${name} { 40% { translate: 0 -3px; } 70% { translate: 0 1px; } }`,
          reduced(`  ${sel}.is-active { animation: none; }`),
        ].join("\n"),
        markup: [],
        trigger: "Add the is-active class when the cue is due; it settles after 2 cycles.",
        durationMs: 500,
        iterations: 2,
        easing: standard,
        curve: "material-3.standard",
      };
    case "wiggle":
      return {
        pattern: "wiggle",
        use: "A new notification on a bell.",
        css: [
          `${sel}.is-active { animation: ${name} 600ms ${standard}; transform-box: fill-box; transform-origin: 50% 10%; }`,
          `@keyframes ${name} { 15% { rotate: 12deg; } 35% { rotate: -10deg; } 55% { rotate: 6deg; } 75% { rotate: -3deg; } }`,
          reduced(`  ${sel}.is-active { animation: none; }`),
        ].join("\n"),
        markup: ["Pair it with a badge or count so the change does not rely on motion."],
        trigger: "Add the is-active class when the notification arrives; it rings once and stops.",
        durationMs: 600,
        iterations: 1,
        easing: standard,
        curve: "material-3.standard",
      };
    case "toggle-rotate":
      return {
        pattern: "toggle-rotate",
        use: "A chevron that turns when its section expands.",
        css: [
          `${sel} { transition: rotate 200ms ${standard}; ${OWN_BOX} }`,
          `[aria-expanded="true"] ${sel} { rotate: 180deg; }`,
          reduced(`  ${sel} { transition: none; }`),
        ].join("\n"),
        markup: ["Put the icon inside the button that carries aria-expanded."],
        trigger: "Follows aria-expanded on the button.",
        durationMs: 200,
        iterations: 1,
        easing: standard,
        curve: "material-3.standard",
      };
    case "swap":
      return {
        pattern: "swap",
        use: "Replace one icon with another, such as copy turning into check.",
        css: [
          `${sel} { display: inline-grid; }`,
          `${sel} > svg { grid-area: 1 / 1; transition: opacity 250ms ${standard}, scale 250ms ${standard}; ${OWN_BOX} }`,
          `${sel} > svg:last-child { opacity: 0; scale: 0.8; }`,
          `${sel}[data-state="on"] > svg:first-child { opacity: 0; scale: 0.8; }`,
          `${sel}[data-state="on"] > svg:last-child { opacity: 1; scale: 1; }`,
          reduced(`  ${sel} > svg { transition: opacity 150ms linear; scale: 1; }`),
        ].join("\n"),
        markup: ['Wrap both icons in one element matching the selector: the resting icon first, the replacement second; give the replacement aria-hidden="true" while hidden.'],
        trigger: 'Set data-state="on" to swap, and back after about 1500ms for transient confirmations.',
        durationMs: 250,
        iterations: 1,
        easing: standard,
        curve: "material-3.standard",
      };
    case "menu-close":
      return {
        pattern: "menu-close",
        use: "A menu icon that turns into close when the menu opens.",
        css: [
          `${sel} :is(.line-top, .line-mid, .line-bottom) { transition: translate 250ms ${standard}, rotate 250ms ${standard}, opacity 150ms ${standard}; ${OWN_BOX} }`,
          `[aria-expanded="true"] ${sel} .line-top { translate: 0 6px; rotate: 45deg; }`,
          `[aria-expanded="true"] ${sel} .line-mid { opacity: 0; }`,
          `[aria-expanded="true"] ${sel} .line-bottom { translate: 0 -6px; rotate: -45deg; }`,
          reduced(`  ${sel} :is(.line-top, .line-mid, .line-bottom) { transition: opacity 150ms linear; }`),
        ].join("\n"),
        markup: [
          'Draw three lines at y=6, 12 and 18 with classes line-top, line-mid and line-bottom (icons_create shapes: three "line" entries).',
          "Put the icon inside the button that carries aria-expanded and aria-controls.",
        ],
        trigger: "Follows aria-expanded on the button.",
        durationMs: 250,
        iterations: 1,
        easing: standard,
        curve: "material-3.standard",
      };
  }
}
