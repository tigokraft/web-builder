import { describe, expect, it } from "vitest";
import { ICON_ADAPTERS, kebab, neatSvg, parseNodeArray } from "./adapters.js";

function files(entries: Record<string, string>): Map<string, Uint8Array> {
  return new Map(Object.entries(entries).map(([k, v]) => [k, new Uint8Array(Buffer.from(v))]));
}

function build(id: keyof typeof ICON_ADAPTERS, entries: Record<string, string>) {
  const adapter = ICON_ADAPTERS[id];
  const kept = new Map([...files(entries)].filter(([p]) => adapter.keep(p)));
  return adapter.build(kept);
}

const SVG = '<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>';

describe("kebab", () => {
  it("splits PascalCase names the way the packages do", () => {
    expect(kebab("Home01")).toBe("home-01");
    expect(kebab("AArrowDown")).toBe("a-arrow-down");
    expect(kebab("ArrowDownAZ")).toBe("arrow-down-a-z");
    expect(kebab("Home2")).toBe("home-2");
  });
});

describe("parseNodeArray", () => {
  it("reads node arrays without running the module", () => {
    const src = `const Home01Icon = [\n  ["path", { d: "M3 12Z", stroke: "currentColor", strokeWidth: "1.5", key: "0" }],\n  ["circle", { cx: 12, cy: 12, r: 2, key: "1" }]\n];\nexport { Home01Icon as default };`;
    expect(parseNodeArray(src)).toEqual([
      ["path", { d: "M3 12Z", stroke: "currentColor", strokeWidth: "1.5", key: "0" }],
      ["circle", { cx: "12", cy: "12", r: "2", key: "1" }],
    ]);
  });
});

describe("adapters", () => {
  it("lucide reads icons and tags", () => {
    const out = build("lucide", {
      "icons/house.svg": SVG,
      "icons/nested/skip.svg": SVG,
      "tags.json": JSON.stringify({ house: ["home"] }),
      LICENSE: "ISC",
      "dist/esm/icons/house.js": "",
    });
    expect(out.license).toBe("ISC");
    expect(out.icons).toEqual([{ name: "house", tags: ["home"], svg: { outline: SVG } }]);
  });

  it("phosphor maps weights and reads tags from the catalog module", () => {
    const index = `const n = [\n  {\n    name: "house",\n    pascal_name: "House",\n    categories: [e.MAP, e.OBJECTS],\n    figma_category: a.MAP,\n    tags: ["*updated*", "home", "building"],\n    codepoint: 1\n  }\n];`;
    const out = build("phosphor", {
      "assets/regular/house.svg": SVG,
      "assets/fill/house-fill.svg": SVG,
      "assets/duotone/house-duotone.svg": SVG,
      "dist/index.mjs": index,
      LICENSE: "MIT",
    });
    expect(out.icons[0]).toMatchObject({ name: "house", tags: ["home", "building"], category: "map" });
    expect(Object.keys(out.icons[0]?.svg ?? {}).sort()).toEqual(["duotone", "fill", "regular"]);
  });

  it("hugeicons builds SVG from node data and uses aliases as tags", () => {
    const out = build("hugeicons", {
      "dist/esm/Home01Icon.js": `const Home01Icon = [["path", { d: "M3 12Z", stroke: "currentColor", strokeWidth: "1.5", key: "0" }]];`,
      "dist/esm/Home01Icon.js.map": "{}",
      "dist/esm/index.js": `export { default as Home01FreeIcons, default as Home01Icon, default as House } from './Home01Icon.js';`,
      "LICENSE.md": "MIT",
    });
    expect(out.icons).toHaveLength(1);
    expect(out.icons[0]?.name).toBe("home-01");
    expect(out.icons[0]?.tags).toEqual(["house"]);
    expect(out.icons[0]?.svg["stroke-rounded"]).toContain('<path d="M3 12Z" stroke="currentColor" stroke-width="1.5"/>');
  });

  it("iconoir and tabler read style folders", () => {
    expect(build("iconoir", { "icons/regular/home.svg": SVG, "icons/solid/home.svg": SVG, LICENSE: "MIT" }).icons[0]?.svg).toEqual({
      regular: SVG,
      solid: SVG,
    });
    const tabler = build("tabler", {
      "icons/outline/home.svg": SVG,
      "icons.json": JSON.stringify({ home: { tags: ["house"], category: "Buildings" } }),
      LICENSE: "MIT",
    });
    expect(tabler.icons[0]).toMatchObject({ name: "home", tags: ["house"], category: "Buildings" });
  });

  it("lineicons parses the bundled registry and strips style suffixes", () => {
    const src = `const a={name:"Home2Stroke",svg:'<path d="M4 10" stroke="{color}" stroke-width="{strokeWidth}"//>',viewBox:"0 0 24 25",hasFill:!1,hasStroke:!0,hasStrokeWidth:!0,defaultFill:"none",category:"buildings",variant:"free",style:"stroke"},b={name:"Home2Solid",svg:'<path d="M4 10" fill="{color}"//>',viewBox:"0 0 24 24",hasFill:!0,hasStroke:!1,hasStrokeWidth:!1,defaultFill:"none",category:"buildings",variant:"free",style:"solid"};`;
    const out = build("lineicons", { "dist/index.esm.js": src, "package.json": JSON.stringify({ version: "1.0.7", license: "MIT" }) });
    expect(out.icons).toHaveLength(1);
    expect(out.icons[0]).toMatchObject({ name: "home-2", category: "buildings" });
    expect(out.icons[0]?.svg["stroke"]).toContain('viewBox="0 0 24 25"');
    expect(out.license).toContain("MIT");
  });

  it("neat renders layers and masks from createIcon data", () => {
    const spec = {
      l: [[[["circle", { cx: 12, cy: 13, r: 7, fill: "currentColor" }]], 0]],
      m: [[["path", { d: "M12 9v4", stroke: "#000", strokeWidth: 1.5 }]]],
    };
    const js = `import { createIcon } from "../../create.js"\nconst Alarm = /*#__PURE__*/ createIcon("Alarm", ${JSON.stringify(spec)})\nexport default Alarm\n`;
    const out = build("neat", {
      "dist/sharp-solid/icons/alarm.js": js,
      "meta.json": JSON.stringify({ icons: [{ name: "alarm", category: "Core" }] }),
      "LICENSE.txt": "Neat Icons Free",
    });
    const svg = out.icons[0]?.svg["sharp-solid"] ?? "";
    expect(out.icons[0]?.category).toBe("core");
    expect(svg).toContain('<mask id="ni-alarm-m0"');
    expect(svg).toContain('<g mask="url(#ni-alarm-m0)"><circle');
    expect(svg).toContain('stroke-width="1.5"');
  });

  it("neatSvg leaves unmasked layers plain", () => {
    expect(neatSvg("x", { l: [[[["path", { d: "M1 1" }]], -1]], m: [] })).toContain('<g><path d="M1 1"/></g>');
  });
});
