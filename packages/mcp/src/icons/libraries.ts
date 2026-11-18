import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { getIconLibraries, getIconLibrary, iconLicensePolicy, IconLibraryIdSchema, type IconLibrary } from "@design-agent/rules";
import type { IconSet } from "./adapters.js";
import { ICONIFY_INDEX, iconifyLibraryStub, iconifyPackage, type IconifyInfo, type PinnedPackage } from "./iconify.js";
import { checkIntegrity, createDownloader, defaultIconCacheDir, type IconSourceDeps, type LoadIconSet } from "./source.js";
import { readTarGz } from "./tar.js";

/** A refusal the tools pass on as error and instruction. */
export class IconLibraryError extends Error {
  constructor(
    message: string,
    readonly instruction: string
  ) {
    super(message);
  }
}

export interface ResolvedLibrary {
  library: IconLibrary;
  set: IconSet;
}

/** One Iconify collection in a search of the index. */
export interface IconifyIndexEntry {
  prefix: string;
  name: string;
  total: number;
  category?: string;
  license: string;
  licenseStatus: "allowed" | "attribution" | "approval";
  samples: string[];
}

export interface IconLibraries {
  /** A curated library by id, name or package, or an Iconify set by prefix; `pinned` loads the version icons.json locked. */
  resolve(id: string, pinned?: { version: string; tarball?: string | undefined; integrity?: string | undefined }): Promise<ResolvedLibrary>;
  /** Iconify collections whose prefix, name, category or author match the query. */
  search(query: string, limit: number): Promise<IconifyIndexEntry[]>;
}

export interface IconLibrariesDeps extends IconSourceDeps {
  loadSet: LoadIconSet;
  /** Every Iconify collection by prefix; defaults to the pinned @iconify/collections package. */
  loadIndex?: () => Promise<Record<string, IconifyInfo>>;
  /** The latest version of an @iconify-json package; defaults to the npm registry. */
  latest?: (prefix: string) => Promise<PinnedPackage>;
}

/** Sets that cannot serve as interface icons: multicolour artwork and animations. */
function unusable(info: IconifyInfo): string | undefined {
  if (info.palette) return "draws in fixed colours (emoji, logos or illustrations), not currentColor interface icons";
  if (info.tags?.includes("Contains Animations")) return "is animated";
  return undefined;
}

export function createIconLibraries(deps: IconLibrariesDeps): IconLibraries {
  const download = createDownloader(deps);
  let index: Promise<Record<string, IconifyInfo>> | undefined;

  async function defaultIndex(): Promise<Record<string, IconifyInfo>> {
    const cacheDir = deps.cacheDir ?? defaultIconCacheDir();
    const cacheFile = path.join(cacheDir, `iconify-index@${ICONIFY_INDEX.version}.json`);
    try {
      return JSON.parse(await fsPromises.readFile(cacheFile, "utf-8")) as Record<string, IconifyInfo>;
    } catch {
      // not cached yet
    }
    const bytes = await download(ICONIFY_INDEX.tarball);
    if (!checkIntegrity(bytes, ICONIFY_INDEX.integrity)) throw new Error(`integrity check failed for ${ICONIFY_INDEX.package}@${ICONIFY_INDEX.version}`);
    const file = readTarGz(bytes, (p) => p === "collections.json").get("collections.json");
    if (!file) throw new Error(`${ICONIFY_INDEX.package} has no collections.json`);
    const parsed = JSON.parse(Buffer.from(file).toString("utf-8")) as Record<string, IconifyInfo>;
    await fsPromises.mkdir(cacheDir, { recursive: true });
    const tmp = path.join(cacheDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tmp, JSON.stringify(parsed), "utf-8");
    await fsPromises.rename(tmp, cacheFile);
    return parsed;
  }

  async function defaultLatest(prefix: string): Promise<PinnedPackage> {
    const url = `https://registry.npmjs.org/${iconifyPackage(prefix)}/latest`;
    const meta = JSON.parse(Buffer.from(await download(url)).toString("utf-8")) as { version?: string; dist?: { tarball?: string; integrity?: string } };
    if (!meta.version || !meta.dist?.tarball || !meta.dist.integrity?.startsWith("sha512-")) {
      throw new Error(`the npm registry gave no sha512 integrity for ${iconifyPackage(prefix)}`);
    }
    return { version: meta.version, tarball: meta.dist.tarball, integrity: meta.dist.integrity };
  }

  function loadIndex(): Promise<Record<string, IconifyInfo>> {
    if (!index) {
      index = (deps.loadIndex ?? defaultIndex)();
      index.catch(() => {
        index = undefined;
      });
    }
    return index;
  }

  const curatedIds = () => getIconLibraries().map((l) => l.id).join(", ");

  return {
    async resolve(id, pinned) {
      const curated = getIconLibrary(id);
      if (curated) return { library: curated, set: await deps.loadSet(curated) };

      const prefix = id.trim().toLowerCase();
      if (!IconLibraryIdSchema.safeParse(prefix).success) {
        throw new IconLibraryError(`"${id}" is not an icon library id.`, `Use a curated id (${curatedIds()}) or an Iconify prefix such as "mdi".`);
      }
      const info = (await loadIndex())[prefix];
      if (!info || info.hidden) {
        throw new IconLibraryError(
          `unknown icon library "${id}".`,
          `Use a curated id (${curatedIds()}), or find an Iconify prefix with icons_libraries and "query".`
        );
      }
      const why = unusable(info);
      if (why) throw new IconLibraryError(`${info.name} (${prefix}) ${why}.`, "Pick a single-colour interface icon set.");
      const pkg = pinned?.tarball && pinned.integrity ? { version: pinned.version, tarball: pinned.tarball, integrity: pinned.integrity } : await (deps.latest ?? defaultLatest)(prefix);
      const set = await deps.loadSet(iconifyLibraryStub(prefix, info, pkg));
      if (!set.meta) throw new Error(`${iconifyPackage(prefix)} was loaded without its measured styles`);
      return { library: set.meta, set };
    },

    async search(query, limit) {
      const words = query.toLowerCase().split(/[\s,]+/).filter(Boolean);
      const rows: Array<IconifyIndexEntry & { score: number }> = [];
      for (const [prefix, info] of Object.entries(await loadIndex())) {
        if (info.hidden || unusable(info) || getIconLibrary(prefix)) continue;
        const hay = [prefix, info.name, info.category ?? "", info.author?.name ?? "", info.license?.spdx ?? "", ...(info.tags ?? [])].join(" ").toLowerCase();
        const hits = words.filter((w) => hay.includes(w)).length;
        if (words.length > 0 && hits === 0) continue;
        const policy = iconLicensePolicy(info.license?.spdx, info.license?.title);
        rows.push({
          prefix,
          name: info.name,
          total: info.total ?? 0,
          ...(info.category ? { category: info.category } : {}),
          license: info.license?.spdx || info.license?.title || "unknown",
          licenseStatus: policy.status,
          samples: (info.samples ?? []).slice(0, 6),
          score: hits * 1000 + (prefix === query.toLowerCase() ? 5000 : 0) + Math.min(999, Math.round((info.total ?? 0) / 10)),
        });
      }
      return rows
        .sort((a, b) => b.score - a.score || a.prefix.localeCompare(b.prefix))
        .slice(0, limit)
        .map(({ score: _score, ...row }) => row);
    },
  };
}
