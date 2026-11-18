import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { IconSet } from "./adapters.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { fakeLoadIconSet, lucideFixture, phosphorFixture } from "./fixtures.js";
import { searchIcons, setIcons, type IconToolDeps } from "./tools.js";

const STROKE = (d: string, width = 2) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;

const tablerFixture: IconSet = {
  library: "tabler",
  version: "3.50.0",
  license: "MIT License\n\nCopyright (c) 2020-2026 Paweł Kuna\n",
  icons: [
    { name: "rocket", tags: ["launch", "space"], svg: { outline: STROKE("M4 13l9-9 7 7-9 9z", 1.5) } },
    { name: "home", tags: ["house"], svg: { outline: STROKE("M3 10l9-7 9 7v11H3z", 1.5) } },
    { name: "zoom", tags: ["search"], svg: { outline: STROKE("M11 11m-8 0a8 8 0 1 0 16 0", 1.5) } },
  ],
};

describe("secondary icon sets", () => {
  let root: string;
  let store: DesignStore;
  let deps: IconToolDeps;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-secondary-"));
    store = new DesignStore(root);
    deps = { store, loadSet: fakeLoadIconSet([lucideFixture, phosphorFixture, tablerFixture]), now: () => new Date("2026-11-18T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  it("accepts a set that measures like the primary and draws it at the primary's line", async () => {
    const out = await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "Lucide lacks a rocket.", brief: {} });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.summary).toContain("Secondary: Tabler Icons outline at 2px, matched on kind, line, corners, caps, joins, size");
    const file = await store.readIcons();
    expect(file?.secondary).toEqual([
      expect.objectContaining({
        library: "tabler",
        name: "Tabler Icons",
        style: "outline",
        strokeWidth: 2,
        license: "MIT",
        licenseStatus: "allowed",
        match: expect.arrayContaining(["kind: stroke in both", "line: 2px and 2px", "line ends: round in both"]),
      }),
    ]);
    expect(await fsPromises.readFile(path.join(root, "design/icons/tabler/LICENSE.txt"), "utf-8")).toContain("Paweł Kuna");
  });

  it("refuses a set that does not match and names each gap", async () => {
    const out = await setIcons(deps, { library: "lucide", secondary: [{ library: "phosphor", style: "regular" }], rationale: "x", brief: {} });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error).toContain("Phosphor regular does not draw like lucide outline");
    expect(out.error).toContain("line: lucide outline 2px, phosphor regular 1.5px, 0.5px apart (limit 0.25)");
    expect(await store.readIcons()).toBeNull();
  });

  it("refuses the primary, custom sets and secondaries on a custom set", async () => {
    const same = await setIcons(deps, { library: "lucide", secondary: ["lucide"], rationale: "x", brief: {} });
    expect(!same.ok && same.error).toContain("is the primary library");
    const custom = await setIcons(deps, { library: "lucide", secondary: ["custom"], rationale: "x", brief: {} });
    expect(!custom.ok && custom.error).toContain("cannot be a secondary set");
    const onCustom = await setIcons(deps, { library: "custom", secondary: ["tabler"], rationale: "x", brief: {} });
    expect(!onCustom.ok && onCustom.error).toContain("takes no secondary sets");
  });

  it("searches the primary and its secondary sets", async () => {
    await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "x", brief: {} });
    const out = await searchIcons(deps, { queries: ["rocket"] });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const results = out.data["results"] as Record<string, Record<string, Array<{ name: string }>>>;
    expect(Object.keys(results)).toEqual(["lucide", "tabler"]);
    expect(results["tabler"]?.["rocket"]?.[0]?.name).toBe("rocket");
    expect(out.summary).toContain('add secondary matches as "set:name"');
  });
});
