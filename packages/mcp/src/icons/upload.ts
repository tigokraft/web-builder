import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { IconLibrary, IconStyle, IconUpload } from "@design-agent/rules";
import {
  detectIconLicense,
  ICON_UPLOAD_PREFIX,
  iconLicensePolicy,
  iconNameFromFile,
  IconUploadSchema,
  isLicenseFile,
  measureIconStyle,
  prepareUploadedSvg,
} from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import type { IconRecord, IconSet } from "./adapters.js";
import { DEFAULT_STYLE, filledBesideOutline, groupIconifyNames } from "./iconify.js";
import { readZip } from "./zip.js";

/** One file of an upload, with its path inside the folder or zip. */
export interface IconUploadInput {
  path: string;
  bytes: Uint8Array;
}

export const ICON_UPLOAD_LIMITS = { maxFile: 1024 * 1024, maxTotal: 64 * 1024 * 1024, maxEntries: 20_000 };

/** Folder names that say nothing about style. */
const NOISE_DIRS = new Set(["svg", "svgs", "icons", "icon", "src", "dist", "assets", "optimized", "export", "exports"]);

function wanted(p: string): boolean {
  const parts = p.split("/");
  if (parts.some((s) => s.startsWith(".") || s === "__MACOSX" || s === "node_modules")) return false;
  const file = parts[parts.length - 1] ?? "";
  return /\.svg$/i.test(file) || isLicenseFile(file) || file === "package.json";
}

/** Reads an upload from disk: a folder (recursively), a .zip or one .svg file. */
export async function readIconUploadPath(abs: string): Promise<{ inputs: IconUploadInput[]; label: string }> {
  const stat = await fsPromises.stat(abs).catch(() => null);
  if (!stat) throw new Error(`${abs} does not exist`);
  const label = path.basename(abs).replace(/\.zip$/i, "");
  if (stat.isFile()) {
    const bytes = new Uint8Array(await fsPromises.readFile(abs));
    if (/\.zip$/i.test(abs)) {
      const files = readZip(bytes, wanted, ICON_UPLOAD_LIMITS);
      return { inputs: [...files].map(([p, b]) => ({ path: p, bytes: b })), label };
    }
    if (/\.svg$/i.test(abs)) return { inputs: [{ path: path.basename(abs), bytes }], label: "icons" };
    throw new Error(`${path.basename(abs)} is not a folder, a .zip or an .svg file`);
  }
  if (!stat.isDirectory()) throw new Error(`${abs} is not a folder or a file`);
  const inputs: IconUploadInput[] = [];
  let total = 0;
  async function walk(dir: string, rel: string): Promise<void> {
    for (const entry of await fsPromises.readdir(dir, { withFileTypes: true })) {
      const relPath = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (!entry.name.startsWith(".") && entry.name !== "node_modules" && entry.name !== "__MACOSX") await walk(path.join(dir, entry.name), relPath);
        continue;
      }
      if (!entry.isFile() || !wanted(relPath)) continue;
      if (inputs.length >= ICON_UPLOAD_LIMITS.maxEntries) throw new Error(`the folder holds more than ${ICON_UPLOAD_LIMITS.maxEntries} files`);
      const bytes = new Uint8Array(await fsPromises.readFile(path.join(dir, entry.name)));
      if (bytes.length > ICON_UPLOAD_LIMITS.maxFile) throw new Error(`${relPath} is larger than 1 MB`);
      total += bytes.length;
      if (total > ICON_UPLOAD_LIMITS.maxTotal) throw new Error("the folder holds more than 64 MB of icons");
      inputs.push({ path: relPath, bytes });
    }
  }
  await walk(abs, "");
  return { inputs, label };
}

