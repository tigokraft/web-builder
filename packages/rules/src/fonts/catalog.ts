import { CatalogFileSchema, type CatalogFile, type FontRecord } from "./schema.js";
import rawCatalog from "./catalog.json" with { type: "json" };

let cached: CatalogFile | undefined;

export function getFontCatalog(): CatalogFile {
  cached ??= CatalogFileSchema.parse(rawCatalog);
  return cached;
}

export function findFont(idOrFamily: string): FontRecord | undefined {
  const needle = idOrFamily.trim().toLowerCase();
  return getFontCatalog().families.find(
    (f) => f.id.toLowerCase() === needle || f.family.toLowerCase() === needle,
  );
}
