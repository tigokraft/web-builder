import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { FontPick, FontRecord } from "@design-agent/rules";

export interface DownloadFontOptions {
  subsets: string[];
}

export interface DownloadFontResult {
  files: FontPick["files"];
  licenseFile: string;
}

export type DownloadFonts = (
  record: FontRecord,
  destDir: string,
  options: DownloadFontOptions
) => Promise<DownloadFontResult>;

export interface DownloaderDeps {
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  /** Attempts per request, including the first. */
  attempts?: number;
  timeoutMs?: number;
}

/** Google Fonts serves WOFF2 only to browsers it recognizes. */
export const FONT_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";

const LICENSE_FILES: Record<string, string[]> = {
  "OFL-1.1": ["OFL.txt"],
  "Apache-2.0": ["LICENSE.txt"],
  "UFL-1.0": ["UFL.txt", "LICENCE.txt", "LICENSE.txt"],
};

const DOWNLOAD_CONCURRENCY = 6;
const RETRY_BASE_MS = 500;

/**
 * Builds the CSS2 API URL for a family: every axis the family has, italic when
 * it exists, or explicit weights for static families. Axis tags must be sorted
 * lowercase first, then uppercase, each group alphabetically.
 */
export function buildCss2Url(record: FontRecord): string {
  const family = record.family.trim().replace(/ /g, "+");
  const isVariable = record.axes.length > 0;
  const hasItalic = record.styles.some((s) => s.italic);
  const italics = hasItalic ? [0, 1] : [0];

  let spec: string;
  if (isVariable) {
    const axes = [...record.axes].sort((a, b) => {
      const aUpper = a.tag === a.tag.toUpperCase();
      const bUpper = b.tag === b.tag.toUpperCase();
      if (aUpper !== bUpper) return aUpper ? 1 : -1;
      return a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0;
    });
    const tags = [...(hasItalic ? ["ital"] : []), ...axes.map((a) => a.tag)];
    const ranges = axes.map((a) =>
      a.min === a.max ? `${a.min}` : `${a.min}..${a.max}`
    );
    const tuples = italics.map((ital) =>
      [...(hasItalic ? [`${ital}`] : []), ...ranges].join(",")
    );
    spec = `:${tags.join(",")}@${tuples.join(";")}`;
  } else {
    const pairs = [...record.styles]
      .sort((a, b) => Number(a.italic) - Number(b.italic) || a.weight - b.weight)
      .map((s) => ({ ital: s.italic ? 1 : 0, weight: s.weight }));
    const anyItalic = pairs.some((p) => p.ital === 1);
    const tuples = pairs.map((p) =>
      anyItalic ? `${p.ital},${p.weight}` : `${p.weight}`
    );
    spec = `:${anyItalic ? "ital,wght" : "wght"}@${tuples.join(";")}`;
  }
  return `https://fonts.googleapis.com/css2?family=${family}${spec}&display=swap`;
}

export interface ParsedFontFace {
  subset: string;
  style: "normal" | "italic";
  weight: string;
  url: string;
  unicodeRange?: string;
}

/** Extracts the @font-face blocks and their subset comment labels. */
export function parseFontFaces(css: string): ParsedFontFace[] {
  const faces: ParsedFontFace[] = [];
  const blockRe = /\/\*\s*([^*]*?)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  for (const match of css.matchAll(blockRe)) {
    const subset = match[1] ?? "";
    const body = match[2] ?? "";
    const decl = (name: string): string | undefined => {
      const m = body.match(new RegExp(`(?:^|[;\\s])${name}\\s*:\\s*([^;]+);?`));
      return m?.[1]?.trim();
    };
    const url = body.match(/url\(\s*['"]?([^'")\s]+)['"]?\s*\)/)?.[1];
    const weight = decl("font-weight");
    if (!subset || !url || !weight) continue;
    const unicodeRange = decl("unicode-range");
    faces.push({
      subset,
      style: decl("font-style") === "normal" ? "normal" : "italic",
      weight,
      url,
      ...(unicodeRange ? { unicodeRange } : {}),
    });
  }
  return faces;
}

class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    url: string
  ) {
    super(`HTTP ${status} for ${url}`);
  }
}

