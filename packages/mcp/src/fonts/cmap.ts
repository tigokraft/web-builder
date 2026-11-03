import type { Sfnt } from "./sfnt.js";
import { requireTable } from "./sfnt.js";

export interface Cmap {
  /** Unicode codepoint to glyph id. */
  map: Map<number, number>;
  /** Raw format 14 (variation sequences) subtable, kept as is. */
  variationSequences?: Buffer;
}

function readFormat4(t: Buffer, at: number, out: Map<number, number>): void {
  const segX2 = t.readUInt16BE(at + 6);
  const seg = segX2 / 2;
  const ends = at + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  for (let i = 0; i < seg; i++) {
    const end = t.readUInt16BE(ends + i * 2);
    const start = t.readUInt16BE(starts + i * 2);
    const delta = t.readInt16BE(deltas + i * 2);
    const rangeAt = ranges + i * 2;
    const rangeOffset = t.readUInt16BE(rangeAt);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let gid: number;
      if (rangeOffset === 0) {
        gid = (c + delta) & 0xffff;
      } else {
        const addr = rangeAt + rangeOffset + 2 * (c - start);
        if (addr + 2 > t.length) continue;
        const g = t.readUInt16BE(addr);
        gid = g === 0 ? 0 : (g + delta) & 0xffff;
      }
      if (gid !== 0 && !out.has(c)) out.set(c, gid);
    }
  }
}

function readFormat12(t: Buffer, at: number, out: Map<number, number>): void {
  const groups = t.readUInt32BE(at + 12);
  for (let i = 0; i < groups; i++) {
    const g = at + 16 + i * 12;
    const start = t.readUInt32BE(g);
    const end = t.readUInt32BE(g + 4);
    const startGlyph = t.readUInt32BE(g + 8);
    for (let c = start; c <= end; c++) {
      if (!out.has(c)) out.set(c, startGlyph + (c - start));
    }
  }
}

function readFormat6(t: Buffer, at: number, out: Map<number, number>): void {
  const first = t.readUInt16BE(at + 6);
  const count = t.readUInt16BE(at + 8);
  for (let i = 0; i < count; i++) {
    const gid = t.readUInt16BE(at + 10 + i * 2);
    if (gid !== 0 && !out.has(first + i)) out.set(first + i, gid);
  }
}

function isUnicode(platformID: number, encodingID: number): boolean {
  return platformID === 0 || (platformID === 3 && (encodingID === 1 || encodingID === 10));
}

export function readCmap(sfnt: Sfnt): Cmap {
  const t = requireTable(sfnt, "cmap");
  const count = t.readUInt16BE(2);
  const records: Array<{ platformID: number; encodingID: number; offset: number; format: number }> = [];
  for (let i = 0; i < count; i++) {
    const r = 4 + i * 8;
    const offset = t.readUInt32BE(r + 4);
    records.push({
      platformID: t.readUInt16BE(r),
      encodingID: t.readUInt16BE(r + 2),
      offset,
      format: t.readUInt16BE(offset),
    });
  }
  const map = new Map<number, number>();
  let variationSequences: Buffer | undefined;
  // Full-repertoire subtables first so they win over BMP ones.
  const ordered = [...records].sort((a, b) => (b.format === 12 ? 1 : 0) - (a.format === 12 ? 1 : 0));
  let sawUnicode = false;
  for (const r of ordered) {
    if (r.format === 14) {
      variationSequences ??= Buffer.from(t.subarray(r.offset, r.offset + t.readUInt32BE(r.offset + 2)));
      continue;
    }
    if (!isUnicode(r.platformID, r.encodingID)) continue;
    sawUnicode = true;
    if (r.format === 4) readFormat4(t, r.offset, map);
    else if (r.format === 12) readFormat12(t, r.offset, map);
    else if (r.format === 6) readFormat6(t, r.offset, map);
  }
  if (!sawUnicode) throw new Error("font has no Unicode cmap (symbol fonts are not supported)");
  return variationSequences ? { map, variationSequences } : { map };
}

