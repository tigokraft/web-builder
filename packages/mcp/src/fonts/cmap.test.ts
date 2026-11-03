import { describe, expect, it } from "vitest";
import { buildCmap, readCmap } from "./cmap.js";
import { readSfnt } from "./sfnt.js";
import { interSubset } from "./testfont.js";

describe("cmap", () => {
  it("round-trips the test font's cmap", () => {
    const font = readSfnt(interSubset());
    const cmap = readCmap(font);
    expect(cmap.map.get(0x41)).toBeGreaterThan(0);
    expect(cmap.map.get(0xe9)).toBeGreaterThan(0);
    font.tables.set("cmap", buildCmap(cmap));
    expect(readCmap(font).map).toEqual(cmap.map);
  });

  it("writes scattered glyph ids, astral codepoints and keeps variation sequences", () => {
    const map = new Map<number, number>([
      [0x20, 1],
      [0x21, 7],
      [0x22, 3],
      [0x30, 10],
      [0x31, 11],
      [0x1f600, 12],
    ]);
    const vs = Buffer.from([0, 14, 0, 0, 0, 10, 0, 0, 0, 0]);
    const font = { flavor: 0x00010000, tables: new Map([["cmap", buildCmap({ map, variationSequences: vs })]]) };
    const back = readCmap(font);
    expect(back.map).toEqual(map);
    expect(back.variationSequences?.equals(vs)).toBe(true);
  });
});
