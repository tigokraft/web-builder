import { toOklchCss } from "@design-agent/rules";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { IconLicensePolicy, IconLicenseRequest, LogoEntry, LogoSource, LogoSourceId, LogosFile } from "@design-agent/rules";
import { LOGO_SOURCES, TRADEMARK_NOTE, getLogoSource, iconLicensePolicy, logoRef, svgDocument } from "@design-agent/rules";
import { licenseGate } from "../icons/license-gate.js";
import { matchIcons, type ToolOutcome } from "../icons/tools.js";
import type { IconRecord } from "../icons/adapters.js";
import type { DesignStore } from "../storage.js";
import type { LoadLogoSet, LogoRecord, LogoSet } from "./source.js";

export interface LogoToolDeps {
  store: DesignStore;
  loadLogos: LoadLogoSet;
  now?: () => Date;
}

/** Rendered height of a logo; mono logos are square, colour logos keep their proportions. */
const LOGO_HEIGHT = 24;

function fail(error: string, instruction: string): Extract<ToolOutcome, { ok: false }> {
  return { ok: false, error, instruction };
}

function plural(n: number, word: string): string {
  if (n === 1) return `${n} ${word}`;
  return `${n} ${/[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
}

function sourcesOf(ids: string[] | undefined): LogoSource[] | Extract<ToolOutcome, { ok: false }> {
  if (!ids || ids.length === 0) return [...LOGO_SOURCES];
  const out: LogoSource[] = [];
  for (const id of ids) {
    const source = getLogoSource(id);
    if (!source) return fail(`no logo source "${id}".`, `Use ${LOGO_SOURCES.map((s) => s.id).join(" or ")}.`);
    out.push(source);
  }
  return out;
}

/** A logo as matchIcons searches it: name, title words and aliases. */
function searchable(logo: LogoRecord): IconRecord {
  return { name: logo.name, tags: [logo.title.toLowerCase(), ...logo.aliases.map((a) => a.toLowerCase())], svg: {} };
}

function licenseOf(source: LogoSource, logo: LogoRecord): { id: string; url?: string } {
  if (!logo.license) return { id: source.license };
  const id = logo.license.type === "custom" ? "custom" : logo.license.type;
  return { id, ...(logo.license.url ? { url: logo.license.url } : {}) };
}

/** "mark" for SVG Logos names ending in -icon, "wordmark" for the rest; Simple Icons are marks. */
function variantOf(source: LogoSourceId, name: string): "mark" | "wordmark" {
  return source === "simple-icons" || name.endsWith("-icon") ? "mark" : "wordmark";
}

function findLogo(set: LogoSet, name: string): LogoRecord | undefined {
  const needle = name.trim().toLowerCase();
  return set.logos.find((l) => l.name === needle) ?? set.logos.find((l) => l.aliases.some((a) => a.toLowerCase() === needle));
}

export interface SearchLogosArgs {
  queries: string[];
  sources?: string[];
  limit?: number;
  includeSvg?: boolean;
}

export async function searchLogos(deps: LogoToolDeps, args: SearchLogosArgs): Promise<ToolOutcome> {
  const sources = sourcesOf(args.sources);
  if (!Array.isArray(sources)) return sources;
  const limit = Math.min(args.limit ?? (args.queries.length > 1 ? 3 : 8), 20);
  const results: Record<string, Record<string, Array<Record<string, unknown>>>> = {};
  const misses: string[] = [];
  for (const source of sources) {
    const set = await deps.loadLogos(source);
    const byName = new Map(set.logos.map((l) => [l.name, l]));
    const pool = set.logos.map(searchable);
    const perQuery: Record<string, Array<Record<string, unknown>>> = {};
    for (const q of args.queries) {
      perQuery[q] = matchIcons(pool, q, limit).map((m) => {
        const logo = byName.get(m.name) as LogoRecord;
        const license = licenseOf(source, logo);
        return {
          ref: logoRef({ source: source.id, name: logo.name }),
          title: logo.title,
          variant: variantOf(source.id, logo.name),
          width: logo.width,
          height: logo.height,
          ...(logo.hex ? { color: toOklchCss(`#${logo.hex}`) ?? `#${logo.hex}` } : {}),
          license: license.id,
          licenseStatus: iconLicensePolicy(license.id, license.id).status,
          ...(args.includeSvg ? { svg: logo.svg } : {}),
        };
      });
      if (perQuery[q].length === 0) misses.push(`${source.id}: "${q}"`);
    }
    results[source.id] = perQuery;
  }
  const total = Object.values(results).reduce((n, r) => n + Object.values(r).reduce((m, l) => m + l.length, 0), 0);
  return {
    ok: true,
    summary: `Found ${plural(total, "logo")} for ${plural(args.queries.length, "query")} in ${sources.map((s) => s.id).join(", ")}.${misses.length > 0 ? ` No match: ${misses.join("; ")}.` : ""} Add with logos_add by ref: simple-icons marks are one colour (currentColor or the brand color in oklch); logos keep their own colours, and names ending in -icon are the mark without the wordmark.`,
    data: { results, ...(misses.length > 0 ? { noMatch: misses } : {}) },
  };
}

