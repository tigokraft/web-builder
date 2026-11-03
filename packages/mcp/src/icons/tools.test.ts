import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { fakeLoadIconSet, lucideFixture } from "./fixtures.js";
import { addIcons, listIconLibraries, matchIcons, searchIcons, setIcons, type IconToolDeps } from "./tools.js";

describe("icon tools", () => {
  let root: string;
  let store: DesignStore;
  let deps: IconToolDeps;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-icon-tools-"));
    store = new DesignStore(root);
    deps = { store, loadSet: fakeLoadIconSet(), now: () => new Date("2026-11-03T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  const read = (rel: string) => fsPromises.readFile(path.join(root, rel), "utf-8");

  it("ranks libraries using the radius guardrail", async () => {
    await store.writeGuardrails({ version: 1, radius: { maxPx: 0 } });
    const out = await listIconLibraries(deps, {});
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data["brief"]).toMatchObject({ radiusPx: 0 });
    expect((out.data["libraries"] as Array<{ library: string }>)[0]?.library).toBe("neat");
  });

  it("matches by name, then tags", () => {
    expect(matchIcons(lucideFixture.icons, "home", 3).map((m) => m.name)).toEqual(["house"]);
    expect(matchIcons(lucideFixture.icons, "search", 3)[0]?.name).toBe("search");
    expect(matchIcons(lucideFixture.icons, "", 3)).toEqual([]);
  });

  it("needs a library to search before one is chosen", async () => {
    const out = await searchIcons(deps, { queries: ["home"] });
    expect(out.ok).toBe(false);
  });

  it("checks coverage across libraries", async () => {
    const out = await searchIcons(deps, { queries: ["home", "search", "rocket"], libraries: ["lucide", "phosphor"] });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const results = out.data["results"] as Record<string, Record<string, Array<{ name: string }>>>;
    expect(results["phosphor"]?.["search"]?.[0]?.name).toBe("magnifying-glass");
    expect(out.data["noMatch"]).toEqual(['lucide: "rocket"', 'phosphor: "rocket"']);
  });

  it("sets a library, adds icons, and writes the sprite and license", async () => {
    const set = await setIcons(deps, {
      library: "phosphor",
      style: "regular",
      activeStyle: "fill",
      rationale: "Compared Phosphor and Lucide. Lucide rejected: no filled pair.",
      brief: { activeState: true },
    });
    expect(set.ok).toBe(true);
    expect(await read("design/icons/LICENSE.txt")).toContain("Phosphor");

    const add = await addIcons(deps, [{ name: "house" }, { name: "house", style: "fill", usage: "active tab" }, { name: "home" }]);
    expect(add.ok).toBe(true);
    if (!add.ok) return;
    const added = add.data["added"] as Array<{ name: string; style: string; file: string; svg: string }>;
    expect(added.map((a) => `${a.name}:${a.style}`)).toEqual(["house:regular", "house:fill"]);
    expect(added[0]?.svg).toContain('data-icon="phosphor:house"');
    expect(added[0]?.svg).toContain('viewBox="0 0 256 256"');
    expect(add.data["missing"]).toEqual([{ name: "home", reason: "not in Phosphor", suggestions: ["house"] }]);

    expect(await read("design/icons/regular/house.svg")).toContain("M219 108l-80-80");
    const sprite = await read("design/icons/sprite.svg");
    expect(sprite).toContain('<symbol id="icon-house" viewBox="0 0 256 256"');
    expect(sprite).toContain('<symbol id="icon-house-fill"');

    const file = await store.readIcons();
    expect(file?.icons).toEqual([
      { name: "house", style: "fill", file: "design/icons/fill/house.svg", usage: "active tab" },
      { name: "house", style: "regular", file: "design/icons/regular/house.svg" },
    ]);
  });

  it("refuses a style outside the choice and names without a match", async () => {
    await setIcons(deps, { library: "lucide", rationale: "Lucide fits.", brief: {} });
    const out = await addIcons(deps, [{ name: "house", style: "fill" }, { name: "rocket" }]);
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error).toContain('style "fill" is not the chosen style');
    expect(out.error).toContain("rocket (not in Lucide)");
  });

  it("applies the stroke width to adjustable styles", async () => {
    await setIcons(deps, { library: "lucide", strokeWidth: 1.5, rationale: "Lighter line for a calm brief.", brief: {} });
    await addIcons(deps, [{ name: "bell" }]);
    expect(await read("design/icons/outline/bell.svg")).toContain('stroke-width="1.5"');
    expect((await store.readIcons())?.strokeWidth).toBe(1.5);
  });

  it("refuses a reject score", async () => {
    const out = await setIcons(deps, { library: "lucide", rationale: "Square UI.", brief: { corners: "sharp" } });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error).toContain("reject");
  });

  it("re-renders kept icons and drops the rest when the choice changes", async () => {
    await setIcons(deps, { library: "lucide", rationale: "Lucide fits.", brief: {} });
    await addIcons(deps, [{ name: "house" }, { name: "bell" }]);
    const out = await setIcons(deps, { library: "phosphor", style: "regular", rationale: "Switched for the filled pair.", brief: {} });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data["kept"]).toEqual([]);
    expect(out.data["dropped"]).toEqual(["bell", "house"]);
    await expect(fsPromises.access(path.join(root, "design/icons/outline/house.svg"))).rejects.toThrow();

    await addIcons(deps, [{ name: "house" }]);
    const bold = await setIcons(deps, { library: "phosphor", style: "bold", rationale: "Heavier line.", brief: {} });
    expect(bold.ok && bold.data["kept"]).toEqual(["house"]);
    expect(await read("design/icons/bold/house.svg")).toContain("M220 108l-80-80");
  });

  it("validate reports icons that were not added or come from another library", async () => {
    await setIcons(deps, { library: "lucide", rationale: "Lucide fits.", brief: {} });
    const add = await addIcons(deps, [{ name: "house" }]);
    const svg = add.ok ? (add.data["added"] as Array<{ svg: string }>)[0]?.svg ?? "" : "";
    await store.upsertComponent({
      id: "nav",
      name: "Nav",
      description: "Navigation",
      variants: [],
      states: ["default"],
      tokens: [],
      html: `<nav>${svg}<svg data-icon="lucide:bell"></svg><svg data-icon="tabler:home"></svg></nav>`,
    });
    const rules = (await store.validate()).components.issues.map((i) => i.rule);
    expect(rules).toContain("icon-unknown");
    expect(rules).toContain("icon-mixed-library");
  });
});

describe("matchIcons synonyms", () => {
  it("finds a concept under another library's name", () => {
    const icons = [
      { name: "dumbbell", tags: [], svg: { a: "" } },
      { name: "notification", tags: [], svg: { a: "" } },
      { name: "gear", tags: [], svg: { a: "" } },
    ];
    expect(matchIcons(icons, "bell", 2).map((m) => m.name)).toEqual(["notification", "dumbbell"]);
    expect(matchIcons(icons, "settings", 1).map((m) => m.name)).toEqual(["gear"]);
  });
});
