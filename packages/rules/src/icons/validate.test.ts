import { describe, expect, it } from "vitest";
import type { IconsFile } from "./schema.js";
import { validateIcons } from "./validate.js";

const ICONS: IconsFile = {
  version: 1,
  library: "lucide",
  style: "outline",
  strokeWidth: 2,
  sizes: [16, 20, 24],
  source: { package: "lucide-static", version: "1.67.0" },
  license: "ISC",
  score: 75,
  verdict: "accept",
  reasons: [],
  rationale: "Matches the geometric body face.",
  icons: [{ name: "house", style: "outline", file: "design/icons/outline/house.svg" }],
  setAt: "2026-11-03T00:00:00.000Z",
};

describe("validateIcons", () => {
  it("passes icons that were added", () => {
    expect(validateIcons([{ path: "components.nav", html: '<svg data-icon="lucide:house"></svg>' }], ICONS)).toEqual([]);
  });

  it("flags icons from another library", () => {
    const issues = validateIcons([{ path: "components.nav", html: '<svg data-icon="tabler:home"></svg>' }], ICONS);
    expect(issues.map((i) => i.rule)).toEqual(["icon-mixed-library"]);
  });

  it("passes icons from a listed secondary set that were added", () => {
    const icons: IconsFile = {
      ...ICONS,
      secondary: [{ library: "tabler", style: "outline", strokeWidth: 2, source: { package: "@iconify-json/tabler", version: "1.2.0" }, license: "MIT", match: [] }],
      icons: [...ICONS.icons, { name: "rocket", style: "outline", set: "tabler", file: "design/icons/tabler/outline/rocket.svg" }],
    };
    const html = '<svg data-icon="tabler:rocket"></svg><svg data-icon="tabler:house"></svg><svg data-icon="carbon:rocket"></svg><svg data-icon="lucide:rocket"></svg>';
    const issues = validateIcons([{ path: "screens.home", html }], icons);
    expect(issues.map((i) => [i.rule, i.message])).toEqual([
      ["icon-unknown", 'Icon "tabler:house" is not in design/icons.json.'],
      ["icon-mixed-library", 'Icon "carbon:rocket" is not from the chosen library "lucide" or its secondary sets.'],
      ["icon-unknown", 'Icon "rocket" is not in design/icons.json.'],
    ]);
    expect(issues[1]?.fix).toContain("lucide, tabler");
  });

  it("flags icons not added", () => {
    const issues = validateIcons([{ path: "components.nav", html: '<svg data-icon="lucide:bell"></svg>' }], ICONS);
    expect(issues[0]?.rule).toBe("icon-unknown");
    expect(issues[0]?.fix).toContain("bell");
  });

  it("warns on bare SVGs unless allowed", () => {
    const issues = validateIcons(
      [{ path: "components.button", html: "<svg><circle/></svg><svg data-allow-svg><circle/></svg>" }],
      ICONS
    );
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ rule: "icon-unregistered", severity: "warning" });
  });

  it("requires a visible label next to a custom icon in a control", () => {
    const icons: IconsFile = {
      ...ICONS,
      icons: [...ICONS.icons, { name: "split-bill", style: "outline", file: "f.svg", custom: { description: "Two payers", queries: ["split", "share"], createdAt: "x" } }],
    };
    const bare = validateIcons([{ path: "components.fab", html: '<button aria-label="Split"><svg data-icon="custom:split-bill"></svg></button>' }], icons);
    expect(bare.map((i) => i.rule)).toEqual(["custom-icon-unlabeled"]);
    const labeled = validateIcons([{ path: "components.fab", html: '<button><svg data-icon="custom:split-bill"></svg><span>Split bill</span></button>' }], icons);
    expect(labeled).toEqual([]);
    const library = validateIcons([{ path: "components.nav", html: '<a href="/"><svg data-icon="lucide:house"></svg></a>' }], icons);
    expect(library).toEqual([]);
  });

  it("reports icons used before a library is set once", () => {
    const issues = validateIcons(
      [
        { path: "components.a", html: '<svg data-icon="lucide:house"></svg>' },
        { path: "components.b", html: '<svg data-icon="lucide:bell"></svg>' },
      ],
      null
    );
    expect(issues.map((i) => i.rule)).toEqual(["icons-not-set"]);
  });
});
