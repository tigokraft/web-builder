import { describe, expect, it } from "vitest";
import { checkCustomIcon, type CustomIconSpec } from "./custom.js";
import { measureIcon, measurePath, referenceExtent } from "./geometry.js";

const LUCIDE: CustomIconSpec = { library: "lucide", style: "outline", kind: "stroke", corners: "rounded", strokeWidth: 2, reference: { extent: 20 } };
const ROOT = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
/** A receipt: rounded rect body and three lines; ink spans 3 to 21. */
const GOOD = `<svg ${ROOT}><rect x="5" y="4" width="14" height="16" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`;

function rules(svg: string, spec: CustomIconSpec = LUCIDE): string[] {
  return checkCustomIcon(svg, spec).issues.filter((i) => i.severity === "error").map((i) => i.rule);
}

describe("measurePath", () => {
  it("bounds cubic curves at their extrema, not their control points", () => {
    const { box } = measurePath("M4 12C4 2 20 2 20 12");
    expect(box?.minY).toBeCloseTo(4.5, 5);
    expect(box?.maxX).toBe(20);
  });

  it("reads arc flags written without separators", () => {
    const joined = measurePath("M21 10V5a2 2 0 00-2-2H5");
    expect(joined.box).toEqual(measurePath("M21 10V5a2 2 0 0 0-2-2H5").box);
    expect(joined.box?.minX).toBe(5);
  });

  it("stops on numbers after Z instead of looping", () => {
    expect(measurePath("M1 1h2z 5 5").segments).toBe(2);
  });

  it("bounds arcs and relative commands", () => {
    const { box, segments } = measurePath("M2 12a10 10 0 0 1 20 0");
    expect(box?.minY).toBeCloseTo(2, 1);
    expect(segments).toBe(1);
    expect(measurePath("M5 5h4v4H5z").box).toEqual({ minX: 5, minY: 5, maxX: 9, maxY: 9 });
  });
});

describe("measureIcon", () => {
  it("adds half the stroke and scales other grids to 24", () => {
    expect(measureIcon(GOOD).ink).toEqual({ minX: 4, minY: 3, maxX: 20, maxY: 21 });
    const big = measureIcon('<svg viewBox="0 0 256 256" fill="currentColor"><rect x="32" y="32" width="192" height="192"/></svg>');
    expect(big.extent).toBe(18);
  });

  it("skips invisible helper paths", () => {
    expect(measureIcon(`<svg ${ROOT}><path stroke="none" d="M0 0h24v24H0z" fill="none"/><path d="M8 12h8"/></svg>`).extent).toBe(10);
  });

  it("takes the median for the reference extent", () => {
    expect(referenceExtent([GOOD, GOOD, `<svg ${ROOT}><path d="M6 12h12"/></svg>`])).toBe(18);
  });
});

