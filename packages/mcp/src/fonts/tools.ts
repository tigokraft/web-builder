import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type {
  CustomizeOperation,
  FontPick,
  FontRecord,
  FontsFile,
  OpenFontLicense,
  UploadMeta,
  UploadRecord,
} from "@design-agent/rules";
import {
  checkCustomFamilyName,
  describeOperation,
  familySlug,
  isOpenLicense,
  orderOperations,
} from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import { buildFontFaceCss, relativeFontUrl } from "./css.js";
import { customizeFamily, type CustomizeOrigin, type CustomizeSourceFile } from "./customize.js";
import type { FetchFontSources } from "./source.js";
import { describeUpload, ingestUpload, readUploads, type UploadInputFile } from "./upload.js";

export type FontRole = "heading" | "body" | "mono";

export type ToolOutcome =
  | { ok: true; summary: string; data: Record<string, unknown> }
  | { ok: false; error: string; instruction: string; issues?: unknown[] };

export interface FontToolDeps {
  store: DesignStore;
  catalog: () => FontRecord[];
  fetchSources: FetchFontSources;
  now?: () => Date;
}

const LICENSE_FILE_NAMES = ["OFL.txt", "LICENSE.txt", "UFL.txt", "LICENCE.txt"];

function fail(error: string, instruction: string): ToolOutcome {
  return { ok: false, error, instruction };
}

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/** Rewrites fonts.css next to fonts.json. */
export async function writeFontsCss(store: DesignStore, fonts: FontsFile): Promise<void> {
  const dir = path.join(store.designDir, "fonts");
  await fsPromises.mkdir(dir, { recursive: true });
  await fsPromises.writeFile(path.join(dir, "fonts.css"), buildFontFaceCss(fonts, relativeFontUrl) + "\n", "utf-8");
}

function rolesOf(fonts: FontsFile, id: string): FontRole[] {
  const { heading, body, mono } = fonts.selection;
  return ([
    ["heading", heading],
    ["body", body],
    ["mono", mono],
  ] as Array<[FontRole, FontPick | undefined]>)
    .filter(([, p]) => p?.id === id)
    .map(([r]) => r);
}

async function readCatalogLicense(store: DesignStore, record: FontRecord): Promise<{ text: string; name: string } | null> {
  for (const name of LICENSE_FILE_NAMES) {
    try {
      const text = await fsPromises.readFile(path.join(store.designDir, "fonts", record.id, name), "utf-8");
      return { text, name };
    } catch {
      // try the next name
    }
  }
  return null;
}

interface ResolvedSource {
  rfn: string[];
  license: OpenFontLicense;
  licenseText: string;
  licenseFileName: string;
  files: CustomizeSourceFile[];
  origin: CustomizeOrigin;
}

