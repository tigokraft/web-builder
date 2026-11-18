import * as crypto from "node:crypto";
import { gzipSync } from "node:zlib";
import type { IconLibrary } from "@design-agent/rules";
import type { IconSet } from "./adapters.js";
import type { IconifyInfo, PinnedPackage } from "./iconify.js";
import { createIconLibraries } from "./libraries.js";
import { createIconSource, type LoadIconSet } from "./source.js";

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

/** A 1.5 thick bar drawn as a filled outline on Phosphor's 256 grid (16 units = 1.5 on the 24 grid), round ends. */
function bar256(y: number): string {
  return `<path fill="currentColor" d="M40 ${y}h176a8 8 0 0 1 0 16H40a8 8 0 0 1 0-16z"/>`;
}

/**
 * An @iconify-json package: 24 icons in a default line style, a bold style and a solid fill
 * style, on a 256 grid like Phosphor's. `extra` adds raw entries to icons.json.
 */
export function makeIconifyTarGz(
  prefix: string,
  license: { title: string; spdx?: string; url?: string },
  extra: Record<string, { body: string }> = {}
): Uint8Array {
  const icons: Record<string, { body: string }> = {};
  for (let i = 0; i < 24; i++) {
    const name = `glyph-${String.fromCharCode(97 + i)}`;
    const y = 40 + i * 6;
    icons[name] = { body: `${bar256(y)}${bar256(y + 60)}` };
    icons[`${name}-bold`] = { body: `<path fill="currentColor" d="M40 ${y}h176a12 12 0 0 1 0 24H40a12 12 0 0 1 0-24z"/>` };
    icons[`${name}-fill`] = { body: `<circle fill="currentColor" cx="128" cy="128" r="100"/>` };
  }
  Object.assign(icons, extra);
  const info = { prefix, name: `Demo ${prefix}`, total: Object.keys(icons).length, author: { name: "Demo Author", url: "https://example.com/demo" }, license, height: 256, category: "UI Other", palette: false };
  return makeTarGz({
    "icons.json": JSON.stringify({ prefix, icons, width: 256, height: 256 }),
    "info.json": JSON.stringify(info),
    "metadata.json": JSON.stringify({ categories: { Shapes: ["glyph-a", "glyph-a-bold"] } }),
  });
}

export const DEMO_INDEX: Record<string, IconifyInfo> = {
  demo: { name: "Demo Icons", total: 72, license: { title: "MIT", spdx: "MIT" }, category: "UI 24px", height: 256 },
  gpl: { name: "Copyleft Icons", total: 72, license: { title: "GPL 3.0", spdx: "GPL-3.0" }, category: "UI Other" },
  credit: { name: "Credit Icons", total: 72, license: { title: "CC BY 4.0", spdx: "CC-BY-4.0" }, category: "UI Other" },
  emoji: { name: "Emoji", total: 3000, license: { title: "MIT", spdx: "MIT" }, category: "Emoji", palette: true },
  lucide: { name: "Lucide", total: 2000, license: { title: "ISC", spdx: "ISC" }, category: "UI 24px" },
};

/** An Iconify world for tests: a registry with one version per prefix and a fetch that serves its tarballs. */
export function fakeIconify(cacheDir: string) {
  const tarballs = new Map<string, Uint8Array>();
  const packages = new Map<string, PinnedPackage>();
  for (const [prefix, info] of Object.entries(DEMO_INDEX)) {
    if (info.palette || prefix === "lucide") continue;
    const tgz = makeIconifyTarGz(prefix, { title: info.license?.title ?? "MIT", ...(info.license?.spdx ? { spdx: info.license.spdx } : {}) });
    const tarball = `https://registry.npmjs.org/@iconify-json/${prefix}/-/${prefix}-1.0.0.tgz`;
    tarballs.set(tarball, tgz);
    packages.set(prefix, { version: "1.0.0", tarball, integrity: integrityOf(tgz) });
  }
  const fetched: string[] = [];
  const fetch = (async (url: string | URL | Request) => {
    fetched.push(String(url));
    const bytes = tarballs.get(String(url));
    return new Response(bytes ? Buffer.from(bytes) : null, { status: bytes ? 200 : 404 });
  }) as typeof globalThis.fetch;
  const latestCalls: string[] = [];
  const libraries = createIconLibraries({
    loadSet: async (library) => (library.origin === "iconify" ? createIconSource({ fetch, cacheDir })(library) : fakeLoadIconSet()(library)),
    loadIndex: async () => DEMO_INDEX,
    latest: async (prefix) => {
      latestCalls.push(prefix);
      const pkg = packages.get(prefix);
      if (!pkg) throw new Error(`no package ${prefix}`);
      return pkg;
    },
  });
  return { libraries, fetched, latestCalls, packages };
}

