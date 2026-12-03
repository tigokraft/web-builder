import { describe, it, expect } from "vitest";
import {
  srgbToLinear,
  linearToSrgb,
  rgbToOklab,
  oklabToRgb,
  oklabToOklch,
  oklchToOklab,
  rgbToOklch,
  oklchToRgb,
  parseCssColor,
  isInSrgbGamut,
  deltaEOK,
  gamutMapOklch,
  toSrgbHex,
  hueDifference,
} from "./oklch.js";
import type { Rgb01, Oklab, Oklch, ParsedColor } from "./oklch.js";

describe("srgb transfer functions", () => {
  it("round-trips positive and negative values while preserving sign", () => {
    const samples = [-0.8, -0.05, -0.02, 0, 0.02, 0.04045, 0.25, 0.5, 1, 1.4];
    for (const v of samples) {
      const lin = srgbToLinear(v);
      expect(Math.sign(lin)).toBe(Math.sign(v));
      expect(linearToSrgb(lin)).toBeCloseTo(v, 6);
    }
  });
});

describe("Oklab / OKLCH conversions and round trips", () => {
  it("maps white to L=1 and black to L=0 with C=0, h=0", () => {
    const white = rgbToOklch({ r: 1, g: 1, b: 1 });
    expect(white.L).toBeCloseTo(1, 5);
    expect(white.C).toBeLessThan(0.0001);
    expect(white.h).toBe(0);

    const black = rgbToOklch({ r: 0, g: 0, b: 0 });
    expect(black.L).toBeCloseTo(0, 6);
    expect(black.C).toBe(0);
    expect(black.h).toBe(0);

    const whiteBack = oklchToRgb(white);
    expect(whiteBack.r).toBeCloseTo(1, 5);
    expect(whiteBack.g).toBeCloseTo(1, 5);
    expect(whiteBack.b).toBeCloseTo(1, 5);

    const blackBack = oklchToRgb(black);
    expect(blackBack.r).toBeCloseTo(0, 6);
    expect(blackBack.g).toBeCloseTo(0, 6);
    expect(blackBack.b).toBeCloseTo(0, 6);
  });

  it("converts #ff0000 to approximately L=0.628, C=0.2577, h=29.23 and round-trips", () => {
    const red = parseCssColor("#ff0000");
    expect(red).not.toBeNull();
    expect(Math.abs(red!.oklch.L - 0.628)).toBeLessThan(0.002);
    expect(Math.abs(red!.oklch.C - 0.2577)).toBeLessThan(0.002);
    expect(Math.abs(red!.oklch.h - 29.23)).toBeLessThan(0.05);
    expect(hueDifference(red!.oklch.h, 29.23)).toBeLessThan(0.05);

    const back = oklchToRgb(red!.oklch);
    expect(back.r).toBeCloseTo(1, 5);
    expect(back.g).toBeCloseTo(0, 5);
    expect(back.b).toBeCloseTo(0, 5);
  });

  it("round-trips RGB <-> Oklab <-> OKLCH across primaries and midtones", () => {
    const samples: Rgb01[] = [
      { r: 0, g: 1, b: 0 },
      { r: 0, g: 0, b: 1 },
      { r: 0.2, g: 0.55, b: 0.85 },
      { r: 0.5, g: 0.5, b: 0.5 },
    ];
    for (const rgb of samples) {
      const lab: Oklab = rgbToOklab(rgb);
      const lch: Oklch = oklabToOklch(lab);
      const labBack = oklchToOklab(lch);
      expect(deltaEOK(lab, labBack)).toBeLessThan(1e-6);

      const rgbFromLab = oklabToRgb(lab);
      const rgbFromLch = oklchToRgb(lch);
      expect(rgbFromLab.r).toBeCloseTo(rgb.r, 5);
      expect(rgbFromLab.g).toBeCloseTo(rgb.g, 5);
      expect(rgbFromLab.b).toBeCloseTo(rgb.b, 5);
      expect(rgbFromLch.r).toBeCloseTo(rgb.r, 5);
      expect(rgbFromLch.g).toBeCloseTo(rgb.g, 5);
      expect(rgbFromLch.b).toBeCloseTo(rgb.b, 5);
    }
  });

  it("sets hue to 0 when chroma is below 0.0001", () => {
    const nearGray = oklabToOklch({ L: 0.5, a: 0.00003, b: 0.00004 });
    expect(nearGray.C).toBeLessThan(0.0001);
    expect(nearGray.h).toBe(0);
  });
});