async function resolveSource(
  deps: FontToolDeps,
  from: NonNullable<FontPick["customized"]>["from"]
): Promise<ResolvedSource | { error: string; instruction: string }> {
  const { store } = deps;
  if (from.source === "catalog") {
    const record = deps.catalog().find((f) => f.id === from.id);
    if (!record) return { error: `"${from.id}" is not in the catalog.`, instruction: "Call fonts_set again with a catalog font." };
    const license = await readCatalogLicense(store, record);
    if (!license) {
      return {
        error: `the license file of "${record.id}" is missing from design/fonts/${record.id}.`,
        instruction: "Call fonts_set again to download the font and its license, then retry fonts_customize.",
      };
    }
    const sources = await deps.fetchSources(record, path.join(store.designDir, "fonts", record.id, "source"));
    return {
      rfn: record.license.rfn,
      license: record.license.id,
      licenseText: license.text,
      licenseFileName: license.name,
      files: sources.map((s) => ({ filename: s.filename, style: s.style, bytes: s.bytes })),
      origin: {
        kind: "catalog",
        id: record.id,
        commit: record.provenance.commit,
        files: sources.map((s) => ({ filename: s.filename, url: s.url })),
      },
    };
  }
  const upload = (await readUploads(store)).uploads.find((u) => u.id === from.id);
  if (!upload) return { error: `upload "${from.id}" no longer exists.`, instruction: "Call fonts_upload again." };
  if (!upload.license.modifiable || !isOpenLicense(upload.license.id)) {
    return {
      error: `${upload.family} is licensed ${upload.license.id}; only OFL, Apache and UFL fonts may be modified.`,
      instruction: "Use the font as-is, or customize an open-licensed font instead.",
    };
  }
  const root = store.root;
  const files: CustomizeSourceFile[] = [];
  for (const f of upload.files) {
    files.push({ filename: path.posix.basename(f.original), style: f.style, bytes: await fsPromises.readFile(path.join(root, f.original)) });
  }
  return {
    rfn: upload.license.rfn,
    license: upload.license.id,
    licenseText: await fsPromises.readFile(path.join(root, upload.license.file), "utf-8"),
    licenseFileName: path.posix.basename(upload.license.file),
    files,
    origin: { kind: "upload", id: upload.id, files: upload.files.map((f) => ({ filename: path.posix.basename(f.original), path: f.original })) },
  };
}

export interface CustomizeArgs {
  role: FontRole;
  family: string;
  operations: CustomizeOperation[];
  copyrightHolder?: string;
}

/**
 * fonts_customize: builds a renamed, modified copy of the role's font into
 * design/fonts/custom/<slug>/ and points every role that used the same font
 * at it. Re-customizing starts again from the original font.
 */
