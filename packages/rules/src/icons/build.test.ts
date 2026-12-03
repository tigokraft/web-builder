import { describe, expect, it } from "vitest";
import { buildIconSvg, type IconShape } from "./build.js";
import { checkCustomIcon, type CustomIconSpec } from "./custom.js";

const SET: CustomIconSpec = {
  library: "custom",
  style: "outline",
  kind: "stroke",
  corners: "rounded",
  strokeWidth: 2,
  customSet: true,
  reference: { extent: 19 },
};

function build(shapes: IconShape[], spec: CustomIconSpec = SET) {
  const built = buildIconSvg(shapes, spec);
  return { ...built, check: checkCustomIcon(built.svg, spec) };
}

describe("buildIconSvg", () => {
  it("draws a keyline clock that passes every rule without warnings", () => {
    const { svg, check } = build([{ shape: "circle" }, { shape: "polyline", points: [[12, 7], [12, 12], [15, 15]] }]);
    expect(svg).toContain('<circle cx="12" cy="12" r="9"/>');
    expect(svg).toContain('stroke-width="2" stroke-linecap="round" stroke-linejoin="round"');
    expect(check.issues).toEqual([]);
  });

  it("sizes keyline rects to the stroke and the set's corner radius", () => {
    const { svg, check } = build([{ shape: "rect", keyline: "portrait" }, { shape: "line", from: [9, 9], to: [15, 9] }]);
    expect(svg).toContain('<rect x="5" y="3" width="14" height="18" rx="2"/>');
    expect(check.ok).toBe(true);
    const sharp = buildIconSvg([{ shape: "rect", keyline: "square" }], { ...SET, corners: "sharp", caps: "square" });
    expect(sharp.svg).toContain('<rect x="4" y="4" width="16" height="16"/>');
    expect(sharp.svg).toContain('stroke-linecap="square" stroke-linejoin="miter"');
  });

  it("snaps straight strokes onto whole pixels for odd stroke widths", () => {
    const thin = { ...SET, strokeWidth: 1.5 };
    const { svg, notes, check } = build([{ shape: "rect", keyline: "square" }, { shape: "line", from: [8, 12], to: [16, 12] }], thin);
    expect(svg).toContain('d="M8 11.75L16 11.75"');
    expect(notes[0]).toMatch(/y=12 to y=11.75/);
    expect(check.issues.map((i) => i.rule)).not.toContain("custom-icon-pixel");
  });

  it("shifts polylines whole so straight runs are crisp and diagonals keep their angle", () => {
    const thin = { ...SET, strokeWidth: 1.5 };
    const { svg, check } = build([{ shape: "circle" }, { shape: "polyline", points: [[12, 7], [12, 12], [15, 15]] }], thin);
    expect(svg).toContain('points="11.75 7 11.75 12 14.75 15"');
    expect(check.issues).toEqual([]);
  });

  it("draws chevrons and arrow heads at 45 degrees", () => {
    const chevron = build([{ shape: "chevron", direction: "right" }]);
    expect(chevron.svg).toContain('points="9 6 15 12 9 18"');
    expect(chevron.check.issues.map((i) => i.rule)).not.toContain("custom-icon-angle");
    const arrow = build([{ shape: "arrow", from: [5, 12], to: [19, 12] }]);
    expect(arrow.check.ok).toBe(true);
    expect(arrow.check.issues.map((i) => i.rule)).not.toContain("custom-icon-angle");
  });

  it("draws arcs clockwise from 12 o'clock and regular polygons", () => {
    const { svg } = build([{ shape: "arc", r: 9, start: 0, end: 270 }]);
    expect(svg).toContain('d="M12 3A9 9 0 1 1 3 12"');
    const hex = buildIconSvg([{ shape: "polygon", sides: 6, r: 9 }], SET).svg;
    expect(hex).toMatch(/^<svg [^>]+><polygon points="12 3 /);
  });

  it("refuses open strokes in fill styles", () => {
    const fill: CustomIconSpec = { ...SET, kind: "fill", strokeWidth: 0 };
    expect(() => buildIconSvg([{ shape: "line", from: [4, 4], to: [20, 20] }], fill)).toThrow(/fill styles draw closed shapes/);
    expect(buildIconSvg([{ shape: "rect", keyline: "square" }], fill).svg).toContain('fill="currentColor"><rect x="3" y="3" width="18" height="18" rx="2"/>');
  });
});
