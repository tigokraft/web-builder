import { describe, expect, it } from "vitest";
import { findLogoRefs, getLogoSource, logoRef, TRADEMARK_NOTE, validateLogos, type LogosFile } from "./logos.js";
import { validateIcons } from "./validate.js";
import type { IconsFile } from "./schema.js";

const LOGOS: LogosFile = {
  version: 1,
  sources: { "simple-icons": { package: "simple-icons", version: "16.38.0", integrity: "sha512-x" } },
  logos: [
    {
      name: "stripe",
      source: "simple-icons",
      title: "Stripe",
      file: "design/logos/simple-icons/stripe.svg",
      width: 24,
      height: 24,
      hex: "635BFF",
      license: "CC0-1.0",
      licenseStatus: "allowed",
      addedAt: "2026-11-18T00:00:00Z",
    },
  ],
  updatedAt: "2026-11-18T00:00:00Z",
};

describe("logos", () => {
  it("knows both pinned sources", () => {
    expect(getLogoSource("Simple-Icons")?.kind).toBe("mono");
    expect(getLogoSource("logos")?.source.package).toBe("@iconify-json/logos");
    expect(getLogoSource("mdi")).toBeUndefined();
  });

  it("reads data-logo from svg and img", () => {
    expect(findLogoRefs('<svg data-logo="simple-icons:stripe"></svg><img src="a.svg" data-logo="logos:github-icon"><svg data-icon="lucide:x"></svg>')).toEqual([
      "simple-icons:stripe",
      "logos:github-icon",
    ]);
    expect(logoRef({ source: "logos", name: "vue" })).toBe("logos:vue");
  });

  it("flags logos that were not added", () => {
    const issues = validateLogos([{ path: "screens.home", html: '<svg data-logo="simple-icons:stripe"></svg><svg data-logo="logos:vue"></svg>' }], LOGOS);
    expect(issues.map((i) => [i.rule, i.message])).toEqual([["logo-unknown", 'Logo "logos:vue" is not in design/logos.json.']]);
    expect(validateLogos([{ path: "x", html: '<svg data-logo="logos:vue"></svg>' }], null)[0]?.rule).toBe("logo-unknown");
  });

  it("asks marketing screens that show logos for a trademark line", () => {
    const logo = '<svg data-logo="simple-icons:stripe"><title>trademark</title></svg>';
    const bare = validateLogos([{ path: "screens.landing", html: `<section>${logo}</section>`, marketing: true }], LOGOS);
    expect(bare.map((i) => i.rule)).toEqual(["logo-trademark"]);
    expect(bare[0]?.fix).toContain(TRADEMARK_NOTE);
    expect(validateLogos([{ path: "screens.landing", html: `${logo}<footer><p>${TRADEMARK_NOTE}</p></footer>`, marketing: true }], LOGOS)).toEqual([]);
    expect(validateLogos([{ path: "screens.app", html: logo }], LOGOS)).toEqual([]);
  });

  it("does not count logos as icons", () => {
    const icons = { version: 1, library: "lucide", style: "outline", strokeWidth: 2, sizes: [24], source: { package: "lucide-static", version: "1" }, license: "ISC", score: 70, verdict: "accept", reasons: [], rationale: "x", icons: [], setAt: "x" } as IconsFile;
    expect(validateIcons([{ path: "x", html: '<svg data-logo="simple-icons:stripe"></svg>' }], icons)).toEqual([]);
  });
});
