import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type {
  CustomSetSpec,
  FontClass,
  IconBrief,
  IconEntry,
  IconLibrary,
  IconLicenseRequest,
  IconSecondarySet,
  IconsFile,
  IconStyleProfile,
  IconStyleSnapshot,
  StyleMatch,
} from "@design-agent/rules";
import {
  buildIconSvg,
  compareIconStyles,
  measureProfile,
  secondaryStrokeWidth,
  CUSTOM_ICON_NAME,
  CUSTOM_SET_ID,
  approvedCustomIcons,
  customSetBands,
  customSetReference,
  customSetSpec,
  customSetStyles,
  scoreCustomSet,
  buildSprite,
  checkCustomIcon,
  customIconSource,
  customSpecFor,
  iconLicensePolicy,
  referenceStats,
  getIconLibrary,
  getIconStyle,
  getLogoSource,
  normalizeSvg,
  ICON_UPLOAD_PREFIX,
  rankIconLibraries,
  scoreIconLibrary,
} from "@design-agent/rules";
import { licenseGate, type LicenseGate } from "./license-gate.js";
import type { CustomIconCheck, CustomIconSpec, IconShape, Issue } from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import type { IconRecord, IconSet } from "./adapters.js";
import { createIconLibraries, IconLibraryError, type IconLibraries, type ResolvedLibrary } from "./libraries.js";
import type { LoadIconSet } from "./source.js";
import { ingestIconUpload, listIconUploads, loadIconUpload, readIconUploadPath } from "./upload.js";

export type ToolOutcome =
  | { ok: true; summary: string; data: Record<string, unknown> }
  | { ok: false; error: string; instruction: string; issues?: unknown[] };

export interface IconToolDeps {
  store: DesignStore;
  loadSet: LoadIconSet;
  /** Resolves curated libraries and Iconify sets; defaults to curated plus Iconify over loadSet. */
  libraries?: IconLibraries;
  /** Classes of the selected heading and body fonts. */
  fontClasses?: () => Promise<FontClass[]>;
  /** Weight body text is set in, for a custom set's default line. */
  bodyWeight?: () => Promise<number | undefined>;
  now?: () => Date;
}

const DEFAULT_SIZES = [16, 20, 24];

function fail(error: string, instruction: string): Extract<ToolOutcome, { ok: false }> {
  return { ok: false, error, instruction };
}

