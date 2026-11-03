import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { FontClass, IconBrief, IconEntry, IconLibrary, IconsFile } from "@design-agent/rules";
import {
  buildSprite,
  getIconLibraries,
  getIconLibrary,
  getIconStyle,
  normalizeSvg,
  rankIconLibraries,
  scoreIconLibrary,
} from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import type { IconRecord, IconSet } from "./adapters.js";
import type { LoadIconSet } from "./source.js";

export type ToolOutcome =
  | { ok: true; summary: string; data: Record<string, unknown> }
  | { ok: false; error: string; instruction: string };

export interface IconToolDeps {
  store: DesignStore;
  loadSet: LoadIconSet;
  /** Classes of the selected heading and body fonts. */
  fontClasses?: () => Promise<FontClass[]>;
  now?: () => Date;
}

const DEFAULT_SIZES = [16, 20, 24];

function fail(error: string, instruction: string): ToolOutcome {
  return { ok: false, error, instruction };
}

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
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

// ---------- icons_libraries ----------

export async function listIconLibraries(deps: IconToolDeps, brief: IconBrief, limit = 7): Promise<ToolOutcome> {
  const full = await briefFromDesign(deps, brief);
  const ranked = rankIconLibraries(full).slice(0, limit);
  const byId = new Map(getIconLibraries().map((l) => [l.id, l]));
  const libraries = ranked.map((r) => {
    const lib = byId.get(r.library) as IconLibrary;
    return {
      ...r,
      license: lib.license.id,
      styles: lib.styles.map((s) => `${s.id} (${s.kind}, ${s.corners}, ${s.strokeWidth}px, ${s.count})`),
      packages: lib.packages,
      notes: lib.notes,
    };
  });
  const top = ranked[0];
  return {
    ok: true,
    summary: `Ranked ${plural(ranked.length, "icon library")}.${top ? ` Top: ${top.name} ${top.style} (${top.score}, ${top.verdict}).` : ""} Check coverage with icons_search before icons_set.`,
    data: { brief: full, libraries },
  };
}

// ---------- icons_search ----------

export interface IconMatch {
  name: string;
  score: number;
  styles: string[];
  tags: string[];
  category?: string;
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
}

