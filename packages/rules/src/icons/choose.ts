import type { FontClass, FontVoice } from "../fonts/schema.js";
import { getIconLibraries } from "./catalog.js";
import type { IconCorners, IconFramework, IconLibrary, IconLibraryId, IconStyle } from "./schema.js";

export interface IconBrief {
  voice?: FontVoice[];
  /** Classes of the approved heading and body fonts. */
  fontClasses?: FontClass[];
  corners?: IconCorners;
  /** Largest radius token or guardrail in px; sets corners when corners is not given. */
  radiusPx?: number;
  /** Target line weight in px at 24px. */
  strokeWidth?: number;
  /** The product needs a filled pair for selected or active states. */
  activeState?: boolean;
  duotone?: boolean;
  framework?: IconFramework;
}

export interface IconLibraryScore {
  library: IconLibraryId;
  name: string;
  style: string;
  activeStyle?: string;
  strokeWidth: number;
  score: number;
  verdict: "accept" | "warn" | "reject";
  reasons: string[];
}

/** Radii at or under this read as square corners. */
export const SHARP_RADIUS_MAX_PX = 2;

const CLASS_VOICE: Record<FontClass, FontVoice[]> = {
  "humanist-sans": ["humanist", "friendly"],
  "geometric-sans": ["geometric", "neutral"],
  "neo-grotesque": ["neutral", "technical"],
  grotesque: ["neutral"],
  "transitional-serif": ["editorial", "elegant"],
  "old-style-serif": ["editorial", "literary"],
  didone: ["elegant"],
  "slab-serif": ["bold", "retro"],
  glyphic: ["elegant"],
  mono: ["technical"],
  display: ["bold"],
  script: ["playful"],
};

export function verdictFor(score: number): IconLibraryScore["verdict"] {
  if (score >= 70) return "accept";
  if (score >= 50) return "warn";
  return "reject";
}

export function wantedCorners(brief: IconBrief): IconCorners | undefined {
  if (brief.corners) return brief.corners;
  if (brief.radiusPx === undefined) return undefined;
  return brief.radiusPx <= SHARP_RADIUS_MAX_PX ? "sharp" : "rounded";
}

function fmt(n: number): string {
  return String(Math.round(n * 100) / 100);
}

function activeStyleFor(library: IconLibrary, style: IconStyle): IconStyle | undefined {
  return library.styles
    .filter((s) => s.kind === "fill" && s.corners === style.corners)
    .sort((a, b) => b.count - a.count)[0];
}

interface Part {
  points: number;
  reason?: string;
}

function styleParts(library: IconLibrary, style: IconStyle, brief: IconBrief): Part[] {
  const parts: Part[] = [];
  const corners = wantedCorners(brief);
  if (corners) {
    parts.push(
      style.corners === corners
        ? { points: 10, reason: `${corners} corners match: +10` }
        : { points: -25, reason: `${style.corners} corners, brief wants ${corners}: -25` }
    );
  }

  if (brief.strokeWidth !== undefined) {
    const d = Math.abs(style.strokeWidth - brief.strokeWidth);
    if (d <= 0.25) {
      parts.push({ points: 10, reason: `${fmt(style.strokeWidth)}px line weight matches ${fmt(brief.strokeWidth)}px: +10` });
    } else if (style.strokeAdjustable) {
      parts.push({
        points: 4,
        reason: `drawn at ${fmt(style.strokeWidth)}px; stroke-width can be set to ${fmt(brief.strokeWidth)}px: +4`,
      });
    } else if (d <= 0.5) {
      parts.push({ points: 3, reason: `${fmt(style.strokeWidth)}px line weight is near ${fmt(brief.strokeWidth)}px: +3` });
    } else {
      parts.push({
        points: -10,
        reason: `${fmt(style.strokeWidth)}px line weight, brief wants ${fmt(brief.strokeWidth)}px and the stroke is fixed: -10`,
      });
    }
  }

  if (brief.activeState) {
    const fill = activeStyleFor(library, style);
    if (!fill) {
      parts.push({ points: -15, reason: "no filled style for active states: -15" });
    } else if (fill.count >= style.count * 0.9) {
      parts.push({ points: 8, reason: `every icon has a "${fill.id}" version for active states: +8` });
    } else {
      parts.push({
        points: 0,
        reason: `only ${fill.count} of ${style.count} icons have a "${fill.id}" version; check each active icon`,
      });
    }
  }

  if (style.count < 300) parts.push({ points: -10, reason: `small set (${style.count} icons): -10` });
  else if (style.count < 1000) parts.push({ points: -3, reason: `${style.count} icons: -3` });
  else if (style.count >= 4000) parts.push({ points: 5, reason: `wide coverage (${style.count} icons): +5` });
  return parts;
}

