import { describe, it, expect } from "vitest";
import {
  computeKitFrames,
  FRAME_CHROME_HEIGHT,
  DEFAULT_PREVIEW_HEIGHT,
  FRAME_WIDTH,
  COLUMN_GAP,
} from "./layout";
import type { Component, CanvasFrame } from "./types";

function framesOverlap(a: CanvasFrame, b: CanvasFrame): boolean {
  const horizontalOverlap = a.x < b.x + b.width && a.x + a.width > b.x;
  const verticalOverlap = a.y < b.y + b.height && a.y + a.height > b.y;
  return horizontalOverlap && verticalOverlap;
}

function createComponent(id: string, name = id): Component {
  return {
    id,
    name,
    description: "",
    variants: [],
    states: [],
    tokens: [],
    html: `<div>${name}</div>`,
  };
}

describe("kit frames masonry layout", () => {
  it("proves no two frames overlap for heights 100, 600, 320, 450, 99, 570, 286", () => {
    const heights = [100, 600, 320, 450, 99, 570, 286];
    const components = heights.map((_, i) => createComponent(`comp-${i}`));
    const measuredHeights = Object.fromEntries(
      heights.map((h, i) => [`comp-${i}`, h])
    );

    const frames = computeKitFrames(components, measuredHeights);

    expect(frames).toHaveLength(heights.length);

    for (let i = 0; i < frames.length; i++) {
      const a = frames[i]!;
      for (let j = i + 1; j < frames.length; j++) {
        const b = frames[j]!;
        const overlaps = framesOverlap(a, b);
        expect(overlaps).toBe(false);
      }
    }
  });

  it("proves items fill the shortest column first", () => {
    const heights = [100, 600, 320, 450, 99, 570, 286];
    const components = heights.map((_, i) => createComponent(`comp-${i}`));
    const measuredHeights = Object.fromEntries(
      heights.map((h, i) => [`comp-${i}`, h])
    );

    const frames = computeKitFrames(components, measuredHeights);

    const expectedCols = [0, 1, 2, 0, 2, 2, 1];

    frames.forEach((frame, idx) => {
      const expectedCol = expectedCols[idx]!;
      const expectedX = expectedCol * (FRAME_WIDTH + COLUMN_GAP);
      expect(frame.x).toBe(expectedX);
    });

    const col0Frames = frames.filter((f) => f.x === 0);
    const col1Frames = frames.filter((f) => f.x === FRAME_WIDTH + COLUMN_GAP);
    const col2Frames = frames.filter((f) => f.x === 2 * (FRAME_WIDTH + COLUMN_GAP));

    expect(col0Frames.map((f) => f.id)).toEqual(["comp-0", "comp-3"]);
    expect(col1Frames.map((f) => f.id)).toEqual(["comp-1", "comp-6"]);
    expect(col2Frames.map((f) => f.id)).toEqual(["comp-2", "comp-4", "comp-5"]);
  });

  it("proves default height used when unmeasured", () => {
    const components = [
      createComponent("comp-unmeasured-1"),
      createComponent("comp-measured"),
      createComponent("comp-unmeasured-2"),
    ];

    const measuredHeights = {
      "comp-measured": 500,
    };

    const frames = computeKitFrames(components, measuredHeights);

    const expectedDefaultHeight = DEFAULT_PREVIEW_HEIGHT + FRAME_CHROME_HEIGHT;
    const expectedMeasuredHeight = 500 + FRAME_CHROME_HEIGHT;

    expect(frames[0]!.height).toBe(expectedDefaultHeight);
    expect(frames[1]!.height).toBe(expectedMeasuredHeight);
    expect(frames[2]!.height).toBe(expectedDefaultHeight);

    for (let i = 0; i < frames.length; i++) {
      for (let j = i + 1; j < frames.length; j++) {
        expect(framesOverlap(frames[i]!, frames[j]!)).toBe(false);
      }
    }
  });
});
