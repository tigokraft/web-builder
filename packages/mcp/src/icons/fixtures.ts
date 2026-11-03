import * as crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import type { IconLibrary } from "@design-agent/rules";
import type { IconSet } from "./adapters.js";
import type { LoadIconSet } from "./source.js";

const STROKE = (d: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
const FILL = (d: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor"><path d="${d}"/></svg>`;

export const lucideFixture: IconSet = {
  library: "lucide",
  version: "1.67.0",
  license: "ISC License\n\nCopyright (c) Lucide Icons and Contributors\n",
  icons: [
    { name: "bell", tags: ["alarm", "notification", "sound"], svg: { outline: STROKE("M6 8a6 6 0 0 1 12 0") } },
    { name: "house", tags: ["home", "living", "building"], svg: { outline: STROKE("M3 10l9-7 9 7v11H3z") } },
    { name: "search", tags: ["find", "magnifier", "magnifying glass"], svg: { outline: STROKE("M11 11m-8 0a8 8 0 1 0 16 0") } },
  ],
};

export const phosphorFixture: IconSet = {
  library: "phosphor",
  version: "2.1.1",
  license: "MIT License\n\nCopyright (c) 2023 Phosphor Icons\n",
  icons: [
    {
      name: "house",
      tags: ["home", "building"],
      category: "objects",
      svg: { regular: FILL("M219 108l-80-80"), bold: FILL("M220 108l-80-80"), fill: FILL("M216 120v96H40"), thin: FILL("M1 1"), light: FILL("M2 2"), duotone: FILL("M3 3") },
    },
    {
      name: "magnifying-glass",
      tags: ["search", "find"],
      category: "system",
      svg: { regular: FILL("M229 218l-50-50"), fill: FILL("M168 112a56 56 0 1 1-56-56") },
    },
  ],
};

export function fakeLoadIconSet(sets: IconSet[] = [lucideFixture, phosphorFixture]): LoadIconSet & { calls: string[] } {
  const calls: string[] = [];
  const load = async (library: IconLibrary): Promise<IconSet> => {
    calls.push(library.id);
    const set = sets.find((s) => s.library === library.id);
    if (!set) throw new Error(`no fixture for ${library.id}`);
    return set;
  };
  return Object.assign(load, { calls });
}

function header(name: string, size: number, type: string): Buffer {
  const h = Buffer.alloc(512, 0);
  h.write(name.slice(0, 100), 0, "utf-8");
  h.write("0000644\0", 100);
  h.write("0000000\0", 108);
  h.write("0000000\0", 116);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124);
  h.write("00000000000\0", 136);
  h.write(type, 156);
  h.write("ustar\0", 257);
  h.write("00", 263);
  h.fill(" ", 148, 156);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148);
  return h;
}

function pad(data: Buffer): Buffer {
  const rest = data.length % 512;
  return rest === 0 ? data : Buffer.concat([data, Buffer.alloc(512 - rest, 0)]);
}

/** Builds an npm-style .tgz (files under package/); names over 100 bytes use a pax header. */
export function makeTarGz(files: Record<string, string | Uint8Array>): Uint8Array {
  const parts: Buffer[] = [];
  for (const [name, content] of Object.entries(files)) {
    const full = `package/${name}`;
    const data = Buffer.from(content);
    if (Buffer.byteLength(full) > 100) {
      const record = ` path=${full}\n`;
      let len = record.length + 2;
      len = `${len}${record}`.length;
      const pax = Buffer.from(`${len}${record}`);
      parts.push(header("PaxHeader", pax.length, "x"), pad(pax));
    }
    parts.push(header(full, data.length, "0"), pad(data));
  }
  parts.push(Buffer.alloc(1024, 0));
  return new Uint8Array(gzipSync(Buffer.concat(parts)));
}

export function integrityOf(bytes: Uint8Array): string {
  return `sha512-${crypto.createHash("sha512").update(bytes).digest("base64")}`;
}
