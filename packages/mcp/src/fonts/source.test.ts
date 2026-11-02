import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { makeFont } from "./fixtures.js";
import { createSourceFetcher, sourceFontUrl } from "./source.js";
import { interSubset } from "./testfont.js";

describe("source fonts", () => {
  const record = makeFont("inter", "Inter", {
    dir: "ofl/inter",
    provenance: { commit: "6c1d", fetchedAt: "2026-11-02T00:00:00.000Z" },
    files: [
      { filename: "Inter[opsz,wght].ttf", style: "normal", weight: 400, italic: false },
      { filename: "Inter-Italic[opsz,wght].ttf", style: "italic", weight: 400, italic: true },
    ],
  });

  it("builds the pinned google/fonts URL", () => {
    expect(sourceFontUrl(record, "Inter[opsz,wght].ttf")).toBe(
      "https://raw.githubusercontent.com/google/fonts/6c1d/ofl/inter/Inter%5Bopsz%2Cwght%5D.ttf"
    );
  });

  it("downloads each file once and caches it", async () => {
    const dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-source-"));
    const fetchMock = vi.fn(async () => new Response(interSubset()));
    const fetcher = createSourceFetcher({ fetch: fetchMock as unknown as typeof fetch });
    const first = await fetcher(record, dir);
    expect(first.map((f) => f.style)).toEqual(["normal", "italic"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await fetcher(record, dir);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await fsPromises.rm(dir, { recursive: true, force: true });
  });

  it("refuses non-font responses and stops on 404", async () => {
    const dir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-source-"));
    const html = createSourceFetcher({ fetch: (async () => new Response("<html>")) as unknown as typeof fetch });
    await expect(html(record, dir)).rejects.toThrow(/not a TTF or OTF/);
    const fetch404 = vi.fn(async () => new Response("nope", { status: 404 }));
    const missing = createSourceFetcher({ fetch: fetch404 as unknown as typeof fetch, sleep: async () => {} });
    await expect(missing(record, dir)).rejects.toThrow(/HTTP 404/);
    expect(fetch404).toHaveBeenCalledTimes(1);
    await fsPromises.rm(dir, { recursive: true, force: true });
  });
});
