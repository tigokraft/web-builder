import { describe, expect, it } from "vitest";
import * as fontkitNs from "fontkit";
import { readSfnt, SFNT_CFF, writeSfnt } from "./sfnt.js";
import { applySpacing } from "./spacing.js";
import { interSubset } from "./testfont.js";

interface OracleGlyph {
  id: number;
  advanceWidth: number;
  bbox: { minX: number; maxX: number };
  path: { commands: Array<{ args: number[] }> };
}
// fontkit, an independent OpenType implementation, is the oracle.
const fontkit = ((fontkitNs as unknown as { default?: unknown }).default ?? fontkitNs) as {
  create(buf: Buffer): {
    unitsPerEm: number;
    glyphForCodePoint(cp: number): OracleGlyph;
    layout(text: string): { glyphs: OracleGlyph[]; positions: Array<{ xAdvance: number; xOffset: number }> };
  };
};

function glyph(font: Buffer, ch: string): OracleGlyph {
  return fontkit.create(font).glyphForCodePoint(ch.codePointAt(0) as number);
}

function xs(g: OracleGlyph): number[] {
  return g.path.commands.flatMap((c) => c.args.filter((_, i) => i % 2 === 0));
}

/** Left edge of the mark's outline minus the base's left outline edge. */
function markOffset(font: Buffer, text: string): number {
  const run = fontkit.create(font).layout(text);
  expect(run.glyphs).toHaveLength(2);
  const base = run.glyphs[0] as OracleGlyph;
  const mark = run.glyphs[1] as OracleGlyph;
  const pos = run.positions;
  const markOrigin = (pos[0]?.xAdvance ?? 0) + (pos[1]?.xOffset ?? 0);
  return markOrigin + mark.bbox.minX - base.bbox.minX;
}

function spaced(options: Parameters<typeof applySpacing>[1]): { font: Buffer; report: ReturnType<typeof applySpacing> } {
  const sfnt = readSfnt(interSubset());
  const report = applySpacing(sfnt, options);
  return { font: writeSfnt(sfnt), report };
}

describe("applySpacing", () => {
  const original = interSubset();
  const upem = fontkit.create(original).unitsPerEm;
  const units = Math.round((50 * upem) / 1000);
  const left = Math.round(units / 2);

  it("adds tracking to advances and centres it on the outline", () => {
    const { font, report } = spaced({ tracking: 50 });
    expect(report.trackingUnits).toEqual([left, units - left]);
    for (const ch of ["a", "H", "0", ".", " "]) {
      const before = glyph(original, ch);
      const after = glyph(font, ch);
      expect(after.advanceWidth, ch).toBe(before.advanceWidth + units);
      expect(xs(after), ch).toEqual(xs(before).map((x) => x + left));
    }
  });

  it("shifts composite glyphs as a whole", () => {
    const { font } = spaced({ tracking: 50 });
    const before = glyph(original, "é");
    const after = glyph(font, "é");
    expect(after.advanceWidth).toBe(before.advanceWidth + units);
    expect(xs(after)).toEqual(xs(before).map((x) => x + left));
  });

  it("keeps combining marks attached through GPOS anchors", () => {
    const { font, report } = spaced({ tracking: 50 });
    expect(report.warnings.filter((w) => w.includes("anchors"))).toEqual([]);
    expect(markOffset(original, "x\u0301")).not.toBe(0);
    expect(markOffset(font, "x\u0301")).toBe(markOffset(original, "x\u0301"));
    const shifted = spaced({ tracking: 20, sidebearings: { x: { left: 30, right: 10 } } }).font;
    expect(markOffset(shifted, "x\u0301")).toBe(markOffset(original, "x\u0301"));
    const mark = glyph(font, "\u0301");
    expect(mark.advanceWidth).toBe(glyph(original, "\u0301").advanceWidth);
  });

  it("applies per-character sidebearings in thousandths of an em", () => {
    const { font } = spaced({ sidebearings: { a: { left: 10, right: -5 } } });
    const l = Math.round((10 * upem) / 1000);
    const r = Math.round((-5 * upem) / 1000);
    expect(glyph(font, "a").advanceWidth).toBe(glyph(original, "a").advanceWidth + l + r);
    expect(glyph(font, "a").bbox.minX).toBe(glyph(original, "a").bbox.minX + l);
    expect(glyph(font, "b").advanceWidth).toBe(glyph(original, "b").advanceWidth);
  });

  it("refuses CFF fonts, missing characters and negative advances", () => {
    expect(() => applySpacing({ flavor: SFNT_CFF, tables: new Map() }, { tracking: 10 })).toThrow(/CFF/);
    expect(() => spaced({ sidebearings: { z: { left: 5 } } })).toThrow(/no glyph for "z"/);
    expect(() => spaced({ sidebearings: { ".": { left: -500, right: -500 } } })).toThrow(/narrower than zero/);
  });
});
