import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { iconLicenseHash } from "../guardrails-hash.js";
import { fakeIconify, fakeLoadIconSet, lucideFixture, phosphorFixture } from "./fixtures.js";
import { addIcons, createIcon, listIconLibraries, matchIcons, searchIcons, setIcons, type IconToolDeps } from "./tools.js";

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
    expect(out.summary).toContain("Ranked 7 curated icon libraries.");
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
    expect(out.summary).toContain("for 3 queries in");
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
    expect(add.data["missing"]).toEqual([{ name: "home", style: "regular", reason: "not in Phosphor", suggestions: ["house"] }]);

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

  it("names the style of an icon missing in the active style", async () => {
    const noFill = {
      ...phosphorFixture,
      icons: phosphorFixture.icons.map((i) =>
        i.name === "magnifying-glass" ? { ...i, svg: { regular: i.svg["regular"] as string } } : i
      ),
    };
    deps = { ...deps, loadSet: fakeLoadIconSet([lucideFixture, noFill]) };
    await setIcons(deps, { library: "phosphor", style: "regular", activeStyle: "fill", rationale: "Filled pair.", brief: { activeState: true } });
    const out = await addIcons(deps, [{ name: "magnifying-glass" }, { name: "magnifying-glass", style: "fill" }]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.summary).toContain("Added 1 icon from Phosphor; 1 not found: magnifying-glass (fill).");
  });

  it("names the style of dropped and kept active icons", async () => {
    await setIcons(deps, { library: "phosphor", style: "regular", activeStyle: "fill", rationale: "Filled pair.", brief: { activeState: true } });
    await addIcons(deps, [{ name: "house" }, { name: "house", style: "fill" }]);
    const bold = await setIcons(deps, { library: "phosphor", style: "bold", activeStyle: "fill", rationale: "Heavier line.", brief: { activeState: true } });
    expect(bold.ok && bold.data["kept"]).toEqual(["house (fill)", "house"]);
    const lucide = await setIcons(deps, { library: "lucide", rationale: "Lucide fits.", brief: {} });
    expect(lucide.ok).toBe(true);
    if (!lucide.ok) return;
    expect(lucide.data["dropped"]).toEqual(["house (fill)", "house"]);
    expect(lucide.summary).toContain("Dropped 2 icons not in the new style: house (fill), house;");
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

describe("icons_create", () => {
  let root: string;
  let store: DesignStore;
  let deps: IconToolDeps;
  const ROOT = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const RECEIPT = `<svg xmlns="http://www.w3.org/2000/svg" ${ROOT}><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>`;
  const base = { name: "receipt-lines", svg: RECEIPT, description: "Paper receipt with three printed lines", queries: ["receipt", "bill"] };

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-icon-create-"));
    store = new DesignStore(root);
    deps = { store, loadSet: fakeLoadIconSet(), now: () => new Date("2026-11-03T00:00:00Z") };
    await setIcons(deps, { library: "lucide", rationale: "Lucide fits.", brief: {} });
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  it("saves a drawing that follows the style and records the search", async () => {
    const out = await createIcon(deps, { ...base, usage: "billing nav", basedOn: "house" });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data["svg"]).toContain('data-icon="custom:receipt-lines"');
    expect(out.data["file"]).toBe("design/icons/custom/outline/receipt-lines.svg");
    const entry = (await store.readIcons())?.icons.find((e) => e.name === "receipt-lines");
    expect(entry?.custom).toMatchObject({
      description: "Paper receipt with three printed lines",
      queries: ["receipt", "bill"],
      basedOn: "house",
      createdAt: "2026-11-03T00:00:00.000Z",
      metrics: { extent: 20, minGap: 2 },
    });
    expect(entry?.custom?.metrics?.balance?.[0]).toBeCloseTo(12, 0);
    expect(await fsPromises.readFile(path.join(root, "design/icons/sprite.svg"), "utf-8")).toContain('id="icon-receipt-lines"');
    expect((await store.validate()).components.issues.filter((i) => i.rule.startsWith("custom-icon"))).toEqual([]);
  });

  it("refuses a drawing that breaks the style with every issue", async () => {
    const bad = RECEIPT.replace('stroke-width="2"', 'stroke-width="1"').replace('stroke="currentColor"', 'stroke="#333"');
    const out = await createIcon(deps, { ...base, svg: bad });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error).toContain("custom-icon-stroke-width");
    expect(out.error).toContain("custom-icon-color");
    expect(out.issues?.map((i) => (i as { rule: string }).rule)).toEqual(expect.arrayContaining(["custom-icon-stroke-width", "custom-icon-color"]));
    await expect(fsPromises.access(path.join(root, "design/icons/custom"))).rejects.toThrow();
  });

  it("requires two searches and refuses concepts the library has", async () => {
    expect((await createIcon(deps, { ...base, queries: ["receipt"] })).ok).toBe(false);
    const exists = await createIcon(deps, { ...base, queries: ["receipt", "house"] });
    expect(exists.ok).toBe(false);
    if (!exists.ok) expect(exists.instruction).toContain('icons_add with "house"');
    const named = await createIcon(deps, { ...base, name: "bell" });
    expect(named.ok).toBe(false);
  });

  it("refuses bad names, short descriptions, unknown bases and styles outside the choice", async () => {
    expect((await createIcon(deps, { ...base, name: "Receipt!" })).ok).toBe(false);
    expect((await createIcon(deps, { ...base, description: "receipt" })).ok).toBe(false);
    expect((await createIcon(deps, { ...base, basedOn: "rocket" })).ok).toBe(false);
    expect((await createIcon(deps, { ...base, style: "fill" })).ok).toBe(false);
  });

  it("validate catches a custom file edited by hand", async () => {
    await createIcon(deps, base);
    const file = path.join(root, "design/icons/custom/outline/receipt-lines.svg");
    await fsPromises.writeFile(file, (await fsPromises.readFile(file, "utf-8")).replace('stroke-width="2"', 'stroke-width="3"'));
    const rules = (await store.validate()).components.issues.map((i) => i.rule);
    expect(rules).toContain("custom-icon-stroke-width");
  });

  it("follows a new stroke width and drops icons the new style rejects", async () => {
    await createIcon(deps, base);
    const lighter = await setIcons(deps, { library: "lucide", strokeWidth: 1.5, rationale: "Lighter line.", brief: {} });
    expect(lighter.ok && lighter.data["customDropped"]).toBeUndefined();
    expect(lighter.ok && lighter.data["kept"]).toEqual(["receipt-lines"]);
    expect(await fsPromises.readFile(path.join(root, "design/icons/custom/outline/receipt-lines.svg"), "utf-8")).toContain('stroke-width="1.5"');

    // The phosphor fixture's shapes are small, so the receipt is now oversized for the set.
    const phosphor = await setIcons(deps, { library: "phosphor", style: "regular", rationale: "Switched.", brief: {} });
    expect(phosphor.ok).toBe(true);
    if (!phosphor.ok) return;
    expect(phosphor.data["kept"]).toEqual([]);
    const dropped = phosphor.data["customDropped"] as Array<{ name: string; reason: string }>;
    expect(dropped[0]?.name).toBe("receipt-lines");
    expect(dropped[0]?.reason).toContain("custom-icon-optical-size");
    expect(phosphor.summary).toContain("redraw them with icons_create");
  });

  it("returns reference SVGs from search", async () => {
    const out = await searchIcons(deps, { queries: ["house"], includeSvg: true });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const results = out.data["results"] as Record<string, Record<string, Array<{ svg?: string }>>>;
    expect(results["lucide"]?.["house"]?.[0]?.svg).toContain('data-icon="lucide:house"');
  });
});

