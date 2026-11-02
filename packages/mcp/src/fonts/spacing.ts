import { readCmap } from "./cmap.js";
import type { Sfnt } from "./sfnt.js";
import { requireTable, SFNT_CFF } from "./sfnt.js";

/**
 * Baked spacing for TrueType-outline fonts: tracking split over both
 * sidebearings of every spacing glyph (mark advances stay zero) plus
 * per-character sidebearing deltas. Outlines move right by the left delta,
 * advances grow by both deltas, composite offsets compensate for shifted
 * components, and GPOS anchors move with their glyph so marks stay attached.
 */

export interface SpacingOptions {
  /** Thousandths of an em per glyph. */
  tracking?: number;
  /** Per-character deltas in thousandths of an em. */
  sidebearings?: Record<string, { left?: number; right?: number }>;
}

export interface SpacingReport {
  /** Glyphs whose spacing changed. */
  glyphs: number;
  /** Font units per side for tracking: [left, right]. */
  trackingUnits: [number, number];
  warnings: string[];
}

/** Flag bits kept as they are: on-curve, y encoding, overlap, reserved. */
const KEEP_FLAGS = 0x01 | 0x04 | 0x20 | 0x40 | 0x80;
const X_SHORT = 0x02;
const REPEAT = 0x08;
const X_SAME_OR_POS = 0x10;

const ARG_WORDS = 0x0001;
const ARGS_XY = 0x0002;
const HAVE_SCALE = 0x0008;
const MORE_COMPONENTS = 0x0020;
const HAVE_XY_SCALE = 0x0040;
const HAVE_2X2 = 0x0080;

function f2dot14(buf: Buffer, at: number): number {
  return buf.readInt16BE(at) / 16384;
}

function glyphClasses(sfnt: Sfnt, numGlyphs: number): Uint8Array {
  const classes = new Uint8Array(numGlyphs);
  const gdef = sfnt.tables.get("GDEF");
  if (!gdef) return classes;
  const offset = gdef.readUInt16BE(4);
  if (!offset) return classes;
  const format = gdef.readUInt16BE(offset);
  if (format === 1) {
    const start = gdef.readUInt16BE(offset + 2);
    const count = gdef.readUInt16BE(offset + 4);
    for (let i = 0; i < count && start + i < numGlyphs; i++) {
      classes[start + i] = gdef.readUInt16BE(offset + 6 + i * 2);
    }
  } else if (format === 2) {
    const count = gdef.readUInt16BE(offset + 2);
    for (let i = 0; i < count; i++) {
      const r = offset + 4 + i * 6;
      const s = gdef.readUInt16BE(r);
      const e = gdef.readUInt16BE(r + 2);
      const c = gdef.readUInt16BE(r + 4);
      for (let g = s; g <= e && g < numGlyphs; g++) classes[g] = c;
    }
  }
  return classes;
}

function shiftSimpleGlyph(data: Buffer, dx: number): Buffer {
  const contours = data.readInt16BE(0);
  let p = 10;
  const endPts = Array.from({ length: contours }, (_, i) => data.readUInt16BE(p + i * 2));
  p += contours * 2;
  const numPoints = contours > 0 ? (endPts[contours - 1] as number) + 1 : 0;
  const instrLen = data.readUInt16BE(p);
  const instrEnd = p + 2 + instrLen;
  p = instrEnd;
  const flags: number[] = [];
  while (flags.length < numPoints) {
    const f = data.readUInt8(p++);
    flags.push(f);
    if (f & REPEAT) {
      const n = data.readUInt8(p++);
      for (let k = 0; k < n; k++) flags.push(f);
    }
  }
  const xs: number[] = [];
  for (const f of flags) {
    if (f & X_SHORT) {
      const v = data.readUInt8(p++);
      xs.push(f & X_SAME_OR_POS ? v : -v);
    } else if (f & X_SAME_OR_POS) {
      xs.push(0);
    } else {
      xs.push(data.readInt16BE(p));
      p += 2;
    }
  }
  const yBytes = data.subarray(p);
  if (xs.length > 0) xs[0] = (xs[0] as number) + dx;

  const newFlags: number[] = [];
  const xOut: number[] = [];
  flags.forEach((f, i) => {
    const x = xs[i] as number;
    let nf = f & KEEP_FLAGS;
    if (x === 0) {
      nf |= X_SAME_OR_POS;
    } else if (Math.abs(x) <= 255) {
      nf |= X_SHORT | (x > 0 ? X_SAME_OR_POS : 0);
      xOut.push(Math.abs(x));
    } else {
      xOut.push((x >> 8) & 0xff, x & 0xff);
    }
    newFlags.push(nf);
  });
  const packed: number[] = [];
  for (let i = 0; i < newFlags.length; ) {
    const f = newFlags[i] as number;
    let run = 0;
    while (i + 1 + run < newFlags.length && newFlags[i + 1 + run] === f && run < 255) run++;
    if (run > 0) {
      packed.push(f | REPEAT, run);
      i += run + 1;
    } else {
      packed.push(f);
      i++;
    }
  }
  const head = Buffer.from(data.subarray(0, instrEnd));
  head.writeInt16BE(head.readInt16BE(2) + dx, 2);
  head.writeInt16BE(head.readInt16BE(6) + dx, 6);
  return Buffer.concat([head, Buffer.from(packed), Buffer.from(xOut), yBytes]);
}

