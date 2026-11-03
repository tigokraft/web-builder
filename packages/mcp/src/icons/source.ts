import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { IconLibrary } from "@design-agent/rules";
import { ICON_ADAPTERS, type IconSet } from "./adapters.js";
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

/**
 * Loads a library's icons: from the cache when present, otherwise by
 * downloading the pinned npm tarball, checking its integrity and parsing it.
 */
export function createIconSource(deps: IconSourceDeps = {}): LoadIconSet {
  const attempts = deps.attempts ?? 3;
  const timeoutMs = deps.timeoutMs ?? 60_000;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const memory = new Map<string, Promise<IconSet>>();

  async function download(url: string): Promise<Uint8Array> {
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
  }

  async function load(library: IconLibrary): Promise<IconSet> {
    const cacheDir = deps.cacheDir ?? defaultIconCacheDir();
    const cacheFile = path.join(cacheDir, `${library.id}@${library.source.version}.json`);
    try {
      const cached = JSON.parse(await fsPromises.readFile(cacheFile, "utf-8")) as IconSet;
      if (cached.library === library.id && cached.version === library.source.version && cached.icons.length > 0) return cached;
    } catch {
      // not cached yet
    }

    const bytes = await download(library.source.tarball);
    if (!checkIntegrity(bytes, library.source.integrity)) {
      throw new Error(`integrity check failed for ${library.source.package}@${library.source.version}`);
    }
    const adapter = ICON_ADAPTERS[library.id];
    const { license, icons } = adapter.build(readTarGz(bytes, adapter.keep));
    if (icons.length === 0) throw new Error(`no icons found in ${library.source.package}@${library.source.version}`);
    const set: IconSet = { library: library.id, version: library.source.version, license, icons };

    await fsPromises.mkdir(cacheDir, { recursive: true });
    const tmp = path.join(cacheDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tmp, JSON.stringify(set), "utf-8");
    await fsPromises.rename(tmp, cacheFile);
    return set;
  }

  return (library) => {
    const key = `${library.id}@${library.source.version}`;
    let pending = memory.get(key);
    if (!pending) {
      pending = load(library);
      memory.set(key, pending);
      pending.catch(() => memory.delete(key));
    }
    return pending;
  };
}
