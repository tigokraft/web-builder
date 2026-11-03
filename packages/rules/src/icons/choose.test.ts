import { describe, expect, it } from "vitest";
import { getIconLibraries, getIconLibrary } from "./catalog.js";
import { rankIconLibraries, scoreIconLibrary, wantedCorners } from "./choose.js";

function lib(id: string) {
  const l = getIconLibrary(id);
  if (!l) throw new Error(`missing ${id}`);
  return l;
}

describe("icon catalog", () => {
  it("lists the seven libraries with pinned sources", () => {
    const ids = getIconLibraries().map((l) => l.id);
    expect(ids).toEqual(["neat", "lucide", "phosphor", "hugeicons", "iconoir", "tabler", "lineicons"]);
    for (const l of getIconLibraries()) {
      expect(l.source.tarball).toContain(l.source.version);
      expect(l.source.integrity).toMatch(/^sha512-/);
    }
  });

  it("resolves by id, name or package", () => {
    expect(getIconLibrary("Tabler Icons")?.id).toBe("tabler");
    expect(getIconLibrary("@phosphor-icons/core")?.id).toBe("phosphor");
    expect(getIconLibrary("feather")).toBeUndefined();
  });
});

describe("wantedCorners", () => {
  it("reads small radii as sharp", () => {
    expect(wantedCorners({ radiusPx: 0 })).toBe("sharp");
    expect(wantedCorners({ radiusPx: 2 })).toBe("sharp");
    expect(wantedCorners({ radiusPx: 8 })).toBe("rounded");
    expect(wantedCorners({ radiusPx: 0, corners: "rounded" })).toBe("rounded");
    expect(wantedCorners({})).toBeUndefined();
  });
});

describe("rankIconLibraries", () => {
  it("puts the sharp-cornered set first for square UI", () => {
    const ranked = rankIconLibraries({ radiusPx: 0 });
    expect(ranked[0]?.library).toBe("neat");
    expect(ranked[0]?.style).toBe("sharp-stroke");
    expect(ranked.find((r) => r.library === "lucide")?.verdict).toBe("reject");
  });

  it("prefers sets with a full filled pair when active states are needed", () => {
    const phosphor = scoreIconLibrary(lib("phosphor"), { activeState: true });
    const lucide = scoreIconLibrary(lib("lucide"), { activeState: true });
    expect(phosphor.activeStyle).toBe("fill");
    expect(lucide.activeStyle).toBeUndefined();
    expect(phosphor.score).toBeGreaterThan(lucide.score);
    expect(lucide.reasons.join(" ")).toContain("no filled style");
  });

  it("picks the phosphor weight nearest the target stroke", () => {
    expect(scoreIconLibrary(lib("phosphor"), { strokeWidth: 2.25 }).style).toBe("bold");
    expect(scoreIconLibrary(lib("phosphor"), { strokeWidth: 1 }).style).toBe("light");
  });

  it("sets an adjustable stroke to the target width", () => {
    const r = scoreIconLibrary(lib("lucide"), { strokeWidth: 1.5 });
    expect(r.strokeWidth).toBe(1.5);
    expect(r.reasons.join(" ")).toContain("stroke-width can be set");
  });

  it("derives voice from font classes", () => {
    const r = scoreIconLibrary(lib("phosphor"), { fontClasses: ["humanist-sans"] });
    expect(r.reasons.join(" ")).toContain("voice friendly, humanist");
  });

  it("penalizes a missing framework package", () => {
    const r = scoreIconLibrary(lib("neat"), { framework: "vue" });
    expect(r.reasons.join(" ")).toContain("no vue package");
  });

  it("scores a named style", () => {
    const r = scoreIconLibrary(lib("tabler"), {}, "filled");
    expect(r.style).toBe("filled");
  });
});