function plural(n: number, word: string): string {
  if (n === 1) return `${n} ${word}`;
  return `${n} ${/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
}

/** Names an icon, adding the style when it is not the default one. */
function iconLabel(name: string, style: string, defaultStyle: string | undefined): string {
  return style === defaultStyle ? name : `${name} (${style})`;
}

/** Fills brief gaps from the design files: font classes and the radius guardrail. */
export async function briefFromDesign(deps: IconToolDeps, brief: IconBrief): Promise<IconBrief> {
  const out: IconBrief = { ...brief };
  if (!out.fontClasses && deps.fontClasses) {
    const classes = await deps.fontClasses();
    if (classes.length > 0) out.fontClasses = classes;
  }
  if (!out.corners && out.radiusPx === undefined) {
    const max = (await deps.store.readGuardrails())?.radius?.maxPx;
    if (max !== undefined) out.radiusPx = max;
  }
  return out;
}

const librariesCache = new WeakMap<IconToolDeps, IconLibraries>();

function librariesOf(deps: IconToolDeps): IconLibraries {
  if (deps.libraries) return deps.libraries;
  let libs = librariesCache.get(deps);
  if (!libs) {
    libs = createIconLibraries({ loadSet: deps.loadSet });
    librariesCache.set(deps, libs);
  }
  return libs;
}

/** Resolves a library, turning a refusal into a tool error. */
async function resolveLibrary(
  deps: IconToolDeps,
  id: string,
  pinned?: IconsFile["source"]
): Promise<ResolvedLibrary | Extract<ToolOutcome, { ok: false }>> {
  const wanted = id.trim().toLowerCase();
  if (wanted.startsWith(ICON_UPLOAD_PREFIX)) {
    const upload = await loadIconUpload(deps.store, wanted);
    if (upload) return upload;
    const known = (await listIconUploads(deps.store)).map((u) => u.id).join(", ") || "none";
    return fail(`no uploaded icon set "${id}".`, `Upload it with icons_upload. Uploaded sets: ${known}.`);
  }
  try {
    return await librariesOf(deps).resolve(id, pinned);
  } catch (err: unknown) {
    if (err instanceof IconLibraryError) return { ok: false, error: err.message, instruction: err.instruction };
    throw err;
  }
}

/** The pinned version icons.json locked, when the id names the chosen library or one of its secondary sets. */
function pinnedFor(file: IconsFile | null, id: string): IconsFile["source"] | undefined {
  const wanted = id.trim().toLowerCase();
  if (file && file.library === wanted && file.origin === "iconify") return file.source;
  const secondary = file?.secondary?.find((s) => s.library === wanted && s.origin === "iconify");
  return secondary?.source;
}

function styleList(lib: IconLibrary): string[] {
  return lib.styles.map(
    (s) => `${s.id} (${s.kind}, ${s.corners}${s.cornersEstimated ? " est." : ""}, ${s.strokeWidth}px${s.strokeAdjustable ? "" : " fixed"}, ${s.count})`
  );
}

// ---------- icons_libraries ----------

const ICONIFY_MEASURED_MAX = 5;

/** The project's uploaded sets, scored against the brief like any library. */
async function scoredUploads(deps: IconToolDeps, brief: IconBrief): Promise<Array<Record<string, unknown>>> {
  const out: Array<Record<string, unknown>> = [];
  for (const upload of await listIconUploads(deps.store)) {
    const resolved = await loadIconUpload(deps.store, upload.id);
    if (!resolved) continue;
    const lib = resolved.library;
    out.push({
      ...scoreIconLibrary(lib, brief),
      license: lib.license.id,
      licenseStatus: iconLicensePolicy(lib.license.id).status,
      icons: upload.icons.length,
      styles: styleList(lib),
      notes: lib.notes,
    });
  }
  return out;
}

function uploadsNote(uploads: Array<Record<string, unknown>>): string {
  if (uploads.length === 0) return "";
  return ` The user uploaded ${plural(uploads.length, "set")}: ${uploads.map((u) => `${String(u["library"])} (${String(u["score"])}, ${String(u["verdict"])})`).join(", ")}; prefer it when it covers the product.`;
}

export async function listIconLibraries(deps: IconToolDeps, brief: IconBrief, limit = 7, query?: string): Promise<ToolOutcome> {
  const full = await briefFromDesign(deps, brief);
  if (query === undefined || query.trim() === "") {
    const ranked = rankIconLibraries(full).slice(0, limit);
    const libraries = ranked.map((r) => {
        const lib = getIconLibrary(r.library);
        return {
          ...r,
          license: lib?.license.id,
          styles: lib ? styleList(lib) : [],
          packages: lib?.packages,
          notes: lib?.notes,
        };
      });
    const top = ranked[0];
    const uploads = await scoredUploads(deps, full);
    return {
      ok: true,
      summary: `Ranked ${plural(ranked.length, "curated icon library")}.${top ? ` Top: ${top.name} ${top.style} (${top.score}, ${top.verdict}).` : ""}${uploadsNote(uploads)} Pass "query" to search about 280 more Iconify sets. Check coverage with icons_search before icons_set.`,
      data: { brief: full, libraries, ...(uploads.length > 0 ? { uploads } : {}) },
    };
  }

  const matches = await librariesOf(deps).search(query, Math.max(limit, ICONIFY_MEASURED_MAX * 4));
  const measured = matches.slice(0, Math.min(limit, ICONIFY_MEASURED_MAX));
  const libraries = [];
  for (const m of measured) {
    const resolved = await resolveLibrary(deps, m.prefix);
    if (!("library" in resolved)) {
      libraries.push({ library: m.prefix, name: m.name, error: resolved.error });
      continue;
    }
    const lib = resolved.library;
    const score = scoreIconLibrary(lib, full);
    libraries.push({
      ...score,
      license: lib.license.id,
      licenseStatus: m.licenseStatus,
      styles: styleList(lib),
      packages: lib.packages,
      notes: lib.notes,
    });
  }
  libraries.sort((a, b) => ("score" in b ? b.score : -1) - ("score" in a ? a.score : -1));
  const more = matches.slice(measured.length).map((m) => ({ library: m.prefix, name: m.name, total: m.total, license: m.license, licenseStatus: m.licenseStatus, ...(m.category ? { category: m.category } : {}) }));
  const needsApproval = libraries.filter((l) => "licenseStatus" in l && l.licenseStatus === "approval").map((l) => l.library);
  const uploads = await scoredUploads(deps, full);
  return {
    ok: true,
    summary: `Found ${plural(matches.length, "Iconify set")} for "${query}"; measured and scored ${plural(measured.length, "set")}.${needsApproval.length > 0 ? ` ${needsApproval.join(", ")} need the user's license approval (icons_set asks for it).` : ""}${uploadsNote(uploads)} Pass a set id from "more" in another query to score it. Check coverage with icons_search before icons_set.`,
    data: { brief: full, query, libraries, ...(more.length > 0 ? { more } : {}), ...(uploads.length > 0 ? { uploads } : {}) },
  };
}

// ---------- icons_upload ----------

export interface UploadIconsArgs {
  /** Folder, .zip or .svg; relative paths start at the project root. */
  path: string;
  id?: string;
  name?: string;
  replace?: boolean;
}

/** "is not square" -> "Not square": a reason written for one file, as a heading for many. */
function reasonHeading(reason: string): string {
  const r = reason.replace(/\s*\([^)]*\)/g, "").replace(/drawn on [\d.]+;/, "drawn on another size;").replace(/^is /, "").trim();
  return r.charAt(0).toUpperCase() + r.slice(1);
}

/** Summarizes skipped files by reason, so a large set does not flood the reply. */
function skippedSummary(skipped: Array<{ file: string; reason: string }>): string {
  if (skipped.length === 0) return "";
  const byReason = new Map<string, string[]>();
  for (const s of skipped) byReason.set(reasonHeading(s.reason), [...(byReason.get(reasonHeading(s.reason)) ?? []), s.file]);
  const parts = [...byReason].map(([reason, files]) => `${reason}: ${plural(files.length, "file")} (${files.slice(0, 3).join(", ")}${files.length > 3 ? ", ..." : ""})`);
  return ` Skipped ${plural(skipped.length, "file")}. ${parts.join(". ")}.`;
}

export async function uploadIcons(deps: IconToolDeps, args: UploadIconsArgs): Promise<ToolOutcome> {
  const abs = path.resolve(deps.store.root, args.path);
  let read;
  try {
    read = await readIconUploadPath(abs);
  } catch (err: unknown) {
    return fail(`cannot read ${args.path}: ${err instanceof Error ? err.message : String(err)}.`, "Pass a folder, a .zip or an .svg file; relative paths start at the project root.");
  }
  let result;
  try {
    result = await ingestIconUpload(deps.store, read.inputs, {
      via: "tool",
      label: read.label,
      ...(args.id !== undefined ? { id: args.id } : {}),
      ...(args.name !== undefined ? { name: args.name } : {}),
      ...(args.replace ? { replace: true } : {}),
      ...(deps.now ? { now: deps.now() } : {}),
    });
  } catch (err: unknown) {
    return fail(`cannot upload ${args.path}: ${err instanceof Error ? err.message : String(err)}.`, "Ask the user for single-colour SVG icons drawn on one square grid.");
  }
  const { upload, added, skipped } = result;
  const policy = iconLicensePolicy(upload.license.id);
  const licenseNote =
    policy.status === "approval"
      ? ` License ${upload.license.id} (${upload.license.evidence.join("; ")}): icons_set asks the user to approve it.`
      : ` License ${upload.license.id}${policy.status === "attribution" ? ", credited in design/icons/credits.json once set" : ""}.`;
  const resolved = await loadIconUpload(deps.store, upload.id);
  const styles = resolved ? styleList(resolved.library) : upload.styles.map((s) => s.id);
  return {
    ok: true,
    summary: `Uploaded ${plural(added, "icon")} to ${upload.name} (${upload.id}): ${plural(upload.icons.length, "icon")} on a ${upload.grid} grid, styles ${upload.styles.map((s) => s.id).join(", ")}.${licenseNote}${skippedSummary(skipped)} Choose it with icons_set library "${upload.id}".`,
    data: {
      library: upload.id,
      name: upload.name,
      folder: `design/icons/sources/${upload.id}`,
      grid: upload.grid,
      icons: upload.icons.length,
      added,
      styles,
      license: { id: upload.license.id, status: policy.status, evidence: upload.license.evidence, reason: policy.reason },
      ...(skipped.length > 0 ? { skipped: skipped.slice(0, 50), ...(skipped.length > 50 ? { skippedMore: skipped.length - 50 } : {}) } : {}),
    },
  };
}

// ---------- icons_search ----------

export interface IconMatch {
  name: string;
  score: number;
  styles: string[];
  tags: string[];
  category?: string;
  /** Normalized markup, when includeSvg is set: reference geometry for drawing custom icons. */
  svg?: string;
}

function tokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[\s,_/-]+/)
    .filter(Boolean);
}

/** Names libraries use for the same UI concept; covers sets that ship without tags. */
const SYNONYM_GROUPS: string[][] = [
  ["bell", "notification"],
  ["home", "house"],
  ["search", "magnifier", "magnifying", "find", "zoom"],
  ["settings", "gear", "cog", "preferences", "setting"],
  ["user", "person", "profile", "account", "avatar"],
  ["users", "people", "group", "team"],
  ["trash", "delete", "bin", "remove", "garbage"],
  ["close", "x", "xmark", "cancel", "cross"],
  ["menu", "bars", "list"],
  ["edit", "pencil", "pen", "write"],
  ["mail", "email", "envelope", "inbox", "letter"],
  ["chat", "message", "comment", "bubble"],
  ["calendar", "date", "schedule"],
  ["clock", "time", "history"],
  ["plus", "add", "new", "create"],
  ["check", "tick", "done", "success"],
  ["heart", "like", "favorite", "love"],
  ["star", "rating", "bookmark"],
  ["lock", "secure", "password", "padlock"],
  ["logout", "log-out", "sign-out", "exit", "leave"],
  ["download", "save", "export"],
  ["upload", "import"],
  ["share", "send", "forward"],
  ["filter", "funnel"],
  ["cart", "basket", "bag", "shopping"],
  ["wallet", "money", "payment", "card", "credit"],
  ["chart", "graph", "analytics", "stats"],
  ["image", "photo", "picture", "gallery"],
  ["file", "document", "page", "doc"],
  ["folder", "directory"],
  ["info", "information", "help", "question"],
  ["warning", "caution", "danger", "exclamation"],
  ["eye", "view", "visible", "show"],
  ["link", "chain", "url"],
  ["refresh", "reload", "sync", "rotate"],
];

const SYNONYMS = new Map<string, string[]>();
for (const group of SYNONYM_GROUPS) {
  for (const word of group) SYNONYMS.set(word, [...(SYNONYMS.get(word) ?? []), ...group.filter((w) => w !== word)]);
}

export function matchIcons(icons: IconRecord[], query: string, limit: number): IconMatch[] {
  const q = tokens(query);
  if (q.length === 0) return [];
  const joined = q.join("-");
  const scored: IconMatch[] = [];
  for (const icon of icons) {
    const parts = icon.name.split("-");
    const tags = icon.tags.map((t) => t.toLowerCase());
    let score = 0;
    if (icon.name === joined) score += 100;
    else if (icon.name.startsWith(`${joined}-`)) score += 70;
    if (q.every((t) => parts.includes(t))) score += 50;
    for (const t of q) {
      if (parts.includes(t)) score += 20;
      else if (icon.name.includes(t)) score += 8;
      if (tags.includes(t) || tags.includes(query.toLowerCase())) score += 15;
      else if (tags.some((tag) => tag.includes(t))) score += 5;
      if (icon.category?.toLowerCase().includes(t)) score += 3;
      const alt = SYNONYMS.get(t) ?? [];
      if (!parts.includes(t)) {
        if (alt.includes(icon.name)) score += 80;
        else if (alt.some((a) => parts.includes(a))) score += 12;
        else if (alt.some((a) => tags.includes(a))) score += 6;
      }
    }
    if (score > 0) {
      scored.push({
        name: icon.name,
        score,
        styles: Object.keys(icon.svg),
        tags: icon.tags.slice(0, 8),
        ...(icon.category ? { category: icon.category } : {}),
      });
    }
  }
  return scored
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export interface SearchIconsArgs {
  queries: string[];
  libraries?: string[];
  style?: string;
  limit?: number;
  includeSvg?: boolean;
}

/**
 * A custom set has no library to search: the search lists icons already drawn
 * that match, so they are reused, and asks for no coverage.
 */
function searchCustomSet(chosen: IconsFile, args: SearchIconsArgs): ToolOutcome {
  const drawn = new Map<string, IconRecord>();
  for (const e of chosen.icons.filter((i) => i.custom)) {
    const rec = drawn.get(e.name) ?? { name: e.name, tags: tokens(e.custom?.description ?? ""), svg: {} };
    rec.svg[e.style] = e.file;
    drawn.set(e.name, rec);
  }
  const results: Record<string, IconMatch[]> = {};
  const toDraw: string[] = [];
  for (const q of args.queries) {
    results[q] = matchIcons([...drawn.values()], q, args.limit ?? 3);
    if (results[q].length === 0) toDraw.push(q);
  }
  const name = chosen.name ?? "The custom set";
  return {
    ok: true,
    summary: `${name} is a custom set with ${plural(drawn.size, "drawn icon")}; there is no library to search or cover.${toDraw.length < args.queries.length ? " Reuse the matches." : ""}${toDraw.length > 0 ? ` Draw with icons_create: ${toDraw.join(", ")}.` : ""}`,
    data: { results: { [CUSTOM_SET_ID]: results }, ...(toDraw.length > 0 ? { toDraw } : {}) },
  };
}

export async function searchIcons(deps: IconToolDeps, args: SearchIconsArgs): Promise<ToolOutcome> {
  const chosen = await deps.store.readIcons();
  const ids =
    args.libraries && args.libraries.length > 0 ? args.libraries : chosen ? [chosen.library, ...(chosen.secondary ?? []).map((s) => s.library)] : [];
  if (ids.some((id) => id.trim().toLowerCase() === CUSTOM_SET_ID)) {
    if (chosen?.origin !== "custom") return fail("no custom set chosen.", 'Call icons_set with library "custom" first, or search library ids.');
    if (ids.length > 1) return fail("a custom set is searched on its own.", 'Search "custom" alone, and libraries in another call.');
    return searchCustomSet(chosen, args);
  }
  if (ids.length === 0) {
    return fail("no icon library chosen yet.", 'Pass "libraries" (for example ["lucide", "tabler"]) or call icons_set first.');
  }
  const libraries: ResolvedLibrary[] = [];
  for (const id of ids) {
    const resolved = await resolveLibrary(deps, id, pinnedFor(chosen, id));
    if (!("library" in resolved)) return resolved;
    libraries.push(resolved);
  }
  const limit = Math.min(args.limit ?? (args.queries.length > 1 ? 3 : 10), args.includeSvg ? 5 : 50);
  const results: Record<string, Record<string, IconMatch[]>> = {};
  const misses: string[] = [];
  for (const { library: lib, set } of libraries) {
    const secondary = chosen?.secondary?.find((s) => s.library === lib.id);
    const style = args.style ?? (chosen?.library === lib.id ? chosen.style : secondary?.style);
    const pool = style ? set.icons.filter((i) => i.svg[style] !== undefined) : set.icons;
    const perQuery: Record<string, IconMatch[]> = {};
    const svgStyle = style ?? lib.styles[0]?.id ?? "";
    const strokeWidth =
      chosen?.library === lib.id ? chosen.strokeWidth : secondary && secondary.style === svgStyle ? secondary.strokeWidth : (getIconStyle(lib, svgStyle)?.strokeWidth ?? 1.5);
    for (const q of args.queries) {
      const found = matchIcons(pool, q, limit);
      if (args.includeSvg) {
        for (const m of found) {
          const rec = pool.find((i) => i.name === m.name);
          if (rec?.svg[svgStyle] !== undefined) m.svg = renderIcon(lib, rec, svgStyle, strokeWidth);
        }
      }
      perQuery[q] = found;
      if (found.length === 0) misses.push(`${lib.id}: "${q}"`);
    }
    results[lib.id] = perQuery;
  }
  const total = Object.values(results).reduce((n, r) => n + Object.values(r).reduce((m, l) => m + l.length, 0), 0);
  return {
    ok: true,
    summary: `Found ${plural(total, "icon")} for ${plural(args.queries.length, "query")} in ${libraries.map((l) => l.library.id).join(", ")}.${misses.length > 0 ? ` No match: ${misses.join("; ")}.` : ""}${libraries.some((l) => chosen?.secondary?.some((s) => s.library === l.library.id)) ? ' Prefer the primary library; add secondary matches as "set:name".' : ""}`,
    data: { results, ...(misses.length > 0 ? { noMatch: misses } : {}) },
  };
}

// ---------- icons_set ----------

export interface SetIconsArgs {
  library: string;
  style?: string;
  activeStyle?: string;
  strokeWidth?: number;
  sizes?: number[];
  rationale: string;
  brief: IconBrief;
  /** library "custom": what the set is drawn to; gaps come from guardrails and the body font. */
  custom?: Partial<CustomSetSpec>;
  /** library "custom": the set's display name. */
  name?: string;
  /** Sets that fill gaps in the library; each must measure like its default style. */
  secondary?: SecondaryRequest[];
}

/** A secondary set id, or the id with the style to use. */
export type SecondaryRequest = string | { library: string; style?: string };

function iconFile(store: DesignStore, style: string, name: string): string {
  return path.join(store.designDir, "icons", style, `${name}.svg`);
}

function relative(store: DesignStore, abs: string): string {
  return path.relative(store.root, abs).split(path.sep).join("/");
}

function customFile(store: DesignStore, style: string, name: string): string {
  return path.join(store.designDir, "icons", "custom", style, `${name}.svg`);
}

function finalizeCustom(svg: string, name: string): string {
  return normalizeSvg(svg, { library: "custom", name, adjustable: false });
}

type Reference = NonNullable<CustomIconSpec["reference"]>;
const referenceCache = new Map<string, Reference | undefined>();

/** Size, weight and detail of the library style, measured from its own icons; custom icons must match. */
export function libraryReference(lib: IconLibrary, set: IconSet, style: string): Reference | undefined {
  const key = `${lib.id}@${set.version}:${style}`;
  if (!referenceCache.has(key)) {
    const svgs = set.icons.map((i) => i.svg[style]).filter((v): v is string => v !== undefined);
    const stats = referenceStats(svgs);
    referenceCache.set(
      key,
      stats
        ? {
            extent: stats.extent,
            ...(stats.coverage ? { coverage: stats.coverage } : {}),
            ...(stats.segments !== undefined ? { segments: stats.segments } : {}),
          }
        : undefined
    );
  }
  return referenceCache.get(key);
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

type Metrics = NonNullable<NonNullable<IconEntry["custom"]>["metrics"]>;

/** What a custom set's next icon is checked against: fixed bands, then the icons approved at the kit gate. */
async function customSetReferenceFor(store: DesignStore, file: IconsFile, spec: CustomIconSpec): Promise<Reference> {
  const approved = approvedCustomIcons(
    file.icons.filter((e) => e.style === spec.style),
    (await store.readComments()).reviews
  );
  const svgs: string[] = [];
  for (const entry of approved) {
    try {
      svgs.push(customIconSource(await fsPromises.readFile(path.join(store.root, entry.file), "utf-8")));
    } catch {
      // a missing file does not count
    }
  }
  return customSetReference(spec.kind, spec.strokeWidth, svgs);
}

/** The measurements stored with a custom icon for review, with the library's range. */
function metricsOf(check: CustomIconCheck, reference: Reference | undefined): { metrics?: Metrics } {
  if (!check.ink) return {};
  return {
    metrics: {
      extent: round2(check.measure.extent),
      coverage: round2(check.ink.coverage),
      balance: check.ink.centroid ? [round2(check.ink.centroid[0]), round2(check.ink.centroid[1])] : null,
      minGap: check.ink.minGap === null ? null : round2(check.ink.minGap),
      ...(reference
        ? {
            library: {
              extent: round2(reference.extent),
              ...(reference.coverage ? { coverage: [round2(reference.coverage.min), round2(reference.coverage.max)] as [number, number] } : {}),
            },
          }
        : {}),
    },
  };
}

function describeIssues(issues: Issue[]): string {
  return issues.map((i) => `\n- ${i.rule}: ${i.message}${i.fix ? ` Fix: ${i.fix}` : ""}`).join("");
}

function renderIcon(lib: IconLibrary, rec: IconRecord, style: string, strokeWidth: number): string {
  const raw = rec.svg[style];
  if (raw === undefined) throw new Error(`"${rec.name}" has no "${style}" style`);
  const meta = getIconStyle(lib, style);
  const vb = raw.match(/viewBox="([^"]*)"/)?.[1]?.trim().split(/[\s,]+/).map(Number) ?? [];
  const units = Math.max(vb[2] || 24, vb[3] || 24);
  return normalizeSvg(raw, {
    library: lib.id,
    name: rec.name,
    adjustable: meta?.strokeAdjustable ?? false,
    strokeWidth,
    ...((lib.origin === "iconify" || lib.origin === "upload") && units !== 24 ? { strokeScale: units / 24 } : {}),
  });
}

/** Sprite symbol id: secondary icons carry their set, active styles their style. */
export function spriteId(file: Pick<IconsFile, "style">, e: Pick<IconEntry, "name" | "style" | "set">): string {
  if (e.set) return `icon-${e.set}-${e.name}`;
  return e.style === file.style ? `icon-${e.name}` : `icon-${e.name}-${e.style}`;
}

function secondaryIconFile(store: DesignStore, set: string, style: string, name: string): string {
  return path.join(store.designDir, "icons", set, style, `${name}.svg`);
}

const PROFILE_SAMPLE = 160;
const profileCache = new Map<string, ReturnType<typeof measureProfile>>();

/** What a library style draws like at the line weight it is used at. */
function profileOf(lib: IconLibrary, set: IconSet, styleId: string, strokeWidth: number): IconStyleProfile | undefined {
  const meta = getIconStyle(lib, styleId);
  if (!meta) return undefined;
  const key = `${lib.id}@${set.version}:${styleId}:${strokeWidth}`;
  let measured = profileCache.get(key);
  if (!measured) {
    const recs = set.icons.filter((i) => i.svg[styleId] !== undefined);
    const step = Math.max(1, Math.floor(recs.length / PROFILE_SAMPLE));
    const svgs: string[] = [];
    for (let k = 0; k < recs.length; k += step) svgs.push(renderIcon(lib, recs[k] as IconRecord, styleId, strokeWidth));
    measured = measureProfile(svgs);
    profileCache.set(key, measured);
  }
  return { label: `${lib.id} ${styleId}`, kind: meta.kind, corners: meta.corners, strokeWidth, strokeAdjustable: meta.strokeAdjustable, ...measured };
}

async function writeSprite(store: DesignStore, file: IconsFile): Promise<void> {
  const entries = await Promise.all(
    file.icons.map(async (e) => ({
      id: spriteId(file, e),
      svg: await fsPromises.readFile(path.join(store.root, e.file), "utf-8"),
    }))
  );
  await fsPromises.writeFile(path.join(store.designDir, "icons", "sprite.svg"), buildSprite(entries), "utf-8");
}

function snapshot(lib: IconLibrary, ids: Array<string | undefined>): Record<string, IconStyleSnapshot> {
  const out: Record<string, IconStyleSnapshot> = {};
  for (const id of ids) {
    const s = id === undefined ? undefined : getIconStyle(lib, id);
    if (!s) continue;
    out[s.id] = {
      kind: s.kind,
      corners: s.corners,
      strokeWidth: s.strokeWidth,
      strokeAdjustable: s.strokeAdjustable,
      ...(s.cornersEstimated ? { cornersEstimated: true } : {}),
      ...(s.caps ? { caps: s.caps } : {}),
    };
  }
  return out;
}

type LicenseCheck = LicenseGate;

/**
 * Iconify and uploaded sets follow the license policy: permissive sets are used, CC BY with credits,
 * anything else only after the user approves it at the icon-license gate.
 */
async function checkLicense(deps: IconToolDeps, lib: IconLibrary): Promise<LicenseCheck> {
  if (lib.origin !== "iconify" && lib.origin !== "upload") return { ok: true, status: "allowed", obligations: [] };
  const policy = iconLicensePolicy(lib.license.id, lib.license.id);
  const request: IconLicenseRequest = {
    library: lib.id,
    name: lib.name,
    package: lib.source.package,
    version: lib.source.version,
    license: lib.license.id,
    ...(lib.license.url ? { licenseUrl: lib.license.url } : {}),
    reason: policy.reason,
    obligations: policy.obligations,
    requestedAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  return licenseGate(deps.store, policy, request, {
    declined: `the user declined the ${lib.license.id} license of ${lib.name} (${lib.id}).`,
    declinedFix: "Pick another icon set: call icons_libraries, or ask in a canvas comment reply what the user wants instead.",
    pending: `${lib.name} (${lib.id}) is licensed ${lib.license.id}: ${policy.reason}. Using it needs the user's approval.`,
  });
}

