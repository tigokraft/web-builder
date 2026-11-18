import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { IconLibrary } from "@design-agent/rules";
import { ICON_ADAPTERS, type IconSet } from "./adapters.js";
import { ICONIFY_MEASURE_VERSION, iconifyAdapter } from "./iconify.js";
import { readTarGz } from "./tar.js";

export type LoadIconSet = (library: IconLibrary) => Promise<IconSet>;

export interface IconSourceDeps {
  fetch?: typeof fetch;
  /** Where parsed sets are cached; defaults to $XDG_CACHE_HOME/design-agent/icons or ~/.cache/design-agent/icons. */
  cacheDir?: string;
  attempts?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function defaultIconCacheDir(): string {
  const base = process.env["XDG_CACHE_HOME"] || path.join(os.homedir(), ".cache");
  return path.join(base, "design-agent", "icons");
}

/** Checks bytes against an npm `sha512-<base64>` integrity string. */
export function checkIntegrity(bytes: Uint8Array, integrity: string): boolean {
  const [algo, expected] = integrity.split("-", 2) as [string, string | undefined];
  if (algo !== "sha512" || !expected) return false;
  return crypto.createHash("sha512").update(bytes).digest("base64") === expected;
}

const RETRY_BASE_MS = 500;

function cacheKey(library: IconLibrary): string {
  return `${library.origin === "iconify" ? "iconify-" : ""}${library.id}@${library.source.version}`;
}

/** Fetches a URL's bytes with a timeout, retrying network errors and 5xx/408/429 with backoff. */
export function createDownloader(deps: IconSourceDeps = {}): (url: string) => Promise<Uint8Array> {
  const attempts = deps.attempts ?? 3;
  const timeoutMs = deps.timeoutMs ?? 60_000;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  return async function download(url: string): Promise<Uint8Array> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const res = await (deps.fetch ?? globalThis.fetch)(url, { signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) {
          const err = new Error(`HTTP ${res.status} for ${url}`);
          if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw Object.assign(err, { permanent: true });
          throw err;
        }
        return new Uint8Array(await res.arrayBuffer());
      } catch (err: unknown) {
        lastError = err;
        if ((err as { permanent?: boolean }).permanent || attempt === attempts) break;
        await sleep(RETRY_BASE_MS * 3 ** (attempt - 1));
      }
    }
    const reason = lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`download failed: ${url} (${reason})`);
  };
}

/**
 * Loads a library's icons: from the cache when present, otherwise by
 * downloading the pinned npm tarball, checking its integrity and parsing it.
 * Iconify sets are measured once here and cached with their measured styles.
 */
export function createIconSource(deps: IconSourceDeps = {}): LoadIconSet {
  const download = createDownloader(deps);
  const memory = new Map<string, Promise<IconSet>>();

  async function load(library: IconLibrary): Promise<IconSet> {
    const cacheDir = deps.cacheDir ?? defaultIconCacheDir();
    const cacheFile = path.join(cacheDir, `${cacheKey(library)}.json`);
    try {
      const cached = JSON.parse(await fsPromises.readFile(cacheFile, "utf-8")) as IconSet;
      const iconify = library.origin === "iconify";
      const fresh = !iconify || (cached.meta !== undefined && cached.measuredWith === ICONIFY_MEASURE_VERSION);
      if (cached.library === library.id && cached.version === library.source.version && cached.icons.length > 0 && fresh) return cached;
    } catch {
      // not cached yet
    }

    const bytes = await download(library.source.tarball);
    if (!checkIntegrity(bytes, library.source.integrity)) {
      throw new Error(`integrity check failed for ${library.source.package}@${library.source.version}`);
    }
    const adapter = library.origin === "iconify" ? iconifyAdapter(library) : ICON_ADAPTERS[library.id];
    if (!adapter) throw new Error(`no adapter for icon library "${library.id}"`);
    const { license, icons, library: meta } = adapter.build(readTarGz(bytes, adapter.keep));
    if (icons.length === 0) throw new Error(`no icons found in ${library.source.package}@${library.source.version}`);
    const set: IconSet = {
      library: library.id,
      version: library.source.version,
      license,
      icons,
      ...(meta ? { meta, measuredWith: ICONIFY_MEASURE_VERSION } : {}),
    };

    await fsPromises.mkdir(cacheDir, { recursive: true });
    const tmp = path.join(cacheDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tmp, JSON.stringify(set), "utf-8");
    await fsPromises.rename(tmp, cacheFile);
    return set;
  }

  return (library) => {
    const key = cacheKey(library);
    let pending = memory.get(key);
    if (!pending) {
      pending = load(library);
      memory.set(key, pending);
      pending.catch(() => memory.delete(key));
    }
    return pending;
  };
}
