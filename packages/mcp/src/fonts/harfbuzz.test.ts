import { describe, expect, it } from "vitest";
import { hbSubset, hbTag } from "./harfbuzz.js";
import { readSfnt } from "./sfnt.js";
import { interSubset } from "./testfont.js";
import { toSfntBytes, woff2Decode, woff2Encode } from "./woff2.js";

function fvarAxes(font: Buffer): Array<{ tag: string; min: number; def: number; max: number }> {
  const fvar = readSfnt(font).tables.get("fvar");
  if (!fvar) return [];
  const offset = fvar.readUInt16BE(4);
  const count = fvar.readUInt16BE(8);
  const size = fvar.readUInt16BE(10);
  return Array.from({ length: count }, (_, i) => {
    const at = offset + i * size;
    return {
      tag: fvar.toString("latin1", at, at + 4),
      min: fvar.readInt32BE(at + 4) / 65536,
      def: fvar.readInt32BE(at + 8) / 65536,
      max: fvar.readInt32BE(at + 12) / 65536,
    };
  });
}

describe("hbSubset", () => {
  it("encodes tags", () => {
    expect(hbTag("wght")).toBe(0x77676874);
  });

  it("pins one axis and narrows another", async () => {
    const out = await hbSubset(interSubset(), {
      unicodes: "all",
      axes: { opsz: 14, wght: { min: 400, max: 700 } },
    });
    expect(fvarAxes(out)).toEqual([{ tag: "wght", min: 400, def: 400, max: 700 }]);
    expect(readSfnt(out).tables.has("name")).toBe(true);
  });

  it("pinning every axis gives a static font", async () => {
    const out = await hbSubset(interSubset(), { unicodes: "all", axes: { opsz: 14, wght: 600 } });
    expect(readSfnt(out).tables.has("fvar")).toBe(false);
    expect(readSfnt(out).tables.has("gvar")).toBe(false);
  });

  it("drops glyphs outside the unicode set", async () => {
    const full = await hbSubset(interSubset(), { unicodes: "all" });
    const small = await hbSubset(interSubset(), { unicodes: new Set([0x41]) });
    expect(small.length).toBeLessThan(full.length / 2);
  });

  it("errors on an axis the font lacks", async () => {
    await expect(hbSubset(interSubset(), { unicodes: "all", axes: { wdth: 90 } })).rejects.toThrow(/axis wdth/);
  });
});

describe("woff2", () => {
  it("round-trips through WOFF2", async () => {
    const woff2 = await woff2Encode(interSubset());
    expect(woff2.subarray(0, 4).toString("latin1")).toBe("wOF2");
    const back = await woff2Decode(woff2);
    expect([...readSfnt(back).tables.keys()].sort()).toEqual([...readSfnt(interSubset()).tables.keys()].sort());
    expect((await toSfntBytes(woff2)).equals(back)).toBe(true);
  });

  it("rejects WOFF 1 and collections", async () => {
    await expect(toSfntBytes(Buffer.from("wOFF0000"))).rejects.toThrow(/WOFF 1/);
    await expect(toSfntBytes(Buffer.from("ttcf0000"))).rejects.toThrow(/TTC/);
    await expect(toSfntBytes(Buffer.from("junkjunk"))).rejects.toThrow(/not a TTF/);
  });
});
