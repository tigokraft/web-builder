import { describe, expect, it } from "vitest";
import { makeIconifyTarGz, integrityOf } from "./fixtures.js";
import { filledBesideOutline, groupIconifyNames, iconifyAdapter, iconifyLibraryStub, splitStyle } from "./iconify.js";
import { readTarGz } from "./tar.js";

describe("splitStyle", () => {
  it("splits trailing style and size words", () => {
    expect(splitStyle("home-outline-rounded")).toEqual({ base: "home", style: "outline-rounded" });
    expect(splitStyle("add-24-regular")).toEqual({ base: "add", style: "24-regular" });
    expect(splitStyle("acorn")).toEqual({ base: "acorn", style: "default" });
    expect(splitStyle("outline")).toEqual({ base: "outline", style: "default" });
    expect(splitStyle("outline-home")).toEqual({ base: "home", style: "outline" });
    expect(splitStyle("baseline-add-alert")).toEqual({ base: "add-alert", style: "baseline" });
  });
});

describe("groupIconifyNames", () => {
  it("groups suffix styles and keeps rare suffixes in the name", () => {
    const names = Array.from({ length: 30 }, (_, i) => [`icon-${i}`, `icon-${i}-outline`]).flat();
    const grouped = groupIconifyNames([...names, "format-bold", "check-bold"]);
    expect(grouped.get("icon-3")).toEqual({ default: "icon-3", outline: "icon-3-outline" });
    expect(grouped.get("format-bold")).toEqual({ default: "format-bold" });
    expect(grouped.has("format")).toBe(false);
  });
});

describe("filledBesideOutline", () => {
  it("marks shape variants beside an outline style as filled", () => {
    expect([...filledBesideOutline(["default", "outline", "rounded", "outline-rounded", "sharp"])].sort()).toEqual(["default", "rounded", "sharp"]);
    expect([...filledBesideOutline(["outline", "baseline", "round", "twotone"])].sort()).toEqual(["baseline", "round"]);
    expect([...filledBesideOutline(["outline", "broken", "bold"])]).toEqual([]);
    expect([...filledBesideOutline(["default", "bold", "fill"])]).toEqual([]);
  });
});

describe("iconifyAdapter", () => {
  it("builds icons with styles and measures each style on the 24 grid", () => {
    const tgz = makeIconifyTarGz("demo", { title: "MIT", spdx: "MIT", url: "https://example.com/license" });
    const stub = iconifyLibraryStub("demo", { name: "Demo demo", license: { title: "MIT", spdx: "MIT" } }, { version: "1.0.0", tarball: "https://registry.npmjs.org/@iconify-json/demo/-/demo-1.0.0.tgz", integrity: integrityOf(tgz) });
    const adapter = iconifyAdapter(stub);
    const out = adapter.build(readTarGz(tgz, adapter.keep));
    expect(out.icons).toHaveLength(24);
    expect(Object.keys(out.icons[0]?.svg ?? {}).sort()).toEqual(["bold", "default", "fill"]);
    expect(out.icons[0]?.category).toBe("Shapes");
    expect(out.license).toContain("License: MIT (MIT)");
    const styles = Object.fromEntries((out.library?.styles ?? []).map((s) => [s.id, s]));
    expect(styles["default"]).toMatchObject({ kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, cornersEstimated: true, count: 24 });
    expect(styles["bold"]).toMatchObject({ kind: "stroke", strokeWidth: 2.25 });
    expect(styles["fill"]?.kind).toBe("fill");
    expect(out.library).toMatchObject({ id: "demo", origin: "iconify", grid: 256, voice: [] });
    expect(out.library?.source.package).toBe("@iconify-json/demo");
  });
});
