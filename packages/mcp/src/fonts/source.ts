import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { FontRecord } from "@design-agent/rules";
import { detectFontFormat } from "./sfnt.js";

export interface SourceFontFile {
  filename: string;
  style: "normal" | "italic";
  /** Official URL the file came from. */
  url: string;
  bytes: Buffer;
}

/** Full source fonts of a catalog family, fetched once and cached in cacheDir. */
export type FetchFontSources = (record: FontRecord, cacheDir: string) => Promise<SourceFontFile[]>;

export interface SourceFetchDeps {
  fetch?: typeof fetch;
  attempts?: number;
  sleep?: (ms: number) => Promise<void>;
}

/** The family's file in the google/fonts repository at the catalog's pinned commit. */
export function sourceFontUrl(record: FontRecord, filename: string): string {
  return `https://raw.githubusercontent.com/google/fonts/${record.provenance.commit}/${record.dir}/${encodeURIComponent(filename)}`;
}

export function createSourceFetcher(deps: SourceFetchDeps = {}): FetchFontSources {
  const attempts = deps.attempts ?? 3;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function download(url: string): Promise<Buffer> {
    let last: unknown;
    for (let i = 1; i <= attempts; i++) {
      try {
        const res = await (deps.fetch ?? globalThis.fetch)(url, { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) {
          const err = new Error(`HTTP ${res.status} for ${url}`);
          if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) throw Object.assign(err, { permanent: true });
          throw err;
        }
        return Buffer.from(await res.arrayBuffer());
      } catch (err: unknown) {
        last = err;
        if ((err as { permanent?: boolean }).permanent || i === attempts) break;
        await sleep(500 * 3 ** (i - 1));
      }
    }
    throw new Error(`could not download ${url}: ${last instanceof Error ? last.message : String(last)}`);
  }

  return async (record, cacheDir) => {
    await fsPromises.mkdir(cacheDir, { recursive: true });
    const out: SourceFontFile[] = [];
    for (const file of record.files) {
      const url = sourceFontUrl(record, file.filename);
      const cached = path.join(cacheDir, path.basename(file.filename));
      let bytes: Buffer;
      try {
        bytes = await fsPromises.readFile(cached);
      } catch {
        bytes = await download(url);
        const format = detectFontFormat(bytes);
        if (format !== "ttf" && format !== "otf") throw new Error(`${url} is not a TTF or OTF file`);
        await fsPromises.writeFile(cached, bytes);
      }
      out.push({ filename: file.filename, style: file.italic ? "italic" : "normal", url, bytes });
    }
    return out;
  };
}

export const fetchFontSources: FetchFontSources = createSourceFetcher();
