import { gunzipSync } from "node:zlib";

const BLOCK = 512;

function readString(buf: Uint8Array, start: number, length: number): string {
  let end = start;
  const max = start + length;
  while (end < max && buf[end] !== 0) end++;
  return Buffer.from(buf.subarray(start, end)).toString("utf-8");
}

function readOctal(buf: Uint8Array, start: number, length: number): number {
  const text = readString(buf, start, length).trim();
  return text ? parseInt(text, 8) : 0;
}

function paxPath(data: Uint8Array): string | undefined {
  const text = Buffer.from(data).toString("utf-8");
  for (const line of text.split("\n")) {
    const m = line.match(/^\d+ path=(.*)$/);
    if (m) return m[1];
  }
  return undefined;
}

/**
 * Reads the regular files of a .tgz (npm tarball) into memory. Paths have the
 * leading "package/" removed. `keep` limits which files are copied out.
 */
export function readTarGz(gz: Uint8Array, keep: (path: string) => boolean = () => true): Map<string, Uint8Array> {
  const tar = gunzipSync(gz);
  const files = new Map<string, Uint8Array>();
  let offset = 0;
  let longName: string | undefined;

  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((b) => b === 0)) break;
    const size = readOctal(header, 124, 12);
    const type = String.fromCharCode(header[156] ?? 0);
    const dataStart = offset + BLOCK;
    const data = tar.subarray(dataStart, dataStart + size);
    offset = dataStart + Math.ceil(size / BLOCK) * BLOCK;

    if (type === "x") {
      longName = paxPath(data) ?? longName;
      continue;
    }
    if (type === "L") {
      longName = readString(data, 0, data.length);
      continue;
    }
    if (type === "g") continue;

    const prefix = readString(header, 345, 155);
    const name = longName ?? (prefix ? `${prefix}/${readString(header, 0, 100)}` : readString(header, 0, 100));
    longName = undefined;
    if (type !== "0" && type !== "\0") continue;

    const path = name.replace(/^[^/]+\//, "");
    if (keep(path)) files.set(path, new Uint8Array(data));
  }
  return files;
}
