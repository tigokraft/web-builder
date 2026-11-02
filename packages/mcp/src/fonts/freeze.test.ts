import { describe, expect, it } from "vitest";
import { readCmap } from "./cmap.js";
import * as fontkitNs from "fontkit";
import { freezeFeatures } from "./freeze.js";
import { readSfnt, writeSfnt } from "./sfnt.js";
import { interSubset } from "./testfont.js";

// fontkit, an independent OpenType implementation, is the oracle.
const fontkit = ((fontkitNs as unknown as { default?: unknown }).default ?? fontkitNs) as {
  create(buf: Buffer): { layout(text: string, features?: string[]): { glyphs: Array<{ id: number }> } };
};

function shaped(font: Buffer, text: string, features: string[]): number[] {
  return fontkit.create(font).layout(text, features).glyphs.map((g) => g.id);
}

describe("freezeFeatures", () => {
  it("makes tnum figures the default glyphs", () => {
    const original = interSubset();
    const font = readSfnt(original);
    const report = freezeFeatures(font, { features: ["tnum"] });
    expect(report.features[0]?.tag).toBe("tnum");
    expect(report.remapped).toBeGreaterThanOrEqual(10);
    const frozen = writeSfnt(font);
    expect(shaped(frozen, "0123456789", [])).toEqual(shaped(original, "0123456789", ["tnum"]));
    expect(shaped(frozen, "abc", [])).toEqual(shaped(original, "abc", []));
  });

  it("freezes several features in lookup order", () => {
    const original = interSubset();
    const font = readSfnt(original);
    freezeFeatures(font, { features: ["ss01", "cv05", "zero"] });
    const frozen = writeSfnt(font);
    const text = "0al1";
    expect(shaped(frozen, text, [])).toEqual(shaped(original, text, ["ss01", "cv05", "zero"]));
  });

  it("limits freezing to a script", () => {
    const font = readSfnt(interSubset());
    expect(() => freezeFeatures(font, { features: ["tnum"], script: "cyrl" })).toThrow(/script "cyrl"/);
    expect(freezeFeatures(font, { features: ["tnum"], script: "latn" }).remapped).toBeGreaterThan(0);
  });

  it("refuses features the font lacks and leaves the cmap alone", () => {
    const font = readSfnt(interSubset());
    const before = readCmap(font).map;
    expect(() => freezeFeatures(font, { features: ["smcp"] })).toThrow(/no smcp feature. Available: .*tnum/);
    expect(readCmap(font).map).toEqual(before);
  });

  it("refuses features that change no encoded character", () => {
    const font = readSfnt(interSubset());
    expect(() => freezeFeatures(font, { features: ["dlig"] })).toThrow(/dlig changes no encoded character/);
  });
});
