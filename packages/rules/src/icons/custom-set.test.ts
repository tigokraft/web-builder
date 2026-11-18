import { describe, expect, it } from "vitest";
import { bodyTextWeight, customSetSpec, customSetStyles, scoreCustomSet, strokeForWeight } from "./custom-set.js";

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
