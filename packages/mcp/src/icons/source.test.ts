import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { getIconLibrary, type IconLibrary } from "@design-agent/rules";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { integrityOf, makeTarGz } from "./fixtures.js";
import { checkIntegrity, createIconSource } from "./source.js";

const SVG = '<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>';

describe("createIconSource", () => {
  let cacheDir: string;
  let tgz: Uint8Array;
  let lucide: IconLibrary;

  beforeEach(async () => {
    cacheDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-icons-"));
    tgz = makeTarGz({ "icons/house.svg": SVG, "tags.json": '{"house":["home"]}', LICENSE: "ISC" });
    const base = getIconLibrary("lucide") as IconLibrary;
    lucide = { ...base, source: { ...base.source, integrity: integrityOf(tgz) } };
  });
  afterEach(async () => {
    await fsPromises.rm(cacheDir, { recursive: true, force: true });
  });

  function fetcher(bytes: Uint8Array, status = 200) {
    const urls: string[] = [];
    const fn = (async (url: string | URL | Request) => {
      urls.push(String(url));
      return new Response(status === 200 ? Buffer.from(bytes) : null, { status });
    }) as typeof fetch;
    return { fn, urls };
  }

  it("downloads, checks integrity, parses and caches", async () => {
    const { fn, urls } = fetcher(tgz);
    const set = await createIconSource({ fetch: fn, cacheDir })(lucide);
    expect(urls).toEqual([lucide.source.tarball]);
    expect(set.icons.map((i) => i.name)).toEqual(["house"]);
    expect(set.license).toBe("ISC");

    const again = fetcher(tgz);
    const cached = await createIconSource({ fetch: again.fn, cacheDir })(lucide);
    expect(again.urls).toEqual([]);
    expect(cached.icons[0]?.tags).toEqual(["home"]);
  });

  it("refuses a tarball that fails the integrity check", async () => {
    const { fn } = fetcher(makeTarGz({ "icons/evil.svg": SVG }));
    await expect(createIconSource({ fetch: fn, cacheDir })(lucide)).rejects.toThrow(/integrity check failed/);
    await expect(fsPromises.readdir(cacheDir)).resolves.toEqual([]);
  });

  it("does not retry a 404", async () => {
    const { fn, urls } = fetcher(tgz, 404);
    await expect(createIconSource({ fetch: fn, cacheDir, sleep: async () => {} })(lucide)).rejects.toThrow(/HTTP 404/);
    expect(urls).toHaveLength(1);
  });

  it("retries server errors", async () => {
    const { fn, urls } = fetcher(tgz, 503);
    await expect(createIconSource({ fetch: fn, cacheDir, attempts: 3, sleep: async () => {} })(lucide)).rejects.toThrow(/HTTP 503/);
    expect(urls).toHaveLength(3);
  });
});

describe("checkIntegrity", () => {
  it("accepts only matching sha512", () => {
    const bytes = new Uint8Array([1, 2, 3]);
    expect(checkIntegrity(bytes, integrityOf(bytes))).toBe(true);
    expect(checkIntegrity(bytes, integrityOf(new Uint8Array([4])))).toBe(false);
    expect(checkIntegrity(bytes, "sha1-abc")).toBe(false);
  });
});