function shiftCompositeGlyph(
  data: Buffer,
  dx: number,
  shiftOf: (gid: number) => number,
  warnings: Set<string>
): Buffer {
  const parts: Buffer[] = [];
  const header = Buffer.from(data.subarray(0, 10));
  header.writeInt16BE(header.readInt16BE(2) + dx, 2);
  header.writeInt16BE(header.readInt16BE(6) + dx, 6);
  parts.push(header);
  let p = 10;
  let flags: number;
  do {
    flags = data.readUInt16BE(p);
    const gid = data.readUInt16BE(p + 2);
    p += 4;
    let a: number;
    let b: number;
    const xy = (flags & ARGS_XY) !== 0;
    if (flags & ARG_WORDS) {
      a = xy ? data.readInt16BE(p) : data.readUInt16BE(p);
      b = xy ? data.readInt16BE(p + 2) : data.readUInt16BE(p + 2);
      p += 4;
    } else {
      a = xy ? data.readInt8(p) : data.readUInt8(p);
      b = xy ? data.readInt8(p + 1) : data.readUInt8(p + 1);
      p += 2;
    }
    let xx = 1;
    let yx = 0;
    const transformStart = p;
    if (flags & HAVE_SCALE) {
      xx = f2dot14(data, p);
      p += 2;
    } else if (flags & HAVE_XY_SCALE) {
      xx = f2dot14(data, p);
      p += 4;
    } else if (flags & HAVE_2X2) {
      xx = f2dot14(data, p);
      yx = f2dot14(data, p + 2);
      p += 8;
    }
    const transform = data.subarray(transformStart, p);
    const componentShift = shiftOf(gid);
    if (xy) {
      a = Math.round(a + dx - xx * componentShift);
      b = Math.round(b - yx * componentShift);
    } else if (dx !== componentShift) {
      warnings.add("Some composite glyphs position components by point matching; their spacing follows the component.");
    }
    const outFlags = xy ? flags | ARG_WORDS : flags;
    const rec = Buffer.alloc(4 + (outFlags & ARG_WORDS ? 4 : 2));
    rec.writeUInt16BE(outFlags, 0);
    rec.writeUInt16BE(gid, 2);
    if (outFlags & ARG_WORDS) {
      if (xy) {
        rec.writeInt16BE(a, 4);
        rec.writeInt16BE(b, 6);
      } else {
        rec.writeUInt16BE(a, 4);
        rec.writeUInt16BE(b, 6);
      }
    } else {
      rec.writeUInt8(a, 4);
      rec.writeUInt8(b, 5);
    }
    parts.push(rec, Buffer.from(transform));
  } while (flags & MORE_COMPONENTS);
  parts.push(Buffer.from(data.subarray(p)));
  return Buffer.concat(parts);
}

