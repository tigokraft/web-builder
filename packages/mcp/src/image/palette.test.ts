import { describe, it, expect } from "vitest";
import type { DecodedImage } from "./png.js";
import { extractPalette, suggestColors } from "./palette.js";

function makeImage(
  pixels: Array<[r: number, g: number, b: number, a: number, count: number]>
): DecodedImage {
  const total = pixels.reduce((sum, p) => sum + p[4], 0);
  const data = new Uint8Array(total * 4);
  let offset = 0;
  for (const [r, g, b, a, count] of pixels) {
    for (let i = 0; i < count; i++) {
      data[offset] = r;
      data[offset + 1] = g;
      data[offset + 2] = b;
      data[offset + 3] = a;
      offset += 4;
    }
  }
  return {
    width: total,
    height: 1,
    data,
  };
}

describe("palette", () => {
  it("extracts dominant colors with expected shares and order", () => {
    // 70% white (#ffffff), 20% near-black (#111111), 10% saturated orange (#ff6600)
    const image = makeImage([
      [255, 255, 255, 255, 700],
      [17, 17, 17, 255, 200],
      [255, 102, 0, 255, 100],
    ]);

    const palette = extractPalette(image);
    expect(palette.length).toBe(3);

    expect(palette[0]?.hex).toBe("#ffffff");
    expect(palette[0]?.share).toBeCloseTo(0.7, 1);
    expect(Math.abs((palette[0]?.share ?? 0) - 0.7)).toBeLessThanOrEqual(0.02);

    expect(palette[1]?.hex).toBe("#111111");
    expect(palette[1]?.share).toBeCloseTo(0.2, 1);
    expect(Math.abs((palette[1]?.share ?? 0) - 0.2)).toBeLessThanOrEqual(0.02);

    expect(palette[2]?.hex).toBe("#ff6600");
    expect(palette[2]?.share).toBeCloseTo(0.1, 1);
    expect(Math.abs((palette[2]?.share ?? 0) - 0.1)).toBeLessThanOrEqual(0.02);

    // suggestColors on that palette gives surface white, text near-black, accent orange and a textContrast above 15
    const suggested = suggestColors(palette);
    expect(suggested.surface).toBe("#ffffff");
    expect(suggested.text).toBe("#111111");
    expect(suggested.accent).toBe("#ff6600");
    expect(suggested.textContrast).toBeTypeOf("number");
    expect(suggested.textContrast!).toBeGreaterThan(15);
  });

  it("merges slightly varied whites into one cluster", () => {
    const image = makeImage([
      [255, 255, 255, 255, 40],
      [254, 254, 254, 255, 30],
      [253, 253, 253, 255, 30],
    ]);

    const palette = extractPalette(image);
    expect(palette.length).toBe(1);
    expect(palette[0]?.share).toBe(1);
  });

  it("ignores fully transparent pixels", () => {
    // 500 white pixels (alpha 255), 500 red pixels with alpha 0
    const image = makeImage([
      [255, 255, 255, 255, 500],
      [255, 0, 0, 0, 500],
    ]);

    const palette = extractPalette(image);
    expect(palette.length).toBe(1);
    expect(palette[0]?.hex).toBe("#ffffff");
    expect(palette[0]?.share).toBe(1);
  });

  it("produces identical results across two calls", () => {
    const image = makeImage([
      [255, 255, 255, 255, 700],
      [17, 17, 17, 255, 200],
      [255, 102, 0, 255, 100],
    ]);

    const res1 = extractPalette(image);
    const res2 = extractPalette(image);
    expect(res1).toEqual(res2);
  });

  it("returns text null for a palette of only two near-identical grays", () => {
    const grayPalette = [
      { hex: "#808080", share: 0.6 },
      { hex: "#828282", share: 0.4 },
    ];
    const suggested = suggestColors(grayPalette);
    expect(suggested.surface).toBe("#808080");
    expect(suggested.text).toBeNull();
    expect(suggested.textContrast).toBeNull();
  });

  it("handles empty palette by returning surface #ffffff and nulls", () => {
    const suggested = suggestColors([]);
    expect(suggested).toEqual({
      surface: "#ffffff",
      text: null,
      accent: null,
      textContrast: null,
    });
  });
});