export interface AddLogoRequest {
  /** "source:name", or a name looked up in simple-icons, then logos. */
  name: string;
  source?: string;
  /** The brand's spelling, when the source's title is off. */
  title?: string;
  usage?: string;
}

const SVG_HEX_COLOR_RE =
  /((?:fill|stroke|stop-color|flood-color|lighting-color|color)\s*(?:=\s*["']|:\s*))(#[0-9a-f]{3,8})\b/gi;

/** Rewrites hex colors in SVG color attributes and style declarations as `oklch()`. */
export function svgColorsToOklch(svg: string): string {
  return svg.replace(SVG_HEX_COLOR_RE, (_m, lead: string, hex: string) => `${lead}${toOklchCss(hex) ?? hex}`);
}

/** The logo as inline markup: its own viewBox, an accessible name, currentColor for mono logos, colors in oklch(). */
export function renderLogo(source: LogoSource, logo: LogoRecord, title: string): string {
  const open = logo.svg.match(/<svg\b[^>]*>/);
  const viewBox = open?.[0].match(/viewBox="([^"]*)"/)?.[1] ?? `0 0 ${logo.width} ${logo.height}`;
  const inner = svgColorsToOklch(logo.svg.slice((open?.index ?? 0) + (open?.[0].length ?? 0), logo.svg.lastIndexOf("</svg>")));
  const width = source.kind === "mono" ? LOGO_HEIGHT : Math.round((LOGO_HEIGHT * logo.width) / logo.height);
  return svgDocument(inner, {
    viewBox,
    width,
    height: LOGO_HEIGHT,
    ...(source.kind === "mono" ? { fill: "currentColor" } : {}),
    class: "logo",
    "data-logo": logoRef({ source: source.id, name: logo.name }),
    role: "img",
    "aria-label": title,
    focusable: "false",
  });
}

function logoFile(store: DesignStore, source: LogoSourceId, name: string): string {
  return path.join(store.designDir, "logos", source, `${name}.svg`);
}

/** design/logos/credits.json: every logo with its source, license and the trademark note. */
async function writeCredits(store: DesignStore, file: LogosFile): Promise<void> {
  const credits = {
    trademark: TRADEMARK_NOTE,
    logos: file.logos.map((l) => {
      const source = getLogoSource(l.source) as LogoSource;
      const pinned = file.sources[l.source];
      return {
        logo: l.title,
        ref: logoRef(l),
        source: `${source.name} (${pinned?.package ?? source.source.package}@${pinned?.version ?? source.source.version})`,
        license: l.license,
        ...(l.licenseUrl ? { licenseUrl: l.licenseUrl } : {}),
        ...(l.guidelines ? { guidelines: l.guidelines } : {}),
      };
    }),
  };
  const dir = path.join(store.designDir, "logos");
  await fsPromises.mkdir(dir, { recursive: true });
  await fsPromises.writeFile(path.join(dir, "credits.json"), JSON.stringify(credits, null, 2) + "\n", "utf-8");
}

/** Splits "source:name"; a plain name has no source. */
function parseRequest(req: AddLogoRequest): { source?: string; name: string } {
  const colon = req.name.indexOf(":");
  if (req.source) return { source: req.source, name: colon > 0 ? req.name.slice(colon + 1) : req.name };
  return colon > 0 ? { source: req.name.slice(0, colon), name: req.name.slice(colon + 1) } : { name: req.name };
}

export async function addLogos(deps: LogoToolDeps, requests: AddLogoRequest[]): Promise<ToolOutcome> {
  if (requests.length === 0) return fail("no logo names given.", 'Pass refs from logos_search, for example ["simple-icons:stripe", "logos:github-icon"].');
  const previous = await deps.store.readLogos();
  const entries = new Map((previous?.logos ?? []).map((l) => [logoRef(l), l]));
  const sources: LogosFile["sources"] = { ...(previous?.sources ?? {}) };
  const added: Array<Record<string, unknown>> = [];
  const passed = new Set<string>();
  /** Logos waiting on the user's license decision; the rest of the batch still lands. */
  const held: Array<{ name: string; error: string; instruction: string }> = [];
  const missing: Array<{ name: string; reason: string; suggestions: string[] }> = [];
  const now = (deps.now?.() ?? new Date()).toISOString();

  for (const req of requests) {
    const parsed = parseRequest(req);
    const candidates = parsed.source ? [getLogoSource(parsed.source)] : [getLogoSource("simple-icons"), getLogoSource("logos")];
    if (candidates.some((c) => c === undefined)) {
      missing.push({ name: req.name, reason: `no logo source "${parsed.source}"; use simple-icons or logos`, suggestions: [] });
      continue;
    }
    let found: { source: LogoSource; set: LogoSet; logo: LogoRecord } | undefined;
    const suggestions: string[] = [];
    for (const source of candidates as LogoSource[]) {
      const set = await deps.loadLogos(source);
      const logo = findLogo(set, parsed.name);
      if (logo) {
        found = { source, set, logo };
        break;
      }
      suggestions.push(...matchIcons(set.logos.map(searchable), parsed.name, 3).map((m) => `${source.id}:${m.name}`));
    }
    if (!found) {
      missing.push({ name: req.name, reason: `not in ${(candidates as LogoSource[]).map((c) => c.name).join(" or ")}`, suggestions });
      continue;
    }
    const { source, set, logo } = found;
    const ref = logoRef({ source: source.id, name: logo.name });
    const title = req.title?.trim() || logo.title;
    const license = licenseOf(source, logo);
    const policy: IconLicensePolicy =
      license.id === "custom"
        ? {
            status: "approval",
            commercial: true,
            reason: "the brand publishes its own terms for the logo",
            obligations: [`Follow the brand's logo terms${license.url ? ` at ${license.url}` : ""}.`],
          }
        : iconLicensePolicy(license.id, license.id);
    const request: IconLicenseRequest = {
      library: source.id,
      name: `${title} logo`,
      // The ref keeps each logo's approval apart.
      package: `${source.source.package}:${logo.name}`,
      version: set.version,
      license: license.id,
      ...(license.url ? { licenseUrl: license.url } : {}),
      reason: policy.reason,
      obligations: policy.obligations.map((o) => o.replace("design/icons/", "design/logos/")),
      requestedAt: now,
    };
    const gate = await licenseGate(deps.store, policy, request, {
      declined: `the user declined the ${license.id} license of the ${title} logo (${ref}).`,
      declinedFix: "Leave the logo out, try the other source, or name the brand in text.",
      pending: `the ${title} logo (${ref}) is licensed ${license.id}: ${policy.reason}. Using it needs the user's approval.`,
    });
    if (!gate.ok) {
      held.push({ name: ref, error: gate.error, instruction: gate.instruction });
      continue;
    }
    passed.add(request.package);

    const svg = renderLogo(source, logo, title);
    const abs = logoFile(deps.store, source.id, logo.name);
    await fsPromises.mkdir(path.dirname(abs), { recursive: true });
    await fsPromises.writeFile(abs, svg + "\n", "utf-8");
    const rel = path.relative(deps.store.root, abs).split(path.sep).join("/");
    const entry: LogoEntry = {
      name: logo.name,
      source: source.id,
      title,
      file: rel,
      width: logo.width,
      height: logo.height,
      ...(logo.hex ? { hex: logo.hex } : {}),
      license: license.id,
      licenseStatus: gate.status,
      ...(license.url ? { licenseUrl: license.url } : {}),
      ...(logo.guidelines ? { guidelines: logo.guidelines } : {}),
      ...(req.usage ? { usage: req.usage } : {}),
      addedAt: entries.get(ref)?.addedAt ?? now,
    };
    entries.set(ref, entry);
    sources[source.id] = { package: source.source.package, version: set.version, integrity: source.source.integrity };
    added.push({
      ref,
      title,
      variant: variantOf(source.id, logo.name),
      file: rel,
      svg,
      ...(logo.hex ? { color: toOklchCss(`#${logo.hex}`) ?? `#${logo.hex}` } : {}),
      license: license.id,
      licenseStatus: gate.status,
      ...(logo.guidelines ? { guidelines: logo.guidelines } : {}),
    });
  }

  if (added.length === 0 && held.length > 0) {
    const first = held[0] as (typeof held)[number];
    return fail(held.map((h) => h.error).join(" "), first.instruction);
  }
  if (added.length === 0) {
    return fail(
      `no logos added: ${missing.map((m) => `${m.name} (${m.reason}${m.suggestions.length ? `; try ${m.suggestions.join(", ")}` : ""})`).join("; ")}.`,
      "Call logos_search to find the refs, then logos_add again. Never draw a logo with icons_create."
    );
  }

  const file: LogosFile = {
    version: 1,
    sources,
    logos: [...entries.values()].sort((a, b) => logoRef(a).localeCompare(logoRef(b))),
    updatedAt: now,
  };
  await deps.store.writeLogos(file);
  await writeCredits(deps.store, file);
  const pending = await deps.store.readIconLicenseRequest();
  if (pending && passed.has(pending.package)) await deps.store.writeIconLicenseRequest(null);

  return {
    ok: true,
    summary: `Added ${plural(added.length, "logo")}${missing.length > 0 ? `; ${missing.length} not found: ${missing.map((m) => m.name).join(", ")}` : ""}.${held.length > 0 ? ` Waiting for license approval: ${held.map((h) => h.error).join(" ")} ${held[0]?.instruction}` : ""} Inline the returned svg; keep its proportions and colours (a mono logo takes the text colour, or its brand color in oklch). A marketing screen that shows logos needs a visible trademark line, for example: "${TRADEMARK_NOTE}"`,
    data: { added, ...(missing.length > 0 ? { missing } : {}), ...(held.length > 0 ? { held: held.map((h) => ({ ref: h.name, reason: h.error })) } : {}), credits: "design/logos/credits.json", total: file.logos.length },
  };
}