/** Expands zip files among the inputs (a canvas drop may mix both). */
export function expandZips(inputs: IconUploadInput[]): IconUploadInput[] {
  const out: IconUploadInput[] = [];
  for (const input of inputs) {
    if (!/\.zip$/i.test(input.path)) {
      if (wanted(input.path)) out.push(input);
      continue;
    }
    const prefix = input.path.replace(/\.zip$/i, "");
    for (const [p, bytes] of readZip(input.bytes, wanted, ICON_UPLOAD_LIMITS)) out.push({ path: `${prefix}/${p}`, bytes });
  }
  return out;
}

export function sourcesDir(store: DesignStore): string {
  return path.join(store.designDir, "icons", "sources");
}

function uploadDir(store: DesignStore, id: string): string {
  return path.join(sourcesDir(store), id);
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
}

/** upload-<slug> for a name or id the user gave. */
export function uploadId(text: string): string {
  const s = slug(text.startsWith(ICON_UPLOAD_PREFIX) ? text.slice(ICON_UPLOAD_PREFIX.length) : text) || "icons";
  return `${ICON_UPLOAD_PREFIX}${s}`;
}

/** Drops the folder every file sits in (a zip of a folder), and noise folders below it. */
function stripCommonRoot(paths: string[]): { strip: (p: string) => string; root?: string } {
  let depth = 0;
  let root: string | undefined;
  for (;;) {
    const firsts = new Set(paths.map((p) => {
      const parts = p.split("/");
      return parts.length > depth + 1 ? parts[depth] : "";
    }));
    const first = firsts.size === 1 ? [...firsts][0] : undefined;
    if (!first) break;
    const noise = NOISE_DIRS.has(first.toLowerCase());
    if (depth > 0 && !noise) break;
    if (!noise) root = first;
    depth++;
  }
  return { strip: (p) => p.split("/").slice(depth).join("/"), ...(root ? { root } : {}) };
}

/** Style per file: from folders when the icons sit in more than one, else from name suffixes. */
function assignStyles(svgPaths: string[]): Map<string, { name: string; style: string }> {
  const styleOf = (p: string) =>
    slug(
      p
        .split("/")
        .slice(0, -1)
        .filter((d) => !NOISE_DIRS.has(d.toLowerCase()))
        .join("-")
    );
  const folderStyles = new Set(svgPaths.map(styleOf));
  const out = new Map<string, { name: string; style: string }>();
  if (folderStyles.size > 1) {
    for (const p of svgPaths) out.set(p, { name: iconNameFromFile(p), style: styleOf(p) || DEFAULT_STYLE });
    return out;
  }
  const names = new Map(svgPaths.map((p) => [iconNameFromFile(p), p]));
  for (const [base, styles] of groupIconifyNames([...names.keys()])) {
    for (const [style, name] of Object.entries(styles)) out.set(names.get(name) as string, { name: base, style });
  }
  return out;
}