/** Reads the previous choice's custom icons before design/icons is cleared. */
async function readCustomSources(store: DesignStore, previous: IconsFile | null): Promise<Map<IconEntry, string>> {
  const sources = new Map<IconEntry, string>();
  for (const entry of previous?.icons.filter((e) => e.custom) ?? []) {
    try {
      sources.set(entry, await fsPromises.readFile(path.join(store.root, entry.file), "utf-8"));
    } catch {
      // a missing file is dropped when carried over
    }
  }
  return sources;
}

/** Clears design/icons for a new choice, keeping uploaded sets in sources/, and writes the license and credits. */
async function resetIconsDir(store: DesignStore, license: string, credits?: object[]): Promise<void> {
  const iconsDir = path.join(store.designDir, "icons");
  await fsPromises.mkdir(iconsDir, { recursive: true });
  for (const entry of await fsPromises.readdir(iconsDir)) {
    if (entry !== "sources") await fsPromises.rm(path.join(iconsDir, entry), { recursive: true, force: true });
  }
  await fsPromises.writeFile(path.join(iconsDir, "LICENSE.txt"), license, "utf-8");
  if (credits) await fsPromises.writeFile(path.join(iconsDir, "credits.json"), JSON.stringify(credits, null, 2) + "\n", "utf-8");
}

