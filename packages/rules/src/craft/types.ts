import type { ResolvedArtDirection } from "../art-direction.js";

/** Edge widths or corner radii: [top, right, bottom, left]; for radius: [top-left, top-right, bottom-right, bottom-left]. */
export type Sides = [number, number, number, number];

/** One outer (non-inset) `box-shadow` layer. */
export interface CraftShadowLayer {
  x: number;
  y: number;
  blur: number;
  spread: number;
  alpha: number;
  /** OKLCH chroma of the shadow color. */
  chroma: number;
}

/**
 * Outer `box-shadow` of an element. The top-level fields describe the
 * dominant layer: the visible one with the largest blur, ignoring rings.
 */
export interface CraftShadow {
  blur: number;
  spread: number;
  alpha: number;
  /** OKLCH chroma of the shadow color. */
  chroma: number;
  /** Every outer layer in declaration order, rings included. */
  layers: CraftShadowLayer[];
}

export interface CraftFont {
  /** Primary font family with quotes stripped. */
  family: string;
  /** Font size in px. */
  size: number;
  /** Resolved line-height in px (`normal` becomes `1.2 * size`). */
  lineHeight: number;
  weight: number;
  /** Letter-spacing in px divided by size (`normal` is 0). */
  letterSpacingEm: number;
  /** Computed `text-transform`. */
  transform: string;
  /** Computed `font-variant-numeric`. */
  numeric: string;
  /** Computed `font-optical-sizing`. */
  opticalSizing: string;
  /** Computed `text-box-trim`, empty string when unsupported. */
  textBoxTrim: string;
}

export interface CraftIcon {
  width: number;
  height: number;
  /** Transparent margin of the SVG `viewBox` content as a share of the icon box, `null` when unknown. */
  insetRatio: number | null;
  side: "leading" | "trailing";
}

export interface CraftBox {
  id: number;
  /** ID of the nearest ancestor box in the list. */
  parent: number | null;
  /** Count of `isSurface` boxes among ancestors, not counting itself. */
  surfaceDepth: number;
  tag: string;
  role: string;
  /** First 40 chars of trimmed text. */
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  padding: Sides;
  rowGap: number;
  columnGap: number;
  display: string;
  flexDirection: string;
  /** Visible element children. */
  childCount: number;
  /** Median edge-to-edge distance between consecutive visible children along the stacking axis. */
  childSpacing: number | null;
  /** Every visible child is a surface. */
  childrenAreSurfaces: boolean;
  radius: Sides;
  /** Border widths in px. */
  border: Sides;
  /** OKLab lightness of the widest visible border color. */
  borderL: number | null;
  borderChroma: number;
  /** Alpha of the widest visible border color, `0` when none. */
  borderAlpha: number;
  /** OKLab L of an opaque own background, `null` when transparent. */
  fillL: number | null;
  /** OKLab L of the nearest opaque ancestor background, `1` when none. */
  parentFillL: number;
  shadow: CraftShadow | null;
  /** Fill differs from parent by at least 0.02 L, or visible border >= 1px, or shadow blur >= 4. */
  isSurface: boolean;
  position: string;
  /** Computed `z-index`, `null` for `auto`. */
  zIndex: number | null;
  /** `overflow` is `hidden` or `clip` on either axis. */
  clipsOverflow: boolean;
  /** `button`, `input` other than checkbox/radio, `select`, `role="button"`, or class containing `badge`, `tag`, `chip`, or `pill`. */
  isControl: boolean;
  /** `input[type="checkbox"]` or `role="checkbox"`. */
  isCheckbox: boolean;
  /** `li`, `role="listitem"`, or `role="row"`. */
  isListItem: boolean;
  /** Rendered text lines of its own text, `0` when none. */
  lineCount: number;
  /** Font of its first text. */
  font: CraftFont | null;
  /** SVG or `img` of at most 32px directly inside a control. */
  icon: CraftIcon | null;
  /** Distance in px between icon and label. */
  iconGap: number | null;
}

export interface CraftText extends CraftFont {
  boxId: number | null;
  /** First 40 chars. */
  text: string;
  x: number;
  y: number;
  width: number;
  chars: number;
  lines: number;
  align: string;
  /** Inside `td`, `th`, `role="cell"` or `gridcell`, `[data-kpi]`, or `<time>`. */
  isData: boolean;
  /** Text is mostly digits, currency, percent, or separators. */
  isNumeric: boolean;
}

export interface CraftDivider {
  x: number;
  y: number;
  width: number;
  containerX: number;
  containerWidth: number;
  /** Left edge of the first text in the item above it. */
  textStartX: number | null;
  inHomogeneousList: boolean;
}

export interface CraftFindings {
  viewport: { width: number; height: number };
  boxes: CraftBox[];
  texts: CraftText[];
  dividers: CraftDivider[];
  /** Popover, dropdown, tooltip, or menu cut off by an ancestor that clips overflow. */
  clippedOverlays: Array<{ text: string }>;
}

export const EMPTY_CRAFT_FINDINGS: CraftFindings = {
  viewport: { width: 0, height: 0 },
  boxes: [],
  texts: [],
  dividers: [],
  clippedOverlays: [],
};

export interface CraftFontMetrics {
  capHeightRatio: number;
  xHeightRatio: number;
  hasOpsz: boolean;
  strokeContrast?: "low" | "medium" | "high" | undefined;
}

export const DEFAULT_CRAFT_FONT_METRICS: CraftFontMetrics = {
  capHeightRatio: 0.7,
  xHeightRatio: 0.5,
  hasOpsz: false,
};

export interface CraftContext {
  path: string;
  where: string;
  isScreen: boolean;
  fontMetrics: Record<string, CraftFontMetrics>;
  resolved?: ResolvedArtDirection;
}

/** Case-insensitive lookup for font metrics, falling back to `DEFAULT_CRAFT_FONT_METRICS`. */
export function metricsFor(
  ctx: CraftContext,
  family: string
): CraftFontMetrics {
  const direct = ctx.fontMetrics[family];
  if (direct !== undefined) {
    return direct;
  }
  const needle = family.trim().toLowerCase();
  if (needle.length === 0) {
    return DEFAULT_CRAFT_FONT_METRICS;
  }
  for (const [key, metrics] of Object.entries(ctx.fontMetrics)) {
    if (key.trim().toLowerCase() === needle) {
      return metrics;
    }
  }
  return DEFAULT_CRAFT_FONT_METRICS;
}

export const MAX_CRAFT_ISSUES_PER_RULE = 5;