function buildFormat4(entries: Array<[number, number]>): Buffer {
  const bmp = entries.filter(([c]) => c < 0xffff);
  interface Seg {
    start: number;
    end: number;
    delta: number;
    glyphs?: number[];
  }
  const segs: Seg[] = [];
  let i = 0;
  while (i < bmp.length) {
    let j = i;
    while (j + 1 < bmp.length && (bmp[j + 1] as [number, number])[0] === (bmp[j] as [number, number])[0] + 1) j++;
    const run = bmp.slice(i, j + 1);
    const first = run[0] as [number, number];
    const last = run[run.length - 1] as [number, number];
    const delta = first[1] - first[0];
    if (run.every(([c, g]) => g - c === delta)) {
      segs.push({ start: first[0], end: last[0], delta });
    } else {
      segs.push({ start: first[0], end: last[0], delta: 0, glyphs: run.map(([, g]) => g) });
    }
    i = j + 1;
  }
  segs.push({ start: 0xffff, end: 0xffff, delta: 1 });
  const segCount = segs.length;
  const glyphCount = segs.reduce((n, s) => n + (s.glyphs?.length ?? 0), 0);
  const length = 16 + segCount * 8 + glyphCount * 2;
  if (length > 0xffff) throw new Error("cmap format 4 subtable would exceed 64 KB");
  const out = Buffer.alloc(length);
  let searchRange = 1;
  while (searchRange * 2 <= segCount) searchRange *= 2;
  out.writeUInt16BE(4, 0);
  out.writeUInt16BE(length, 2);
  out.writeUInt16BE(0, 4);
  out.writeUInt16BE(segCount * 2, 6);
  out.writeUInt16BE(searchRange * 2, 8);
  out.writeUInt16BE(Math.log2(searchRange), 10);
  out.writeUInt16BE(segCount * 2 - searchRange * 2, 12);
  const ends = 14;
  const starts = ends + segCount * 2 + 2;
  const deltas = starts + segCount * 2;
  const ranges = deltas + segCount * 2;
  const glyphArray = ranges + segCount * 2;
  let k = 0;
  segs.forEach((s, idx) => {
    out.writeUInt16BE(s.end, ends + idx * 2);
    out.writeUInt16BE(s.start, starts + idx * 2);
    out.writeUInt16BE(((s.delta % 0x10000) + 0x10000) % 0x10000, deltas + idx * 2);
    if (s.glyphs) {
      out.writeUInt16BE(glyphArray + k * 2 - (ranges + idx * 2), ranges + idx * 2);
      for (const g of s.glyphs) out.writeUInt16BE(g, glyphArray + 2 * k++);
    } else {
      out.writeUInt16BE(0, ranges + idx * 2);
    }
  });
  return out;
}

function buildFormat12(entries: Array<[number, number]>): Buffer {
  const groups: Array<[number, number, number]> = [];
  for (const [c, g] of entries) {
    const last = groups[groups.length - 1];
    if (last && c === last[1] + 1 && g === last[2] + (c - last[0])) last[1] = c;
    else groups.push([c, c, g]);
  }
  const out = Buffer.alloc(16 + groups.length * 12);
  out.writeUInt16BE(12, 0);
  out.writeUInt32BE(out.length, 4);
  out.writeUInt32BE(groups.length, 12);
  groups.forEach(([s, e, g], i) => {
    out.writeUInt32BE(s, 16 + i * 12);
    out.writeUInt32BE(e, 20 + i * 12);
    out.writeUInt32BE(g, 24 + i * 12);
  });
  return out;
}

/** cmap with Unicode format 4 (BMP), format 12 when needed, and format 14 if given. */
export function buildCmap(cmap: Cmap): Buffer {
  const entries = [...cmap.map.entries()].filter(([, g]) => g !== 0).sort((a, b) => a[0] - b[0]);
  const f4 = buildFormat4(entries);
  const needs12 = entries.some(([c]) => c > 0xffff);
  const f12 = needs12 ? buildFormat12(entries) : undefined;
  const subtables: Buffer[] = [f4, ...(f12 ? [f12] : []), ...(cmap.variationSequences ? [cmap.variationSequences] : [])];
  const records: Array<[number, number, Buffer]> = [
    [0, 3, f4],
    ...(f12 ? ([[0, 4, f12]] as Array<[number, number, Buffer]>) : []),
    ...(cmap.variationSequences ? ([[0, 5, cmap.variationSequences]] as Array<[number, number, Buffer]>) : []),
    [3, 1, f4],
    ...(f12 ? ([[3, 10, f12]] as Array<[number, number, Buffer]>) : []),
  ];
  const header = Buffer.alloc(4 + records.length * 8);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(records.length, 2);
  const offsets = new Map<Buffer, number>();
  let offset = header.length;
  for (const s of subtables) {
    offsets.set(s, offset);
    offset += s.length;
  }
  records.forEach(([p, e, s], i) => {
    header.writeUInt16BE(p, 4 + i * 8);
    header.writeUInt16BE(e, 6 + i * 8);
    header.writeUInt32BE(offsets.get(s) as number, 8 + i * 8);
  });
  return Buffer.concat([header, ...subtables]);
}
