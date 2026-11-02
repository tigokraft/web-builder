import type {
  CatalogFile,
  FontPick,
  FontRecord,
} from "@design-agent/rules";
import type { DownloadFonts } from "./download.js";

export function makeFont(
  id: string,
  family: string,
  overrides: Partial<FontRecord> = {}
): FontRecord {
  return {
    id,
    family,
    dir: `ofl/${id}`,
    class: "neo-grotesque",
    roles: ["text", "ui"],
    voice: ["neutral"],
    notes: `${family} test font`,
    license: { id: "OFL-1.1", rfn: [] },
    designer: "Test Designer",
    category: "SANS_SERIF",
    axes: [{ tag: "wght", min: 100, default: 400, max: 900 }],
    styles: [
      { weight: 400, italic: false },
      { weight: 400, italic: true },
    ],
    weightRange: [100, 900],
    hasItalic: true,
    metrics: {
      unitsPerEm: 1000,
      xHeightRatio: 0.5,
      capHeightRatio: 0.7,
      avgCharWidthRatio: 0.5,
      widthClass: 5,
    },
    features: [],
    subsets: ["latin", "latin-ext"],
    files: [
      { filename: `${family}.ttf`, style: "normal", weight: 400, italic: false },
    ],
    provenance: { commit: "test", fetchedAt: "2026-11-02T00:00:00.000Z" },
    ...overrides,
  };
}

export const fixtureCatalog: CatalogFile = {
  version: 1,
  generatedAt: "2026-11-02T00:00:00.000Z",
  families: [
    makeFont("inter", "Inter", {
      voice: ["neutral", "technical"],
      features: ["tnum"],
    }),
    makeFont("lora", "Lora", {
      class: "transitional-serif",
      category: "SERIF",
      voice: ["editorial", "literary"],
      roles: ["text", "display"],
    }),
    makeFont("fraunces", "Fraunces", {
      class: "old-style-serif",
      category: "SERIF",
      voice: ["warm", "editorial"],
      roles: ["display", "text"],
      designer: "Other Designer",
    }),
    makeFont("jetbrains-mono", "JetBrains Mono", {
      class: "mono",
      category: "MONOSPACE",
      roles: ["mono"],
      voice: ["technical"],
    }),
    makeFont("anton", "Anton", {
      class: "display",
      roles: ["display"],
      voice: ["bold"],
      weightRange: [400, 400],
      axes: [],
      hasItalic: false,
      styles: [{ weight: 400, italic: false }],
    }),
  ],
};

export const fakeDownloadFonts: DownloadFonts = async (record, destDir) => {
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  await mkdir(destDir, { recursive: true });
  await writeFile(path.join(destDir, `${record.id}.woff2`), "font");
  await writeFile(path.join(destDir, "OFL.txt"), "license");
  const files: FontPick["files"] = [
    {
      path: `design/fonts/${record.id}/${record.id}.woff2`,
      style: "normal",
      weight: "100 900",
    },
  ];
  return { files, licenseFile: `design/fonts/${record.id}/OFL.txt` };
};
