import { describe, expect, it } from "vitest";
import { customSpecFor } from "./custom.js";
import { endShapes, lineWeight } from "./geometry.js";
import { measureIconStyle } from "./measure.js";

const svg = (body: string, vb = "0 0 24 24") => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}">${body}</svg>`;
/** A 1.5 thick bar drawn as a filled outline, with round or square ends. */
const ROUND_BAR = svg('<path fill="currentColor" d="M4 11.25h16a.75.75 0 0 1 0 1.5H4a.75.75 0 0 1 0-1.5z"/>');
const SQUARE_BAR = svg('<path fill="currentColor" d="M4 11.25h16v1.5H4z"/>');
const STROKED = svg('<path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/>');
const SOLID = svg('<circle fill="currentColor" cx="12" cy="12" r="9"/>');

describe("lineWeight", () => {
  it("measures stroked and outlined lines on the 24 grid", () => {
    expect(lineWeight(STROKED, 0.0625)! + 0.0625).toBeCloseTo(2, 1);
    expect(lineWeight(ROUND_BAR, 0.0625)! + 0.0625).toBeCloseTo(1.5, 1);
  });

  it("scales sets drawn on another grid", () => {
    const big = svg('<path fill="currentColor" d="M40 120h176v16H40z"/>', "0 0 256 256");
    expect(lineWeight(big, 0.0625)! + 0.0625).toBeCloseTo(1.5, 1);
  });

  it("measures solid shapes as thick", () => {
    expect(lineWeight(SOLID, 0.0625)!).toBeGreaterThan(8);
  });
});

describe("endShapes", () => {
  it("counts arcs at line ends as curves and square ends as lines", () => {
    expect(endShapes(ROUND_BAR, 1.5)).toEqual({ curves: 2, lines: 0 });
    expect(endShapes(SQUARE_BAR, 1.5)).toEqual({ curves: 0, lines: 2 });
  });
});

describe("measureIconStyle", () => {
  it("reads real strokes, their width and caps", () => {
    expect(measureIconStyle([STROKED, STROKED])).toEqual({ kind: "stroke", corners: "rounded", strokeWidth: 2, strokeAdjustable: true });
  });

  it("measures outlined line icons as a fixed stroke with estimated corners", () => {
    expect(measureIconStyle([ROUND_BAR, ROUND_BAR])).toEqual({ kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, cornersEstimated: true });
    expect(measureIconStyle([SQUARE_BAR, SQUARE_BAR]).corners).toBe("sharp");
    expect(measureIconStyle([ROUND_BAR], "outline-sharp").corners).toBe("sharp");
    expect(measureIconStyle([SQUARE_BAR], "rounded").corners).toBe("rounded");
  });

  it("reads solid shapes as a fill style, and trusts the style name in close calls", () => {
    expect(measureIconStyle([SOLID, SOLID]).kind).toBe("fill");
    expect(measureIconStyle([ROUND_BAR], "filled").kind).toBe("fill");
    expect(measureIconStyle([SOLID], "outline").kind).toBe("stroke");
  });

  it("reads translucent layers as two-tone", () => {
    const duo = svg('<path fill="currentColor" opacity=".2" d="M4 4h16v16H4z"/><path fill="currentColor" d="M4 11.25h16v1.5H4z"/>');
    expect(measureIconStyle([duo, duo]).kind).toBe("duotone");
  });
});

describe("customSpecFor", () => {
  it("uses the style snapshot in icons.json for any library", () => {
    const spec = customSpecFor(
      { library: "mdi", style: "outline", strokeWidth: 2, styles: { outline: { kind: "stroke", corners: "sharp", strokeWidth: 2, strokeAdjustable: false } } },
      "outline"
    );
    expect(spec).toMatchObject({ library: "mdi", style: "outline", kind: "stroke", corners: "sharp", strokeWidth: 2 });
  });

  it("carries a sharp style's fixed cap", () => {
    const style = { kind: "stroke" as const, corners: "sharp" as const, strokeWidth: 2, strokeAdjustable: true, caps: "square" as const };
    expect(customSpecFor({ library: "custom", style: "outline", strokeWidth: 2, styles: { outline: style } }, "outline")?.caps).toBe("square");
    const rounded = { ...style, corners: "rounded" as const };
    expect(customSpecFor({ library: "custom", style: "outline", strokeWidth: 2, styles: { outline: rounded } }, "outline")?.caps).toBeUndefined();
  });

  it("falls back to the curated catalog and refuses styles that are not chosen", () => {
    expect(customSpecFor({ library: "lucide", style: "outline", strokeWidth: 1.5 }, "outline")?.strokeWidth).toBe(1.5);
    expect(customSpecFor({ library: "mdi", style: "outline", strokeWidth: 2 }, "outline")).toBeNull();
    expect(customSpecFor({ library: "lucide", style: "outline", strokeWidth: 2 }, "fill")).toBeNull();
  });
});