interface IconChoice {
  library: string;
  style: string;
  activeStyle?: string | undefined;
  strokeWidth: number;
  styles: Record<string, IconStyleSnapshot>;
}

/**
 * Custom icons follow a new choice only if they still pass its style rules:
 * each is moved to the matching new style, given the new line weight, checked
 * and written again; the rest are listed with the reason.
 */
async function carryCustomIcons(
  store: DesignStore,
  previous: IconsFile | null,
  sources: Map<IconEntry, string>,
  choice: IconChoice,
  referenceFor: (style: string) => Reference | undefined
): Promise<{ kept: IconEntry[]; dropped: Array<{ name: string; reason: string }> }> {
  const kept: IconEntry[] = [];
  const dropped: Array<{ name: string; reason: string }> = [];
  for (const entry of previous?.icons.filter((e) => e.custom) ?? []) {
    const wanted = entry.style === previous?.style ? choice.style : entry.style === previous?.activeStyle ? choice.activeStyle : undefined;
    const source = sources.get(entry);
    const spec = wanted ? customSpecFor(choice, wanted, referenceFor(wanted)) : null;
    if (!wanted || !spec || source === undefined) {
      dropped.push({ name: entry.name, reason: `no ${entry.style === previous?.activeStyle ? "active" : "default"} style it can use` });
      continue;
    }
    let svg = customIconSource(source);
    if (spec.kind === "stroke") svg = svg.replace(/stroke-width="[^"]*"/g, `stroke-width="${spec.strokeWidth}"`);
    const check = checkCustomIcon(svg, spec, entry.name);
    if (!check.ok) {
      dropped.push({ name: entry.name, reason: describeIssues(check.issues.filter((i) => i.severity === "error")) });
      continue;
    }
    const abs = customFile(store, wanted, entry.name);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, finalizeCustom(svg, entry.name) + "\n", "utf-8");
    const custom = entry.custom ? { ...entry.custom, ...metricsOf(check, spec.reference) } : undefined;
    kept.push({ ...entry, style: wanted, file: relative(store, abs), ...(custom ? { custom } : {}) });
  }
  return { kept, dropped };
}

interface SecondaryChoice {
  lib: IconLibrary;
  set: IconSet;
  style: string;
  strokeWidth: number;
  match: StyleMatch;
  license: Extract<LicenseCheck, { ok: true }>;
}

/**
 * Resolves a secondary set and accepts it when a style of the same kind
 * measures like the primary (compareIconStyles); else names each gap of the
 * closest style. Its license follows the same policy and gate as the primary.
 */