/** Moves GPOS anchors (mark, ligature, cursive) with the glyph they belong to. */
function shiftGposAnchors(gpos: Buffer, shiftOf: (gid: number) => number, warnings: Set<string>): Buffer {
  const out = Buffer.from(gpos);
  const shifted = new Map<number, number>();
  const shiftAnchor = (at: number, dx: number): void => {
    if (!at) return;
    const prev = shifted.get(at);
    if (prev !== undefined) {
      if (prev !== dx) warnings.add("Some GPOS anchors are shared by glyphs with different sidebearing changes; the first change was used.");
      return;
    }
    shifted.set(at, dx);
    if (dx !== 0) out.writeInt16BE(gpos.readInt16BE(at + 2) + dx, at + 2);
  };
  const coverage = (at: number): number[] => {
    const format = gpos.readUInt16BE(at);
    const count = gpos.readUInt16BE(at + 2);
    if (format === 1) return Array.from({ length: count }, (_, i) => gpos.readUInt16BE(at + 4 + i * 2));
    const glyphs: number[] = [];
    for (let i = 0; i < count; i++) {
      const r = at + 4 + i * 6;
      const s = gpos.readUInt16BE(r);
      const e = gpos.readUInt16BE(r + 2);
      const idx = gpos.readUInt16BE(r + 4);
      for (let g = s; g <= e; g++) glyphs[idx + g - s] = g;
    }
    return glyphs;
  };
  const markArray = (at: number, glyphs: number[]): void => {
    const count = gpos.readUInt16BE(at);
    for (let i = 0; i < count; i++) {
      const anchor = gpos.readUInt16BE(at + 2 + i * 4 + 2);
      shiftAnchor(anchor ? at + anchor : 0, shiftOf(glyphs[i] ?? 0));
    }
  };
  const anchorMatrix = (at: number, glyphs: number[], classes: number): void => {
    const rows = gpos.readUInt16BE(at);
    for (let i = 0; i < rows; i++) {
      for (let c = 0; c < classes; c++) {
        const anchor = gpos.readUInt16BE(at + 2 + (i * classes + c) * 2);
        shiftAnchor(anchor ? at + anchor : 0, shiftOf(glyphs[i] ?? 0));
      }
    }
  };
  const subtable = (type: number, at: number): void => {
    if (type === 3) {
      const glyphs = coverage(at + gpos.readUInt16BE(at + 2));
      const count = gpos.readUInt16BE(at + 4);
      for (let i = 0; i < count; i++) {
        const r = at + 6 + i * 4;
        for (const off of [gpos.readUInt16BE(r), gpos.readUInt16BE(r + 2)]) {
          shiftAnchor(off ? at + off : 0, shiftOf(glyphs[i] ?? 0));
        }
      }
    } else if (type === 4 || type === 6) {
      const marks = coverage(at + gpos.readUInt16BE(at + 2));
      const bases = coverage(at + gpos.readUInt16BE(at + 4));
      const classes = gpos.readUInt16BE(at + 6);
      markArray(at + gpos.readUInt16BE(at + 8), marks);
      anchorMatrix(at + gpos.readUInt16BE(at + 10), bases, classes);
    } else if (type === 5) {
      const marks = coverage(at + gpos.readUInt16BE(at + 2));
      const ligatures = coverage(at + gpos.readUInt16BE(at + 4));
      const classes = gpos.readUInt16BE(at + 6);
      markArray(at + gpos.readUInt16BE(at + 8), marks);
      const ligArray = at + gpos.readUInt16BE(at + 10);
      const count = gpos.readUInt16BE(ligArray);
      for (let i = 0; i < count; i++) {
        const attach = ligArray + gpos.readUInt16BE(ligArray + 2 + i * 2);
        const components = gpos.readUInt16BE(attach);
        anchorMatrix(attach, Array.from({ length: components }, () => ligatures[i] ?? 0), classes);
      }
    }
  };
  const lookupList = gpos.readUInt16BE(8);
  const lookups = gpos.readUInt16BE(lookupList);
  for (let l = 0; l < lookups; l++) {
    const lookup = lookupList + gpos.readUInt16BE(lookupList + 2 + l * 2);
    const type = gpos.readUInt16BE(lookup);
    const n = gpos.readUInt16BE(lookup + 4);
    for (let s = 0; s < n; s++) {
      const at = lookup + gpos.readUInt16BE(lookup + 6 + s * 2);
      if (type === 9) subtable(gpos.readUInt16BE(at + 2), at + gpos.readUInt32BE(at + 4));
      else subtable(type, at);
    }
  }
  return out;
}

