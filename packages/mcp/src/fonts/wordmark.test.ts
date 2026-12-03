import * as fs from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import type { FontPick, FontsFile } from "@design-agent/rules";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { interSubset } from "./testfont.js";
import { createWordmark, pickFileFor, shapeWordmark } from "./wordmark.js";

const FONT_PATH = "design/fonts/inter/inter.ttf";

function pick(overrides: Partial<FontPick> = {}): FontPick {
  return {
    id: "inter",
    family: "Inter",
    fallback: "sans-serif",
    files: [{ path: FONT_PATH, style: "normal", weight: "100 900" }],
    license: { id: "OFL-1.1", file: "design/fonts/inter/OFL.txt" },
    ...overrides,
  };
}

function fontsFile(heading: FontPick): FontsFile {
  return {
    version: 1,
    selection: { heading, body: pick() },
    pairing: { score: 1, verdict: "accept", reasons: [] },
    rationale: "test",
    setAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("shapeWordmark", () => {
  it("outlines glyphs in a 100 unit em with currentColor and no color literals", () => {
    const shaped = shapeWordmark(interSubset(), { text: "Basic" });
    expect(shaped.missing).toEqual(["B"]);
    const ok = shapeWordmark(interSubset(), { text: "Acid" });
    expect(ok.missing).toEqual([]);
    expect(ok.svg).toContain('fill="currentColor"');
    expect(ok.svg).not.toMatch(/#[0-9a-f]{3,8}\b|rgb|hsl/i);
    const box = /viewBox="(-?[\d.]+) (-?[\d.]+) ([\d.]+) ([\d.]+)"/.exec(ok.svg);
    expect(box).not.toBeNull();
    // "d" rises above the cap height (y 0); round "c" overshoots the baseline by about a unit.
    const baseline = (1490 / 2048) * 100;
    const bottom = Number(box?.[2]) + Number(box?.[4]);
    expect(Number(box?.[2])).toBeLessThan(0);
    expect(bottom).toBeGreaterThan(baseline);
    expect(bottom).toBeLessThan(baseline + 2);
    expect(ok.height).toBeGreaterThan(70);
    expect(ok.height).toBeLessThan(80);
  });

  it("widens by tracking and kerning in thousandths of an em", () => {
    const base = shapeWordmark(interSubset(), { text: "Acid" });
    const tracked = shapeWordmark(interSubset(), { text: "Acid", tracking: 50 });
    expect(tracked.width - base.width).toBeCloseTo(3 * 5, 1);
    const kerned = shapeWordmark(interSubset(), { text: "Acid", kerning: { Ac: -40 } });
    expect(kerned.width - base.width).toBeCloseTo(-4, 1);
  });

  it("applies variable axes and rejects ones the font lacks", () => {
    const light = shapeWordmark(interSubset(), { text: "Acid", axes: { wght: 100 } });
    const heavy = shapeWordmark(interSubset(), { text: "Acid", axes: { wght: 900 } });
    expect(heavy.width).toBeGreaterThan(light.width);
    expect(() => shapeWordmark(interSubset(), { text: "Acid", axes: { wdth: 80 } })).toThrow(/no wdth axis/);
    expect(() => shapeWordmark(interSubset(), { text: "Acid", axes: { wght: 1200 } })).toThrow(/outside/);
  });
});

describe("pickFileFor", () => {
  it("prefers upright files closest to the weight", () => {
    const files = [
      { path: "a", style: "italic" as const, weight: "700" },
      { path: "b", style: "normal" as const, weight: "400" },
      { path: "c", style: "normal" as const, weight: "700" },
    ];
    expect(pickFileFor(files, 650)?.path).toBe("c");
    expect(pickFileFor(files)?.path).toBe("b");
  });
});

describe("createWordmark", () => {
  let root: string;
  let store: DesignStore;

  beforeEach(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "wordmark-"));
    store = new DesignStore(root);
    await fs.mkdir(path.join(root, "design/fonts/inter"), { recursive: true });
    await fs.writeFile(path.join(root, FONT_PATH), interSubset());
  });

  afterEach(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });

  it("saves the svg and provenance under design/brand", async () => {
    await store.writeFonts(fontsFile(pick()));
    const out = await createWordmark(store, { text: "Acid", axes: { wght: 650 }, tracking: -20 }, () => new Date("2026-02-03T00:00:00Z"));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.data["file"]).toBe("design/brand/wordmark-acid.svg");
    const svg = await fs.readFile(path.join(root, "design/brand/wordmark-acid.svg"), "utf-8");
    expect(svg).toContain('aria-label="Acid"');
    const provenance = JSON.parse(await fs.readFile(path.join(root, "design/brand/wordmark-acid.json"), "utf-8"));
    expect(provenance.font.license.id).toBe("OFL-1.1");
    expect(provenance.axes).toEqual({ wght: 650 });
    expect(provenance.createdAt).toBe("2026-02-03T00:00:00.000Z");
  });

  it("passes spacing warnings through", async () => {
    await store.writeFonts(fontsFile(pick()));
    const out = await createWordmark(store, { text: "HAIQ" });
    expect(out.ok).toBe(true);
    if (out.ok) expect(String(out.data["warnings"])).toContain("wordmark-caps-tracking");
  });

  it("refuses proprietary fonts, missing glyphs and kerning pairs not in the text", async () => {
    await store.writeFonts(fontsFile(pick({ license: { id: "proprietary", file: "x" } })));
    const proprietary = await createWordmark(store, { text: "Acid" });
    expect(proprietary.ok).toBe(false);
    if (!proprietary.ok) expect(proprietary.error).toContain("proprietary");

    await store.writeFonts(fontsFile(pick()));
    const missing = await createWordmark(store, { text: "Acme" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error).toContain('"m"');

    const kern = await createWordmark(store, { text: "Acid", kerning: { AV: -20 } });
    expect(kern.ok).toBe(false);
    await expect(fs.access(path.join(root, "design/brand"))).rejects.toThrow();
  });
});
