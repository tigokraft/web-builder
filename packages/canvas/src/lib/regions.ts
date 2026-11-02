import type { Inspiration } from "./types";

export interface ClientPoint {
  x?: number;
  y?: number;
  clientX?: number;
  clientY?: number;
}

export interface BoundingBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Computes a normalized rect [0..1] within `box` from a drag between `start` and `end`.
 * Handles drags in any direction, clamps to [0..1], and returns `null` if width or height
 * is under 1% (0.01) of the image box.
 */
export function rectFromDrag(
  start: ClientPoint,
  end: ClientPoint,
  box: BoundingBox
): NormalizedRect | null {
  if (box.width <= 0 || box.height <= 0) {
    return null;
  }

  const startX =
    typeof start.x === "number"
      ? start.x
      : typeof start.clientX === "number"
        ? start.clientX
        : 0;
  const startY =
    typeof start.y === "number"
      ? start.y
      : typeof start.clientY === "number"
        ? start.clientY
        : 0;
  const endX =
    typeof end.x === "number"
      ? end.x
      : typeof end.clientX === "number"
        ? end.clientX
        : 0;
  const endY =
    typeof end.y === "number"
      ? end.y
      : typeof end.clientY === "number"
        ? end.clientY
        : 0;

  const x1 = (startX - box.left) / box.width;
  const x2 = (endX - box.left) / box.width;
  const y1 = (startY - box.top) / box.height;
  const y2 = (endY - box.top) / box.height;

  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  const clampedMinX = Math.max(0, Math.min(1, minX));
  const clampedMaxX = Math.max(0, Math.min(1, maxX));
  const clampedMinY = Math.max(0, Math.min(1, minY));
  const clampedMaxY = Math.max(0, Math.min(1, maxY));

  const width = clampedMaxX - clampedMinX;
  const height = clampedMaxY - clampedMinY;

  if (width < 0.01 || height < 0.01) {
    return null;
  }

  const roundedX = Math.round(clampedMinX * 1e6) / 1e6;
  const roundedY = Math.round(clampedMinY * 1e6) / 1e6;
  const roundedW = Math.round(width * 1e6) / 1e6;
  const roundedH = Math.round(height * 1e6) / 1e6;

  return {
    x: roundedX,
    y: roundedY,
    width: roundedW,
    height: roundedH,
  };
}

/**
 * Returns CSS left, top, width, height as percentages for absolutely positioned overlays.
 */
export function toPercentStyle(rect: {
  x: number;
  y: number;
  width: number;
  height: number;
}): string {
  const left = `${rect.x * 100}%`;
  const top = `${rect.y * 100}%`;
  const width = `${rect.width * 100}%`;
  const height = `${rect.height * 100}%`;
  return `left: ${left}; top: ${top}; width: ${width}; height: ${height};`;
}

/**
 * Returns r1, r2, and so on: the first unused identifier not present in `existingIds`.
 */
export function newRegionId(existingIds: string[] | Iterable<string>): string {
  const set = new Set(existingIds);
  let i = 1;
  while (set.has(`r${i}`)) {
    i++;
  }
  return `r${i}`;
}

/**
 * Returns true for trimmed text that starts with http:// or https:// and has no whitespace.
 */
export function isLikelyUrl(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return false;
  }
  return !/\s/.test(trimmed);
}

/**
 * Splits text on newlines, keeps likely URLs, ignores lines starting with '#'
 * (text/uri-list comments), dedupes, and preserves order.
 */
export function urlsFromText(text: string): string[] {
  const lines = text.split(/\r?\n/);
  const result: string[] = [];
  const seen = new Set<string>();

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith("#")) {
      continue;
    }
    if (isLikelyUrl(trimmed)) {
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }

  return result;
}

/**
 * Labels an inspiration item:
 * - URL items show hostname without leading 'www.'
 * - Image items show their notes' first line (up to 40 chars) if set,
 *   otherwise "Image N" where N is their 1-based index among image items in `allItems`.
 */
export function inspirationLabel(
  item: Inspiration,
  allItems: Inspiration[] = []
): string {
  if (item.kind !== "image") {
    try {
      const src =
        item.source.startsWith("http://") || item.source.startsWith("https://")
          ? item.source
          : `https://${item.source}`;
      const u = new URL(src);
      return u.hostname.replace(/^www\./, "");
    } catch {
      return item.source;
    }
  }

  if (item.notes && item.notes.trim().length > 0) {
    const firstLine = item.notes.split(/\r?\n/)[0]?.trim();
    if (firstLine && firstLine.length > 0) {
      return firstLine.slice(0, 40);
    }
  }

  const imageItems = allItems.filter((it) => it.kind === "image");
  const idx = imageItems.findIndex((it) => it.id === item.id);
  const number = idx >= 0 ? idx + 1 : 1;
  return `Image ${number}`;
}

