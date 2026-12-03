import type { FlattenedToken, Issue } from "../schema.js";
import { resolveDarkMode } from "../schema.js";
import { formatOklch } from "./format.js";
import {
  deltaEOK,
  gamutMapOklch,
  hueDifference,
  linearToSrgb,
  oklchToOklab,
  oklchToRgb,
  parseCssColor,
  rgbToOklab,
  srgbToLinear,
  type Oklab,
  type Oklch,
} from "./oklch.js";

export type StatusRole = "danger" | "warning" | "success" | "info";
export type VisionKind = "normal" | "protanopia" | "deuteranopia" | "tritanopia";

/** Simulated OKLab distance below this between two status colors is hard to tell apart. */
export const CVD_MIN_DELTA_E = 0.08;
/** Danger, warning and success hues closer than this stop reading as different states. */
export const STATUS_MIN_HUE_GAP_DEG = 30;
/** Neutral tokens above this OKLCH chroma stop reading as neutral. */
export const NEUTRAL_MAX_CHROMA = 0.035;

type Matrix = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

/** Machado, Oliveira and Fernandes (2009), severity 1.0, applied to linear sRGB. */
const MACHADO: Record<Exclude<VisionKind, "normal">, Matrix> = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** OKLab of a color as seen with the given vision. */
export function simulateVision(color: Oklch, vision: VisionKind): Oklab {
  const mapped = gamutMapOklch(color);
  if (vision === "normal") return oklchToOklab(mapped);
  const rgb = oklchToRgb(mapped);
  const lin = [srgbToLinear(clamp01(rgb.r)), srgbToLinear(clamp01(rgb.g)), srgbToLinear(clamp01(rgb.b))];
  const m = MACHADO[vision];
  const out = m.map((row) => clamp01(row[0] * (lin[0] ?? 0) + row[1] * (lin[1] ?? 0) + row[2] * (lin[2] ?? 0)));
  return rgbToOklab({
    r: linearToSrgb(out[0] ?? 0),
    g: linearToSrgb(out[1] ?? 0),
    b: linearToSrgb(out[2] ?? 0),
  });
}

const STATUS_WORDS: Array<[StatusRole, RegExp]> = [
  ["danger", /^(danger|error|critical|negative|destructive)$/],
  ["warning", /^(warning|warn|caution|attention)$/],
  ["success", /^(success|positive)$/],
  ["info", /^(info|informative|notice)$/],
];
/** Segments that mark a tint, container, outline or foreground rather than the status hue itself. */
const NON_SOLID_RE =
  /^(bg|background|subtle|surface|muted|soft|weak|tint|tinted|container|border|divider|outline|ring|on|text|fg|foreground|contrast|hover|pressed|active|disabled|focus|selected|\d{2}|50|100|200|300|800|900|950)$/;

export function statusRoleOf(path: string): StatusRole | null {
  const segments = path.toLowerCase().split(/[.\-_]/);
  for (const [role, re] of STATUS_WORDS) {
    if (segments.some((s) => re.test(s))) return role;
  }
  return null;
}

interface StatusColor {
  role: StatusRole;
  path: string;
  color: Oklch;
}

/** The most chromatic solid token per status role, in light or dark mode. */
function statusColors(
  flattened: readonly FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  mode: "light" | "dark"
): StatusColor[] {
  const best = new Map<StatusRole, StatusColor>();
  for (const t of flattened) {
    if (!t.path.startsWith("color.")) continue;
    const role = statusRoleOf(t.path);
    if (!role) continue;
    const segments = t.path.toLowerCase().split(".").slice(1);
    if (segments.some((s) => NON_SOLID_RE.test(s) || s.startsWith("on-"))) continue;
    const raw = mode === "light" ? t.resolvedValue : resolveDarkMode(t.token, tokenMap);
    const parsed = typeof raw === "string" ? parseCssColor(raw) : null;
    if (!parsed || parsed.alpha < 1) continue;
    const current = best.get(role);
    if (!current || parsed.oklch.C > current.color.C) {
      best.set(role, { role, path: t.path, color: parsed.oklch });
    }
  }
  return [...best.values()];
}

