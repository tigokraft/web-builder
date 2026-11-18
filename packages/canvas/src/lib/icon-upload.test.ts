import { describe, expect, it } from "vitest";
import { isIconUploadFile, skippedByReason, uploadLicenseLabel } from "./icon-upload";

describe("icon upload helpers", () => {
  it("takes SVGs, zips and license files", () => {
    expect(isIconUploadFile("set/outline/home.svg")).toBe(true);
    expect(isIconUploadFile("acme.ZIP")).toBe(true);
    expect(isIconUploadFile("set/LICENSE.md")).toBe(true);
    expect(isIconUploadFile("set/package.json")).toBe(true);
    expect(isIconUploadFile("set/.DS_Store")).toBe(false);
    expect(isIconUploadFile("preview.png")).toBe(false);
  });

  it("labels licenses", () => {
    expect(uploadLicenseLabel({ license: { id: "MIT", evidence: [] }, licenseStatus: "allowed" })).toBe("MIT, used without asking");
    expect(uploadLicenseLabel({ license: { id: "unknown", evidence: [] }, licenseStatus: "approval" })).toBe("No license found, needs your approval");
  });

  it("groups skipped files by reason", () => {
    expect(
      skippedByReason([
        { file: "a.svg", reason: "draws in 2 colours (#000000, #ff0000); an interface icon uses one" },
        { file: "b.svg", reason: "draws in 2 colours (#000000, #00ff00); an interface icon uses one" },
        { file: "c.svg", reason: "is drawn on 20; the set is drawn on 24. Export it at 24" },
      ])
    ).toEqual([
      { reason: "Draws in 2 colours; an interface icon uses one", files: ["a.svg", "b.svg"] },
      { reason: "Drawn on another size; the set is drawn on 24. Export it at 24", files: ["c.svg"] },
    ]);
  });
});