export async function readIconUpload(store: DesignStore, id: string): Promise<IconUpload | null> {
  try {
    const raw = await fsPromises.readFile(path.join(uploadDir(store, id), "source.json"), "utf-8");
    return IconUploadSchema.parse(JSON.parse(raw));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function listIconUploads(store: DesignStore): Promise<IconUpload[]> {
  const entries = await fsPromises.readdir(sourcesDir(store), { withFileTypes: true }).catch(() => []);
  const out: IconUpload[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const upload = await readIconUpload(store, e.name).catch(() => null);
    if (upload) out.push(upload);
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

export interface IngestIconUploadOptions {
  via: "tool" | "canvas";
  /** Set id or name; defaults to the folder or zip name. */
  id?: string;
  name?: string;
  /** Start over instead of adding to an upload with the same id. */
  replace?: boolean;
  /** Folder or zip name, used when neither id nor name is given. */
  label?: string;
  now?: Date;
}

export interface IngestIconUploadResult {
  upload: IconUpload;
  added: number;
  skipped: IconUpload["skipped"];
}

function measureStyles(byStyle: Map<string, string[]>): IconStyle[] {
  const styles: IconStyle[] = [...byStyle]
    .sort((a, b) => b[1].length - a[1].length || Number(b[0] === DEFAULT_STYLE) - Number(a[0] === DEFAULT_STYLE) || a[0].localeCompare(b[0]))
    .map(([id, list]) => ({ id, count: list.length, ...measureIconStyle(list, id) }));
  const filled = filledBesideOutline(styles.map((s) => s.id));
  for (const s of styles) if (filled.has(s.id) && s.kind === "stroke" && s.cornersEstimated) s.kind = "fill";
  return styles;
}

/**
 * Stores the user's own SVG icons in design/icons/sources/<id>/: each file
 * cleaned to a single-colour icon (prepareUploadedSvg) under <style>/<name>.svg,
 * the license text, and source.json with the measured styles. A second upload
 * with the same id adds and replaces icons unless `replace` is set.
 */
export async function ingestIconUpload(store: DesignStore, inputs: IconUploadInput[], options: IngestIconUploadOptions): Promise<IngestIconUploadResult> {
  const files = expandZips(inputs);
  const { strip, root } = stripCommonRoot(files.map((f) => f.path));
  const text = files.map((f) => ({ path: strip(f.path), text: Buffer.from(f.bytes).toString("utf-8") }));
  const svgs = text.filter((f) => /\.svg$/i.test(f.path));
  if (svgs.length === 0) throw new Error("no .svg files found");

  const id = uploadId(options.id ?? options.name ?? root ?? options.label ?? "icons");
  const existing = options.replace ? null : await readIconUpload(store, id);
  const dir = uploadDir(store, id);

  const skipped: IconUpload["skipped"] = [];
  const assigned = assignStyles(svgs.map((f) => f.path));
  const prepared: Array<{ file: string; name: string; style: string; svg: string; size: number }> = [];
  const seen = new Map<string, string>();
  for (const f of svgs) {
    const at = assigned.get(f.path);
    if (!at || !at.name) {
      skipped.push({ file: f.path, reason: "has no usable name" });
      continue;
    }
    const out = prepareUploadedSvg(f.text);
    if (!out.ok) {
      skipped.push({ file: f.path, reason: out.reason });
      continue;
    }
    const key = `${at.style}/${at.name}`;
    const first = seen.get(key);
    if (first) {
      skipped.push({ file: f.path, reason: `has the same name and style as ${first}` });
      continue;
    }
    seen.set(key, f.path);
    prepared.push({ file: f.path, name: at.name, style: at.style, svg: out.svg, size: out.size });
  }

  const sizes = new Map<number, number>();
  for (const p of prepared) sizes.set(p.size, (sizes.get(p.size) ?? 0) + 1);
  const grid = existing?.grid ?? [...sizes].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - 24) - Math.abs(b[0] - 24))[0]?.[0];
  const accepted = prepared.filter((p) => {
    if (Math.abs(p.size - (grid ?? p.size)) <= 0.01) return true;
    skipped.push({ file: p.file, reason: `is drawn on ${p.size}; the set is drawn on ${grid}. Export it at ${grid}` });
    return false;
  });
  if (accepted.length === 0 || grid === undefined) {
    const reasons = skipped.slice(0, 5).map((s) => `${s.file} ${s.reason}`).join("; ");
    throw new Error(`none of the ${svgs.length} SVG files can be used as interface icons: ${reasons}`);
  }

  const license = detectIconLicense(text);
  const keepOld = license.id === "unknown" && existing && existing.license.id !== "unknown";

  if (options.replace) await fsPromises.rm(dir, { recursive: true, force: true });
  await fsPromises.mkdir(dir, { recursive: true });
  for (const p of accepted) {
    await fsPromises.mkdir(path.join(dir, p.style), { recursive: true });
    await fsPromises.writeFile(path.join(dir, p.style, `${p.name}.svg`), `${p.svg}\n`, "utf-8");
  }
  let licenseFile = existing?.license.file;
  if (!keepOld && license.file) {
    const src = text.find((f) => f.path === license.file);
    if (src) {
      await fsPromises.writeFile(path.join(dir, "LICENSE.txt"), src.text, "utf-8");
      licenseFile = "LICENSE.txt";
    }
  }

  // Merge with what was there, then measure every style from the stored files.
  const icons = new Map<string, Set<string>>();
  for (const icon of existing?.icons ?? []) icons.set(icon.name, new Set(icon.styles));
  for (const p of accepted) icons.set(p.name, (icons.get(p.name) ?? new Set()).add(p.style));
  const byStyle = new Map<string, string[]>();
  for (const [name, styles] of icons) {
    for (const style of styles) {
      const svg = await fsPromises.readFile(path.join(dir, style, `${name}.svg`), "utf-8");
      byStyle.set(style, [...(byStyle.get(style) ?? []), svg]);
    }
  }

  const upload: IconUpload = {
    version: 1,
    id,
    name: options.name?.trim() || existing?.name || (root ?? options.label ?? id.slice(ICON_UPLOAD_PREFIX.length)),
    via: options.via,
    uploadedAt: (options.now ?? new Date()).toISOString(),
    grid,
    license: keepOld && existing
      ? existing.license
      : { id: license.id, evidence: license.evidence, ...(licenseFile && license.file ? { file: licenseFile } : {}) },
    styles: measureStyles(byStyle),
    icons: [...icons]
      .map(([name, styles]) => ({ name, styles: [...styles].sort() }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    skipped,
  };
  await fsPromises.writeFile(path.join(dir, "source.json"), JSON.stringify(IconUploadSchema.parse(upload), null, 2) + "\n", "utf-8");
  return { upload, added: accepted.length, skipped };
}

/** An uploaded set as a library and icon set, the same shape curated and Iconify sets resolve to. */
export async function loadIconUpload(store: DesignStore, id: string): Promise<{ library: IconLibrary; set: IconSet } | null> {
  const upload = await readIconUpload(store, id);
  if (!upload) return null;
  const dir = uploadDir(store, id);
  const rel = path.relative(store.root, dir).split(path.sep).join("/");
  const manifest = await fsPromises.readFile(path.join(dir, "source.json"));
  const integrity = `sha512-${crypto.createHash("sha512").update(manifest).digest("base64")}`;
  const version = crypto.createHash("sha256").update(manifest).digest("hex").slice(0, 12);
  const icons: IconRecord[] = [];
  for (const icon of upload.icons) {
    const rec: IconRecord = { name: icon.name, tags: [], svg: {} };
    for (const style of icon.styles) rec.svg[style] = await fsPromises.readFile(path.join(dir, style, `${icon.name}.svg`), "utf-8");
    icons.push(rec);
  }
  const licenseText = upload.license.file
    ? await fsPromises.readFile(path.join(dir, upload.license.file), "utf-8").catch(() => "")
    : "";
  const policy = iconLicensePolicy(upload.license.id);
  const library: IconLibrary = {
    id: upload.id,
    origin: "upload",
    name: upload.name,
    homepage: `file:${rel}/`,
    license: { id: upload.license.id, commercial: policy.commercial, notes: `${policy.reason}. ${policy.obligations.join(" ")}` },
    source: { package: rel, version, tarball: `file:${rel}/source.json`, integrity },
    grid: Math.max(1, Math.round(upload.grid)),
    styles: upload.styles,
    voice: [],
    packages: { static: rel },
    notes: `Uploaded set (${upload.icons.length} icons); styles measured from the icons.`,
  };
  return {
    library,
    set: {
      library: upload.id,
      version,
      license: licenseText || `${upload.name}: ${upload.license.id} (${upload.license.evidence.join("; ")})\n`,
      icons,
      meta: library,
    },
  };
}
