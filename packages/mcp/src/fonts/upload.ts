import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { UploadFile, UploadMeta, UploadRecord, UploadsFile } from "@design-agent/rules";
import { detectFontLicense, familySlug, UPLOAD_ID_PREFIX, UploadsFileSchema } from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import { cssWeight, fontSubsets, inspectFont, type FontInfo } from "./inspect.js";
import { oflLicenseText } from "./ofl-text.js";
import { detectFontFormat, readSfnt } from "./sfnt.js";
import { toSfntBytes, woff2Encode } from "./woff2.js";

export function uploadsPath(store: DesignStore): string {
  return path.join(store.designDir, "fonts", "uploads.json");
}

export async function readUploads(store: DesignStore): Promise<UploadsFile> {
  try {
    const raw = await fsPromises.readFile(uploadsPath(store), "utf-8");
    return UploadsFileSchema.parse(JSON.parse(raw));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, uploads: [] };
    throw err;
  }
}

export async function writeUploads(store: DesignStore, file: UploadsFile): Promise<void> {
  const validated = UploadsFileSchema.parse(file);
  validated.uploads.sort((a, b) => a.id.localeCompare(b.id));
  await fsPromises.mkdir(path.dirname(uploadsPath(store)), { recursive: true });
  await fsPromises.writeFile(uploadsPath(store), JSON.stringify(validated, null, 2) + "\n", "utf-8");
}

export interface UploadInputFile {
  name: string;
  bytes: Buffer;
}

export interface IngestResult {
  record: UploadRecord;
  /** Files added or replaced by this call. */
  added: string[];
}

/** Largest accepted font file. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function safeName(name: string): string {
  const base = path.basename(name.replace(/\\/g, "/"));
  return base.replace(/[^A-Za-z0-9._\-[\],]+/g, "-") || "font";
}

interface Parsed {
  input: UploadInputFile;
  format: "ttf" | "otf" | "woff2";
  sfnt: Buffer;
  info: FontInfo;
}

async function parseUpload(file: UploadInputFile): Promise<Parsed> {
  if (file.bytes.length > MAX_UPLOAD_BYTES) throw new Error(`${file.name} is larger than 20 MB`);
  const format = detectFontFormat(file.bytes);
  if (format !== "ttf" && format !== "otf" && format !== "woff2") {
    await toSfntBytes(file.bytes); // throws the specific reason
    throw new Error(`${file.name} is not a TTF, OTF or WOFF2 font`);
  }
  const sfnt = await toSfntBytes(file.bytes);
  const info = inspectFont(readSfnt(sfnt));
  if (!info.family) throw new Error(`${file.name} has no family name`);
  return { input: file, format, sfnt, info };
}

function licenseText(id: string, info: FontInfo): string {
  if (id === "OFL-1.1") return oflLicenseText(info.copyright || `Copyright the ${info.family} authors`);
  return [
    `License strings from the font "${info.family}" (name table):`,
    "",
    `Copyright (name ID 0): ${info.copyright || "(none)"}`,
    `License (name ID 13): ${info.licenseDescription || "(none)"}`,
    `License URL (name ID 14): ${info.licenseUrl || "(none)"}`,
    "",
  ].join("\n");
}

/**
 * Stores uploaded font files of one family in design/fonts/uploads/<slug>/:
 * the original files, a WOFF2 per face, and the license strings from the name
 * table. A second upload of the same family adds or replaces faces.
 */
