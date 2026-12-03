import {
  describeEasing,
  findReferenceCurve,
  referenceCurveCss,
  springSettleMs,
  type EasingDescription,
  type ReferenceCurve,
} from "./motion-curves.js";

export type MotionFeel = "snappy" | "smooth" | "bouncy" | "emphasized" | "productive" | "linear";
export type MotionRole = "enter" | "exit" | "move";
export type MotionSize = "small" | "medium" | "large";

export interface MotionFromWordsInput {
  /** Free words, e.g. "snappy dropdown open" or "calm page transition". */
  words: string;
  role?: MotionRole;
  size?: MotionSize;
}

export interface MotionSuggestion {
  feel: MotionFeel;
  role: MotionRole;
  size: MotionSize;
  /** Vocabulary words found in the input. */
  matched: string[];
  reference: { id: string; system: string; name: string };
  /** CSS easing: `cubic-bezier()` or a spring compiled to `linear()`. */
  easing: string;
  durationMs: number;
  /** Matching exit duration for an enter (0.7x). */
  exitDurationMs?: number;
  /** Ready-to-merge `tokens_set` entries. */
  tokens: Record<string, { $type: string; $value: unknown }>;
  description: EasingDescription | null;
  notes: string[];
}

const FEEL_WORDS: Array<[MotionFeel, string[]]> = [
  ["linear", ["linear", "mechanical", "constant", "robotic", "progress", "scrub", "marquee"]],
  ["bouncy", ["bouncy", "springy", "elastic", "playful", "fun", "lively", "juicy", "wobbly", "rubbery"]],
  ["emphasized", ["dramatic", "expressive", "emphasized", "emphasised", "hero", "cinematic", "bold", "grand", "showy"]],
  ["productive", ["subtle", "utilitarian", "functional", "productive", "quiet", "unobtrusive", "invisible", "efficient", "dense", "professional", "minimal"]],
  ["snappy", ["snappy", "quick", "responsive", "crisp", "instant", "tight", "brisk", "fast", "punchy", "zippy", "sharp"]],
  ["smooth", ["smooth", "gentle", "soft", "calm", "relaxed", "fluid", "elegant", "graceful", "slow", "luxurious", "floaty", "dreamy", "natural"]],
];

const ROLE_WORDS: Array<[MotionRole, string[]]> = [
  ["enter", ["enter", "entrance", "appear", "open", "opening", "expand", "show", "reveal", "in", "arrive", "slide-in", "fade-in", "pop"]],
  ["exit", ["exit", "leave", "dismiss", "close", "closing", "collapse", "hide", "out", "remove", "disappear", "fade-out"]],
];

const SIZE_WORDS: Array<[MotionSize, string[]]> = [
  ["small", ["tiny", "small", "micro", "toggle", "switch", "checkbox", "radio", "hover", "icon", "button", "chip", "badge", "ripple", "press"]],
  ["large", ["page", "route", "drawer", "sheet", "fullscreen", "full-screen", "screen", "large", "navigation", "panel", "hero", "view"]],
  ["medium", ["card", "menu", "dropdown", "modal", "dialog", "tooltip", "popover", "toast", "list", "accordion", "tab", "medium"]],
];

/** Reference curve per feel and role. */
const CURVE_FOR: Record<MotionFeel, Record<MotionRole, string>> = {
  snappy: { enter: "fluent-2.curveDecelerateMax", exit: "material-3.standard-accelerate", move: "material-3.standard" },
  smooth: { enter: "carbon.expressive-entrance", exit: "carbon.expressive-exit", move: "carbon.expressive-standard" },
  bouncy: { enter: "apple.bouncy", exit: "material-3.standard-accelerate", move: "apple.snappy" },
  emphasized: { enter: "material-3.emphasized-decelerate", exit: "material-3.emphasized-accelerate", move: "carbon.expressive-standard" },
  productive: { enter: "carbon.productive-entrance", exit: "carbon.productive-exit", move: "carbon.productive-standard" },
  linear: { enter: "fluent-2.curveLinear", exit: "fluent-2.curveLinear", move: "fluent-2.curveLinear" },
};

/** Enter or move duration in ms per feel and size. */
const DURATION_FOR: Record<MotionFeel, Record<MotionSize, number>> = {
  snappy: { small: 100, medium: 200, large: 300 },
  smooth: { small: 150, medium: 300, large: 450 },
  bouncy: { small: 150, medium: 250, large: 350 },
  emphasized: { small: 200, medium: 400, large: 500 },
  productive: { small: 110, medium: 240, large: 400 },
  linear: { small: 150, medium: 300, large: 400 },
};

/** Perceptual spring duration in seconds per size. */
const SPRING_DURATION_FOR: Record<MotionSize, number> = { small: 0.35, medium: 0.5, large: 0.6 };

