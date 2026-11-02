import type { CanvasTransform } from "./types";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Size {
  width: number;
  height: number;
}

export const FIT_PADDING = 48;
export const MIN_SCALE = 0.1;
export const MAX_FIT_SCALE = 1;

/** Smallest rectangle containing every rect, or null when there are none. */
export function boundsOf(rects: readonly Rect[]): Rect | null {
  const first = rects[0];
  if (!first) return null;
  let minX = first.x;
  let minY = first.y;
  let maxX = first.x + first.width;
  let maxY = first.y + first.height;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

/**
 * Transform that scales `content` down (never up past 100%) to fit inside the
 * viewport minus padding, and centers it. Returns null for empty inputs.
 */
export function fitTransform(
  content: Rect,
  viewport: Size,
  padding = FIT_PADDING
): CanvasTransform | null {
  if (
    content.width <= 0 ||
    content.height <= 0 ||
    viewport.width <= 0 ||
    viewport.height <= 0
  ) {
    return null;
  }
  const availW = Math.max(1, viewport.width - padding * 2);
  const availH = Math.max(1, viewport.height - padding * 2);
  let scale = Math.min(availW / content.width, availH / content.height);
  scale = Math.min(MAX_FIT_SCALE, Math.max(MIN_SCALE, scale));
  scale = Math.round(scale * 100) / 100;

  const centerX = content.x + content.width / 2;
  const centerY = content.y + content.height / 2;
  return {
    x: Math.round(viewport.width / 2 - centerX * scale),
    y: Math.round(viewport.height / 2 - centerY * scale),
    scale,
  };
}
