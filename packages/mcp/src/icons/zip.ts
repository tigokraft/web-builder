import { inflateRawSync } from "node:zlib";

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

export interface ZipLimits {
  /** Largest uncompressed file. */
  maxFile: number;
  /** Largest uncompressed total. */
  maxTotal: number;
  maxEntries: number;
}

/**
 * Reads the regular files of a zip archive (stored or deflated) into memory.
 * `keep` limits which files are inflated. Paths with ".." or a leading "/" are
 * refused; sizes are checked against the limits before and after inflating.
 */
export function readZip(zip: Uint8Array, keep: (path: string) => boolean, limits: ZipLimits): Map<string, Uint8Array> {
  const buf = Buffer.from(zip.buffer, zip.byteOffset, zip.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 0xffff); i--) {
    if (buf.readUInt32LE(i) === EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("not a zip archive");
  const entries = buf.readUInt16LE(eocd + 10);
  if (entries > limits.maxEntries) throw new Error(`the zip holds ${entries} files; the limit is ${limits.maxEntries}`);
  let at = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Uint8Array>();
  let total = 0;
  for (let n = 0; n < entries; n++) {
    if (at + 46 > buf.length || buf.readUInt32LE(at) !== CENTRAL) throw new Error("the zip's file list is damaged");
    const flags = buf.readUInt16LE(at + 8);
    const method = buf.readUInt16LE(at + 10);
    const compressed = buf.readUInt32LE(at + 20);
    const size = buf.readUInt32LE(at + 24);
    const nameLen = buf.readUInt16LE(at + 28);
    const extraLen = buf.readUInt16LE(at + 30);
    const commentLen = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLen).toString(flags & 0x800 ? "utf-8" : "latin1").replace(/\\/g, "/");
    at += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/") || !keep(name)) continue;
    if (name.startsWith("/") || name.split("/").includes("..")) throw new Error(`the zip has an unsafe path: ${name}`);
    if (flags & 0x1) throw new Error(`${name} is encrypted`);
    if (size > limits.maxFile) throw new Error(`${name} is larger than ${Math.round(limits.maxFile / 1024)} KB`);
    total += size;
    if (total > limits.maxTotal) throw new Error(`the zip unpacks to more than ${Math.round(limits.maxTotal / 1024 / 1024)} MB`);

    if (local + 30 > buf.length || buf.readUInt32LE(local) !== LOCAL) throw new Error(`the zip entry for ${name} is damaged`);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + compressed);
    let bytes: Uint8Array;
    if (method === 0) bytes = data;
    else if (method === 8) bytes = inflateRawSync(data, { maxOutputLength: limits.maxFile + 1 });
    else throw new Error(`${name} uses zip compression method ${method}; re-save it with deflate`);
    if (bytes.length !== size) throw new Error(`the zip entry for ${name} is damaged`);
    out.set(name, new Uint8Array(bytes));
  }
  return out;
}

/** A minimal zip writer (stored entries), for tests and fixtures. */
export function writeZip(files: Record<string, string | Uint8Array>): Uint8Array {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = typeof content === "string" ? Buffer.from(content, "utf-8") : Buffer.from(content);
    const nameBuf = Buffer.from(name, "utf-8");
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x800, 6);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(CENTRAL, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += 30 + nameBuf.length + data.length;
  }
  const dir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(EOCD, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, dir, end]));
}

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}
