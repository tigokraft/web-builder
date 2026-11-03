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