export async function customizeFonts(deps: FontToolDeps, args: CustomizeArgs): Promise<ToolOutcome> {
  const { store } = deps;
  const fonts = await store.readFonts();
  if (!fonts) return fail("Cannot customize fonts: no fonts file exists.", "Call fonts_set first.");
  const pick = fonts.selection[args.role];
  if (!pick) return fail(`Cannot customize fonts: no ${args.role} font is set.`, "Call fonts_set with a mono font first.");

  const from = pick.customized?.from ?? {
    id: pick.id,
    family: pick.family,
    source: pick.source === "upload" ? ("upload" as const) : ("catalog" as const),
    files: pick.files,
  };

  const guardrails = await store.readGuardrails();
  const allowed = guardrails?.fonts?.allowedFamilies;
  if (allowed !== undefined && !allowed.some((f) => normalize(f) === normalize(args.family))) {
    return fail(
      `Cannot customize fonts: "${args.family}" is not in guardrails fonts.allowedFamilies (${allowed.join(", ")}).`,
      `Add "${args.family}" to fonts.allowedFamilies with guardrails_set and get the guardrails re-approved, then retry.`
    );
  }

  const source = await resolveSource(deps, from).catch((err: unknown) => ({
    error: `could not read the original font files: ${err instanceof Error ? err.message : String(err)}`,
    instruction: "Retry fonts_customize; the original files are fetched from the official google/fonts repository.",
  }));
  if ("error" in source) return fail(`Cannot customize ${from.family}: ${source.error}`, source.instruction);

  const problems = checkCustomFamilyName(args.family, { originalFamily: from.family, rfn: source.rfn });
  if (problems.length > 0) {
    return fail(
      `Cannot customize ${from.family}: ${problems.join(" ")}`,
      `Choose a new family name with no word from "${from.family}"${source.rfn.length > 0 ? ` or its Reserved Font Names (${source.rfn.join(", ")})` : ""}.`
    );
  }
  const slug = familySlug(args.family);
  const newId = `custom:${slug}`;
  const others = (Object.values(fonts.selection) as Array<FontPick | undefined>).filter(
    (p): p is FontPick => p !== undefined && p.id !== pick.id
  );
  if (others.some((p) => p.id === newId || normalize(p.family) === normalize(args.family))) {
    return fail(`Cannot customize ${from.family}: another role already uses "${args.family}".`, "Choose a different family name.");
  }

  const project = await store.readProject();
  const now = (deps.now ?? (() => new Date()))();
  const ops = orderOperations(args.operations);
  let result;
  try {
    result = await customizeFamily({
      originalFamily: from.family,
      rfn: source.rfn,
      license: source.license,
      licenseText: source.licenseText,
      licenseFileName: source.licenseFileName,
      files: source.files,
      newFamily: args.family,
      operations: ops,
      destDir: path.join(store.designDir, "fonts", "custom", slug),
      repoDir: path.posix.join("design", "fonts", "custom", slug),
      copyrightHolder: args.copyrightHolder?.trim() || (project?.name ? `the ${project.name} authors` : "the project authors"),
      origin: source.origin,
      now,
    });
  } catch (err: unknown) {
    return fail(
      `Cannot customize ${from.family}: ${err instanceof Error ? err.message : String(err)}`,
      "Fix the operations and call fonts_customize again; fonts.json was not changed."
    );
  }

  const customized: FontPick = {
    id: newId,
    family: args.family,
    fallback: pick.fallback,
    files: result.files,
    license: { id: source.license, file: result.licenseFile },
    source: "custom",
    customized: {
      from,
      operations: ops,
      changesFile: result.changesFile,
      provenanceFile: result.provenanceFile,
      customizedAt: now.toISOString(),
    },
  };
  const roles = rolesOf(fonts, pick.id);
  const selection = { ...fonts.selection };
  for (const role of roles) selection[role] = customized;
  const next: FontsFile = { ...fonts, selection };
  await store.writeFonts(next);
  await writeFontsCss(store, next);

  if (pick.customized && pick.id !== newId) {
    const oldSlug = pick.id.replace(/^custom:/, "");
    await fsPromises.rm(path.join(store.designDir, "fonts", "custom", oldSlug), { recursive: true, force: true });
  }

  const bytes = result.reports.reduce((n, r) => n + r.bytes, 0);
  const freeze = result.reports.find((r) => r.freeze)?.freeze;
  return {
    ok: true,
    summary: `Customized ${from.family} as "${args.family}" for ${roles.join(" and ")}: ${ops.map(describeOperation).join("; ")}. ${result.files.length} WOFF2 file${result.files.length === 1 ? "" : "s"}, ${Math.round(bytes / 1024)} KB. Use "${args.family}" in font.family tokens, then call await_review with gate "fonts".`,
    data: {
      family: args.family,
      id: newId,
      from: { id: from.id, family: from.family },
      roles,
      operations: ops.map(describeOperation),
      files: result.files,
      bytes,
      license: result.licenseFile,
      changes: result.changesFile,
      provenance: result.provenanceFile,
      ...(freeze ? { frozen: freeze.features } : {}),
      ...(result.warnings.length > 0 ? { warnings: result.warnings } : {}),
      instruction: `Use "${args.family}" in font.family tokens, then call await_review with gate "fonts".`,
    },
  };
}

export interface UploadArgs {
  paths?: string[];
  id?: string;
  class?: UploadMeta["class"];
  roles?: UploadMeta["roles"];
  voice?: UploadMeta["voice"];
  notes?: string;
}

function uploadSummary(record: UploadRecord): { text: string; next: string } {
  const lic = record.license;
  const parts = [`${record.family} (${record.id}): ${record.files.length} face${record.files.length === 1 ? "" : "s"}, license ${lic.id}.`];
  if (!lic.embeddable) parts.push("Its fsType forbids web embedding, so it cannot be used.");
  else if (!lic.modifiable) parts.push("It cannot be customized; using it as-is needs the user's confirmation of a web-font license (fonts_set licenseConfirmed: true).");
  const next = !lic.embeddable
    ? "Tell the user this font cannot be embedded on the web and choose another."
    : !record.meta
      ? `Call fonts_upload with id "${record.id}", class, roles and voice, then fonts_pair or fonts_set.`
      : lic.modifiable
        ? `Use "${record.id}" in fonts_pair or fonts_set.`
        : `Ask the user to confirm they hold a web-font license for ${record.family}, then call fonts_set with licenseConfirmed: true.`;
  return { text: parts.join(" "), next };
}