async function chooseSecondary(
  deps: IconToolDeps,
  primaryLib: IconLibrary,
  primary: IconStyleProfile,
  request: SecondaryRequest,
  previous: IconsFile | null
): Promise<SecondaryChoice | Extract<ToolOutcome, { ok: false }>> {
  const id = typeof request === "string" ? request : request.library;
  const wantedStyle = typeof request === "string" ? undefined : request.style;
  if (id.trim().toLowerCase() === CUSTOM_SET_ID) {
    return fail("a custom set cannot be a secondary set.", "Draw icons the library lacks with icons_create; they are checked against its style.");
  }
  const resolved = await resolveLibrary(deps, id, pinnedFor(previous, id));
  if (!("library" in resolved)) return resolved;
  const { library: lib, set } = resolved;
  if (lib.id === primaryLib.id) return fail(`${lib.id} is the primary library.`, "List only other sets in secondary.");
  if (wantedStyle !== undefined && !getIconStyle(lib, wantedStyle)) {
    return fail(`${lib.name} has no "${wantedStyle}" style.`, `Use one of: ${lib.styles.map((s) => s.id).join(", ")}.`);
  }
  const candidates = wantedStyle !== undefined ? [wantedStyle] : lib.styles.filter((s) => s.kind === primary.kind).map((s) => s.id);
  if (candidates.length === 0) {
    return fail(`${lib.name} has no ${primary.kind} style to sit beside ${primary.label}.`, "Leave it out of secondary, or pick a set with a matching style from icons_libraries.");
  }
  let best: { style: string; strokeWidth: number; match: StyleMatch; misses: number } | undefined;
  for (const styleId of candidates) {
    const meta = getIconStyle(lib, styleId);
    if (!meta) continue;
    const strokeWidth = secondaryStrokeWidth(primary, meta);
    const profile = profileOf(lib, set, styleId, strokeWidth);
    if (!profile) continue;
    const match = compareIconStyles(primary, profile);
    const misses = match.checks.filter((c) => !c.ok).length;
    if (!best || misses < best.misses) best = { style: styleId, strokeWidth, match, misses };
    if (misses === 0) break;
  }
  if (!best) return fail(`${lib.name} has no style to compare.`, "Pick another set.");
  if (!best.match.ok) {
    const gaps = best.match.checks.filter((c) => !c.ok).map((c) => c.message);
    return fail(
      `${lib.name} ${best.style} does not draw like ${primary.label}: ${gaps.join("; ")}.`,
      "Leave it out of secondary, or pick a set whose style matches; icons_libraries lists each style's kind, corners and line."
    );
  }
  const license = await checkLicense(deps, lib);
  if (!license.ok) return license;
  return { lib, set, style: best.style, strokeWidth: best.strokeWidth, match: best.match, license };
}

