import { describe, expect, it } from "vitest";
import { approvedCustomIcons, bodyTextWeight, customSetBands, customSetReference, customSetSpec, customSetStyles, scoreCustomSet, strokeForWeight } from "./custom-set.js";
import { checkCustomIcon } from "./custom.js";
import type { IconEntry } from "./schema.js";

describe("custom set spec", () => {
  it("reads the body text weight from font files", () => {
    expect(bodyTextWeight([{ style: "normal", weight: "100 900" }])).toBe(400);
    expect(bodyTextWeight([{ style: "normal", weight: "500" }, { style: "normal", weight: "700" }])).toBe(500);
    expect(bodyTextWeight([{ style: "italic", weight: "400" }])).toBeUndefined();
  });

  it("maps body weight to line weight", () => {
    expect([300, 400, 500, 600, 700].map(strokeForWeight)).toEqual([1.25, 1.5, 2, 2, 2.5]);
  });

  it("takes corners from the radius guardrail and the line from the body weight", () => {
    const sharp = customSetSpec({}, { radiusPx: 0 }, 500);
    expect(sharp.spec).toEqual({ kind: "stroke", strokeWidth: 2, corners: "sharp" });
    expect(sharp.sources).toEqual(["stroke icons (default)", "sharp corners from radius.maxPx 0px", "2px line for body text at 500"]);
    expect(customSetSpec({}, {}).spec).toEqual({ kind: "stroke", strokeWidth: 1.5, corners: "rounded" });
  });

  it("keeps what the caller sets, and caps only for sharp corners", () => {
    expect(customSetSpec({ kind: "fill", strokeWidth: 1.75, corners: "rounded", caps: "square" }, { radiusPx: 0 }).spec).toEqual({ kind: "fill", strokeWidth: 1.75, corners: "rounded" });
    expect(customSetSpec({ caps: "butt" }, { corners: "sharp" }).spec.caps).toBe("butt");
    expect(customSetSpec({}, { strokeWidth: 1.75 }, 700).spec.strokeWidth).toBe(1.75);
  });

  it("adds a filled active style to stroke sets that need one", () => {
    const spec = { kind: "stroke" as const, strokeWidth: 2, corners: "sharp" as const, caps: "square" as const };
    expect(customSetStyles(spec, false)).toEqual({ style: "outline", styles: { outline: { kind: "stroke", corners: "sharp", strokeWidth: 2, strokeAdjustable: true, caps: "square" } } });
    const active = customSetStyles(spec, true);
    expect(active.activeStyle).toBe("solid");
    expect(active.styles["solid"]).toEqual({ kind: "fill", corners: "sharp", strokeWidth: 2, strokeAdjustable: false });
  });

  it("scores against the brief", () => {
    const spec = { kind: "stroke" as const, strokeWidth: 1.5, corners: "rounded" as const };
    expect(scoreCustomSet(spec, { radiusPx: 8, activeState: true })).toMatchObject({ score: 78, verdict: "accept", style: "outline", activeStyle: "solid" });
    expect(scoreCustomSet(spec, { radiusPx: 0, strokeWidth: 2 })).toMatchObject({ score: 25, verdict: "reject" });
  });
});

describe("custom set reference", () => {
  const entry = (name: string, createdAt: string): IconEntry => ({ name, style: "outline", file: `x/${name}.svg`, custom: { description: "d", queries: ["q"], createdAt } });
  const kit = (submittedAt: string, decision: "approved" | "changes") => ({ id: submittedAt, gate: "kit" as const, status: "submitted" as const, requestedAt: submittedAt, submittedAt, decision });

  it("follows the line weight for stroke sets", () => {
    expect(customSetBands("stroke", 2)).toEqual({ extent: 20, coverage: { min: 0.18, max: 0.62 }, segments: 40, label: "curated stroke icons" });
    expect(customSetBands("fill", 2).coverage).toEqual({ min: 0.18, max: 0.92 });
  });

  it("counts icons drawn before the latest approved kit review", () => {
    const icons = [entry("a", "2026-11-01T00:00:00Z"), entry("b", "2026-11-05T00:00:00Z"), { name: "house", style: "outline", file: "x" }];
    expect(approvedCustomIcons(icons, [kit("2026-11-03T00:00:00Z", "approved"), kit("2026-11-06T00:00:00Z", "changes")]).map((e) => e.name)).toEqual(["a"]);
    expect(approvedCustomIcons(icons, [])).toEqual([]);
  });

  it("switches to the approved icons at 8", () => {
    const svg = (inset: number) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="${inset}" y="${inset}" width="${24 - 2 * inset}" height="${24 - 2 * inset}" rx="2"/></svg>`;
    expect(customSetReference("stroke", 2, Array(7).fill(svg(4))).label).toBe("curated stroke icons");
    const ref = customSetReference("stroke", 2, Array(8).fill(svg(5)));
    expect(ref).toMatchObject({ extent: 16, label: "your 8 approved icons", coverage: { min: 0.18, max: 0.62 } });
    const big = checkCustomIcon(svg(2), { library: "custom", style: "outline", kind: "stroke", corners: "rounded", strokeWidth: 2, reference: ref });
    expect(big.issues.find((i) => i.rule === "custom-icon-optical-size")?.message).toContain("your 8 approved icons measure 16");
  });
});
