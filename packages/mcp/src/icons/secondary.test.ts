import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { IconSet } from "./adapters.js";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { fakeLoadIconSet, lucideFixture, phosphorFixture } from "./fixtures.js";
import { addIcons, searchIcons, setIcons, type IconToolDeps } from "./tools.js";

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
    { name: "bell", tags: ["notification"], svg: { outline: STROKE("M6 8a6 6 0 0 1 12 0", 1.5) } },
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
    const logos = await setIcons(deps, { library: "simple-icons", rationale: "x", brief: {} });
    expect(!logos.ok && logos.error).toContain("simple-icons holds brand logos, not icons");
    const logoSecondary = await setIcons(deps, { library: "lucide", secondary: ["logos"], rationale: "x", brief: {} });
    expect(!logoSecondary.ok && logoSecondary.instruction).toContain("logos_add");
    const onCustom = await setIcons(deps, { library: "custom", secondary: ["tabler"], rationale: "x", brief: {} });
    expect(!onCustom.ok && onCustom.error).toContain("takes no secondary sets");
  });

  it("adds secondary icons as set:name at the primary line and points to them for missing names", async () => {
    await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "x", brief: {} });
    const miss = await addIcons(deps, [{ name: "rocket" }]);
    expect(miss.ok).toBe(false);
    if (!miss.ok) expect(miss.error).toContain('not in Lucide; add "tabler:rocket" from a secondary set');

    const out = await addIcons(deps, [{ name: "house" }, { name: "tabler:rocket", usage: "launch" }, { name: "home", set: "tabler" }, { name: "mdi:rocket" }]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const added = out.data["added"] as Array<{ name: string; set?: string; file: string; svg: string }>;
    expect(added.map((a) => [a.set ?? "lucide", a.name, a.file])).toEqual([
      ["lucide", "house", "design/icons/outline/house.svg"],
      ["tabler", "rocket", "design/icons/tabler/outline/rocket.svg"],
      ["tabler", "home", "design/icons/tabler/outline/home.svg"],
    ]);
    expect(added[1]?.svg).toContain('data-icon="tabler:rocket"');
    expect(added[1]?.svg).toContain('stroke-width="2"');
    expect(out.summary).toContain("from Lucide, Tabler Icons");
    expect((out.data["missing"] as Array<{ reason: string }>)[0]?.reason).toContain("mdi is not a secondary set (listed: tabler)");
    expect((await store.readIcons())?.icons.map((e) => [e.set, e.name])).toEqual([[undefined, "house"], ["tabler", "home"], ["tabler", "rocket"]]);
    const sprite = await fsPromises.readFile(path.join(root, "design/icons/sprite.svg"), "utf-8");
    expect(sprite).toContain('id="icon-tabler-rocket"');
    expect(sprite).toContain('id="icon-house"');
  });

  it("points to the primary's icon when a secondary icon has the same name", async () => {
    await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "x", brief: {} });
    const out = await addIcons(deps, [{ name: "tabler:bell" }, { name: "tabler:rocket" }]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data["primaryHas"]).toEqual([{ added: "tabler:bell", primary: "bell" }]);
    expect(out.summary).toContain('Lucide has "bell" too');
  });

  it("keeps secondary icons while the set stays listed and drops them when it does not", async () => {
    await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "x", brief: {} });
    await addIcons(deps, [{ name: "tabler:rocket" }]);
    const again = await setIcons(deps, { library: "lucide", secondary: ["tabler"], rationale: "x", brief: {} });
    expect(again.ok && again.data["kept"]).toEqual(["tabler:rocket"]);
    expect(await fsPromises.readFile(path.join(root, "design/icons/tabler/outline/rocket.svg"), "utf-8")).toContain("tabler:rocket");
    const without = await setIcons(deps, { library: "lucide", rationale: "x", brief: {} });
    expect(without.ok && without.data["dropped"]).toEqual(["tabler:rocket"]);
    expect((await store.readIcons())?.secondary).toBeUndefined();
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
