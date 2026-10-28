import type { CanvasFrame, Component } from "./types";

export const FRAME_WIDTH = 360;
export const COLUMN_GAP = 48;
export const ROW_GAP = 48;
export const NUM_COLUMNS = 3;
export const DEFAULT_PREVIEW_HEIGHT = 320;

/**
 * Frame chrome height:
 * - Frame title: font-size 12px (--ui-font-size-sm) * 1.4 line-height (--ui-line-height) ≈ 17px
 * - Frame gap: 4px (--ui-space-1)
 * - Frame body border: 1px top + 1px bottom = 2px
 * Total: 17 + 4 + 2 = 23px
 */
export const FRAME_CHROME_HEIGHT = 23;

export interface ComputeKitFramesOptions {
  numColumns?: number;
  columnWidth?: number;
  gapX?: number;
  gapY?: number;
  defaultHeight?: number;
  chromeHeight?: number;
}

export function computeKitFrames(
  components: readonly Component[],
  measuredHeights: Record<string, number>,
  options: ComputeKitFramesOptions = {}
): CanvasFrame[] {
  const numColumns =
    options.numColumns && options.numColumns > 0 ? options.numColumns : NUM_COLUMNS;
  const columnWidth = options.columnWidth ?? FRAME_WIDTH;
  const gapX = options.gapX ?? COLUMN_GAP;
  const gapY = options.gapY ?? ROW_GAP;
  const defaultHeight = options.defaultHeight ?? DEFAULT_PREVIEW_HEIGHT;
  const chromeHeight = options.chromeHeight ?? FRAME_CHROME_HEIGHT;

  const colHeights = new Array<number>(numColumns).fill(0);

  return components.map((comp) => {
    let shortestCol = 0;
    let minHeight = colHeights[0] ?? 0;

    for (let c = 1; c < numColumns; c++) {
      const colH = colHeights[c] ?? 0;
      if (colH < minHeight) {
        minHeight = colH;
        shortestCol = c;
      }
    }

    const measured = measuredHeights[comp.id];

    const previewHeight =
      typeof measured === "number" && measured > 0 ? measured : defaultHeight;
    const height = previewHeight + chromeHeight;

    const x = shortestCol * (columnWidth + gapX);
    const y = minHeight;

    colHeights[shortestCol] = y + height + gapY;

    return {
      id: comp.id,
      kind: "component",
      title: comp.name,
      x,
      y,
      width: columnWidth,
      height,
    };
  });
}
