import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { familyName, readNames } from "./name-table.js";
import { readSfnt } from "./sfnt.js";
import { interSubset, interVariant } from "./testfont.js";
import { describeUpload, ingestUpload, readUploads } from "./upload.js";
import { woff2Decode, woff2Encode } from "./woff2.js";

const EULA = "This font is licensed under the Acme End User License Agreement. It may not be modified.";
const EULA_NAMES = { 13: EULA, 14: "https://acme.example/eula" };

describe("font uploads", () => {
  let root: string;
  let store: DesignStore;
  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-upload-"));
    store = new DesignStore(root);
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  it("stores an OFL font with its WOFF2, original and license", async () => {
    const { record, added } = await ingestUpload(
      store,
      [{ name: "Inter[opsz,wght].ttf", bytes: interVariant({ 13: "This Font Software is licensed under the SIL Open Font License, Version 1.1." }) }],
      { via: "tool", now: new Date("2026-11-02T00:00:00Z") }
    );
    expect(record).toMatchObject({
      id: "upload:inter",
      family: "Inter",
      dir: "design/fonts/uploads/inter",
      meta: null,
      via: "tool",
      license: { id: "OFL-1.1", rfn: [], modifiable: true, embeddable: true, file: "design/fonts/uploads/inter/OFL.txt" },
    });
    expect(record.files).toEqual([
      {
        path: "design/fonts/uploads/inter/inter-normal-100-900.woff2",
        original: "design/fonts/uploads/inter/original/Inter[opsz,wght].ttf",
        format: "ttf",
        style: "normal",
        weight: "100 900",
        outlines: "truetype",
      },
    ]);
    expect(added).toEqual([record.files[0]?.path]);
    const woff2 = await fsPromises.readFile(path.join(root, record.files[0]?.path as string));
    expect(familyName(readNames(readSfnt(await woff2Decode(woff2))))).toBe("Inter");
    const license = await fsPromises.readFile(path.join(root, record.license.file), "utf-8");
    expect(license).toMatch(/^Copyright 2016 The Inter Project Authors/);
    expect(license).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(record.measured.axes.map((a) => a.tag)).toEqual(["opsz", "wght"]);
    expect(record.measured.features).toContain("tnum");
    expect((await readUploads(store)).uploads).toHaveLength(1);
  });

  it("flags proprietary and unknown licenses and restricted embedding", async () => {
    const proprietary = await ingestUpload(store, [{ name: "a.ttf", bytes: interVariant({ 1: "Acme Sans", 16: "Acme Sans", ...EULA_NAMES }) }], { via: "tool" });
    expect(proprietary.record.license).toMatchObject({ id: "proprietary", modifiable: false, embeddable: true });
    expect(proprietary.record.license.warnings[0]).toMatch(/cannot be modified/);
    expect(await fsPromises.readFile(path.join(root, proprietary.record.license.file), "utf-8")).toContain(EULA);

    const restricted = await ingestUpload(store, [{ name: "b.ttf", bytes: interVariant({ 1: "Bolt Sans", 16: "Bolt Sans", ...EULA_NAMES }, 0x0002) }], { via: "canvas" });
    expect(restricted.record.license.embeddable).toBe(false);

    const unknown = await ingestUpload(store, [{ name: "c.ttf", bytes: interVariant({ 1: "Cove Sans", 16: "Cove Sans", 0: "Copyright 2020 Cove", 13: null, 14: null }) }], { via: "tool" });
    expect(unknown.record.license.id).toBe("unknown");
  });

  it("adds faces to an existing upload and keeps WOFF2 files as they are", async () => {
    await ingestUpload(store, [{ name: "Inter.ttf", bytes: interSubset() }], { via: "tool" });
    const italic = interVariant({ 2: "Italic", 17: "Italic" });
    const woff2 = await woff2Encode(italic);
    const { record } = await ingestUpload(store, [{ name: "Inter-Italic.woff2", bytes: woff2 }], { via: "canvas" });
    expect(record.files.map((f) => [f.style, f.format])).toEqual([
      ["normal", "ttf"],
      ["italic", "woff2"],
    ]);
    expect(record.measured.hasItalic).toBe(true);
    expect((await fsPromises.readFile(path.join(root, record.files[1]?.path as string))).equals(woff2)).toBe(true);
  });

  it("refuses mixed families, mixed licenses and non-fonts", async () => {
    await expect(
      ingestUpload(store, [
        { name: "a.ttf", bytes: interSubset() },
        { name: "b.ttf", bytes: interVariant({ 1: "Other", 16: "Other" }) },
      ], { via: "tool" })
    ).rejects.toThrow(/one family/);
    await ingestUpload(store, [{ name: "a.ttf", bytes: interSubset() }], { via: "tool" });
    await expect(
      ingestUpload(store, [{ name: "b.ttf", bytes: interVariant(EULA_NAMES) }], { via: "tool" })
    ).rejects.toThrow(/uploaded before with license OFL-1.1; these files say proprietary/);
    await expect(ingestUpload(store, [{ name: "x.woff", bytes: Buffer.from("wOFF0000") }], { via: "tool" })).rejects.toThrow(/WOFF 1/);
    await expect(ingestUpload(store, [{ name: "x.txt", bytes: Buffer.from("hello world") }], { via: "tool" })).rejects.toThrow(/not a TTF/);
  });

  it("describes an upload by id or family", async () => {
    await ingestUpload(store, [{ name: "a.ttf", bytes: interSubset() }], { via: "canvas" });
    const meta = { class: "neo-grotesque" as const, roles: ["text" as const], voice: ["neutral" as const], notes: "" };
    expect((await describeUpload(store, "Inter", meta)).meta).toEqual(meta);
    await expect(describeUpload(store, "upload:nope", meta)).rejects.toThrow(/no upload "upload:nope". Uploads: upload:inter/);
  });
});