describe("icon tools with Iconify sets", () => {
  let root: string;
  let cacheDir: string;
  let store: DesignStore;
  let deps: IconToolDeps;
  let world: ReturnType<typeof fakeIconify>;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-iconify-tools-"));
    cacheDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-iconify-cache-"));
    store = new DesignStore(root);
    world = fakeIconify(cacheDir);
    deps = { store, loadSet: fakeLoadIconSet(), libraries: world.libraries, now: () => new Date("2026-11-18T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
    await fsPromises.rm(cacheDir, { recursive: true, force: true });
  });

  const read = (rel: string) => fsPromises.readFile(path.join(root, rel), "utf-8");
  const set = (library: string) => setIcons(deps, { library, rationale: "Compared demo with lucide.", brief: {} });

  it("searches, measures and scores Iconify sets for a query", async () => {
    const out = await listIconLibraries(deps, { strokeWidth: 1.5 }, 7, "icons");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const libs = out.data["libraries"] as Array<{ library: string; style: string; licenseStatus: string; styles: string[] }>;
    expect(libs.map((l) => l.library).sort()).toEqual(["credit", "demo", "gpl"]);
    const demo = libs.find((l) => l.library === "demo");
    expect(demo?.style).toBe("default");
    expect(demo?.styles[0]).toContain("1.5px fixed");
    expect(out.summary).toContain("gpl need the user's license approval");
  });

  it("pins the set, snapshots its styles and adds icons from it", async () => {
    const out = await set("demo");
    expect(out.ok).toBe(true);
    const file = await store.readIcons();
    expect(file).toMatchObject({
      library: "demo",
      origin: "iconify",
      name: "Demo demo",
      licenseStatus: "allowed",
      source: { package: "@iconify-json/demo", version: "1.0.0", integrity: world.packages.get("demo")?.integrity },
      styles: { default: { kind: "stroke", strokeWidth: 1.5, strokeAdjustable: false } },
    });
    expect(await read("design/icons/LICENSE.txt")).toContain("MIT");

    const added = await addIcons(deps, [{ name: "glyph-a" }]);
    expect(added.ok).toBe(true);
    expect(await read("design/icons/default/glyph-a.svg")).toContain('data-icon="demo:glyph-a"');
    // Later calls load the pinned version, never the registry's latest.
    expect(world.latestCalls).toEqual(["demo"]);
  });

  it("writes credits for CC BY sets", async () => {
    expect((await set("credit")).ok).toBe(true);
    expect((await store.readIcons())?.licenseStatus).toBe("attribution");
    expect(JSON.parse(await read("design/icons/credits.json"))).toEqual([expect.objectContaining({ id: "credit", license: "CC-BY-4.0" })]);
  });

  it("asks for approval of other licenses and uses the set once approved", async () => {
    const refused = await set("gpl");
    expect(refused.ok).toBe(false);
    if (refused.ok) return;
    expect(refused.instruction).toContain('gate "icon-license"');
    const request = await store.readIconLicenseRequest();
    expect(request).toMatchObject({ library: "gpl", license: "GPL-3.0", version: "1.0.0" });

    const comments = await store.readComments();
    const review = { id: "r1", gate: "icon-license" as const, status: "submitted" as const, requestedAt: "2026-11-18T00:00:00Z", decision: "approved" as const, subjectHash: iconLicenseHash(request!) };
    await store.writeComments({ ...comments, reviews: [...comments.reviews, review] });

    const approved = await set("gpl");
    expect(approved.ok).toBe(true);
    expect((await store.readIcons())?.licenseStatus).toBe("approved");
    expect(await store.readIconLicenseRequest()).toBeNull();
  });

  it("refuses a set whose license the user declined", async () => {
    await set("gpl");
    const request = await store.readIconLicenseRequest();
    const comments = await store.readComments();
    const review = { id: "r1", gate: "icon-license" as const, status: "submitted" as const, requestedAt: "2026-11-18T00:00:00Z", decision: "changes" as const, subjectHash: iconLicenseHash(request!) };
    await store.writeComments({ ...comments, reviews: [review] });
    const out = await set("gpl");
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toContain("declined");
  });

  it("refuses unknown sets with the way to find one", async () => {
    const out = await set("nope");
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.instruction).toContain('"query"');
  });
});