export function createFontDownloader(deps: DownloaderDeps = {}): DownloadFonts {
  const attempts = deps.attempts ?? 3;
  const timeoutMs = deps.timeoutMs ?? 30_000;
  const sleep =
    deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  async function request<T>(
    url: string,
    headers: Record<string, string>,
    read: (res: Response) => Promise<T>,
    allow404 = false
  ): Promise<T | null> {
    let lastError: unknown;
    for (let attempt = 1; attempt <= attempts; attempt++) {
      try {
        const doFetch = deps.fetch ?? globalThis.fetch;
        const res = await doFetch(url, {
          headers,
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.status === 404 && allow404) return null;
        if (!res.ok) throw new HttpStatusError(res.status, url);
        return await read(res);
      } catch (err: unknown) {
        lastError = err;
        const permanent =
          err instanceof HttpStatusError &&
          err.status >= 400 &&
          err.status < 500 &&
          err.status !== 408 &&
          err.status !== 429;
        if (permanent || attempt === attempts) break;
        await sleep(RETRY_BASE_MS * 3 ** (attempt - 1));
      }
    }
    const reason =
      lastError instanceof Error ? lastError.message : String(lastError);
    throw new Error(`request failed after retries: ${url} (${reason})`);
  }

  return async (record, destDir, options) => {
    const wanted = options.subsets.length > 0 ? options.subsets : ["latin", "latin-ext"];
    const cssUrl = buildCss2Url(record);
    const css = await request(
      cssUrl,
      { "User-Agent": FONT_USER_AGENT },
      (res) => res.text()
    );
    const faces = parseFontFaces(css ?? "").filter((f) => wanted.includes(f.subset));
    if (faces.length === 0) {
      throw new Error(
        `Google Fonts returned no ${wanted.join(", ")} faces for "${record.family}" (${cssUrl})`
      );
    }

    const isStatic = record.axes.length === 0;
    const used = new Set<string>();
    const planned = faces.map((face) => {
      const weightPart = face.weight.replace(/\s+/g, "-");
      let name = `${record.id}-${face.subset}-${face.style}${isStatic ? `-${weightPart}` : ""}`;
      if (used.has(name)) name = `${name}-${weightPart}`;
      used.add(name);
      return { face, fileName: `${name}.woff2` };
    });

    await fsPromises.mkdir(destDir, { recursive: true });
    const repoDir = path.posix.join("design", "fonts", path.basename(destDir));

    const files: FontPick["files"] = new Array(planned.length);
    let next = 0;
    const worker = async (): Promise<void> => {
      for (let i = next++; i < planned.length; i = next++) {
        const item = planned[i];
        if (!item) continue;
        const bytes = await request(
          item.face.url,
          { "User-Agent": FONT_USER_AGENT },
          async (res) => Buffer.from(await res.arrayBuffer())
        );
        if (!bytes || bytes.length < 4 || bytes.subarray(0, 4).toString("latin1") !== "wOF2") {
          throw new Error(`${item.face.url} is not a WOFF2 file`);
        }
        await fsPromises.writeFile(path.join(destDir, item.fileName), bytes);
        files[i] = {
          path: path.posix.join(repoDir, item.fileName),
          style: item.face.style,
          weight: item.face.weight,
          ...(item.face.unicodeRange ? { unicodeRange: item.face.unicodeRange } : {}),
        };
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(DOWNLOAD_CONCURRENCY, planned.length) }, worker)
    );

    const candidates = LICENSE_FILES[record.license.id] ?? [
      "OFL.txt",
      "UFL.txt",
      "LICENSE.txt",
      "LICENCE.txt",
    ];
    let licenseName: string | null = null;
    for (const name of candidates) {
      const url = `https://raw.githubusercontent.com/google/fonts/${record.provenance.commit}/${record.dir}/${name}`;
      const text = await request(url, {}, (res) => res.text(), true);
      if (text !== null) {
        await fsPromises.writeFile(path.join(destDir, name), text, "utf-8");
        licenseName = name;
        break;
      }
    }
    if (licenseName === null) {
      throw new Error(
        `license file (${candidates.join(", ")}) not found for "${record.id}" at ${record.dir}`
      );
    }

    return {
      files,
      licenseFile: path.posix.join(repoDir, licenseName),
    };
  };
}

export const downloadFontFamily: DownloadFonts = createFontDownloader();