describe("parseCssColor", () => {
  it("parses #rgb, #rgba, #rrggbb, #rrggbbaa with trimming and case-insensitivity", () => {
    const c3 = parseCssColor("  #F0A ");
    expect(c3).not.toBeNull();
    expect(c3!.source).toBe("hex");
    expect(c3!.rgb.r).toBeCloseTo(1, 6);
    expect(c3!.rgb.g).toBeCloseTo(0, 6);
    expect(c3!.rgb.b).toBeCloseTo(0xaa / 255, 6);
    expect(c3!.alpha).toBe(1);
    expect(c3!.inGamut).toBe(true);

    const c4 = parseCssColor("#0f08");
    expect(c4).not.toBeNull();
    expect(c4!.rgb).toEqual({ r: 0, g: 1, b: 0 });
    expect(c4!.alpha).toBeCloseTo(0x88 / 255, 6);

    const c6 = parseCssColor("#112233");
    expect(c6).not.toBeNull();
    expect(c6!.rgb.r).toBeCloseTo(0x11 / 255, 6);
    expect(c6!.rgb.g).toBeCloseTo(0x22 / 255, 6);
    expect(c6!.rgb.b).toBeCloseTo(0x33 / 255, 6);
    expect(c6!.alpha).toBe(1);

    const c8 = parseCssColor("#11223380");
    expect(c8).not.toBeNull();
    expect(c8!.alpha).toBeCloseTo(0x80 / 255, 6);
  });

  it("parses rgb() and rgba() in comma and space syntaxes with percentages, slash alpha, and none", () => {
    const commaRgb = parseCssColor("RGB(255, 128, 0)");
    expect(commaRgb?.source).toBe("rgb");
    expect(commaRgb?.rgb.r).toBeCloseTo(1, 6);
    expect(commaRgb?.rgb.g).toBeCloseTo(128 / 255, 6);
    expect(commaRgb?.rgb.b).toBeCloseTo(0, 6);
    expect(commaRgb?.alpha).toBe(1);

    const commaRgba = parseCssColor("rgba(100%, 0%, 50%, 25%)");
    expect(commaRgba?.source).toBe("rgb");
    expect(commaRgba?.rgb).toEqual({ r: 1, g: 0, b: 0.5 });
    expect(commaRgba?.alpha).toBeCloseTo(0.25, 6);

    const spaceSlash = parseCssColor("rgb(255 0 128 / 0.4)");
    expect(spaceSlash?.source).toBe("rgb");
    expect(spaceSlash?.rgb.r).toBe(1);
    expect(spaceSlash?.rgb.g).toBe(0);
    expect(spaceSlash?.rgb.b).toBeCloseTo(128 / 255, 6);
    expect(spaceSlash?.alpha).toBeCloseTo(0.4, 6);

    const spaceNone = parseCssColor("rgba(none 100% 0 / none)");
    expect(spaceNone?.source).toBe("rgb");
    expect(spaceNone?.rgb).toEqual({ r: 0, g: 1, b: 0 });
    expect(spaceNone?.alpha).toBe(0);
  });

  it("parses hsl() and hsla() in comma and space syntaxes with angle units, slash alpha, and none", () => {
    const c1 = parseCssColor("hsl(0, 100%, 50%)");
    expect(c1?.source).toBe("hsl");
    expect(c1?.rgb.r).toBeCloseTo(1, 6);
    expect(c1?.rgb.g).toBeCloseTo(0, 6);
    expect(c1?.rgb.b).toBeCloseTo(0, 6);

    const c2 = parseCssColor("HSLA(120deg, 100%, 50%, 0.5)");
    expect(c2?.source).toBe("hsl");
    expect(c2?.rgb.r).toBeCloseTo(0, 6);
    expect(c2?.rgb.g).toBeCloseTo(1, 6);
    expect(c2?.rgb.b).toBeCloseTo(0, 6);
    expect(c2?.alpha).toBeCloseTo(0.5, 6);

    const c3 = parseCssColor("hsl(0.5turn 100% 50% / 80%)");
    expect(c3?.source).toBe("hsl");
    expect(c3?.rgb.r).toBeCloseTo(0, 6);
    expect(c3?.rgb.g).toBeCloseTo(1, 6);
    expect(c3?.rgb.b).toBeCloseTo(1, 6);
    expect(c3?.alpha).toBeCloseTo(0.8, 6);

    const c4 = parseCssColor("hsl(none 100% 50% / none)");
    expect(c4?.rgb.r).toBeCloseTo(1, 6);
    expect(c4?.alpha).toBe(0);
  });

  it("parses oklch() and oklab() with number or percentage L, slash alpha, and none", () => {
    const lchNum: ParsedColor | null = parseCssColor("oklch(0.7 0.4 150)");
    expect(lchNum).not.toBeNull();
    expect(lchNum!.source).toBe("oklch");
    expect(lchNum!.oklch).toEqual({ L: 0.7, C: 0.4, h: 150 });
    expect(lchNum!.inGamut).toBe(false);
    expect(lchNum!.alpha).toBe(1);

    const lchPct = parseCssColor("OKLCH(70% 0.1 150deg / 50%)");
    expect(lchPct).not.toBeNull();
    expect(lchPct!.oklch).toEqual({ L: 0.7, C: 0.1, h: 150 });
    expect(lchPct!.alpha).toBeCloseTo(0.5, 6);
    expect(lchPct!.inGamut).toBe(true);

    const lchNone = parseCssColor("oklch(0.6 none 200 / none)");
    expect(lchNone?.oklch).toEqual({ L: 0.6, C: 0, h: 0 });
    expect(lchNone?.alpha).toBe(0);

    const labNum = parseCssColor("oklab(0.628 0.225 0.126)");
    expect(labNum?.source).toBe("oklab");
    expect(labNum?.oklch.L).toBeCloseTo(0.628, 6);

    const labPct = parseCssColor("oklab(50% none -0.1 / 0.75)");
    expect(labPct?.source).toBe("oklab");
    expect(labPct?.oklch.L).toBeCloseTo(0.5, 6);
    expect(labPct?.oklch.h).toBeCloseTo(270, 5);
    expect(labPct?.alpha).toBeCloseTo(0.75, 6);
  });

  it("parses named black, white, and transparent", () => {
    const black = parseCssColor("BLACK");
    expect(black?.source).toBe("named");
    expect(black?.rgb).toEqual({ r: 0, g: 0, b: 0 });
    expect(black?.alpha).toBe(1);
    expect(black?.oklch).toEqual({ L: 0, C: 0, h: 0 });

    const white = parseCssColor("  White ");
    expect(white?.source).toBe("named");
    expect(white?.rgb).toEqual({ r: 1, g: 1, b: 1 });
    expect(white?.alpha).toBe(1);
    expect(white?.oklch.L).toBeCloseTo(1, 5);

    const transparent = parseCssColor("transparent");
    expect(transparent?.source).toBe("named");
    expect(transparent?.rgb).toEqual({ r: 0, g: 0, b: 0 });
    expect(transparent?.alpha).toBe(0);
  });

  it("returns null for invalid inputs", () => {
    expect(parseCssColor("")).toBeNull();
    expect(parseCssColor("   ")).toBeNull();
    expect(parseCssColor("red")).toBeNull();
    expect(parseCssColor("#12")).toBeNull();
    expect(parseCssColor("#12345")).toBeNull();
    expect(parseCssColor("#zzzzzz")).toBeNull();
    expect(parseCssColor("rgb(255, 0)")).toBeNull();
    expect(parseCssColor("rgb(255, 0%, 0)")).toBeNull();
    expect(parseCssColor("rgb(255 0 0 /)")).toBeNull();
    expect(parseCssColor("oklch(0.7, 0.2, 150)")).toBeNull();
    expect(parseCssColor("oklab(0.7, 0.1, 0.1)")).toBeNull();
  });
});

