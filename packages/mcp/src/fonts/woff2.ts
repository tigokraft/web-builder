import { createRequire } from "node:module";
import { detectFontFormat } from "./sfnt.js";

type Codec = (input: Uint8Array) => Promise<Uint8Array>;

const require = createRequire(import.meta.url);
let compress: Codec | undefined;
let decompress: Codec | undefined;

/** Brotli-compressed WOFF2 from a TrueType/OpenType font (wawoff2, Google's woff2 in WASM). */
export async function woff2Encode(sfnt: Uint8Array): Promise<Buffer> {
  compress ??= require("wawoff2/compress.js") as Codec;
  return Buffer.from(await compress(sfnt));
}

export async function woff2Decode(woff2: Uint8Array): Promise<Buffer> {
  decompress ??= require("wawoff2/decompress.js") as Codec;
  return Buffer.from(await decompress(woff2));
}

/** TrueType/OpenType bytes from a TTF, OTF or WOFF2 file. */
export async function toSfntBytes(bytes: Uint8Array): Promise<Buffer> {
  const format = detectFontFormat(bytes);
  switch (format) {
    case "ttf":
    case "otf":
      return Buffer.from(bytes);
    case "woff2":
      return woff2Decode(bytes);
    case "woff":
      throw new Error("WOFF 1 files are not supported; upload the TTF, OTF or WOFF2 file");
    case "ttc":
      throw new Error("font collections (TTC) are not supported; upload one font per file");
    default:
      throw new Error("not a TTF, OTF or WOFF2 font file");
  }
}
