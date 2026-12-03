import type { CraftBox, CraftShadow, CraftShadowLayer } from "./types.js";

/** A single soft layer at or above this blur reads as a muddy halo, not elevation. */
export const SINGLE_SHADOW_MAX_BLUR = 12;
/** Border alpha at or below this is a crisp hairline, not a separate depth cue. */
export const HAIRLINE_MAX_ALPHA = 0.2;
/** Border lightness this close to its fill is a hairline, not a separate depth cue. */
export const HAIRLINE_MAX_DELTA_L = 0.08;

/** A layer with no blur or offset draws a ring, like a border. */
export function isRingLayer(layer: CraftShadowLayer): boolean {
  return layer.blur === 0 && layer.x === 0 && layer.y === 0;
}

/** Visible layers that cast a shadow (rings and transparent layers excluded). */
export function castLayers(shadow: CraftShadow | null): CraftShadowLayer[] {
  return shadow ? shadow.layers.filter((l) => l.alpha > 0 && !isRingLayer(l)) : [];
}

/** Builds a `CraftShadow` from partial layers, summarizing the dominant one. */
export function shadowFromLayers(layers: ReadonlyArray<Partial<CraftShadowLayer>>): CraftShadow {
  const full: CraftShadowLayer[] = layers.map((l) => ({
    x: l.x ?? 0,
    y: l.y ?? 0,
    blur: l.blur ?? 0,
    spread: l.spread ?? 0,
    alpha: l.alpha ?? 0.1,
    chroma: l.chroma ?? 0,
  }));
  let lead: CraftShadowLayer | undefined;
  for (const l of full) {
    if (l.alpha <= 0 || isRingLayer(l)) continue;
    if (!lead || l.blur > lead.blur) lead = l;
  }
  lead ??= full[0] ?? { x: 0, y: 0, blur: 0, spread: 0, alpha: 0, chroma: 0 };
  return { blur: lead.blur, spread: lead.spread, alpha: lead.alpha, chroma: lead.chroma, layers: full };
}

/** A 1px border that is faint or close to its fill: an edge, not a depth cue. */
export function hasHairlineBorder(b: CraftBox): boolean {
  const maxWidth = Math.max(...b.border);
  if (maxWidth <= 0 || maxWidth > 1) return false;
  if (b.borderAlpha <= HAIRLINE_MAX_ALPHA) return true;
  const fill = b.fillL ?? b.parentFillL;
  return b.borderL !== null && Math.abs(b.borderL - fill) < HAIRLINE_MAX_DELTA_L;
}

/** A ring layer (`0 0 0 Npx`) strong enough to read as a border. */
export function hasDistinctRing(shadow: CraftShadow | null): boolean {
  return shadow !== null && shadow.layers.some((l) => isRingLayer(l) && l.spread >= 1 && l.alpha > HAIRLINE_MAX_ALPHA);
}
