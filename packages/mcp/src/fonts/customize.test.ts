import * as fs from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fontkitNs from "fontkit";
import { customizeFamily, FONT_TOOL_VERSIONS, type CustomizeInput } from "./customize.js";
import { inspectFont } from "./inspect.js";
import { familyName, readNames } from "./name-table.js";
import { readSfnt, SFNT_CFF, writeSfnt } from "./sfnt.js";
import { interLicenseText, interSubset } from "./testfont.js";
import { woff2Decode } from "./woff2.js";

const fontkit = ((fontkitNs as unknown as { default?: unknown }).default ?? fontkitNs) as {
  create(buf: Buffer): { glyphForCodePoint(cp: number): { advanceWidth: number } };
};

describe("customizeFamily", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-customize-"));
  });
  afterEach(async () => {
    await fsPromises.rm(dir, { recursive: true, force: true });
  });

  function input(overrides: Partial<CustomizeInput> = {}): CustomizeInput {
    return {
      originalFamily: "Inter",
      rfn: [],
      license: "OFL-1.1",
      licenseText: interLicenseText(),
      licenseFileName: "OFL.txt",
      files: [{ filename: "Inter[opsz,wght].ttf", style: "normal", bytes: interSubset() }],
      newFamily: "Acme Text",
      operations: [
        { op: "spacing", tracking: 20 },
        { op: "subset", subsets: ["latin"] },
        { op: "freeze", features: ["tnum"] },
        { op: "instance", axes: { opsz: 14, wght: { min: 400, max: 700 } } },
      ],
      destDir: path.join(dir, "design", "fonts", "custom", "acme-text"),
      repoDir: "design/fonts/custom/acme-text",
      copyrightHolder: "Acme",
      origin: { kind: "catalog", id: "inter", commit: "abc", files: [{ filename: "Inter[opsz,wght].ttf", url: "https://example.test/Inter.ttf" }] },
      now: new Date("2026-11-02T12:00:00Z"),
      ...overrides,
    };
  }

  it("instances, freezes, subsets, spaces and renames a family", async () => {
    const result = await customizeFamily(input());
    expect(result.files).toEqual([
      { path: "design/fonts/custom/acme-text/acme-text-normal.woff2", style: "normal", weight: "400 700" },
    ]);
    const woff2 = fs.readFileSync(path.join(dir, result.files[0]?.path as string));
    const font = await woff2Decode(woff2);
    const info = inspectFont(readSfnt(font));
    expect(familyName(readNames(readSfnt(font)))).toBe("Acme Text");
    expect(info.axes).toEqual([{ tag: "wght", min: 400, default: 400, max: 700 }]);
    const fk = fontkit.create(font);
    const digitWidths = new Set([..."0123456789"].map((d) => fk.glyphForCodePoint(d.charCodeAt(0)).advanceWidth));
    expect(digitWidths.size).toBe(1);
    expect(info.codepoints.has(0xe9)).toBe(true);
    expect(info.codepoints.has(0x301)).toBe(false);

    const orig = inspectFont(readSfnt(interSubset()));
    const origA = fontkit.create(interSubset()).glyphForCodePoint(0x61).advanceWidth;
    expect(fk.glyphForCodePoint(0x61).advanceWidth).toBe(origA + Math.round((20 * orig.metrics.unitsPerEm) / 1000));

    expect(fs.readFileSync(path.join(dir, result.licenseFile), "utf-8")).toBe(interLicenseText());
    const changes = fs.readFileSync(path.join(dir, result.changesFile), "utf-8");
    expect(changes).toContain("Acme Text is a Modified Version of Inter");
    expect(changes).toContain("1. instance opsz=14, wght=400..700");
    expect(changes).toContain("2. freeze tnum");
    expect(changes).toContain("5. Renamed \"Inter\" to \"Acme Text\"");
    const provenance = JSON.parse(fs.readFileSync(path.join(dir, result.provenanceFile), "utf-8"));
    expect(provenance.operations.map((o: { op: string }) => o.op)).toEqual(["instance", "freeze", "subset", "spacing"]);
    expect(provenance.tools).toEqual(FONT_TOOL_VERSIONS);
    expect(result.reports[0]?.freeze?.remapped).toBeGreaterThanOrEqual(10);
  });

  it("pins wght to a single CSS weight", async () => {
    const result = await customizeFamily(input({ operations: [{ op: "instance", axes: { wght: 600, opsz: 14 } }] }));
    expect(result.files[0]?.weight).toBe("600");
  });

  it("refuses axes the font lacks or values out of range", async () => {
    await expect(customizeFamily(input({ operations: [{ op: "instance", axes: { wdth: 90 } }] }))).rejects.toThrow(/no wdth axis. Axes: opsz 14..32, wght 100..900/);
    await expect(customizeFamily(input({ operations: [{ op: "instance", axes: { wght: 950 } }] }))).rejects.toThrow(/outside the font's range 100..900/);
  });

  it("refuses CFF fonts", async () => {
    const sfnt = readSfnt(interSubset());
    sfnt.flavor = SFNT_CFF;
    await expect(
      customizeFamily(input({ files: [{ filename: "x.otf", style: "normal", bytes: writeSfnt(sfnt) }], operations: [{ op: "freeze", features: ["tnum"] }] }))
    ).rejects.toThrow(/CFF outlines/);
  });

  it("warns about text characters the font lacks", async () => {
    const result = await customizeFamily(input({ operations: [{ op: "subset", text: "abz" }] }));
    expect(result.warnings.join(" ")).toMatch(/no glyph for "z"/);
  });

  it("keeps tool versions in step with package.json", () => {
    const pkg = JSON.parse(fs.readFileSync(new URL("../../package.json", import.meta.url), "utf-8"));
    expect(pkg.dependencies.harfbuzzjs).toBe(FONT_TOOL_VERSIONS.harfbuzzjs);
    expect(pkg.dependencies.wawoff2).toBe(FONT_TOOL_VERSIONS.wawoff2);
  });
});
