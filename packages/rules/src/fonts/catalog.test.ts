import { describe, expect, it } from "vitest";
import rawCatalog from "./catalog.json" with { type: "json" };
import { findFont, getFontCatalog } from "./catalog.js";
import { CatalogFileSchema } from "./schema.js";

describe("font catalog", () => {
  it("parses with CatalogFileSchema", () => {
    expect(CatalogFileSchema.safeParse(rawCatalog).success).toBe(true);
  });

  it("has at least 90 families with unique ids", () => {
    const { families } = getFontCatalog();
    expect(families.length).toBeGreaterThanOrEqual(90);
    expect(new Set(families.map((f) => f.id)).size).toBe(families.length);
  });

  it("has plausible measured metrics and files for every family", () => {
    for (const f of getFontCatalog().families) {
      expect(f.metrics.unitsPerEm, f.id).toBeGreaterThan(0);
      expect(f.metrics.xHeightRatio, f.id).toBeGreaterThanOrEqual(0.3);
      // Anton (0.73) and Bebas Neue (0.70, caps only) are measured outliers.
      expect(f.metrics.xHeightRatio, f.id).toBeLessThanOrEqual(0.75);
      expect(f.files.length, f.id).toBeGreaterThanOrEqual(1);
    }
  });

  it("records Inter axes and features", () => {
    const inter = findFont("inter");
    expect(inter).toBeDefined();
    const tags = inter?.axes.map((a) => a.tag) ?? [];
    expect(tags).toContain("wght");
    expect(tags).toContain("opsz");
    expect(inter?.features).toContain("tnum");
  });

  it("does not mistake the license definition for a reserved font name", () => {
    for (const f of getFontCatalog().families) {
      for (const name of f.license.rfn) expect(name, f.id).not.toMatch(/refers to/i);
    }
  });

  it("finds fonts by id or family, case-insensitive", () => {
    expect(findFont("INTER")?.id).toBe("inter");
    expect(findFont("eb garamond")?.id).toBe("eb-garamond");
    expect(findFont("EB-Garamond")?.family).toBe("EB Garamond");
    expect(findFont("nope")).toBeUndefined();
  });
});