describe("gamut check, CSS Color 4 gamut mapping, and hex formatting", () => {
  it("handles gamut boundaries in isInSrgbGamut", () => {
    expect(isInSrgbGamut({ r: 0, g: 0.5, b: 1 })).toBe(true);
    expect(isInSrgbGamut({ r: -0.00005, g: 1.00005, b: 0.5 })).toBe(true);
    expect(isInSrgbGamut({ r: -0.01, g: 0.5, b: 0.5 })).toBe(false);
    expect(isInSrgbGamut({ r: 0.5, g: 1.01, b: 0.5 })).toBe(false);
  });

  it("maps L >= 1 to white, L <= 0 to black, and leaves in-gamut colors unchanged", () => {
    expect(gamutMapOklch({ L: 1, C: 0.3, h: 120 })).toEqual({ L: 1, C: 0, h: 0 });
    expect(gamutMapOklch({ L: 1.2, C: 0.3, h: 120 })).toEqual({ L: 1, C: 0, h: 0 });
    expect(gamutMapOklch({ L: 0, C: 0.3, h: 120 })).toEqual({ L: 0, C: 0, h: 0 });
    expect(gamutMapOklch({ L: -0.1, C: 0.3, h: 120 })).toEqual({ L: 0, C: 0, h: 0 });

    const inGamut: Oklch = { L: 0.6, C: 0.1, h: 210 };
    expect(gamutMapOklch(inGamut)).toEqual(inGamut);
  });

  it("maps out-of-gamut oklch(0.7 0.4 150) into sRGB gamut preserving L and hue within tolerances", () => {
    const input: Oklch = { L: 0.7, C: 0.4, h: 150 };
    expect(isInSrgbGamut(oklchToRgb(input))).toBe(false);

    const mapped = gamutMapOklch(input);
    const mappedRgb = oklchToRgb(mapped);
    expect(isInSrgbGamut(mappedRgb)).toBe(true);
    expect(mapped.C).toBeLessThan(input.C);
    expect(Math.abs(mapped.L - input.L)).toBeLessThan(0.01);
    expect(hueDifference(mapped.h, input.h)).toBeLessThan(4);

    const clippedRgb: Rgb01 = {
      r: Math.max(0, Math.min(1, mappedRgb.r)),
      g: Math.max(0, Math.min(1, mappedRgb.g)),
      b: Math.max(0, Math.min(1, mappedRgb.b)),
    };
    expect(deltaEOK(oklchToOklab(mapped), rgbToOklab(clippedRgb))).toBeLessThan(0.02);
  });

  it("formats in-gamut colors to matching sRGB hex and includes alpha when < 1", () => {
    const parsed = parseCssColor("#3b82f6");
    expect(parsed).not.toBeNull();
    expect(toSrgbHex(parsed!.oklch)).toBe("#3b82f6");
    expect(toSrgbHex(parsed!.oklch, 0.5)).toBe("#3b82f680");

    const mappedHex = toSrgbHex({ L: 0.7, C: 0.4, h: 150 });
    expect(mappedHex).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("computes smallest angular hueDifference", () => {
    expect(hueDifference(350, 10)).toBe(20);
    expect(hueDifference(10, 350)).toBe(20);
    expect(hueDifference(0, 180)).toBe(180);
    expect(hueDifference(45, 45)).toBe(0);
    expect(hueDifference(-10, 10)).toBe(20);
  });
});