export function applySpacing(sfnt: Sfnt, options: SpacingOptions): SpacingReport {
  if (sfnt.flavor === SFNT_CFF || !sfnt.tables.has("glyf")) {
    throw new Error("baked spacing needs TrueType (glyf) outlines; this font has CFF outlines. Use CSS letter-spacing instead.");
  }
  const head = Buffer.from(requireTable(sfnt, "head"));
  const hhea = Buffer.from(requireTable(sfnt, "hhea"));
  const maxp = requireTable(sfnt, "maxp");
  const hmtx = requireTable(sfnt, "hmtx");
  const loca = requireTable(sfnt, "loca");
  const glyf = requireTable(sfnt, "glyf");
  const upem = head.readUInt16BE(18);
  const longLoca = head.readInt16BE(50) === 1;
  const numGlyphs = maxp.readUInt16BE(4);
  const numHMetrics = hhea.readUInt16BE(34);

  const advances: number[] = [];
  const lsbs: number[] = [];
  for (let g = 0; g < numGlyphs; g++) {
    if (g < numHMetrics) {
      advances.push(hmtx.readUInt16BE(g * 4));
      lsbs.push(hmtx.readInt16BE(g * 4 + 2));
    } else {
      advances.push(advances[numHMetrics - 1] ?? 0);
      lsbs.push(hmtx.readInt16BE(numHMetrics * 4 + (g - numHMetrics) * 2));
    }
  }

  const units = (thousandths: number): number => Math.round((thousandths * upem) / 1000);
  const total = units(options.tracking ?? 0);
  const trackLeft = Math.round(total / 2);
  const trackRight = total - trackLeft;
  const classes = glyphClasses(sfnt, numGlyphs);
  // Every outline (marks included) moves by the same left amount, so GPOS
  // anchors shared between glyphs stay consistent; only spacing glyphs grow.
  const left = new Int32Array(numGlyphs).fill(trackLeft);
  const grow = new Int32Array(numGlyphs);
  if (total !== 0) {
    for (let g = 0; g < numGlyphs; g++) {
      if ((advances[g] ?? 0) > 0 && classes[g] !== 3) grow[g] = total;
    }
  }
  const sidebearings = Object.entries(options.sidebearings ?? {});
  if (sidebearings.length > 0) {
    const cmap = readCmap(sfnt).map;
    const missing: string[] = [];
    for (const [ch, delta] of sidebearings) {
      const gid = cmap.get(ch.codePointAt(0) ?? -1);
      if (gid === undefined) {
        missing.push(ch);
        continue;
      }
      const l = units(delta.left ?? 0);
      left[gid] = (left[gid] ?? 0) + l;
      grow[gid] = (grow[gid] ?? 0) + l + units(delta.right ?? 0);
    }
    if (missing.length > 0) throw new Error(`the font has no glyph for ${missing.map((c) => `"${c}"`).join(", ")}`);
  }
  const shiftOf = (gid: number): number => left[gid] ?? 0;

  const offsets: number[] = [];
  for (let g = 0; g <= numGlyphs; g++) {
    offsets.push(longLoca ? loca.readUInt32BE(g * 4) : loca.readUInt16BE(g * 2) * 2);
  }
  const warnings = new Set<string>();
  const glyphs: Buffer[] = [];
  const bboxes: Array<[number, number] | null> = [];
  let changed = 0;
  for (let g = 0; g < numGlyphs; g++) {
    const start = offsets[g] as number;
    const end = offsets[g + 1] as number;
    let data: Buffer = glyf.subarray(start, end);
    const dx = left[g] ?? 0;
    const dAdvance = grow[g] ?? 0;
    if (dAdvance !== 0 || (dx !== trackLeft && dx !== 0)) changed++;
    if (data.length > 0) {
      const contours = data.readInt16BE(0);
      if (contours >= 0) {
        if (dx !== 0) data = shiftSimpleGlyph(data, dx);
      } else {
        data = shiftCompositeGlyph(data, dx, shiftOf, warnings);
      }
      bboxes.push([data.readInt16BE(2), data.readInt16BE(6)]);
      lsbs[g] = data.readInt16BE(2);
    } else {
      bboxes.push(null);
    }
    const advance = (advances[g] ?? 0) + dAdvance;
    if (advance < 0) {
      throw new Error(`spacing would make glyph ${g} narrower than zero; reduce negative tracking`);
    }
    advances[g] = advance;
    const pad = (4 - (data.length % 4)) % 4;
    glyphs.push(pad ? Buffer.concat([data, Buffer.alloc(pad)]) : Buffer.from(data));
  }

  const newGlyf = Buffer.concat(glyphs);
  const useLong = newGlyf.length > 0x1fffe;
  const newLoca = Buffer.alloc((numGlyphs + 1) * (useLong ? 4 : 2));
  let at = 0;
  for (let g = 0; g <= numGlyphs; g++) {
    if (useLong) newLoca.writeUInt32BE(at, g * 4);
    else newLoca.writeUInt16BE(at / 2, g * 2);
    at += glyphs[g]?.length ?? 0;
  }
  head.writeInt16BE(useLong ? 1 : 0, 50);

  let metrics = numGlyphs;
  while (metrics > 1 && advances[metrics - 1] === advances[metrics - 2]) metrics--;
  const newHmtx = Buffer.alloc(metrics * 4 + (numGlyphs - metrics) * 2);
  for (let g = 0; g < numGlyphs; g++) {
    if (g < metrics) {
      newHmtx.writeUInt16BE(advances[g] as number, g * 4);
      newHmtx.writeInt16BE(lsbs[g] as number, g * 4 + 2);
    } else {
      newHmtx.writeInt16BE(lsbs[g] as number, metrics * 4 + (g - metrics) * 2);
    }
  }

  let xMin = Infinity;
  let xMax = -Infinity;
  let minLsb = Infinity;
  let minRsb = Infinity;
  let maxExtent = -Infinity;
  bboxes.forEach((bb, g) => {
    if (!bb) return;
    const [lo, hi] = bb;
    xMin = Math.min(xMin, lo);
    xMax = Math.max(xMax, hi);
    minLsb = Math.min(minLsb, lo);
    minRsb = Math.min(minRsb, (advances[g] as number) - hi);
    maxExtent = Math.max(maxExtent, hi);
  });
  if (Number.isFinite(xMin)) {
    head.writeInt16BE(xMin, 36);
    head.writeInt16BE(xMax, 40);
    hhea.writeInt16BE(minLsb, 12);
    hhea.writeInt16BE(minRsb, 14);
    hhea.writeInt16BE(maxExtent, 16);
  }
  hhea.writeUInt16BE(Math.max(...advances), 10);
  hhea.writeUInt16BE(metrics, 34);

  const os2 = sfnt.tables.get("OS/2");
  if (os2) {
    const nonZero = advances.filter((a) => a > 0);
    const copy = Buffer.from(os2);
    if (nonZero.length > 0) copy.writeInt16BE(Math.round(nonZero.reduce((s, a) => s + a, 0) / nonZero.length), 2);
    sfnt.tables.set("OS/2", copy);
  }
  const gpos = sfnt.tables.get("GPOS");
  if (gpos) sfnt.tables.set("GPOS", shiftGposAnchors(gpos, shiftOf, warnings));

  sfnt.tables.set("glyf", newGlyf);
  sfnt.tables.set("loca", newLoca);
  sfnt.tables.set("hmtx", newHmtx);
  sfnt.tables.set("hhea", hhea);
  sfnt.tables.set("head", head);
  // Device-specific advance caches would contradict the new advances.
  for (const tag of ["hdmx", "LTSH"]) {
    if (sfnt.tables.delete(tag)) warnings.add(`Dropped the ${tag} table (cached advances).`);
  }

  return { glyphs: changed, trackingUnits: [trackLeft, trackRight], warnings: [...warnings] };
}