describe("checkCustomIcon", () => {
  it("passes a drawing that matches the style", () => {
    const res = checkCustomIcon(GOOD, LUCIDE);
    expect(res.issues).toEqual([]);
    expect(res.ok).toBe(true);
  });

  it("requires the 24 grid", () => {
    expect(rules(GOOD.replace('viewBox="0 0 24 24"', 'viewBox="0 0 48 48"'))).toContain("custom-icon-viewbox");
  });

  it("enforces the set's stroke width, caps and joins", () => {
    expect(rules(GOOD.replace('stroke-width="2"', 'stroke-width="1.5"'))).toContain("custom-icon-stroke-width");
    expect(rules(GOOD.replace('stroke-linecap="round"', 'stroke-linecap="square"'))).toContain("custom-icon-linecap");
    const sharp: CustomIconSpec = { ...LUCIDE, corners: "sharp" };
    expect(rules(GOOD, sharp)).toEqual(expect.arrayContaining(["custom-icon-linecap", "custom-icon-linejoin", "custom-icon-corners"]));
    const square = GOOD.replace('stroke-linecap="round" stroke-linejoin="round"', 'stroke-linecap="square" stroke-linejoin="miter"').replace(' rx="2"', "");
    expect(rules(square, sharp)).not.toContain("custom-icon-linecap");
    expect(rules(square, { ...sharp, caps: "butt" })).toContain("custom-icon-linecap");
  });

  it("forbids fills in stroke styles and strokes in fill styles", () => {
    expect(rules(GOOD.replace('fill="none"', 'fill="currentColor"'))).toContain("custom-icon-fill");
    const solid: CustomIconSpec = { ...LUCIDE, kind: "fill" };
    expect(rules(GOOD, solid)).toEqual(expect.arrayContaining(["custom-icon-fill", "custom-icon-stroke"]));
    expect(rules('<svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="3" width="16" height="18" rx="2"/></svg>', solid)).toEqual([]);
  });

  it("allows only currentColor and a short list of elements and attributes", () => {
    expect(rules(GOOD.replace('stroke="currentColor"', 'stroke="#ff0000"'))).toContain("custom-icon-color");
    expect(rules(GOOD.replace("</svg>", '<text x="4" y="4">A</text></svg>'))).toEqual(
      expect.arrayContaining(["custom-icon-element", "custom-icon-structure"])
    );
    expect(rules(GOOD.replace("<rect", '<rect transform="translate(1 0)"'))).toContain("custom-icon-attribute");
    expect(rules(GOOD.replace("<rect", '<rect onclick="x()"'))).toContain("custom-icon-attribute");
    expect(rules(GOOD.replace("<svg ", '<svg style="color:red" '))).toContain("custom-icon-attribute");
  });

  it("keeps ink inside the padding and centered", () => {
    expect(rules(`<svg ${ROOT}><rect x="0.5" y="4" width="14" height="16" rx="2"/></svg>`)).toEqual(
      expect.arrayContaining(["custom-icon-bounds", "custom-icon-centered"])
    );
  });

  it("matches the library's optical size", () => {
    const small = `<svg ${ROOT}><rect x="8" y="8" width="8" height="8" rx="2"/></svg>`;
    const res = checkCustomIcon(small, LUCIDE);
    expect(res.issues.find((i) => i.rule === "custom-icon-optical-size")?.fix).toContain("17 to 22");
    expect(rules(small, { ...LUCIDE, reference: undefined } as CustomIconSpec)).toContain("custom-icon-optical-size");
  });

  it("limits complexity and decimals", () => {
    const many = `<svg ${ROOT}>${Array.from({ length: 13 }, (_, i) => `<path d="M${4 + i} 4v16"/>`).join("")}</svg>`;
    expect(rules(many)).toContain("custom-icon-complexity");
    expect(rules(GOOD.replace("M9 8h6", "M9.12345 8h6"))).toContain("custom-icon-decimals");
  });

  it("warns on straight geometry off the quarter grid", () => {
    const res = checkCustomIcon(GOOD.replace('x="5"', 'x="5.1"').replace('width="14"', 'width="13.8"'), LUCIDE);
    expect(res.issues.map((i) => `${i.rule}:${i.severity}`)).toContain("custom-icon-grid:warning");
  });

  it("requires a gap between separate shapes", () => {
    const res = checkCustomIcon(GOOD.replace("M9 16h3", "M9 17.5h3"), LUCIDE);
    expect(res.issues.find((i) => i.rule === "custom-icon-spacing")?.message).toContain("separate shapes need 1.5");
    // Lines that meet the frame form one shape.
    expect(rules(GOOD.replace("M9 16h3", "M5 16h10"))).not.toContain("custom-icon-spacing");
  });

  it("balances the visual weight", () => {
    // A thick bar on the left and a thin foot: the box is centered, the weight is not.
    const heavy = `<svg ${ROOT}><path d="M4 3v18M6 3v18M8 3v18M4 20h16v-2"/></svg>`;
    expect(rules(heavy)).toContain("custom-icon-balance");
    expect(rules(GOOD)).not.toContain("custom-icon-balance");
  });

  it("keeps coverage inside the library band", () => {
    const banded: CustomIconSpec = { ...LUCIDE, reference: { extent: 20, coverage: { min: 0.5, max: 0.6 } } };
    expect(checkCustomIcon(GOOD, banded).issues.find((i) => i.rule === "custom-icon-density")?.message).toContain("lighter");
    expect(rules(GOOD, { ...LUCIDE, reference: { extent: 20, coverage: { min: 0.2, max: 0.6 } } })).toEqual([]);
  });

  it("limits detail to the library's 95th percentile", () => {
    expect(rules(GOOD, { ...LUCIDE, reference: { extent: 20, segments: 2 } })).not.toContain("custom-icon-complexity");
    const busy = GOOD.replace("M9 16h3", "M9 16h3M9 14h1M14 14h1M9 10h1M14 10h1M11 10h1M11 14h1M12 6h1M10 6h1M14 6h1M12 18h1M10 18h1M14 18h1");
    expect(rules(busy, { ...LUCIDE, reference: { extent: 20, segments: 12 } })).toContain("custom-icon-complexity");
  });

  it("sizes rect corners by the shape", () => {
    const small = `<svg ${ROOT}><rect x="4" y="3" width="16" height="18" rx="2"/><rect x="8" y="8" width="5" height="5" rx="2"/></svg>`;
    expect(checkCustomIcon(small, LUCIDE).issues.find((i) => i.rule === "custom-icon-corners")?.fix).toBe('Set rx="1".');
    expect(rules(small.replace('width="5" height="5" rx="2"', 'width="5" height="5" rx="1"'))).not.toContain("custom-icon-corners");
  });

  it("warns when straight strokes miss the pixel grid", () => {
    const thin: CustomIconSpec = { ...LUCIDE, strokeWidth: 1.5 };
    const svg = GOOD.replace('stroke-width="2"', 'stroke-width="1.5"');
    const pixel = checkCustomIcon(svg, thin).issues.find((i) => i.rule === "custom-icon-pixel");
    expect(pixel?.severity).toBe("warning");
    expect(pixel?.fix).toContain("x=18.75");
    expect(checkCustomIcon(GOOD, LUCIDE).issues.map((i) => i.rule)).not.toContain("custom-icon-pixel");
  });

  it("lets glyphs be smaller, lighter and lean toward their head, as library glyphs do", () => {
    const banded: CustomIconSpec = { ...LUCIDE, reference: { extent: 20, coverage: { min: 0.18, max: 0.62 } } };
    // Lucide's x, check and arrow-right.
    expect(rules(`<svg ${ROOT}><path d="M18 6 6 18M6 6l12 12"/></svg>`, banded)).toEqual([]);
    expect(rules(`<svg ${ROOT}><path d="M20 6 9 17l-5-5"/></svg>`, banded)).toEqual([]);
    expect(rules(`<svg ${ROOT}><path d="M5 12h14M12 5l7 7-7 7"/></svg>`, banded)).toEqual([]);
    // Too small even for a glyph; a closed shape keeps the full bands.
    expect(rules(`<svg ${ROOT}><path d="M15 9l-6 6M9 9l6 6"/></svg>`, banded)).toContain("custom-icon-optical-size");
    expect(rules(`<svg ${ROOT}><rect x="8" y="8" width="8" height="8" rx="1"/></svg>`, banded)).toContain("custom-icon-optical-size");
  });

  it("rejects input without an svg root", () => {
    expect(checkCustomIcon("<path d='M1 1'/>", LUCIDE).ok).toBe(false);
  });
});