/** A set drawn entirely with icons_create, to a spec instead of a library's style. */
async function setCustomIcons(deps: IconToolDeps, args: SetIconsArgs): Promise<ToolOutcome> {
  const previous = await deps.store.readIcons();
  if (args.secondary && args.secondary.length > 0) {
    return fail("a custom set takes no secondary sets.", "Draw every icon with icons_create, or pick a library as the primary and list secondary sets beside it.");
  }
  const brief = await briefFromDesign(deps, args.brief);
  const input: Partial<CustomSetSpec> = {
    ...(args.custom ?? {}),
    ...(args.strokeWidth !== undefined && args.custom?.strokeWidth === undefined ? { strokeWidth: args.strokeWidth } : {}),
  };
  const { spec, sources } = customSetSpec(input, brief, await deps.bodyWeight?.());
  const { style, activeStyle, styles } = customSetStyles(spec, brief.activeState === true || args.activeStyle !== undefined);
  if (args.style !== undefined && args.style !== style) {
    return fail(`a custom ${spec.kind} set's style is "${style}", not "${args.style}".`, 'Leave style out, or set custom.kind to "fill" for a solid set.');
  }
  if (args.activeStyle !== undefined && args.activeStyle !== activeStyle) {
    return fail(
      activeStyle ? `a custom set's active style is "${activeStyle}", not "${args.activeStyle}".` : "a filled custom set has no separate active style.",
      "Leave activeStyle out; activeState in the brief adds a filled active style to a stroke set."
    );
  }
  const name = args.name?.trim() || "Custom icons";
  const result = scoreCustomSet(spec, brief, name);
  if (result.verdict === "reject") {
    return fail(
      `the custom spec scored ${result.score} (reject): ${result.reasons.join("; ")}.`,
      "Leave corners and strokeWidth out so they follow the guardrails and body font, or change the brief."
    );
  }

  const customSources = await readCustomSources(deps.store, previous);
  const dropped = (previous?.icons ?? []).filter((e) => !e.custom).map((e) => iconLabel(e.name, e.style, previous?.style));
  await resetIconsDir(deps.store, `${name}: drawn for this project with icons_create; the project owns them.\n`);
  const choice = { library: CUSTOM_SET_ID, style, activeStyle, strokeWidth: spec.strokeWidth, styles };
  // Carried icons meet the fixed bands; icons_create switches to approved icons once there are enough.
  const carried = await carryCustomIcons(deps.store, previous, customSources, choice, (s) => {
    const snap = styles[s];
    return snap && (snap.kind === "stroke" || snap.kind === "fill") ? customSetBands(snap.kind, snap.strokeWidth) : undefined;
  });

  const file: IconsFile = {
    version: 1,
    library: CUSTOM_SET_ID,
    origin: "custom",
    name,
    style,
    ...(activeStyle ? { activeStyle } : {}),
    strokeWidth: spec.strokeWidth,
    sizes: args.sizes && args.sizes.length > 0 ? [...new Set(args.sizes)].sort((a, b) => a - b) : DEFAULT_SIZES,
    source: { package: CUSTOM_SET_ID, version: "1" },
    styles,
    license: "Project-owned",
    licenseStatus: "allowed",
    score: result.score,
    verdict: result.verdict,
    reasons: [...result.reasons, ...sources],
    rationale: args.rationale.trim(),
    icons: carried.kept,
    setAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  await deps.store.writeIcons(file);
  if (carried.kept.length > 0) await writeSprite(deps.store, file);
  await deps.store.writeIconLicenseRequest(null);

  const caps = spec.caps ? `, ${spec.caps} caps` : "";
  const warn = result.verdict === "warn" ? ` Warning: scored ${result.score} (warn); say why in the rationale.` : "";
  const dropNote =
    (dropped.length > 0 ? ` Dropped ${plural(dropped.length, "library icon")}: ${dropped.join(", ")}; draw replacements with icons_create.` : "") +
    (carried.dropped.length > 0 ? ` Dropped ${plural(carried.dropped.length, "custom icon")} that break the spec: ${carried.dropped.map((d) => d.name).join(", ")}; redraw them.` : "");
  return {
    ok: true,
    summary: `Icons set: ${name}, a custom ${spec.kind} set with ${spec.corners} corners${caps} and a ${spec.strokeWidth}px line${activeStyle ? `, "${activeStyle}" for active states` : ""} (${sources.join("; ") || "as given"}). Score ${result.score} (${result.verdict}).${warn}${dropNote} Draw every icon with icons_create; until 8 are approved at the kit gate they are checked against curated ${spec.kind} icon bands.`,
    data: {
      library: CUSTOM_SET_ID,
      spec,
      style,
      ...(activeStyle ? { activeStyle } : {}),
      sizes: file.sizes,
      score: result.score,
      verdict: result.verdict,
      reasons: file.reasons,
      kept: carried.kept.map((k) => iconLabel(k.name, k.style, style)),
      ...(dropped.length > 0 ? { dropped } : {}),
      ...(carried.dropped.length > 0 ? { customDropped: carried.dropped } : {}),
    },
  };
}

/** Logo sets are not icon libraries: they are added one logo at a time with logos_add. */
function refuseLogoSets(ids: string[]): Extract<ToolOutcome, { ok: false }> | undefined {
  const logo = ids.find((id) => getLogoSource(id) !== undefined);
  return logo === undefined
    ? undefined
    : fail(`${logo} holds brand logos, not icons.`, "Pick an icon library, and add logos with logos_search and logos_add.");
}

export async function setIcons(deps: IconToolDeps, args: SetIconsArgs): Promise<ToolOutcome> {
  const logoSet = refuseLogoSets([args.library, ...(args.secondary ?? []).map((r) => (typeof r === "string" ? r : r.library))]);
  if (logoSet) return logoSet;
  if (args.library.trim().toLowerCase() === CUSTOM_SET_ID) return setCustomIcons(deps, args);
  const previousFile = await deps.store.readIcons();
  const resolved = await resolveLibrary(deps, args.library, pinnedFor(previousFile, args.library));
  if (!("library" in resolved)) return resolved;
  const { library: lib, set } = resolved;
  for (const id of [args.style, args.activeStyle]) {
    if (id !== undefined && !getIconStyle(lib, id)) {
      return fail(`${lib.name} has no "${id}" style.`, `Use one of: ${lib.styles.map((s) => s.id).join(", ")}.`);
    }
  }
  if (args.activeStyle !== undefined && args.activeStyle === args.style) {
    return fail("activeStyle is the same as style.", "Pick a filled style for active states, or leave activeStyle out.");
  }

  const brief = await briefFromDesign(deps, { ...args.brief, ...(args.strokeWidth !== undefined ? { strokeWidth: args.strokeWidth } : {}) });
  const result = scoreIconLibrary(lib, brief, args.style, args.activeStyle);
  if (result.verdict === "reject") {
    return fail(
      `${lib.name} ${result.style} scored ${result.score} (reject): ${result.reasons.join("; ")}.`,
      "Call icons_libraries and pick a library that scores 50 or more."
    );
  }
  const style = getIconStyle(lib, result.style);
  if (!style) return fail(`${lib.name} has no "${result.style}" style.`, "Call icons_libraries.");
  const strokeWidth = args.strokeWidth !== undefined && style.strokeAdjustable ? args.strokeWidth : style.strokeWidth;
  const strokeNote =
    args.strokeWidth !== undefined && !style.strokeAdjustable && args.strokeWidth !== style.strokeWidth
      ? ` ${lib.name} ${style.id} has a fixed ${style.strokeWidth}px line; strokeWidth ${args.strokeWidth} was not applied.`
      : "";

  const license = await checkLicense(deps, lib);
  if (!license.ok) return license;
  const previous = previousFile;

  const secondaries: SecondaryChoice[] = [];
  if (args.secondary && args.secondary.length > 0) {
    const primary = profileOf(lib, set, style.id, strokeWidth);
    if (!primary) return fail(`${lib.name} has no "${style.id}" style.`, "Call icons_libraries.");
    const seen = new Set<string>();
    for (const request of args.secondary) {
      const choice = await chooseSecondary(deps, lib, primary, request, previous);
      if (!("lib" in choice)) return choice;
      if (seen.has(choice.lib.id)) continue;
      seen.add(choice.lib.id);
      secondaries.push(choice);
    }
  }

  const kept: IconEntry[] = [];
  const keptSecondary: Array<{ entry: IconEntry; choice: SecondaryChoice; rec: IconRecord }> = [];
  const dropped: string[] = [];
  const customSources = await readCustomSources(deps.store, previous);
  if (previous) {
    const byName = new Map(set.icons.map((i) => [i.name, i]));
    for (const entry of previous.icons) {
      if (entry.custom) continue;
      if (entry.set) {
        const choice = secondaries.find((c) => c.lib.id === entry.set);
        const rec = choice ? findIcon(choice.set, entry.name) : undefined;
        if (!choice || !rec || rec.svg[choice.style] === undefined) {
          dropped.push(`${entry.set}:${entry.name}`);
          continue;
        }
        const file = relative(deps.store, secondaryIconFile(deps.store, choice.lib.id, choice.style, entry.name));
        keptSecondary.push({ entry: { ...entry, style: choice.style, file }, choice, rec });
        continue;
      }
      const wanted = entry.style === previous.style ? style.id : entry.style === previous.activeStyle ? result.activeStyle : undefined;
      const rec = byName.get(entry.name);
      if (previous.library !== lib.id || !wanted || !rec || rec.svg[wanted] === undefined) {
        dropped.push(iconLabel(entry.name, entry.style, previous.style));
        continue;
      }
      kept.push({ ...entry, style: wanted, file: relative(deps.store, iconFile(deps.store, wanted, entry.name)) });
    }
  }

  const credited = (l: IconLibrary, status: string) =>
    status === "attribution" || status === "approved"
      ? [{ set: l.name, id: l.id, license: l.license.id, ...(l.license.url ? { licenseUrl: l.license.url } : {}), homepage: l.homepage }]
      : [];
  const credits = [credited(lib, license.status), ...secondaries.map((c) => credited(c.lib, c.license.status))].flat();
  await resetIconsDir(deps.store, set.license || `${lib.name}: ${lib.license.id}\n`, credits.length > 0 ? credits : undefined);
  for (const c of secondaries) {
    const dir = path.join(deps.store.designDir, "icons", c.lib.id);
    await fsPromises.mkdir(dir, { recursive: true });
    await fsPromises.writeFile(path.join(dir, "LICENSE.txt"), c.set.license || `${c.lib.name}: ${c.lib.license.id}\n`, "utf-8");
  }
  const byName = new Map(set.icons.map((i) => [i.name, i]));
  for (const entry of kept) {
    const rec = byName.get(entry.name) as IconRecord;
    const abs = path.join(deps.store.root, entry.file);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, renderIcon(lib, rec, entry.style, strokeWidth) + "\n", "utf-8");
  }
  for (const { entry, choice, rec } of keptSecondary) {
    const abs = path.join(deps.store.root, entry.file);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, renderIcon(choice.lib, rec, choice.style, choice.strokeWidth) + "\n", "utf-8");
    kept.push(entry);
  }

  const styles = snapshot(lib, [style.id, result.activeStyle]);
  const choice = { library: lib.id, style: style.id, activeStyle: result.activeStyle, strokeWidth, styles };
  const carried = await carryCustomIcons(deps.store, previous, customSources, choice, (wanted) => libraryReference(lib, set, wanted));
  kept.push(...carried.kept);
  const customDropped = carried.dropped;

  const secondary: IconSecondarySet[] = secondaries.map((c) => ({
    library: c.lib.id,
    ...(c.lib.origin === "iconify" || c.lib.origin === "upload" ? { origin: c.lib.origin } : {}),
    name: c.lib.name,
    style: c.style,
    strokeWidth: c.strokeWidth,
    source: {
      package: c.lib.source.package,
      version: c.lib.source.version,
      ...(c.lib.origin === "iconify" ? { tarball: c.lib.source.tarball, integrity: c.lib.source.integrity } : {}),
    },
    styles: snapshot(c.lib, [c.style]),
    license: c.lib.license.id,
    licenseStatus: c.license.status,
    ...(c.lib.license.url ? { licenseUrl: c.lib.license.url } : {}),
    ...(c.license.obligations.length > 0 ? { obligations: c.license.obligations } : {}),
    match: c.match.checks.map((check) => check.message),
  }));

  const file: IconsFile = {
    version: 1,
    library: lib.id,
    ...(lib.origin === "iconify" || lib.origin === "upload" ? { origin: lib.origin } : {}),
    name: lib.name,
    style: style.id,
    ...(result.activeStyle ? { activeStyle: result.activeStyle } : {}),
    strokeWidth,
    sizes: args.sizes && args.sizes.length > 0 ? [...new Set(args.sizes)].sort((a, b) => a - b) : DEFAULT_SIZES,
    source: {
      package: lib.source.package,
      version: lib.source.version,
      ...(lib.origin === "iconify" ? { tarball: lib.source.tarball, integrity: lib.source.integrity } : {}),
    },
    styles,
    license: lib.license.id,
    licenseStatus: license.status,
    ...(lib.license.url ? { licenseUrl: lib.license.url } : {}),
    ...(license.obligations.length > 0 ? { obligations: license.obligations } : {}),
    score: result.score,
    verdict: result.verdict,
    reasons: result.reasons,
    rationale: args.rationale.trim(),
    ...(secondary.length > 0 ? { secondary } : {}),
    icons: kept,
    setAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  await deps.store.writeIcons(file);
  if (kept.length > 0) await writeSprite(deps.store, file);
  const gated = [lib, ...secondaries.map((c) => c.lib)].some((l) => l.origin === "iconify" || l.origin === "upload");
  if (gated) await deps.store.writeIconLicenseRequest(null);

  const warn = result.verdict === "warn" ? ` Warning: scored ${result.score} (warn); say why in the rationale.` : "";
  const dropNote =
    (dropped.length > 0 ? ` Dropped ${plural(dropped.length, "icon")} not in the new style: ${dropped.join(", ")}; add replacements with icons_add.` : "") +
    (customDropped.length > 0
      ? ` Dropped ${plural(customDropped.length, "custom icon")} that break the new style: ${customDropped.map((d) => d.name).join(", ")}; redraw them with icons_create.`
      : "");
  const secondaryNote =
    secondaries.length > 0
      ? ` Secondary: ${secondaries.map((c) => `${c.lib.name} ${c.style} at ${c.strokeWidth}px`).join(", ")}, matched on ${secondaries[0]?.match.checks.map((ch) => ch.measure).join(", ")}; add their icons as "set:name".`
      : "";
  return {
    ok: true,
    summary: `Icons set: ${lib.name} ${style.id}${result.activeStyle ? ` with ${result.activeStyle} for active states` : ""}, ${strokeWidth}px line. Score ${result.score} (${result.verdict}).${warn}${strokeNote}${secondaryNote}${dropNote} Add icons with icons_add.`,
    data: {
      library: lib.id,
      style: style.id,
      ...(result.activeStyle ? { activeStyle: result.activeStyle } : {}),
      strokeWidth,
      sizes: file.sizes,
      score: result.score,
      verdict: result.verdict,
      reasons: result.reasons,
      license: {
        id: lib.license.id,
        status: license.status,
        notes: lib.license.notes,
        file: "design/icons/LICENSE.txt",
        ...(license.status === "attribution" || license.status === "approved" ? { credits: "design/icons/credits.json" } : {}),
      },
      ...(lib.origin === "iconify" ? { source: { package: lib.source.package, version: lib.source.version, pinned: true } } : {}),
      ...(lib.origin === "upload" ? { source: { folder: lib.source.package, version: lib.source.version } } : {}),
      packages: lib.packages,
      ...(secondary.length > 0
        ? { secondary: secondary.map((s) => ({ library: s.library, style: s.style, strokeWidth: s.strokeWidth, license: s.license, licenseStatus: s.licenseStatus, match: s.match })) }
        : {}),
      kept: kept.map((k) => (k.set ? `${k.set}:${k.name}` : iconLabel(k.name, k.style, style.id))),
      ...(dropped.length > 0 ? { dropped } : {}),
      ...(customDropped.length > 0 ? { customDropped } : {}),
    },
  };
}

