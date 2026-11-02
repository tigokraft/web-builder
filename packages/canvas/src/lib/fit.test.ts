import { describe, it, expect } from "vitest";
import { boundsOf, fitTransform } from "./fit";

describe("boundsOf", () => {
  it("returns null for no rects", () => {
    expect(boundsOf([])).toBeNull();
  });

  it("spans all rects", () => {
    expect(
      boundsOf([
        { x: 0, y: 0, width: 100, height: 50 },
        { x: 200, y: 20, width: 100, height: 300 },
      ])
    ).toEqual({ x: 0, y: 0, width: 300, height: 320 });
  });
});

describe("fitTransform", () => {
  it("scales a wide screen to the viewport width and centers it", () => {
    const t = fitTransform(
      { x: 0, y: 0, width: 1440, height: 900 },
      { width: 1260, height: 856 }
    );
    expect(t).not.toBeNull();
    // (1260 - 96) / 1440 = 0.808 limits width; (856 - 96) / 900 = 0.844
    expect(t!.scale).toBe(0.81);
    expect(t!.x).toBe(Math.round(630 - 720 * 0.81));
    expect(t!.y).toBe(Math.round(428 - 450 * 0.81));
    // frame left edge stays inside the viewport
    expect(t!.x).toBeGreaterThanOrEqual(0);
  });

  it("limits scale by height when the content is tall", () => {
    const t = fitTransform(
      { x: 0, y: 0, width: 400, height: 3000 },
      { width: 1000, height: 800 }
    );
    expect(t!.scale).toBe(0.23);
  });

  it("never scales above 100%", () => {
    const t = fitTransform(
      { x: 0, y: 0, width: 100, height: 100 },
      { width: 1000, height: 800 }
    );
    expect(t).toEqual({ x: 450, y: 350, scale: 1 });
  });

  it("centers content that does not start at the origin", () => {
    const t = fitTransform(
      { x: 500, y: 100, width: 200, height: 200 },
      { width: 1000, height: 800 }
    );
    expect(t).toEqual({ x: -100, y: 200, scale: 1 });
  });

  it("returns null for an empty viewport or empty content", () => {
    expect(
      fitTransform({ x: 0, y: 0, width: 0, height: 10 }, { width: 100, height: 100 })
    ).toBeNull();
    expect(
      fitTransform({ x: 0, y: 0, width: 10, height: 10 }, { width: 0, height: 100 })
    ).toBeNull();
  });
});