function libraryParts(library: IconLibrary, brief: IconBrief): Part[] {
  const parts: Part[] = [];
  const explicit = new Set(brief.voice ?? []);
  const derived = new Set((brief.fontClasses ?? []).flatMap((c) => CLASS_VOICE[c] ?? []));
  const all = new Set([...explicit, ...derived]);
  const overlap = library.voice.filter((v) => all.has(v));
  if (overlap.length > 0) {
    const pts = Math.min(15, overlap.length * 5);
    parts.push({ points: pts, reason: `voice ${overlap.join(", ")}: +${pts}` });
  } else if (explicit.size > 0 && library.voice.length > 0) {
    parts.push({ points: -5, reason: `voice does not match ${[...explicit].join(", ")}: -5` });
  }

  if (brief.duotone) {
    parts.push(
      library.styles.some((s) => s.kind === "duotone" || s.kind === "bulk")
        ? { points: 5, reason: "has a two-tone style: +5" }
        : { points: -10, reason: "no two-tone style: -10" }
    );
  }

  if (brief.framework && brief.framework !== "static" && !library.packages[brief.framework]) {
    parts.push({
      points: -5,
      reason: `no ${brief.framework} package; inline the SVG files from icons_add: -5`,
    });
  }

  // Iconify and uploaded sets meet the license policy in icons_set, where the user approves or declines.
  if (!library.license.commercial && (library.origin === undefined || library.origin === "curated")) {
    parts.push({ points: -50, reason: `license ${library.license.id} does not allow commercial use: -50` });
  }
  return parts;
}

const BASE_SCORE = 60;

/** Tie-break: nearer the target stroke, then the larger set. */
function closer(a: IconStyle, b: IconStyle, brief: IconBrief): number {
  if (brief.strokeWidth !== undefined) {
    const d = Math.abs(a.strokeWidth - brief.strokeWidth) - Math.abs(b.strokeWidth - brief.strokeWidth);
    if (d !== 0) return d;
  }
  return b.count - a.count;
}

function total(parts: Part[]): number {
  const sum = parts.reduce((n, p) => n + p.points, BASE_SCORE);
  return Math.max(0, Math.min(100, sum));
}

/**
 * Scores a library for the brief. With styleId the score is for that style;
 * otherwise the best default (non-fill) style is picked.
 */
export function scoreIconLibrary(
  library: IconLibrary,
  brief: IconBrief,
  styleId?: string,
  activeStyleId?: string
): IconLibraryScore {
  const lib = libraryParts(library, brief);
  const candidates = styleId
    ? library.styles.filter((s) => s.id === styleId)
    : library.styles.filter((s) => s.kind !== "fill" && s.kind !== "bulk" && s.kind !== "duotone");
  const pool = candidates.length > 0 ? candidates : library.styles;

  let best: { style: IconStyle; parts: Part[]; score: number } | undefined;
  for (const style of pool) {
    const parts = [...lib, ...styleParts(library, style, brief)];
    const score = total(parts);
    if (!best || score > best.score || (score === best.score && closer(style, best.style, brief) < 0)) {
      best = { style, parts, score };
    }
  }
  if (!best) throw new Error(`library ${library.id} has no styles`);

  const active = activeStyleId
    ? library.styles.find((s) => s.id === activeStyleId)
    : brief.activeState
      ? activeStyleFor(library, best.style)
      : undefined;
  const reasons = best.parts.map((p) => p.reason).filter((r): r is string => r !== undefined);
  return {
    library: library.id,
    name: library.name,
    style: best.style.id,
    ...(active ? { activeStyle: active.id } : {}),
    strokeWidth: brief.strokeWidth !== undefined && best.style.strokeAdjustable ? brief.strokeWidth : best.style.strokeWidth,
    score: best.score,
    verdict: verdictFor(best.score),
    reasons,
  };
}

export function rankIconLibraries(brief: IconBrief, libraries: IconLibrary[] = getIconLibraries()): IconLibraryScore[] {
  return libraries
    .map((l) => scoreIconLibrary(l, brief))
    .sort((a, b) => b.score - a.score || a.library.localeCompare(b.library));
}
