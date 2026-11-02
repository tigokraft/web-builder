import { describe, expect, it } from "vitest";
import { detectFontFormat, readSfnt, SFNT_TRUETYPE, writeSfnt } from "./sfnt.js";
import { interSubset } from "./testfont.js";

describe("sfnt", () => {
  it("detects formats by signature", () => {
    expect(detectFontFormat(Buffer.from("wOF2xxxx"))).toBe("woff2");
    expect(detectFontFormat(Buffer.from("wOFFxxxx"))).toBe("woff");
    expect(detectFontFormat(Buffer.from("OTTOxxxx"))).toBe("otf");
    expect(detectFontFormat(Buffer.from([0, 1, 0, 0, 0]))).toBe("ttf");
    expect(detectFontFormat(Buffer.from("ttcfxxxx"))).toBe("ttc");
    expect(detectFontFormat(Buffer.from("<htm"))).toBeNull();
  });

  it("round-trips tables and fixes the head checksum adjustment", () => {
    const font = readSfnt(interSubset());
    expect(font.flavor).toBe(SFNT_TRUETYPE);
    expect(font.tables.has("glyf")).toBe(true);
    const out = writeSfnt(font);
    const again = readSfnt(out);
    expect([...again.tables.keys()].sort()).toEqual([...font.tables.keys()].sort());
    for (const [tag, data] of font.tables) {
      if (tag === "head") continue;
      expect(again.tables.get(tag)?.equals(data), tag).toBe(true);
    }
    let sum = 0;
    const padded = Buffer.concat([out, Buffer.alloc((4 - (out.length % 4)) % 4)]);
    for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
    expect(sum).toBe(0xb1b0afba);
  });

  it("rejects non-fonts", () => {
    expect(() => readSfnt(Buffer.from("not a font at all"))).toThrow(/not a TrueType/);
  });
});
