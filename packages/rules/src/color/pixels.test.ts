import { describe, it, expect } from "vitest";
import { computePixelStats, pixelIssues, type PixelStats } from "./pixels.js";

function makeSolidRgba(
  width: number,
  height: number,
  r: number,
  g: number,
  b: number,
  a = 255
): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = a;
  }
  return data;
}

function makeSplitRowsRgba(
  width: number,
  height: number,
  splitRow: number,
  top: [number, number, number, number?],
  bottom: [number, number, number, number?]
): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const color = y < splitRow ? top : bottom;
    const a = color[3] ?? 255;
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;
      data[idx] = color[0];
      data[idx + 1] = color[1];
      data[idx + 2] = color[2];
      data[idx + 3] = a;
    }
  }
  return data;
}

describe("computePixelStats", () => {
  const ctx = { path: "screens.home.desktop.light", where: "at desktop light" };

  it("reports vivid 0, neutral 1, and M 0 for a pure white image", () => {
    const data = makeSolidRgba(10, 10, 255, 255, 255);
    const stats = computePixelStats(data, 10, 10);

    expect(stats.sampled).toBe(25);
    expect(stats.vividShare).toBe(0);
    expect(stats.neutralShare).toBe(1);
    expect(stats.colorfulness).toBeCloseTo(0, 6);
    expect(pixelIssues(stats, {}, ctx)).toEqual([]);
  });

  it("reports vivid ~0.5 and M > 82 (error) for a half saturated red image", () => {
    const data = makeSplitRowsRgba(8, 8, 4, [255, 0, 0], [255, 255, 255]);
    const stats = computePixelStats(data, 8, 8);

    expect(stats.sampled).toBe(16);
    expect(stats.vividShare).toBeCloseTo(0.5, 5);
    expect(stats.neutralShare).toBeCloseTo(0.5, 5);
    expect(stats.colorfulness).toBeGreaterThan(82);

    const issues = pixelIssues(stats, {}, ctx);
    const vividErrors = issues.filter(
      (i) => i.rule === "color-vivid-area" && i.severity === "error"
    );
    const colorfulnessErrors = issues.filter(
      (i) => i.rule === "color-colorfulness" && i.severity === "error"
    );
    expect(vividErrors).toHaveLength(1);
    expect(vividErrors[0]!.message).toContain("50.0%");
    expect(vividErrors[0]!.message).toContain("at desktop light");
    expect(vividErrors[0]!.fix).toContain("accent fills");
    expect(vividErrors[0]!.fix).toContain("saturated backgrounds");
    expect(vividErrors[0]!.fix).toContain("imagery");

    expect(colorfulnessErrors).toHaveLength(1);
    expect(colorfulnessErrors[0]!.message).toMatch(/\d+\.\d/);
    expect(colorfulnessErrors[0]!.fix).toContain("saturated backgrounds");
  });

  it("honors step and maxHeight options", () => {
    // Top 4 rows white, bottom 4 rows pure red.
    const data = makeSplitRowsRgba(8, 8, 4, [255, 255, 255], [255, 0, 0]);

    const firstHalf = computePixelStats(data, 8, 8, { maxHeight: 4, step: 2 });
    expect(firstHalf.sampled).toBe(8);
    expect(firstHalf.vividShare).toBe(0);
    expect(firstHalf.neutralShare).toBe(1);
    expect(firstHalf.colorfulness).toBeCloseTo(0, 6);

    const step1 = computePixelStats(data, 8, 8, { step: 1 });
    expect(step1.sampled).toBe(64);
    expect(step1.vividShare).toBeCloseTo(0.5, 5);

    const step4 = computePixelStats(data, 8, 8, { step: 4 });
    expect(step4.sampled).toBe(4);
    expect(step4.vividShare).toBeCloseTo(0.5, 5);
  });

  it("skips pixels with alpha below 128 and supports Uint8ClampedArray", () => {
    const data = new Uint8ClampedArray(
      makeSplitRowsRgba(4, 4, 2, [255, 0, 0, 127], [255, 255, 255, 128])
    );
    const stats = computePixelStats(data, 4, 4, { step: 1 });
    expect(stats.sampled).toBe(8);
    expect(stats.vividShare).toBe(0);
    expect(stats.neutralShare).toBe(1);

    const allTransparent = makeSolidRgba(4, 4, 255, 0, 0, 0);
    const emptyStats = computePixelStats(allTransparent, 4, 4);
    expect(emptyStats).toEqual({
      vividShare: 0,
      neutralShare: 0,
      colorfulness: 0,
      sampled: 0,
    });
    expect(pixelIssues(emptyStats, {}, ctx)).toEqual([]);
  });
});

describe("pixelIssues caps and defaults", () => {
  const ctx = { path: "screens.home.desktop.light", where: "at desktop light" };

  it("emits universal warnings for vivid > 10% and neutral < 60% when no caps are set", () => {
    const stats: PixelStats = {
      vividShare: 0.125,
      neutralShare: 0.55,
      colorfulness: 45.2,
      sampled: 1000,
    };

    const issues = pixelIssues(stats, {}, ctx);
    expect(issues).toHaveLength(2);
    expect(issues.every((i) => i.rule === "color-vivid-area")).toBe(true);
    expect(issues.every((i) => i.severity === "warning")).toBe(true);
    expect(issues[0]!.message).toContain("12.5%");
    expect(issues[1]!.message).toContain("55.0%");
  });

  it("overrides defaults when caps are set and keeps unconfigured defaults active", () => {
    const stats: PixelStats = {
      vividShare: 0.12,
      neutralShare: 0.55,
      colorfulness: 60,
      sampled: 1000,
    };

    // Setting maxVividAreaPct suppresses the 10% and 60% warnings and uses the cap for error.
    expect(pixelIssues(stats, { maxVividAreaPct: 15 }, ctx)).toEqual([]);

    const tightVivid = pixelIssues(stats, { maxVividAreaPct: 10 }, ctx);
    expect(tightVivid).toHaveLength(1);
    expect(tightVivid[0]).toMatchObject({
      rule: "color-vivid-area",
      severity: "error",
    });

    // Setting only maxColorfulness triggers colorfulness error while 10% and 60% warnings still apply.
    const onlyM = pixelIssues(stats, { maxColorfulness: 40 }, ctx);
    expect(onlyM.filter((i) => i.severity === "warning")).toHaveLength(2);
    const mError = onlyM.find((i) => i.rule === "color-colorfulness");
    expect(mError).toMatchObject({ severity: "error" });
    expect(mError!.message).toContain("60.0");

    // Raising maxColorfulness above 82 suppresses the default M > 82 error.
    const highMStats: PixelStats = {
      vividShare: 0.05,
      neutralShare: 0.8,
      colorfulness: 85,
      sampled: 1000,
    };
    expect(
      pixelIssues(highMStats, {}, ctx).map((i) => [i.rule, i.severity])
    ).toEqual([["color-colorfulness", "error"]]);
    expect(pixelIssues(highMStats, { maxColorfulness: 90 }, ctx)).toEqual([]);
  });
});
