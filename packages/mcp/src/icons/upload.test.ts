import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { iconLicenseHash } from "../guardrails-hash.js";
import { DesignStore } from "../storage.js";
import { fakeLoadIconSet } from "./fixtures.js";
import { addIcons, listIconLibraries, setIcons, uploadIcons, type IconToolDeps } from "./tools.js";
import { ingestIconUpload, loadIconUpload, readIconUpload, uploadId } from "./upload.js";
import { readZip, writeZip } from "./zip.js";

const LIMITS = { maxFile: 1024, maxTotal: 4096, maxEntries: 10 };
const MIT = "MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy";
const NAMES = ["home", "search", "bell", "user", "gear", "mail", "trash", "star", "heart", "clock", "plus", "check"];

const outline = (i: number) =>
  `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4 ${4 + (i % 5)}h16v12H4z" stroke="#111111" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const solid = (i: number) => `<svg viewBox="0 0 24 24"><path fill="#111" d="M4 ${4 + (i % 5)}h16v14H4z"/></svg>`;

/** An exported set: outline/ and solid/ folders, a license, and two files that cannot be used. */
function acmeFiles(license: string | null = MIT): Record<string, string> {
  const files: Record<string, string> = {};
  NAMES.forEach((name, i) => {
    files[`acme-icons/svg/outline/${name}.svg`] = outline(i);
    files[`acme-icons/svg/solid/${name}.svg`] = solid(i);
  });
  files["acme-icons/svg/outline/logo.svg"] = '<svg viewBox="0 0 24 24"><path fill="#f00" d="M0 0h4v4z"/><path fill="#00f" d="M4 4h4v4z"/></svg>';
  files["acme-icons/svg/outline/small.svg"] = '<svg viewBox="0 0 20 20"><path stroke="#111" stroke-width="2" d="M2 2h16"/></svg>';
  if (license) files["acme-icons/LICENSE"] = license;
  return files;
}

describe("zip", () => {
  it("reads what it wrote, keeping only wanted files", () => {
    const zip = writeZip({ "a/b.svg": "<svg/>", "a/notes.txt": "x" });
    const files = readZip(zip, (p) => p.endsWith(".svg"), LIMITS);
    expect([...files.keys()]).toEqual(["a/b.svg"]);
    expect(Buffer.from(files.get("a/b.svg") as Uint8Array).toString()).toBe("<svg/>");
  });

  it("refuses unsafe paths, large files and non-zips", () => {
    expect(() => readZip(writeZip({ "../evil.svg": "<svg/>" }), () => true, LIMITS)).toThrow("unsafe path");
    expect(() => readZip(writeZip({ "big.svg": "x".repeat(2000) }), () => true, LIMITS)).toThrow("larger than");
    expect(() => readZip(new Uint8Array([1, 2, 3]), () => true, LIMITS)).toThrow("not a zip");
  });
});

describe("icon uploads", () => {
  let root: string;
  let store: DesignStore;
  let deps: IconToolDeps;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-icon-upload-"));
    store = new DesignStore(root);
    deps = { store, loadSet: fakeLoadIconSet(), now: () => new Date("2026-11-18T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  const read = (rel: string) => fsPromises.readFile(path.join(root, rel), "utf-8");
  async function writeTree(files: Record<string, string>, under = "assets"): Promise<void> {
    for (const [rel, text] of Object.entries(files)) {
      await fsPromises.mkdir(path.dirname(path.join(root, under, rel)), { recursive: true });
      await fsPromises.writeFile(path.join(root, under, rel), text);
    }
  }

  it("makes upload ids", () => {
    expect(uploadId("Acme Icons")).toBe("upload-acme-icons");
    expect(uploadId("upload-acme")).toBe("upload-acme");
    expect(uploadId("!!!")).toBe("upload-icons");
  });

  it("uploads a folder: styles from folders, measured, license read, bad files skipped", async () => {
    await writeTree(acmeFiles());
    const out = await uploadIcons(deps, { path: "assets/acme-icons" });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data).toMatchObject({ library: "upload-acme-icons", grid: 24, icons: 12, added: 24, license: { id: "MIT", status: "allowed" } });
    expect(out.summary).toContain("Skipped 2 files");

    const upload = await readIconUpload(store, "upload-acme-icons");
    expect(upload?.styles.map((s) => [s.id, s.kind])).toEqual([
      ["outline", "stroke"],
      ["solid", "fill"],
    ]);
    expect(upload?.styles[0]).toMatchObject({ strokeWidth: 2, strokeAdjustable: true, corners: "rounded" });
    expect(upload?.skipped.map((s) => s.file).sort()).toEqual(["svg/outline/logo.svg", "svg/outline/small.svg"]);
    expect(await read("design/icons/sources/upload-acme-icons/outline/home.svg")).toContain('stroke="currentColor"');
    expect(await read("design/icons/sources/upload-acme-icons/LICENSE.txt")).toBe(MIT);
  });

  it("is listed, set and used like any library, and outlasts a change of library", async () => {
    await writeTree(acmeFiles());
    await uploadIcons(deps, { path: "assets/acme-icons", name: "Acme" });

    const listed = await listIconLibraries(deps, {});
    expect(listed.ok).toBe(true);
    if (!listed.ok) return;
    expect(listed.data["uploads"]).toEqual([expect.objectContaining({ library: "upload-acme", license: "MIT", icons: 12 })]);
    expect(listed.summary).toContain("The user uploaded 1 set: upload-acme");

    const set = await setIcons(deps, { library: "upload-acme", style: "outline", activeStyle: "solid", strokeWidth: 1.5, rationale: "The user's own set.", brief: {} });
    expect(set.ok).toBe(true);
    expect(await store.readIcons()).toMatchObject({ library: "upload-acme", origin: "upload", name: "Acme", style: "outline", strokeWidth: 1.5, licenseStatus: "allowed" });
    expect(await read("design/icons/LICENSE.txt")).toBe(MIT);

    const added = await addIcons(deps, [{ name: "bell" }, { name: "bell", style: "solid" }]);
    expect(added.ok).toBe(true);
    const bell = await read("design/icons/outline/bell.svg");
    expect(bell).toContain('data-icon="upload-acme:bell"');
    expect(bell).toContain('stroke-width="1.5"');

    expect((await setIcons(deps, { library: "lucide", rationale: "Switched.", brief: {} })).ok).toBe(true);
    expect(await readIconUpload(store, "upload-acme")).not.toBeNull();
  });

  it("asks for approval when no license is found", async () => {
    await writeTree(acmeFiles(null));
    const up = await uploadIcons(deps, { path: "assets/acme-icons" });
    expect(up.ok && up.summary).toContain("License unknown (no license file or SPDX header): icons_set asks the user to approve it.");

    const refused = await setIcons(deps, { library: "upload-acme-icons", rationale: "Own set.", brief: {} });
    expect(refused.ok).toBe(false);
    const request = await store.readIconLicenseRequest();
    expect(request).toMatchObject({ library: "upload-acme-icons", license: "unknown", package: "design/icons/sources/upload-acme-icons", reason: "the set states no license" });

    const comments = await store.readComments();
    const review = { id: "r1", gate: "icon-license" as const, status: "submitted" as const, requestedAt: "2026-11-18T00:00:00Z", decision: "approved" as const, subjectHash: iconLicenseHash(request!) };
    await store.writeComments({ ...comments, reviews: [review] });
    const approved = await setIcons(deps, { library: "upload-acme-icons", rationale: "Own set.", brief: {} });
    expect(approved.ok).toBe(true);
    expect((await store.readIcons())?.licenseStatus).toBe("approved");
  });

  it("takes a dropped zip, adds to it later, and starts over on replace", async () => {
    const zip = writeZip(acmeFiles());
    const first = await ingestIconUpload(store, [{ path: "acme.zip", bytes: zip }], { via: "canvas", name: "Acme" });
    expect(first.upload).toMatchObject({ id: "upload-acme", via: "canvas", license: { id: "MIT" } });
    expect(first.upload.icons).toHaveLength(12);

    const more = await ingestIconUpload(store, [{ path: "outline/rocket.svg", bytes: Buffer.from(outline(3)) }], { via: "canvas", id: "upload-acme" });
    expect(more.upload.icons).toHaveLength(13);
    expect(more.upload.license.id).toBe("MIT");
    expect(more.upload.name).toBe("Acme");

    const replaced = await ingestIconUpload(store, [{ path: "rocket.svg", bytes: Buffer.from(outline(3)) }], { via: "canvas", id: "acme", replace: true });
    expect(replaced.upload.icons.map((i) => i.name)).toEqual(["rocket"]);
    const loaded = await loadIconUpload(store, "upload-acme");
    expect(loaded?.library).toMatchObject({ origin: "upload", grid: 24, source: { package: "design/icons/sources/upload-acme" } });
    expect(loaded?.set.icons[0]?.svg["default"]).toContain("currentColor");
  });

  it("refuses an upload with no usable icon", async () => {
    await expect(
      ingestIconUpload(store, [{ path: "logo.svg", bytes: Buffer.from('<svg viewBox="0 0 24 24"><path fill="#f00" d="M0 0h4v4z"/><path fill="#0f0" d="M4 4h4v4z"/></svg>') }], { via: "tool" })
    ).rejects.toThrow("none of the 1 SVG files");
    const out = await uploadIcons(deps, { path: "missing" });
    expect(out.ok).toBe(false);
  });

  it("names unknown uploads in the refusal", async () => {
    const out = await setIcons(deps, { library: "upload-nope", rationale: "x", brief: {} });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.instruction).toContain("icons_upload");
  });
});
