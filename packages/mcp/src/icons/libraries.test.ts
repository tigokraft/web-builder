import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeIconify } from "./fixtures.js";
import type { PinnedPackage } from "./iconify.js";
import { IconLibraryError } from "./libraries.js";

describe("createIconLibraries", () => {
  let cacheDir: string;
  beforeEach(async () => {
    cacheDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-iconify-"));
  });
  afterEach(async () => {
    await fsPromises.rm(cacheDir, { recursive: true, force: true });
  });

  it("resolves curated libraries without the index", async () => {
    const { libraries, latestCalls } = fakeIconify(cacheDir);
    const { library } = await libraries.resolve("lucide");
    expect(library.origin).toBeUndefined();
    expect(latestCalls).toEqual([]);
  });

  it("resolves an Iconify prefix to the latest package and measures it", async () => {
    const { libraries, fetched, packages } = fakeIconify(cacheDir);
    const { library, set } = await libraries.resolve("demo");
    expect(library).toMatchObject({ id: "demo", origin: "iconify", name: "Demo demo" });
    expect(library.source.integrity).toBe(packages.get("demo")?.integrity);
    expect(set.icons).toHaveLength(24);
    expect(fetched).toEqual([packages.get("demo")?.tarball]);
  });

  it("loads the pinned version without asking the registry", async () => {
    const { libraries, latestCalls, packages } = fakeIconify(cacheDir);
    const pinned = packages.get("demo") as PinnedPackage;
    await libraries.resolve("demo", pinned);
    expect(latestCalls).toEqual([]);
  });

  it("refuses unknown ids and multicolour sets", async () => {
    const { libraries } = fakeIconify(cacheDir);
    await expect(libraries.resolve("nope")).rejects.toBeInstanceOf(IconLibraryError);
    await expect(libraries.resolve("emoji")).rejects.toThrow(/fixed colours/);
    await expect(libraries.resolve("Not An Id!")).rejects.toThrow(/not an icon library id/);
  });

  it("searches the index, skipping multicolour and curated sets", async () => {
    const { libraries } = fakeIconify(cacheDir);
    const hits = await libraries.search("icons", 10);
    expect(hits.map((h) => h.prefix).sort()).toEqual(["credit", "demo", "gpl"]);
    expect(hits.find((h) => h.prefix === "gpl")?.licenseStatus).toBe("approval");
    expect((await libraries.search("CC-BY", 10)).map((h) => h.prefix)).toEqual(["credit"]);
  });
});