const EXIT_RATIO = 0.7;

function tokenize(words: string): string[] {
  return words.toLowerCase().split(/[^a-z-]+/).filter((w) => w.length > 0);
}

function firstMatch<T>(tokens: string[], table: Array<[T, string[]]>, matched: string[]): T | null {
  for (const [value, vocab] of table) {
    const hit = tokens.find((t) => vocab.includes(t));
    if (hit) {
      matched.push(hit);
      return value;
    }
  }
  return null;
}

const roundTo10 = (ms: number): number => Math.round(ms / 10) * 10;

function cubicBezierTokenValue(curve: ReferenceCurve): unknown {
  return curve.bezier ? [...curve.bezier] : null;
}

/**
 * Turns words like "snappy dropdown open" into a published curve, a duration
 * and `motion.*` tokens. Feel comes from adjectives, role from verbs (enter,
 * exit, otherwise move), size from the element named.
 */
export function motionFromWords(input: MotionFromWordsInput): MotionSuggestion {
  const tokens = tokenize(input.words);
  const matched: string[] = [];
  const notes: string[] = [];

  const feelHit = firstMatch(tokens, FEEL_WORDS, matched);
  const feel: MotionFeel = feelHit ?? "productive";
  if (!feelHit) {
    notes.push(
      `No feel word found; defaulted to productive. Feel words: ${FEEL_WORDS.map(([f, w]) => `${f} (${w.slice(0, 3).join(", ")})`).join("; ")}.`
    );
  }
  const role: MotionRole = input.role ?? firstMatch(tokens, ROLE_WORDS, matched) ?? "move";
  const size: MotionSize = input.size ?? firstMatch(tokens, SIZE_WORDS, matched) ?? "medium";

  const curveId = CURVE_FOR[feel][role];
  const curve = findReferenceCurve(curveId);
  if (!curve) throw new Error(`Unknown reference curve ${curveId}`);

  let easing = referenceCurveCss(curve);
  let durationMs: number;
  const easingTokenName = role === "move" ? "standard" : role;
  const tokensOut: MotionSuggestion["tokens"] = {};

  if (curve.spring) {
    const springValue = { type: "spring" as const, duration: SPRING_DURATION_FOR[size], bounce: curve.spring.bounce };
    easing = referenceCurveCss({ ...curve, spring: { duration: springValue.duration, bounce: springValue.bounce } });
    durationMs = springSettleMs(springValue.duration, springValue.bounce);
    tokensOut[`motion.easing.${easingTokenName}`] = { $type: "spring", $value: springValue };
    notes.push(
      `Spring settle time is ${durationMs}ms; use it as the transition duration so linear() plays at its designed speed.`,
      "Overshoot is spatial only: keep it off opacity, color and filter (mot-effects-overshoot) and out of dashboard, utilitarian_dense and classical_swiss contexts (mot-expressive-leak)."
    );
  } else {
    durationMs = DURATION_FOR[feel][size];
    if (role === "exit") durationMs = roundTo10(durationMs * EXIT_RATIO);
    tokensOut[`motion.easing.${easingTokenName}`] = { $type: "cubicBezier", $value: cubicBezierTokenValue(curve) };
  }

  if (role === "move" && durationMs > 400 && !curve.spring) {
    durationMs = 400;
    notes.push("Capped at 400ms: interactive transitions stay within mot-duration.");
  }

  tokensOut[`motion.duration.${size}`] = { $type: "duration", $value: `${durationMs}ms` };
  const suggestion: MotionSuggestion = {
    feel,
    role,
    size,
    matched,
    reference: { id: curve.id, system: curve.system, name: curve.name },
    easing,
    durationMs,
    tokens: tokensOut,
    description: describeEasing(easing),
    notes,
  };

  if (role === "enter") {
    const exitCurve = findReferenceCurve(CURVE_FOR[feel].exit);
    const exitMs = roundTo10((curve.spring ? DURATION_FOR[feel][size] : durationMs) * EXIT_RATIO);
    suggestion.exitDurationMs = exitMs;
    if (exitCurve?.bezier) {
      tokensOut["motion.easing.exit"] = { $type: "cubicBezier", $value: [...exitCurve.bezier] };
    }
    tokensOut[`motion.duration.${size}-exit`] = { $type: "duration", $value: `${exitMs}ms` };
    notes.push(`Pair it with ${exitCurve?.id ?? "an accelerate curve"} at ${exitMs}ms on exit (mot-exit-ratio 0.5–0.75x).`);
  }

  if (feel === "linear") {
    notes.push("Linear easing reads as mechanical on moves; keep it to progress bars, loops and scrubbing.");
  }
  return suggestion;
}
