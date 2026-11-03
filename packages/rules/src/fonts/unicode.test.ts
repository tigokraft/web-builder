import { describe, expect, it } from "vitest";
import { coveredSubsets, parseUnicodeRange, subsetCodepoints, toUnicodeRange } from "./unicode.js";

describe("unicode ranges", () => {
  it("parses single values, ranges and wildcards", () => {
    expect(parseUnicodeRange("U+0041, U+0061-0063")).toEqual([0x41, 0x61, 0x62, 0x63]);
    expect(parseUnicodeRange("u+00e?")).toHaveLength(16);
    expect(() => parseUnicodeRange("A-Z")).toThrow(/not a unicode-range entry/);
    expect(() => parseUnicodeRange("U+0050-0040")).toThrow(/not a valid range/);
  });

  it("collects codepoints from subsets, ranges and text", () => {
    const set = subsetCodepoints({ op: "subset", subsets: ["greek"], unicodeRanges: ["U+2192"], text: "ab" });
    expect(set.has(0x03b1)).toBe(true);
    expect(set.has(0x2192)).toBe(true);
    expect(set.has(0x61)).toBe(true);
    expect(set.has(0x20)).toBe(true);
    expect(set.has(0x41)).toBe(false);
    expect(() => subsetCodepoints({ op: "subset", subsets: ["klingon"] })).toThrow(/unknown subset "klingon"/);
  });

  it("reports covered subsets and writes ranges back", () => {
    const latin = new Set(parseUnicodeRange("U+0020-007E"));
    expect(coveredSubsets(latin)).toEqual(["latin"]);
    expect(toUnicodeRange([0x41, 0x42, 0x43, 0x61])).toBe("U+0041-0043, U+0061");
  });
});