describe("custom set craft", () => {
  const SET: CustomIconSpec = { ...LUCIDE, library: "custom", customSet: true, reference: { extent: 19 } };
  const warnings = (svg: string, spec: CustomIconSpec = SET) =>
    checkCustomIcon(svg, spec).issues.filter((i) => i.severity === "warning").map((i) => i.rule);

  it("passes base shapes drawn on their keylines", () => {
    expect(warnings(`<svg ${ROOT}><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 3"/></svg>`)).toEqual([]);
    expect(warnings(`<svg ${ROOT}><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 12h6"/></svg>`)).toEqual([]);
    expect(warnings(`<svg ${ROOT}><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6"/></svg>`)).toEqual([]);
  });

  it("warns when a circle is drawn at the square size", () => {
    const issues = checkCustomIcon(`<svg ${ROOT}><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 3"/></svg>`, SET).issues;
    const keyline = issues.find((i) => i.rule === "custom-icon-keyline");
    expect(keyline?.message).toMatch(/circle base shape measures 18x18.*keyline is 20x20/);
    expect(keyline?.fix).toContain('r="9"');
  });

  it("warns on diagonals off the 15 degree family in custom sets only", () => {
    const skewed = `<svg ${ROOT}><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 15l3-4 4 4"/></svg>`;
    expect(warnings(skewed)).toContain("custom-icon-angle");
    expect(warnings(skewed, LUCIDE)).not.toContain("custom-icon-angle");
    const even = `<svg ${ROOT}><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 15l3-3 3 3"/></svg>`;
    expect(warnings(even)).not.toContain("custom-icon-angle");
  });

  it("checks fill edges on whole pixels", () => {
    const FILL: CustomIconSpec = { library: "custom", style: "solid", kind: "fill", corners: "sharp", strokeWidth: 0, customSet: true };
    const root = 'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"';
    expect(warnings(`<svg ${root}><rect x="3" y="3" width="18" height="18"/></svg>`, FILL)).toEqual([]);
    const blurred = checkCustomIcon(`<svg ${root}><rect x="3.5" y="3" width="17" height="18"/></svg>`, FILL).issues;
    expect(blurred.find((i) => i.rule === "custom-icon-pixel")?.message).toMatch(/Straight edges at .*x=3.5/);
  });
});