export async function searchIcons(deps: IconToolDeps, args: SearchIconsArgs): Promise<ToolOutcome> {
  const chosen = await deps.store.readIcons();
  const ids = args.libraries && args.libraries.length > 0 ? args.libraries : chosen ? [chosen.library] : [];
  if (ids.length === 0) {
    return fail("no icon library chosen yet.", 'Pass "libraries" (for example ["lucide", "tabler"]) or call icons_set first.');
  }
  const libraries: IconLibrary[] = [];
  for (const id of ids) {
    const lib = getIconLibrary(id);
    if (!lib) {
      return fail(
        `unknown icon library "${id}".`,
        `Use one of: ${getIconLibraries()
          .map((l) => l.id)
          .join(", ")}.`
      );
    }
    libraries.push(lib);
  }
  const limit = args.limit ?? (args.queries.length > 1 ? 3 : 10);
  const results: Record<string, Record<string, IconMatch[]>> = {};
  const misses: string[] = [];
  for (const lib of libraries) {
    const set = await deps.loadSet(lib);
    const style = args.style ?? (chosen?.library === lib.id ? chosen.style : undefined);
    const pool = style ? set.icons.filter((i) => i.svg[style] !== undefined) : set.icons;
    const perQuery: Record<string, IconMatch[]> = {};
    for (const q of args.queries) {
      const found = matchIcons(pool, q, limit);
      perQuery[q] = found;
      if (found.length === 0) misses.push(`${lib.id}: "${q}"`);
    }
    results[lib.id] = perQuery;
  }
  const total = Object.values(results).reduce((n, r) => n + Object.values(r).reduce((m, l) => m + l.length, 0), 0);
  return {
    ok: true,
    summary: `Found ${plural(total, "icon")} for ${plural(args.queries.length, "query")} in ${libraries.map((l) => l.id).join(", ")}.${misses.length > 0 ? ` No match: ${misses.join("; ")}.` : ""}`,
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
}

function iconFile(store: DesignStore, style: string, name: string): string {
  return path.join(store.designDir, "icons", style, `${name}.svg`);
}

function relative(store: DesignStore, abs: string): string {
  return path.relative(store.root, abs).split(path.sep).join("/");
}

function renderIcon(lib: IconLibrary, rec: IconRecord, style: string, strokeWidth: number): string {
  const raw = rec.svg[style];
  if (raw === undefined) throw new Error(`"${rec.name}" has no "${style}" style`);
  const meta = getIconStyle(lib, style);
  return normalizeSvg(raw, {
    library: lib.id,
    name: rec.name,
    adjustable: meta?.strokeAdjustable ?? false,
    strokeWidth,
  });
}

async function writeSprite(store: DesignStore, file: IconsFile): Promise<void> {
  const entries = await Promise.all(
    file.icons.map(async (e) => ({
      id: e.style === file.style ? `icon-${e.name}` : `icon-${e.name}-${e.style}`,
      svg: await fsPromises.readFile(path.join(store.root, e.file), "utf-8"),
    }))
  );
  await fsPromises.writeFile(path.join(store.designDir, "icons", "sprite.svg"), buildSprite(entries), "utf-8");
}

export async function setIcons(deps: IconToolDeps, args: SetIconsArgs): Promise<ToolOutcome> {
  const lib = getIconLibrary(args.library);
  if (!lib) {
    return fail(
      `unknown icon library "${args.library}".`,
      `Use one of: ${getIconLibraries()
        .map((l) => l.id)
        .join(", ")}.`
    );
  }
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

  const set = await deps.loadSet(lib);
  const previous = await deps.store.readIcons();
  const kept: IconEntry[] = [];
  const dropped: string[] = [];
  if (previous) {
    const byName = new Map(set.icons.map((i) => [i.name, i]));
    for (const entry of previous.icons) {
      const wanted = entry.style === previous.style ? style.id : entry.style === previous.activeStyle ? result.activeStyle : undefined;
      const rec = byName.get(entry.name);
      if (previous.library !== lib.id || !wanted || !rec || rec.svg[wanted] === undefined) {
        dropped.push(entry.name);
        continue;
      }
      kept.push({ ...entry, style: wanted, file: relative(deps.store, iconFile(deps.store, wanted, entry.name)) });
    }
  }

  const iconsDir = path.join(deps.store.designDir, "icons");
  await fsPromises.rm(iconsDir, { recursive: true, force: true });
  await fsPromises.mkdir(iconsDir, { recursive: true });
  await fsPromises.writeFile(path.join(iconsDir, "LICENSE.txt"), set.license || `${lib.name}: ${lib.license.id}\n`, "utf-8");
  const byName = new Map(set.icons.map((i) => [i.name, i]));
  for (const entry of kept) {
    const rec = byName.get(entry.name) as IconRecord;
    const abs = path.join(deps.store.root, entry.file);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, renderIcon(lib, rec, entry.style, strokeWidth) + "\n", "utf-8");
  }

  const file: IconsFile = {
    version: 1,
    library: lib.id,
    style: style.id,
    ...(result.activeStyle ? { activeStyle: result.activeStyle } : {}),
    strokeWidth,
    sizes: args.sizes && args.sizes.length > 0 ? [...new Set(args.sizes)].sort((a, b) => a - b) : DEFAULT_SIZES,
    source: { package: lib.source.package, version: lib.source.version },
    license: lib.license.id,
    score: result.score,
    verdict: result.verdict,
    reasons: result.reasons,
    rationale: args.rationale.trim(),
    icons: kept,
    setAt: (deps.now?.() ?? new Date()).toISOString(),
  };
  await deps.store.writeIcons(file);
  if (kept.length > 0) await writeSprite(deps.store, file);

  const warn = result.verdict === "warn" ? ` Warning: scored ${result.score} (warn); say why in the rationale.` : "";
  const dropNote = dropped.length > 0 ? ` Dropped ${plural(dropped.length, "icon")} not in the new style: ${dropped.join(", ")}; add replacements with icons_add.` : "";
  return {
    ok: true,
    summary: `Icons set: ${lib.name} ${style.id}${result.activeStyle ? ` with ${result.activeStyle} for active states` : ""}, ${strokeWidth}px line. Score ${result.score} (${result.verdict}).${warn}${strokeNote}${dropNote} Add icons with icons_add.`,
    data: {
      library: lib.id,
      style: style.id,
      ...(result.activeStyle ? { activeStyle: result.activeStyle } : {}),
      strokeWidth,
      sizes: file.sizes,
      score: result.score,
      verdict: result.verdict,
      reasons: result.reasons,
      license: { id: lib.license.id, notes: lib.license.notes, file: "design/icons/LICENSE.txt" },
      packages: lib.packages,
      kept: kept.map((k) => k.name),
      ...(dropped.length > 0 ? { dropped } : {}),
    },
  };
}

