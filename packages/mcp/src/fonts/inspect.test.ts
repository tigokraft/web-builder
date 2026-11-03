import { describe, expect, it } from "vitest";
import { cssWeight, fontSubsets, inspectFont } from "./inspect.js";
import { readSfnt } from "./sfnt.js";
import { interSubset } from "./testfont.js";

describe("inspectFont", () => {
  it("reads names, axes, features and metrics", () => {
    const info = inspectFont(readSfnt(interSubset()));
    expect(info.family).toBe("Inter");
    expect(info.copyright).toMatch(/Inter Project Authors/);
    expect(info.outlines).toBe("truetype");
    expect(info.italic).toBe(false);
    expect(info.axes.map((a) => a.tag)).toEqual(["opsz", "wght"]);
    expect(info.features).toEqual(expect.arrayContaining(["tnum", "ss01", "kern", "mark"]));
    expect(info.metrics.xHeightRatio).toBeGreaterThan(0.5);
    expect(info.metrics.xHeightRatio).toBeLessThan(0.6);
    expect(cssWeight(info)).toBe("100 900");
    expect(fontSubsets(info)).toEqual([]);
  });
});
