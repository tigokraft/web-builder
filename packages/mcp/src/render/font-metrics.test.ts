import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FontPick, FontsFile } from "@design-agent/rules";
import { makeFont } from "../fonts/fixtures.js";
import { inspectFont } from "../fonts/inspect.js";
import { readSfnt } from "../fonts/sfnt.js";
import { interSubset } from "../fonts/testfont.js";
import { loadCraftFontMetrics } from "./font-metrics.js";

const testBoxWoff2 = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "fonts",
  "testdata",
  "test-box.woff2"
);

function makePick(id: string, family: string, relPath: string): FontPick {
  const record = makeFont(id, family);
  return {
    id: record.id,
    family: record.family,
    fallback: "sans-serif",
    files: [
      {
        path: relPath,
        style: "normal",
        weight: "400",
      },
    ],
    license: {
      id: record.license.id,
      file: `design/fonts/${id}/OFL.txt`,
    },
  };
}

function makeFontsFile(selection: FontsFile["selection"]): FontsFile {
  return {
    version: 1,
    selection,
    pairing: { score: 80, verdict: "accept", reasons: [] },
    rationale: "Test.",
    setAt: "2026-11-02T00:00:00.000Z",
  };
}

describe("loadCraftFontMetrics", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-font-metrics-test-")
    );
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("returns an empty map when fonts is null", async () => {
    await expect(loadCraftFontMetrics(tempDir, null)).resolves.toEqual({});
  });

  it("loads metrics and opsz axis flag from TTF and WOFF2 font files", async () => {
    const interRel = "design/fonts/inter/inter.ttf";
    const boxRel = "design/fonts/test-box/test-box.woff2";
    await fsPromises.mkdir(path.join(tempDir, "design/fonts/inter"), {
      recursive: true,
    });
    await fsPromises.mkdir(path.join(tempDir, "design/fonts/test-box"), {
      recursive: true,
    });
    const interBytes = interSubset();
    await fsPromises.writeFile(path.join(tempDir, interRel), interBytes);
    await fsPromises.copyFile(testBoxWoff2, path.join(tempDir, boxRel));

    const expectedInter = inspectFont(readSfnt(interBytes));
    const fonts = makeFontsFile({
      heading: makePick("inter", "Inter", interRel),
      body: makePick("test-box", "Test Box", boxRel),
    });

    const metrics = await loadCraftFontMetrics(tempDir, fonts);

    expect(metrics["Inter"]).toEqual({
      capHeightRatio: expectedInter.metrics.capHeightRatio,
      xHeightRatio: expectedInter.metrics.xHeightRatio,
      hasOpsz: true,
    });
    expect(metrics["Test Box"]).toBeDefined();
    expect(metrics["Test Box"]!.capHeightRatio).toBeGreaterThan(0);
    expect(metrics["Test Box"]!.xHeightRatio).toBeGreaterThan(0);
    expect(typeof metrics["Test Box"]!.hasOpsz).toBe("boolean");
  });

  it("skips picks with missing or unreadable font files silently", async () => {
    const interRel = "design/fonts/inter/inter.ttf";
    const badRel = "design/fonts/bad/bad.woff2";
    await fsPromises.mkdir(path.join(tempDir, "design/fonts/inter"), {
      recursive: true,
    });
    await fsPromises.mkdir(path.join(tempDir, "design/fonts/bad"), {
      recursive: true,
    });
    await fsPromises.writeFile(path.join(tempDir, interRel), interSubset());
    await fsPromises.writeFile(path.join(tempDir, badRel), "not-a-font");

    const fonts = makeFontsFile({
      heading: makePick("inter", "Inter", interRel),
      body: makePick("missing", "Missing Sans", "design/fonts/missing/missing.woff2"),
      mono: makePick("bad", "Bad Mono", badRel),
    });

    const metrics = await loadCraftFontMetrics(tempDir, fonts);

    expect(Object.keys(metrics)).toEqual(["Inter"]);
    expect(metrics["Missing Sans"]).toBeUndefined();
    expect(metrics["Bad Mono"]).toBeUndefined();
  });
});