// ---------- icons_add ----------

export interface AddIconRequest {
  /** Icon name; "set:name" picks a secondary set. */
  name: string;
  style?: string;
  usage?: string;
  /** Secondary set to take the icon from. */
  set?: string;
}

/** Splits "set:name" into the set and the name; a plain name or the primary's prefix stays in the primary. */
function requestSet(file: IconsFile, req: AddIconRequest): { set?: string; name: string } {
  const colon = req.name.indexOf(":");
  const prefix = colon > 0 ? req.name.slice(0, colon).trim().toLowerCase() : undefined;
  const name = prefix !== undefined ? req.name.slice(colon + 1) : req.name;
  const set = req.set?.trim().toLowerCase() ?? prefix;
  return set === undefined || set === file.library ? { name } : { set, name };
}

function findIcon(set: IconSet, name: string): IconRecord | undefined {
  const needle = name.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return set.icons.find((i) => i.name === needle);
}

export async function addIcons(deps: IconToolDeps, requests: AddIconRequest[]): Promise<ToolOutcome> {
  const file = await deps.store.readIcons();
  if (!file) return fail("no icon library chosen yet.", "Call icons_libraries, then icons_set.");
  if (requests.length === 0) return fail("no icon names given.", 'Pass names, for example ["house", "search"].');
  if (file.origin === "custom") {
    return fail(
      `${file.name ?? "the custom set"} is a custom set; it has no library icons to add.`,
      "Draw each icon with icons_create. An icon already drawn is in design/icons.json; inline its file."
    );
  }
  const resolved = await resolveLibrary(deps, file.library, pinnedFor(file, file.library));
  if (!("library" in resolved)) return resolved;
  const { library: lib, set } = resolved;
  const added: Array<{ name: string; style: string; set?: string; file: string; svg: string }> = [];
  const missing: Array<{ name: string; style: string; reason: string; suggestions: string[] }> = [];
  /** Secondary icons added although the primary has the same name. */
  const primaryHas: Array<{ added: string; primary: string }> = [];
  const entryKey = (e: Pick<IconEntry, "name" | "style" | "set">) => `${e.set ?? ""}:${e.name}|${e.style}`;
  const entries = new Map(file.icons.map((e) => [entryKey(e), e]));
  const loaded = new Map<string, ResolvedLibrary | Extract<ToolOutcome, { ok: false }>>();
  const secondaryLib = async (id: string) => {
    if (!loaded.has(id)) loaded.set(id, await resolveLibrary(deps, id, pinnedFor(file, id)));
    return loaded.get(id) as ResolvedLibrary | Extract<ToolOutcome, { ok: false }>;
  };
  /** Secondary icons with this name, or near it, as "set:name". */
  const secondaryHits = async (name: string): Promise<{ exact: string[]; near: string[] }> => {
    const exact: string[] = [];
    const near: string[] = [];
    for (const sec of file.secondary ?? []) {
      const r: ResolvedLibrary | Extract<ToolOutcome, { ok: false }> = await secondaryLib(sec.library);
      if (!("library" in r)) continue;
      const pool = r.set.icons.filter((i) => i.svg[sec.style] !== undefined);
      const rec = findIcon(r.set, name);
      if (rec && rec.svg[sec.style] !== undefined) exact.push(`${sec.library}:${rec.name}`);
      else near.push(...matchIcons(pool, name, 3).map((m) => `${sec.library}:${m.name}`));
    }
    return { exact, near };
  };

  for (const request of requests) {
    const target = requestSet(file, request);
    if (target.set !== undefined) {
      const label = `${target.set}:${target.name}`;
      const sec: IconSecondarySet | undefined = file.secondary?.find((x) => x.library === target.set);
      const style = request.style === undefined || request.style === file.style ? (sec?.style ?? file.style) : request.style;
      if (!sec) {
        const listed = (file.secondary ?? []).map((x) => x.library).join(", ");
        missing.push({ name: label, style, reason: `${target.set} is not a secondary set (${listed ? `listed: ${listed}` : "none listed"}); add it with icons_set secondary`, suggestions: [] });
        continue;
      }
      if (style !== sec.style) {
        missing.push({ name: label, style, reason: `secondary sets give only their matched style "${sec.style}"`, suggestions: [] });
        continue;
      }
      const r: ResolvedLibrary | Extract<ToolOutcome, { ok: false }> = await secondaryLib(sec.library);
      if (!("library" in r)) return r;
      const rec = findIcon(r.set, target.name);
      if (!rec || rec.svg[style] === undefined) {
        const pool = r.set.icons.filter((i) => i.svg[style] !== undefined);
        missing.push({
          name: label,
          style,
          reason: rec ? `no "${style}" version` : `not in ${r.library.name}`,
          suggestions: matchIcons(pool, target.name, 5).map((m) => `${sec.library}:${m.name}`),
        });
        continue;
      }
      const svg = renderIcon(r.library, rec, style, sec.strokeWidth);
      const abs = secondaryIconFile(deps.store, sec.library, style, rec.name);
      await fsPromises.mkdir(path.dirname(abs), { recursive: true });
      await fsPromises.writeFile(abs, svg + "\n", "utf-8");
      const rel = relative(deps.store, abs);
      const entry: IconEntry = { name: rec.name, style, set: sec.library, file: rel, ...(request.usage ? { usage: request.usage } : {}) };
      entries.set(entryKey(entry), entry);
      added.push({ name: rec.name, style, set: sec.library, file: rel, svg });
      const own = findIcon(set, rec.name);
      if (own && own.svg[file.style] !== undefined) primaryHas.push({ added: `${sec.library}:${rec.name}`, primary: own.name });
      continue;
    }
    const req = { ...request, name: target.name };
    const style = req.style ?? file.style;
    if (style !== file.style && style !== file.activeStyle) {
      missing.push({
        name: req.name,
        style,
        reason: `style "${style}" is not the chosen style (${file.style}${file.activeStyle ? ` or ${file.activeStyle}` : ""})`,
        suggestions: [],
      });
      continue;
    }
    const rec = findIcon(set, req.name);
    if (!rec || rec.svg[style] === undefined) {
      const pool = set.icons.filter((i) => i.svg[style] !== undefined);
      const hits = style === file.style ? await secondaryHits(req.name) : { exact: [], near: [] };
      const base = rec ? `no "${style}" version (has ${Object.keys(rec.svg).join(", ")})` : `not in ${lib.name}`;
      missing.push({
        name: req.name,
        style,
        reason: hits.exact.length > 0 ? `${base}; add ${hits.exact.map((h) => `"${h}"`).join(" or ")} from a secondary set` : base,
        suggestions: [...hits.exact, ...matchIcons(pool, req.name, 5).map((m) => m.name), ...hits.near],
      });
      continue;
    }
    const svg = renderIcon(lib, rec, style, file.strokeWidth);
    const abs = iconFile(deps.store, style, rec.name);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, svg + "\n", "utf-8");
    const rel = relative(deps.store, abs);
    const entry: IconEntry = { name: rec.name, style, file: rel, ...(req.usage ? { usage: req.usage } : {}) };
    entries.set(entryKey(entry), entry);
    added.push({ name: rec.name, style, file: rel, svg });
  }

  if (added.length === 0) {
    return fail(
      `no icons added: ${missing.map((m) => `${m.name} (${m.reason}${m.suggestions.length ? `; try ${m.suggestions.join(", ")}` : ""})`).join("; ")}.`,
      "Call icons_search to find the names, then icons_add again."
    );
  }

  const next: IconsFile = {
    ...file,
    icons: [...entries.values()].sort((a, b) => (a.set ?? "").localeCompare(b.set ?? "") || a.name.localeCompare(b.name) || a.style.localeCompare(b.style)),
  };
  await deps.store.writeIcons(next);
  await writeSprite(deps.store, next);

  return {
    ok: true,
    summary: `Added ${plural(added.length, "icon")} from ${[...new Set(added.map((a) => (a.set ? (file.secondary?.find((x) => x.library === a.set)?.name ?? a.set) : lib.name)))].join(", ")}${missing.length > 0 ? `; ${missing.length} not found: ${missing.map((m) => iconLabel(m.name, m.style, file.style)).join(", ")}` : ""}.${primaryHas.length > 0 ? ` ${lib.name} has ${primaryHas.map((p) => `"${p.primary}"`).join(", ")} too: the primary stays the default for every concept it covers, so use ${primaryHas.length === 1 ? "it" : "those"} instead of ${primaryHas.map((p) => p.added).join(", ")}.` : ""} Inline the returned svg in component html and size it with a size.icon token.`,
    data: {
      added,
      ...(missing.length > 0 ? { missing } : {}),
      ...(primaryHas.length > 0 ? { primaryHas } : {}),
      sprite: "design/icons/sprite.svg",
      total: next.icons.length,
    },
  };
}

