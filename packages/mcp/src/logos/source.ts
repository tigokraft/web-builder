import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { LogoSource, LogoSourceId } from "@design-agent/rules";
import { checkIntegrity, createDownloader, type IconSourceDeps } from "../icons/source.js";
import { readTarGz } from "../icons/tar.js";

/** One logo as a source ships it. */
export interface LogoRecord {
  name: string;
  /** Brand name as the source spells it. */
  title: string;
  aliases: string[];
  /** Standalone SVG document with its own viewBox. */
  svg: string;
  width: number;
  height: number;
  /** Brand colour without #, Simple Icons only. */
  hex?: string;
  /** A license of the logo's own; absent means the source's license. */
  license?: { type: string; url?: string };
  guidelines?: string;
}

export interface LogoSet {
  source: LogoSourceId;
  version: string;
  /** Text of the package license. */
  license: string;
  logos: LogoRecord[];
}

export type LoadLogoSet = (source: LogoSource) => Promise<LogoSet>;

/** Bump when parsing changes, so cached sets are parsed again. */
export const LOGO_PARSE_VERSION = 1;

export function defaultLogoCacheDir(): string {
  const base = process.env["XDG_CACHE_HOME"] || path.join(os.homedir(), ".cache");
  return path.join(base, "design-agent", "logos");
}

const text = (files: Map<string, Uint8Array>, name: string): string | undefined => {
  const bytes = files.get(name);
  return bytes ? new TextDecoder().decode(bytes) : undefined;
};

interface SimpleIconsEntry {
  title: string;
  slug: string;
  hex: string;
  aliases?: { aka?: string[]; dup?: Array<{ title: string }>; loc?: Record<string, string> };
  license?: { type: string; url?: string };
  guidelines?: string;
}

/** Simple Icons: data/simple-icons.json plus icons/<slug>.svg, one path on the 24 grid. */
export function parseSimpleIcons(files: Map<string, Uint8Array>): Omit<LogoSet, "source" | "version"> {
  const data = JSON.parse(text(files, "data/simple-icons.json") ?? "[]") as SimpleIconsEntry[];
  const logos: LogoRecord[] = [];
  for (const entry of data) {
    const raw = text(files, `icons/${entry.slug}.svg`);
    if (!raw) continue;
    const inner = raw
      .replace(/^[\s\S]*?<svg\b[^>]*>/, "")
      .replace(/<\/svg>\s*$/, "")
      .replace(/<title>[\s\S]*?<\/title>/g, "");
    logos.push({
      name: entry.slug,
      title: entry.title,
      aliases: [...(entry.aliases?.aka ?? []), ...(entry.aliases?.dup ?? []).map((d) => d.title), ...Object.values(entry.aliases?.loc ?? {})],
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${inner}</svg>`,
      width: 24,
      height: 24,
      hex: entry.hex,
      ...(entry.license ? { license: entry.license } : {}),
      ...(entry.guidelines ? { guidelines: entry.guidelines } : {}),
    });
  }
  return { license: text(files, "LICENSE.md") ?? "CC0-1.0", logos };
}

interface IconifyLogos {
  icons: Record<string, { body: string; width?: number; height?: number; hidden?: boolean }>;
  aliases?: Record<string, { parent: string; width?: number; height?: number }>;
  width?: number;
  height?: number;
}

/** "github-icon" → "Github"; the agent can pass the brand's spelling to logos_add. */
export function titleFromName(name: string): string {
  return name
    .replace(/-icon$/, "")
    .split("-")
    .map((w) => (w ? w[0]?.toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** SVG Logos in Iconify JSON: full-colour bodies on their own width and height. */
export function parseIconifyLogos(files: Map<string, Uint8Array>): Omit<LogoSet, "source" | "version"> {
  const json = JSON.parse(text(files, "icons.json") ?? "{}") as IconifyLogos;
  const logos: LogoRecord[] = [];
  const aliasesOf = new Map<string, string[]>();
  for (const [alias, a] of Object.entries(json.aliases ?? {})) {
    if (a.width !== undefined || a.height !== undefined) continue;
    aliasesOf.set(a.parent, [...(aliasesOf.get(a.parent) ?? []), alias]);
  }
  for (const [name, icon] of Object.entries(json.icons ?? {})) {
    if (icon.hidden) continue;
    const width = icon.width ?? json.width ?? 256;
    const height = icon.height ?? json.height ?? 256;
    logos.push({
      name,
      title: titleFromName(name),
      aliases: aliasesOf.get(name) ?? [],
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${icon.body}</svg>`,
      width,
      height,
    });
  }
  return { license: text(files, "LICENSE") ?? "CC0-1.0", logos };
}

const PARSERS: Record<LogoSourceId, { keep: (p: string) => boolean; parse: (files: Map<string, Uint8Array>) => Omit<LogoSet, "source" | "version"> }> = {
  "simple-icons": {
    keep: (p) => p === "data/simple-icons.json" || p === "LICENSE.md" || (p.startsWith("icons/") && p.endsWith(".svg")),
    parse: parseSimpleIcons,
  },
  logos: { keep: (p) => p === "icons.json" || p === "LICENSE", parse: parseIconifyLogos },
};

/** Loads a logo source from the cache, else downloads its pinned tarball, checks its integrity and parses it. */
export function createLogoSource(deps: IconSourceDeps = {}): LoadLogoSet {
  const download = createDownloader(deps);
  const memory = new Map<string, Promise<LogoSet>>();

  async function load(source: LogoSource): Promise<LogoSet> {
    const cacheDir = deps.cacheDir ?? defaultLogoCacheDir();
    const cacheFile = path.join(cacheDir, `${source.id}@${source.source.version}.v${LOGO_PARSE_VERSION}.json`);
    try {
      const cached = JSON.parse(await fsPromises.readFile(cacheFile, "utf-8")) as LogoSet;
      if (cached.source === source.id && cached.version === source.source.version && cached.logos.length > 0) return cached;
    } catch {
      // not cached yet
    }
    const bytes = await download(source.source.tarball);
    if (!checkIntegrity(bytes, source.source.integrity)) {
      throw new Error(`integrity check failed for ${source.source.package}@${source.source.version}`);
    }
    const parser = PARSERS[source.id];
    const parsed = parser.parse(readTarGz(bytes, parser.keep));
    if (parsed.logos.length === 0) throw new Error(`no logos found in ${source.source.package}@${source.source.version}`);
    const set: LogoSet = { source: source.id, version: source.source.version, ...parsed };
    await fsPromises.mkdir(cacheDir, { recursive: true });
    const tmp = path.join(cacheDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tmp, JSON.stringify(set), "utf-8");
    await fsPromises.rename(tmp, cacheFile);
    return set;
  }

  return (source) => {
    const key = `${source.id}@${source.source.version}`;
    let pending = memory.get(key);
    if (!pending) {
      pending = load(source);
      memory.set(key, pending);
      pending.catch(() => memory.delete(key));
    }
    return pending;
  };
}
