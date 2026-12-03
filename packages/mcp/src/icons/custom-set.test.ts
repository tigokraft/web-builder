import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { fakeLoadIconSet } from "./fixtures.js";
import { addIcons, createIcon, searchIcons, setIcons, type IconToolDeps } from "./tools.js";

const square = (inset: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="${inset}" y="${inset}" width="${24 - 2 * inset}" height="${24 - 2 * inset}" rx="2"/><path d="M9 12h6"/></svg>`;

const RECEIPT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h3"/></svg>';

describe("custom icon sets", () => {
  let root: string;
  let store: DesignStore;
  let deps: IconToolDeps;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-custom-set-"));
    store = new DesignStore(root);
    deps = { store, loadSet: fakeLoadIconSet(), bodyWeight: async () => 500, now: () => new Date("2026-11-18T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  const read = (rel: string) => fsPromises.readFile(path.join(root, rel), "utf-8");

  it("takes corners from guardrails and the line from the body font", async () => {
    await store.writeGuardrails({ version: 1, radius: { maxPx: 0 } });
    const out = await setIcons(deps, { library: "custom", rationale: "No library matches the square, technical brand.", brief: { activeState: true } });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(out.summary).toContain("a custom stroke set with sharp corners and a 2px line");
    expect(out.summary).toContain("sharp corners from radius.maxPx 0px; 2px line for body text at 500");
    expect(await store.readIcons()).toMatchObject({
      library: "custom",
      origin: "custom",
      name: "Custom icons",
      style: "outline",
      activeStyle: "solid",
      strokeWidth: 2,
      licenseStatus: "allowed",
      styles: { outline: { kind: "stroke", corners: "sharp", strokeWidth: 2, strokeAdjustable: true }, solid: { kind: "fill", corners: "sharp" } },
      verdict: "accept",
    });
    expect(await read("design/icons/LICENSE.txt")).toContain("the project owns them");
  });

  it("keeps a spec the agent passes, caps included", async () => {
    const out = await setIcons(deps, {
      library: "custom",
      name: "Acme",
      custom: { kind: "stroke", strokeWidth: 1.5, corners: "sharp", caps: "square" },
      rationale: "Brand set.",
      brief: {},
    });
    expect(out.ok).toBe(true);
    expect((await store.readIcons())?.styles?.["outline"]).toEqual({ kind: "stroke", corners: "sharp", strokeWidth: 1.5, strokeAdjustable: true, caps: "square" });
  });

  it("refuses styles the set does not have and specs that reject", async () => {
    const style = await setIcons(deps, { library: "custom", style: "regular", rationale: "x", brief: {} });
    expect(style.ok).toBe(false);
    await store.writeGuardrails({ version: 1, radius: { maxPx: 12 } });
    const rejected = await setIcons(deps, { library: "custom", custom: { corners: "sharp" }, strokeWidth: 3, rationale: "x", brief: { strokeWidth: 1.5 } });
    expect(rejected.ok).toBe(false);
    if (!rejected.ok) expect(rejected.error).toContain("reject");
  });

  it("carries custom icons over from a library and drops its library icons", async () => {
    expect((await setIcons(deps, { library: "lucide", rationale: "x", brief: {} })).ok).toBe(true);
    const drawn = await createIcon(deps, { name: "receipt", description: "A paper receipt with three printed lines", queries: ["receipt", "invoice"], svg: RECEIPT });
    expect(drawn.ok).toBe(true);
    const out = await setIcons(deps, { library: "custom", custom: { corners: "rounded" }, rationale: "Moving to an own set.", brief: {} });
    expect(out.ok).toBe(true);
    const file = await store.readIcons();
    expect(file?.icons.map((e) => [e.name, e.style, e.file])).toEqual([["receipt", "outline", "design/icons/custom/outline/receipt.svg"]]);
    expect(await read("design/icons/custom/outline/receipt.svg")).toContain('stroke-width="2"');
  });

  it("draws without searching, against curated bands until 8 icons are approved", async () => {
    expect((await setIcons(deps, { library: "custom", custom: { corners: "rounded" }, rationale: "Own set.", brief: {} })).ok).toBe(true);
    const first = await createIcon(deps, { name: "receipt", description: "A paper receipt with three printed lines", queries: [], svg: RECEIPT });
    expect(first.ok).toBe(true);
    expect((await store.readIcons())?.icons[0]?.custom?.queries).toEqual(["receipt"]);

    // Ink 4 to 20: a 16 unit side is under the curated 17.
    const small = await createIcon(deps, { name: "panel", description: "A square panel with one line", queries: [], svg: square(5) });
    expect(small.ok).toBe(false);
    if (!small.ok) expect(small.error).toContain("curated stroke icons measure 20");

    // Approved icons measuring 18 become the reference, so 16 now passes.
    for (let i = 0; i < 8; i++) {
      const out = await createIcon(deps, { name: `tile-${i}`, description: "A square tile with one line", queries: [], svg: square(4) });
      expect(out.ok).toBe(true);
    }
    const comments = await store.readComments();
    await store.writeComments({ ...comments, reviews: [{ id: "k1", gate: "kit", status: "submitted", requestedAt: "2026-11-18T00:00:00Z", submittedAt: "2026-11-18T01:00:00Z", decision: "approved" }] });
    const next = await createIcon(deps, { name: "panel", description: "A square panel with one line", queries: [], svg: square(5) });
    expect(next.ok).toBe(true);
    const tooBig = await createIcon(deps, { name: "board", description: "A large square board with one line", queries: [], svg: square(1.5) });
    expect(tooBig.ok).toBe(false);
    if (!tooBig.ok) expect(tooBig.error).toContain("approved icons measure");
  });

  it("builds icons from shapes in the set's style", async () => {
    expect((await setIcons(deps, { library: "custom", custom: { corners: "rounded", strokeWidth: 1.5 }, rationale: "Own set.", brief: {} })).ok).toBe(true);
    const clock = await createIcon(deps, {
      name: "clock",
      description: "A round clock face with two hands",
      queries: [],
      shapes: [{ shape: "circle" }, { shape: "polyline", points: [[12, 7], [12, 12], [15, 15]] }],
    });
    expect(clock.ok).toBe(true);
    if (!clock.ok) return;
    expect(clock.data["warnings"]).toBeUndefined();
    const saved = await read("design/icons/custom/outline/clock.svg");
    expect(saved).toContain('stroke-width="1.5"');
    expect(saved).toContain('<circle cx="12" cy="12" r="9.25"/>');

    const none = await createIcon(deps, { name: "empty", description: "Nothing drawn at all here", queries: [] });
    expect(none.ok).toBe(false);
    if (!none.ok) expect(none.error).toContain("pass svg or shapes");
  });

  it("searches drawn icons without a coverage check, and has nothing to add", async () => {
    await setIcons(deps, { library: "custom", rationale: "Own set.", brief: {} });
    await createIcon(deps, { name: "receipt", description: "A paper receipt with three printed lines", queries: [], svg: RECEIPT.replace(/stroke-width="2"/, 'stroke-width="2"') });
    const out = await searchIcons(deps, { queries: ["receipt", "paper", "rocket"] });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const results = (out.data["results"] as Record<string, Record<string, Array<{ name: string }>>>)["custom"];
    expect(results?.["receipt"]?.[0]?.name).toBe("receipt");
    expect(results?.["paper"]?.[0]?.name).toBe("receipt");
    expect(out.data["toDraw"]).toEqual(["rocket"]);
    expect(out.summary).toContain("Draw with icons_create: rocket.");
    expect(out.data["noMatch"]).toBeUndefined();

    const add = await addIcons(deps, [{ name: "house" }]);
    expect(add.ok).toBe(false);
    if (!add.ok) expect(add.instruction).toContain("icons_create");
  });
});