// ---------- icons_create ----------

export interface CreateIconArgs {
  name: string;
  /** The drawing; one of svg and shapes. */
  svg?: string;
  /** Primitives built into SVG in the set's style; one of svg and shapes. */
  shapes?: IconShape[];
  style?: string;
  description: string;
  queries: string[];
  basedOn?: string;
  usage?: string;
}

const MIN_QUERIES = 2;
const MIN_DESCRIPTION = 10;
const MAX_NAME = 40;

function slug(text: string): string {
  return text.trim().toLowerCase().replace(/[\s_]+/g, "-");
}

export async function createIcon(deps: IconToolDeps, args: CreateIconArgs): Promise<ToolOutcome> {
  const file = await deps.store.readIcons();
  if (!file) return fail("no icon library chosen yet.", "Call icons_libraries, then icons_set; custom icons follow the chosen style.");
  // A custom set has no library: nothing to search first, and its own approved icons are the reference.
  const customSet = file.origin === "custom";
  let source: ResolvedLibrary | undefined;
  if (!customSet) {
    const resolved = await resolveLibrary(deps, file.library, pinnedFor(file, file.library));
    if (!("library" in resolved)) return resolved;
    source = resolved;
  }
  const setName = source?.library.name ?? file.name ?? "The custom set";

  const name = slug(args.name);
  if (!CUSTOM_ICON_NAME.test(name) || name.length > MAX_NAME) {
    return fail(`"${args.name}" is not a valid icon name.`, `Use lowercase words joined by hyphens, at most ${MAX_NAME} characters, for example "invoice-overdue".`);
  }
  const style = args.style ?? file.style;
  if (style !== file.style && style !== file.activeStyle) {
    return fail(
      `style "${style}" is not the chosen style.`,
      `Use "${file.style}"${file.activeStyle ? ` or the active style "${file.activeStyle}"` : ""}.`
    );
  }
  const base = customSpecFor(file, style);
  if (!base) {
    return fail(
      `custom icons cannot use the ${setName} "${style}" style; only stroke and fill styles can be drawn to the rules.`,
      "Pick the closest library icon with icons_search, or choose a stroke or fill style with icons_set."
    );
  }
  if (args.description.trim().length < MIN_DESCRIPTION) {
    return fail("description is too short.", "Describe what the icon depicts and the metaphor, for example \"Document with a clock badge at the lower right: invoice past due\".");
  }
  const given = [...new Set(args.queries.map((q) => q.trim()).filter(Boolean))];
  const queries = customSet && given.length === 0 ? [name] : given;
  if (!customSet && queries.length < MIN_QUERIES) {
    return fail(
      `searched ${plural(queries.length, "term")}; custom icons need at least ${MIN_QUERIES}.`,
      `Call icons_search for the concept and at least one synonym or metaphor, then pass those terms as queries.`
    );
  }

  const searched: Record<string, string[]> = {};
  if (source) {
    const { library: lib, set } = source;
    const pool = set.icons.filter((i) => i.svg[style] !== undefined);
    if (set.icons.some((i) => i.name === name)) {
      return fail(`${lib.name} already has an icon named "${name}".`, `Call icons_add with "${name}" instead of drawing it.`);
    }
    for (const q of queries) {
      const exact = pool.find((i) => i.name === slug(q));
      if (exact) {
        return fail(
          `${lib.name} has "${exact.name}" in the ${style} style for the query "${q}".`,
          `Call icons_add with "${exact.name}". Draw a custom icon only for a concept the library does not cover.`
        );
      }
      searched[q] = matchIcons(pool, q, 3).map((m) => m.name);
    }
    if (args.basedOn !== undefined && !pool.some((i) => i.name === args.basedOn)) {
      return fail(`basedOn "${args.basedOn}" is not a ${lib.name} ${style} icon.`, "Pass the exact name of the library icon the drawing extends, or leave basedOn out.");
    }
  } else if (args.basedOn !== undefined && !file.icons.some((e) => e.custom && e.name === args.basedOn)) {
    return fail(`basedOn "${args.basedOn}" is not an icon in ${setName}.`, "Pass the name of a drawn icon the new one extends, or leave basedOn out.");
  }
  const existing = file.icons.find((e) => e.name === name && e.style === style);
  if (existing && !existing.custom) {
    return fail(`"${name}" is already a library icon in design/icons.json.`, "Pick another name for the custom icon.");
  }

  let drawing: string;
  let built: string[] = [];
  if (args.svg !== undefined && args.svg.trim().length > 0) {
    drawing = args.svg;
  } else if (args.shapes !== undefined && args.shapes.length > 0) {
    try {
      const result = buildIconSvg(args.shapes, base);
      drawing = result.svg;
      built = result.notes;
    } catch (err: unknown) {
      return fail(err instanceof Error ? err.message : String(err), "Draw the icon with closed shapes, or pass svg.");
    }
  } else {
    return fail("pass svg or shapes.", 'Pass shapes such as [{"shape": "circle"}, {"shape": "polyline", "points": [[12, 7], [12, 12], [15, 15]]}], or the SVG.');
  }

  const reference = source ? libraryReference(source.library, source.set, style) : await customSetReferenceFor(deps.store, file, base);
  const spec: CustomIconSpec = { ...base, ...(reference ? { reference } : {}) };
  const check = checkCustomIcon(drawing, spec, name);
  if (!check.ok) {
    const errors = check.issues.filter((i) => i.severity === "error");
    return {
      ...fail(
        `the drawing breaks ${plural(errors.length, "style rule")}:${describeIssues(errors)}`,
        args.svg === undefined
          ? `Fix every issue and call icons_create again with adjusted shapes. Built from your shapes: ${drawing}`
          : "Fix every issue and call icons_create again. See the custom icon rules in references/icons.md."
      ),
      issues: errors,
    };
  }

  const svg = finalizeCustom(drawing, name);
  const abs = customFile(deps.store, style, name);
  await fsPromises.mkdir(path.dirname(abs), { recursive: true });
  await fsPromises.writeFile(abs, svg + "\n", "utf-8");
  const rel = relative(deps.store, abs);
  const entry: IconEntry = {
    name,
    style,
    file: rel,
    ...(args.usage ? { usage: args.usage } : {}),
    custom: {
      description: args.description.trim(),
      queries,
      ...(args.basedOn ? { basedOn: args.basedOn } : {}),
      createdAt: (deps.now?.() ?? new Date()).toISOString(),
      ...metricsOf(check, reference),
    },
  };
  const next: IconsFile = {
    ...file,
    icons: [...file.icons.filter((e) => !(e.name === name && e.style === style)), entry].sort(
      (a, b) => a.name.localeCompare(b.name) || a.style.localeCompare(b.style)
    ),
  };
  await deps.store.writeIcons(next);
  await writeSprite(deps.store, next);

  const warnings = check.issues.filter((i) => i.severity === "warning");
  return {
    ok: true,
    summary: `${existing ? "Redrew" : "Created"} custom icon "${name}" (${style}). It passed the ${setName} style rules${warnings.length > 0 ? ` with ${plural(warnings.length, "warning")}` : ""} and is flagged for review on the canvas Icons board. Inline the returned svg.`,
    data: {
      name,
      style,
      file: rel,
      svg,
      measure: {
        ink: check.measure.ink,
        extent: round2(check.measure.extent),
        ...(check.ink
          ? {
              coverage: round2(check.ink.coverage),
              balance: check.ink.centroid ? check.ink.centroid.map(round2) : null,
              minGap: check.ink.minGap === null ? null : round2(check.ink.minGap),
            }
          : {}),
        ...(reference
          ? {
              library: {
                extent: round2(reference.extent),
                ...(reference.coverage ? { coverage: [round2(reference.coverage.min), round2(reference.coverage.max)] } : {}),
                ...(reference.segments !== undefined ? { segments: reference.segments } : {}),
              },
            }
          : {}),
      },
      searched,
      ...(warnings.length > 0 ? { warnings: warnings.map((w) => `${w.rule}: ${w.message}`) } : {}),
      ...(built.length > 0 ? { built } : {}),
    },
  };
}
