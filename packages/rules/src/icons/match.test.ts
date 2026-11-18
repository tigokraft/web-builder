import { describe, expect, it } from "vitest";
import { atStrokeWidth, compareIconStyles, measureProfile, secondaryStrokeWidth, strokeEnds, type IconStyleProfile } from "./match.js";

const stroke = (inset: number, width = 2, cap = "round", join = "round", viewBox = 24) =>
  `<svg viewBox="0 0 ${viewBox} ${viewBox}" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="${cap}" stroke-linejoin="${join}"><rect x="${inset}" y="${inset}" width="${24 - 2 * inset}" height="${24 - 2 * inset}" rx="2"/><path d="M9 12h6"/></svg>`;

const base: IconStyleProfile = {
  label: "lucide outline",
  kind: "stroke",
  corners: "rounded",
  strokeWidth: 2,
  strokeAdjustable: true,
  cap: "round",
  join: "round",
  extent: 18,
  coverage: { min: 0.2, max: 0.5 },
};

describe("style profiles", () => {
  it("reads the cap and join most stroked icons use", () => {
    expect(strokeEnds([stroke(3), stroke(3), stroke(3, 2, "butt", "miter")])).toEqual({ cap: "round", join: "round" });
    expect(strokeEnds(['<svg viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>'])).toEqual({});
  });

  it("redraws lines at a weight on the 24 grid", () => {
    expect(atStrokeWidth(stroke(3, 2), 1.5)).toContain('stroke-width="1.5"');
    expect(atStrokeWidth(stroke(3, 32, "round", "round", 256), 1.5)).toContain('stroke-width="16"');
  });

  it("measures size and density at the width it is drawn at", () => {
    const svgs = Array(24).fill(stroke(3, 1));
    const thin = measureProfile(svgs);
    const thick = measureProfile(svgs, 2.5);
    expect(thick.coverage?.min ?? 0).toBeGreaterThan(thin.coverage?.min ?? 1);
    expect(thin.cap).toBe("round");
  });

  it("draws adjustable secondaries at the primary's line", () => {
    expect(secondaryStrokeWidth(base, { kind: "stroke", strokeWidth: 1.5, strokeAdjustable: true })).toBe(2);
    expect(secondaryStrokeWidth(base, { kind: "stroke", strokeWidth: 1.5, strokeAdjustable: false })).toBe(1.5);
  });
});

describe("compareIconStyles", () => {
  it("accepts a set that measures the same", () => {
    const out = compareIconStyles(base, { ...base, label: "tabler outline", extent: 19, coverage: { min: 0.25, max: 0.6 } });
    expect(out.ok).toBe(true);
    expect(out.checks.map((c) => c.message)).toEqual([
      "kind: stroke in both",
      "line: 2px and 2px",
      "corners: rounded in both",
      "line ends: round in both",
      "joins: round in both",
      "size: 18 and 19 units",
      "density: 0.2 to 0.5 and 0.25 to 0.6 overlap",
    ]);
  });

  it("names each measure that differs and by how much", () => {
    const out = compareIconStyles(base, {
      label: "carbon",
      kind: "stroke",
      corners: "sharp",
      strokeWidth: 1.5,
      strokeAdjustable: false,
      cap: "butt",
      join: "miter",
      extent: 21,
      coverage: { min: 0.55, max: 0.7 },
    });
    expect(out.ok).toBe(false);
    expect(out.checks.filter((c) => !c.ok).map((c) => c.message)).toEqual([
      "line: lucide outline 2px, carbon 1.5px, 0.5px apart (limit 0.25)",
      "corners: lucide outline rounded, carbon sharp",
      "line ends: lucide outline round, carbon butt",
      "joins: lucide outline round, carbon miter",
      "size: lucide outline 18 units, carbon 21, 3 apart (limit 1.5)",
      "density: lucide outline 0.2 to 0.5, carbon 0.55 to 0.7, no overlap",
    ]);
  });

  it("skips caps and joins when a set outlines its lines", () => {
    const { cap: _c, join: _j, ...outlined } = base;
    const out = compareIconStyles(base, { ...outlined, label: "outlined" });
    expect(out.checks.map((c) => c.measure)).toEqual(["kind", "line", "corners", "size", "density"]);
  });
});
