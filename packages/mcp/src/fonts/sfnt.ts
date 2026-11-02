/** Minimal sfnt (TrueType/OpenType) container reader and writer. */

export const SFNT_TRUETYPE = 0x00010000;
export const SFNT_CFF = 0x4f54544f; // "OTTO"

export interface Sfnt {
  flavor: number;
  tables: Map<string, Buffer>;
}

export type FontFormat = "ttf" | "otf" | "woff2" | "woff" | "ttc";

export function detectFontFormat(bytes: Uint8Array): FontFormat | null {
  if (bytes.length < 4) return null;
  const sig = Buffer.from(bytes.subarray(0, 4)).toString("latin1");
  if (sig === "wOF2") return "woff2";
  if (sig === "wOFF") return "woff";
  if (sig === "ttcf") return "ttc";
  if (sig === "OTTO") return "otf";
  if (sig === "\x00\x01\x00\x00" || sig === "true") return "ttf";
  return null;
}

export function readSfnt(input: Uint8Array): Sfnt {
  const buf = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (buf.length < 12) throw new Error("font file is too short");
  const flavor = buf.readUInt32BE(0);
  if (flavor !== SFNT_TRUETYPE && flavor !== SFNT_CFF && flavor !== 0x74727565) {
    throw new Error("not a TrueType or OpenType font");
  }
  const numTables = buf.readUInt16BE(4);
  if (12 + numTables * 16 > buf.length) throw new Error("font table directory is truncated");
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < numTables; i++) {
    const rec = 12 + i * 16;
    const tag = buf.toString("latin1", rec, rec + 4);
    const offset = buf.readUInt32BE(rec + 8);
    const length = buf.readUInt32BE(rec + 12);
    if (offset + length > buf.length) throw new Error(`font table ${tag} is truncated`);
    tables.set(tag, Buffer.from(buf.subarray(offset, offset + length)));
  }
  return { flavor: flavor === 0x74727565 ? SFNT_TRUETYPE : flavor, tables };
}

function checksum(data: Buffer): number {
  let sum = 0;
  const padded = data.length % 4 === 0 ? data : Buffer.concat([data, Buffer.alloc(4 - (data.length % 4))]);
  for (let i = 0; i < padded.length; i += 4) {
    sum = (sum + padded.readUInt32BE(i)) >>> 0;
  }
  return sum;
}

export function writeSfnt(sfnt: Sfnt): Buffer {
  const tags = [...sfnt.tables.keys()].sort();
  const numTables = tags.length;
  let entrySelector = 0;
  while (1 << (entrySelector + 1) <= numTables) entrySelector++;
  const searchRange = (1 << entrySelector) * 16;
  const rangeShift = numTables * 16 - searchRange;

  const header = Buffer.alloc(12 + numTables * 16);
  header.writeUInt32BE(sfnt.flavor >>> 0, 0);
  header.writeUInt16BE(numTables, 4);
  header.writeUInt16BE(searchRange, 6);
  header.writeUInt16BE(entrySelector, 8);
  header.writeUInt16BE(rangeShift, 10);

  const chunks: Buffer[] = [header];
  let offset = header.length;
  let headOffset = -1;
  tags.forEach((tag, i) => {
    let data = sfnt.tables.get(tag) as Buffer;
    if (tag === "head") {
      data = Buffer.from(data);
      if (data.length >= 12) data.writeUInt32BE(0, 8);
      headOffset = offset;
    }
    const rec = 12 + i * 16;
    header.write(tag, rec, 4, "latin1");
    header.writeUInt32BE(checksum(data), rec + 4);
    header.writeUInt32BE(offset, rec + 8);
    header.writeUInt32BE(data.length, rec + 12);
    chunks.push(data);
    const pad = (4 - (data.length % 4)) % 4;
    if (pad) chunks.push(Buffer.alloc(pad));
    offset += data.length + pad;
  });

  const out = Buffer.concat(chunks);
  if (headOffset >= 0) {
    const adjustment = (0xb1b0afba - checksum(out)) >>> 0;
    out.writeUInt32BE(adjustment, headOffset + 8);
  }
  return out;
}

export function requireTable(sfnt: Sfnt, tag: string): Buffer {
  const t = sfnt.tables.get(tag);
  if (!t) throw new Error(`font has no ${tag} table`);
  return t;
}

/** 16.16 fixed to number. */
export function readFixed(buf: Buffer, offset: number): number {
  return buf.readInt32BE(offset) / 65536;
}

export function tagToString(tag: number): string {
  return String.fromCharCode((tag >>> 24) & 0xff, (tag >>> 16) & 0xff, (tag >>> 8) & 0xff, tag & 0xff);
}
