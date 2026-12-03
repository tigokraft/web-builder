import { describe, expect, it } from "vitest";
import {
  REFERENCE_CURVES,
  REFERENCE_DURATIONS,
  bezierProgress,
  describeEasing,
  findReferenceCurve,
  referenceCurveCss,
  sampleEasing,
} from "./motion-curves.js";

describe("reference curves", () => {
  it("have unique ids and valid CSS", () => {
    const ids = REFERENCE_CURVES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const curve of REFERENCE_CURVES) {
      const css = referenceCurveCss(curve);
      expect(css).toMatch(/^(cubic-bezier|linear)\(/);
      const samples = sampleEasing(css);
      expect(samples?.[0]).toBeCloseTo(0, 3);
      expect(samples?.at(-1)).toBeCloseTo(1, 3);
    }
  });

  it("carry the corrected Fluent and Material 3 values", () => {
    expect(findReferenceCurve("fluent-2.curveDecelerateMax")?.bezier).toEqual([0.1, 0.9, 0.2, 1]);
    expect(findReferenceCurve("fluent-2.curveAccelerateMax")?.bezier).toEqual([0.9, 0.1, 1, 0.2]);
    expect(findReferenceCurve("fluent-2.curveDecelerateMid")?.bezier).toEqual([0, 0, 0, 1]);
    expect(findReferenceCurve("material-3.emphasized-decelerate")?.bezier).toEqual([0.05, 0.7, 0.1, 1]);
    expect(findReferenceCurve("material-3.emphasized-accelerate")?.bezier).toEqual([0.3, 0, 0.8, 0.15]);
    expect(
      REFERENCE_DURATIONS.filter((d) => d.system === "carbon").map((d) => d.ms)
    ).toEqual([70, 110, 150, 240, 400, 700]);
  });

  it("compile Apple springs to linear()", () => {
    const bouncy = findReferenceCurve("apple.bouncy");
    expect(bouncy).toBeDefined();
    if (!bouncy) return;
    expect(referenceCurveCss(bouncy)).toMatch(/^linear\(/);
  });
});

describe("bezierProgress", () => {
  it("matches the identity curve and known midpoints", () => {
    expect(bezierProgress([0, 0, 1, 1], 0.3)).toBeCloseTo(0.3, 5);
    expect(bezierProgress([0.42, 0, 0.58, 1], 0.5)).toBeCloseTo(0.5, 5);
    expect(bezierProgress([0, 0, 0.58, 1], 0.5)).toBeGreaterThan(0.6);
  });
});

describe("describeEasing", () => {
  it("reads a decelerate curve as a snappy enter", () => {
    const d = describeEasing("cubic-bezier(0.1, 0.9, 0.2, 1)");
    expect(d?.role).toBe("enter");
    expect(d?.words).toContain("fast start");
    expect(d?.words).toContain("soft landing");
    expect(d?.nearest[0]?.id).toBe("fluent-2.curveDecelerateMax");
  });

  it("reads an accelerate curve as an exit", () => {
    const d = describeEasing("cubic-bezier(0.3, 0, 1, 1)");
    expect(d?.role).toBe("exit");
    expect(d?.words).toContain("slow start");
    expect(d?.words).toContain("abrupt stop");
  });

  it("measures overshoot and anticipation", () => {
    const back = describeEasing("cubic-bezier(0.34, 1.56, 0.64, 1)");
    expect(back?.overshootPercent).toBeGreaterThan(5);
    expect(back?.words.some((w) => w.startsWith("overshoots"))).toBe(true);
    const wind = describeEasing("cubic-bezier(0.6, -0.28, 0.735, 0.045)");
    expect(wind?.anticipationPercent).toBeGreaterThan(5);
  });

  it("reads keywords and linear", () => {
    expect(describeEasing("linear")?.role).toBe("linear");
    expect(describeEasing("ease-in-out")?.words).toContain("eases in and out");
    expect(describeEasing("steps(4)")).toBeNull();
  });
});