export async function ingestUpload(
  store: DesignStore,
  files: UploadInputFile[],
  options: { via: "tool" | "canvas"; meta?: UploadMeta; now?: Date }
): Promise<IngestResult> {
  if (files.length === 0) throw new Error("no font files given");
  const parsed: Parsed[] = [];
  for (const f of files) parsed.push(await parseUpload(f));
  const family = (parsed[0] as Parsed).info.family;
  const strangers = parsed.filter((p) => p.info.family.toLowerCase() !== family.toLowerCase());
  if (strangers.length > 0) {
    throw new Error(
      `all files must be one family; got "${family}" and ${strangers.map((p) => `"${p.info.family}" (${p.input.name})`).join(", ")}`
    );
  }
  const licenses = parsed.map((p) =>
    detectFontLicense({
      copyright: p.info.copyright,
      licenseDescription: p.info.licenseDescription,
      licenseUrl: p.info.licenseUrl,
      fsType: p.info.fsType,
    })
  );
  const ids = new Set(licenses.map((l) => l.id));
  if (ids.size > 1) throw new Error(`the files declare different licenses (${[...ids].join(", ")}); upload them separately`);

  const slug = familySlug(family) || "font";
  const id = `${UPLOAD_ID_PREFIX}${slug}`;
  const repoDir = path.posix.join("design", "fonts", "uploads", slug);
  const absDir = path.join(store.root, repoDir);
  const uploads = await readUploads(store);
  const existing = uploads.uploads.find((u) => u.id === id);
  const first = licenses[0] as (typeof licenses)[number];
  if (existing && existing.license.id !== first.id) {
    throw new Error(`${family} was uploaded before with license ${existing.license.id}; these files say ${first.id}`);
  }

  await fsPromises.mkdir(path.join(absDir, "original"), { recursive: true });
  const faces: UploadFile[] = existing ? [...existing.files] : [];
  const added: string[] = [];
  for (const p of parsed) {
    const style = p.info.italic ? "italic" : "normal";
    const weight = cssWeight(p.info);
    const originalName = safeName(p.input.name);
    const woff2Name = `${slug}-${style}-${weight.replace(/\s+/g, "-")}.woff2`;
    await fsPromises.writeFile(path.join(absDir, "original", originalName), p.input.bytes);
    await fsPromises.writeFile(
      path.join(absDir, woff2Name),
      p.format === "woff2" ? p.input.bytes : await woff2Encode(p.sfnt)
    );
    const face: UploadFile = {
      path: path.posix.join(repoDir, woff2Name),
      original: path.posix.join(repoDir, "original", originalName),
      format: p.format,
      style,
      weight,
      outlines: p.info.outlines,
    };
    const at = faces.findIndex((f) => f.style === face.style && f.weight === face.weight);
    if (at >= 0) faces[at] = face;
    else faces.push(face);
    added.push(face.path);
  }

  const licenseName = first.id === "OFL-1.1" ? "OFL.txt" : "LICENSE.txt";
  await fsPromises.writeFile(path.join(absDir, licenseName), licenseText(first.id, (parsed[0] as Parsed).info), "utf-8");

  const infos = parsed.map((p) => p.info);
  const upright = infos.filter((i) => !i.italic);
  const measureFrom = [...(upright.length > 0 ? upright : infos)].sort(
    (a, b) => Math.abs(a.weightClass - 400) - Math.abs(b.weightClass - 400)
  )[0] as FontInfo;
  const styles = new Map<string, { weight: number; italic: boolean }>();
  let lo = Infinity;
  let hi = -Infinity;
  for (const i of infos) {
    const wght = i.axes.find((a) => a.tag === "wght");
    const weight = wght ? wght.default : i.weightClass;
    styles.set(`${weight}-${i.italic}`, { weight, italic: i.italic });
    lo = Math.min(lo, wght ? wght.min : i.weightClass);
    hi = Math.max(hi, wght ? wght.max : i.weightClass);
  }
  const prev = existing?.measured;
  if (prev) {
    for (const s of prev.styles) styles.set(`${s.weight}-${s.italic}`, s);
    lo = Math.min(lo, prev.weightRange[0]);
    hi = Math.max(hi, prev.weightRange[1]);
  }
  const subsetSets = infos.map((i) => new Set(fontSubsets(i)));
  const subsets = [...(subsetSets[0] ?? new Set<string>())].filter((s) => subsetSets.every((set) => set.has(s)));

  const record: UploadRecord = {
    id,
    family,
    dir: repoDir,
    files: faces,
    license: {
      id: first.id,
      rfn: [...new Set([...(existing?.license.rfn ?? []), ...licenses.flatMap((l) => l.rfn)])],
      evidence: [...new Set(licenses.flatMap((l) => l.evidence))],
      modifiable: licenses.every((l) => l.modifiable) && (existing?.license.modifiable ?? true),
      embeddable: licenses.every((l) => l.embeddable) && (existing?.license.embeddable ?? true),
      fsType: Math.max(existing?.license.fsType ?? 0, ...parsed.map((p) => p.info.fsType)),
      warnings: [...new Set([...(existing?.license.warnings ?? []), ...licenses.flatMap((l) => l.warnings)])],
      file: path.posix.join(repoDir, licenseName),
    },
    meta: options.meta ?? existing?.meta ?? null,
    measured: {
      designer: measureFrom.designer || prev?.designer || "",
      version: measureFrom.version,
      axes: measureFrom.axes.length > 0 ? measureFrom.axes : (prev?.axes ?? []),
      styles: [...styles.values()].sort((a, b) => Number(a.italic) - Number(b.italic) || a.weight - b.weight),
      weightRange: [lo, hi],
      hasItalic: faces.some((f) => f.style === "italic") || infos.some((i) => i.axes.some((a) => a.tag === "ital" || a.tag === "slnt")),
      metrics: prev && upright.length === 0 ? prev.metrics : measureFrom.metrics,
      features: [...new Set([...(prev?.features ?? []), ...infos.flatMap((i) => i.features)])].sort(),
      subsets: prev ? subsets.filter((s) => prev.subsets.includes(s)) : subsets,
    },
    via: options.via,
    uploadedAt: (options.now ?? new Date()).toISOString(),
  };
  const next: UploadsFile = {
    version: 1,
    uploads: [...uploads.uploads.filter((u) => u.id !== id), record],
  };
  await writeUploads(store, next);
  return { record, added };
}

/** Sets class, roles and voice of an upload so it can be paired and chosen. */
export async function describeUpload(store: DesignStore, id: string, meta: UploadMeta): Promise<UploadRecord> {
  const uploads = await readUploads(store);
  const record = uploads.uploads.find((u) => u.id === id || u.family.toLowerCase() === id.trim().toLowerCase());
  if (!record) {
    const known = uploads.uploads.map((u) => u.id).join(", ") || "none";
    throw new Error(`no upload "${id}". Uploads: ${known}`);
  }
  record.meta = meta;
  await writeUploads(store, uploads);
  return record;
}