// ---------- icons_add ----------

export interface AddIconRequest {
  name: string;
  style?: string;
  usage?: string;
}

function findIcon(set: IconSet, name: string): IconRecord | undefined {
  const needle = name.trim().toLowerCase().replace(/[\s_]+/g, "-");
  return set.icons.find((i) => i.name === needle);
}

export async function addIcons(deps: IconToolDeps, requests: AddIconRequest[]): Promise<ToolOutcome> {
  const file = await deps.store.readIcons();
  if (!file) return fail("no icon library chosen yet.", "Call icons_libraries, then icons_set.");
  const lib = getIconLibrary(file.library);
  if (!lib) return fail(`design/icons.json names unknown library "${file.library}".`, "Call icons_set again.");
  if (requests.length === 0) return fail("no icon names given.", 'Pass names, for example ["house", "search"].');

  const set = await deps.loadSet(lib);
  const added: Array<{ name: string; style: string; file: string; svg: string }> = [];
  const missing: Array<{ name: string; reason: string; suggestions: string[] }> = [];
  const entries = new Map(file.icons.map((e) => [`${e.name}|${e.style}`, e]));

  for (const req of requests) {
    const style = req.style ?? file.style;
    if (style !== file.style && style !== file.activeStyle) {
      missing.push({
        name: req.name,
        reason: `style "${style}" is not the chosen style (${file.style}${file.activeStyle ? ` or ${file.activeStyle}` : ""})`,
        suggestions: [],
      });
      continue;
    }
    const rec = findIcon(set, req.name);
    if (!rec || rec.svg[style] === undefined) {
      const pool = set.icons.filter((i) => i.svg[style] !== undefined);
      missing.push({
        name: req.name,
        reason: rec ? `no "${style}" version (has ${Object.keys(rec.svg).join(", ")})` : `not in ${lib.name}`,
        suggestions: matchIcons(pool, req.name, 5).map((m) => m.name),
      });
      continue;
    }
    const svg = renderIcon(lib, rec, style, file.strokeWidth);
    const abs = iconFile(deps.store, style, rec.name);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, svg + "\n", "utf-8");
    const rel = relative(deps.store, abs);
    entries.set(`${rec.name}|${style}`, { name: rec.name, style, file: rel, ...(req.usage ? { usage: req.usage } : {}) });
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
    icons: [...entries.values()].sort((a, b) => a.name.localeCompare(b.name) || a.style.localeCompare(b.style)),
  };
  await deps.store.writeIcons(next);
  await writeSprite(deps.store, next);

  return {
    ok: true,
    summary: `Added ${plural(added.length, "icon")} from ${lib.name}${missing.length > 0 ? `; ${missing.length} not found: ${missing.map((m) => m.name).join(", ")}` : ""}. Inline the returned svg in component html and size it with a size.icon token.`,
    data: {
      added,
      ...(missing.length > 0 ? { missing } : {}),
      sprite: "design/icons/sprite.svg",
      total: next.icons.length,
    },
  };
}