function uploadData(record: UploadRecord, next: string, added?: string[]): Record<string, unknown> {
  return {
    id: record.id,
    family: record.family,
    license: {
      id: record.license.id,
      rfn: record.license.rfn,
      modifiable: record.license.modifiable,
      embeddable: record.license.embeddable,
      evidence: record.license.evidence,
      file: record.license.file,
    },
    ...(record.license.warnings.length > 0 ? { warnings: record.license.warnings } : {}),
    files: record.files.map((f) => ({ path: f.path, style: f.style, weight: f.weight, outlines: f.outlines })),
    ...(added ? { added } : {}),
    axes: record.measured.axes.map((a) => `${a.tag} ${a.min}..${a.max}`),
    features: record.measured.features,
    subsets: record.measured.subsets,
    described: record.meta !== null,
    instruction: next,
  };
}

/**
 * fonts_upload: stores font files from paths (TTF, OTF, WOFF2) with their
 * detected license, or describes an existing upload (class, roles, voice).
 */
export async function uploadFonts(deps: FontToolDeps, args: UploadArgs): Promise<ToolOutcome> {
  const { store } = deps;
  const hasPaths = (args.paths?.length ?? 0) > 0;
  if (hasPaths === (args.id !== undefined)) {
    return fail("Cannot upload fonts: pass either paths or id.", "Pass paths to add files, or id with class, roles and voice to describe an upload.");
  }
  const metaFields = [args.class, args.roles, args.voice];
  const anyMeta = metaFields.some((v) => v !== undefined);
  if (anyMeta && metaFields.some((v) => v === undefined || (Array.isArray(v) && v.length === 0))) {
    return fail("Cannot upload fonts: class, roles and voice go together.", "Pass all three.");
  }
  const meta: UploadMeta | undefined = anyMeta
    ? {
        class: args.class as UploadMeta["class"],
        roles: args.roles as UploadMeta["roles"],
        voice: args.voice as UploadMeta["voice"],
        notes: args.notes?.trim() ?? "",
      }
    : undefined;

  if (args.id !== undefined) {
    if (!meta) return fail("Cannot describe the upload: class, roles and voice are required with id.", "Pass class, roles and voice.");
    try {
      const record = await describeUpload(store, args.id, meta);
      const { text, next } = uploadSummary(record);
      return { ok: true, summary: `Described ${text} ${next}`, data: uploadData(record, next) };
    } catch (err: unknown) {
      return fail(`Cannot describe the upload: ${err instanceof Error ? err.message : String(err)}`, "Call fonts_search to list uploads.");
    }
  }

  const files: UploadInputFile[] = [];
  for (const p of args.paths ?? []) {
    const abs = path.resolve(store.root, p);
    try {
      files.push({ name: path.basename(abs), bytes: await fsPromises.readFile(abs) });
    } catch (err: unknown) {
      return fail(`Cannot upload fonts: cannot read ${p}: ${err instanceof Error ? err.message : String(err)}`, "Check the path; relative paths start at the project root.");
    }
  }
  try {
    const { record, added } = await ingestUpload(store, files, { via: "tool", ...(meta ? { meta } : {}), ...(deps.now ? { now: deps.now() } : {}) });
    const { text, next } = uploadSummary(record);
    return { ok: true, summary: `Uploaded ${text} ${next}`, data: uploadData(record, next, added) };
  } catch (err: unknown) {
    return fail(`Cannot upload fonts: ${err instanceof Error ? err.message : String(err)}`, "Upload TTF, OTF or WOFF2 files of one family.");
  }
}