function checkCvd(colors: StatusColor[], mode: "light" | "dark", issues: Issue[]): void {
  const visions: VisionKind[] = ["normal", "protanopia", "deuteranopia", "tritanopia"];
  for (let i = 0; i < colors.length; i++) {
    for (let j = i + 1; j < colors.length; j++) {
      const a = colors[i];
      const b = colors[j];
      if (!a || !b) continue;
      let worst: { vision: VisionKind; delta: number } | null = null;
      for (const vision of visions) {
        const delta = deltaEOK(simulateVision(a.color, vision), simulateVision(b.color, vision));
        if (worst === null || delta < worst.delta) worst = { vision, delta };
      }
      if (!worst || worst.delta >= CVD_MIN_DELTA_E) continue;
      const modeText = mode === "dark" ? " in dark mode" : "";
      issues.push({
        rule: "color-cvd",
        severity: "warning",
        path: b.path,
        message: `${a.role} ${a.path} and ${b.role} ${b.path}${modeText} are ${worst.delta.toFixed(3)} apart in OKLab under ${worst.vision} (target >= ${CVD_MIN_DELTA_E}).`,
        fix: "Separate them in lightness as well as hue (for example a darker danger and a lighter, cooler success), and always pair status colors with an icon or label.",
      });
    }
  }
}

function checkStatusHues(colors: StatusColor[], issues: Issue[]): void {
  const core = colors.filter((c) => c.role !== "info");
  for (let i = 0; i < core.length; i++) {
    for (let j = i + 1; j < core.length; j++) {
      const a = core[i];
      const b = core[j];
      if (!a || !b || a.color.C < 0.03 || b.color.C < 0.03) continue;
      const gap = hueDifference(a.color.h, b.color.h);
      if (gap >= STATUS_MIN_HUE_GAP_DEG) continue;
      issues.push({
        rule: "color-status-hue",
        severity: "warning",
        path: b.path,
        message: `${a.role} (${a.path}, h ${a.color.h.toFixed(1)}°) and ${b.role} (${b.path}, h ${b.color.h.toFixed(1)}°) are ${gap.toFixed(1)}° apart (target >= ${STATUS_MIN_HUE_GAP_DEG}°), so the states share one hue.`,
        fix: "Keep status colors on their own recognizable hues (danger near 25°, warning near 75°, success near 150° in OKLCH); tint neutrals toward the brand instead.",
      });
    }
  }
}

const NEUTRAL_GROUPS = ["color.text.", "color.surface.", "color.bg.", "color.border.", "color.divider."];
const NEUTRAL_RAMP_RE = /^(gray|grey|neutral|slate|zinc|stone|sand|mauve|olive|sage|ink|paper)$/;
const NOT_NEUTRAL_RE =
  /(accent|brand|primary|secondary|link|focus|selected|highlight|inverse|on-|^on$|danger|error|critical|negative|destructive|warning|warn|caution|success|positive|info|notice)/;

function isNeutralPath(path: string): boolean {
  const lower = path.toLowerCase();
  const segments = lower.split(".");
  if (segments.slice(1).some((s) => NOT_NEUTRAL_RE.test(s))) return false;
  if (NEUTRAL_GROUPS.some((g) => lower.startsWith(g) || `${lower}.` === g)) return true;
  return segments.some((s) => NEUTRAL_RAMP_RE.test(s));
}

function checkNeutralChroma(
  flattened: readonly FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>,
  issues: Issue[]
): void {
  for (const t of flattened) {
    if (!isNeutralPath(t.path)) continue;
    const values: Array<["light" | "dark", unknown]> = [
      ["light", t.resolvedValue],
      ["dark", resolveDarkMode(t.token, tokenMap)],
    ];
    for (const [mode, raw] of values) {
      const parsed = typeof raw === "string" ? parseCssColor(raw) : null;
      if (!parsed || parsed.oklch.C <= NEUTRAL_MAX_CHROMA) continue;
      const suggested = formatOklch({ ...parsed.oklch, C: 0.02 }, parsed.alpha);
      issues.push({
        rule: "color-neutral-chroma",
        severity: "warning",
        path: t.path,
        message: `Neutral ${mode === "dark" ? "dark value of " : ""}${t.path} has chroma ${parsed.oklch.C.toFixed(3)} (target <= ${NEUTRAL_MAX_CHROMA}), so it reads as a color, not a gray.`,
        fix: `Tint neutrals toward the brand hue at chroma 0.005–0.025, for example ${suggested}; use an accent or status token where color is meant.`,
      });
      break;
    }
  }
}

/** Status separation (CVD and hue) and neutral chroma checks on color tokens. */
export function semanticColorIssues(
  flattened: readonly FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>
): Issue[] {
  const issues: Issue[] = [];
  const light = statusColors(flattened, tokenMap, "light");
  checkCvd(light, "light", issues);
  checkCvd(statusColors(flattened, tokenMap, "dark"), "dark", issues);
  checkStatusHues(light, issues);
  checkNeutralChroma(flattened, tokenMap, issues);
  return issues;
}
