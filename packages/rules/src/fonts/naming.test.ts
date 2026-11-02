import { describe, expect, it } from "vitest";
import { checkCustomFamilyName, familySlug, forbiddenNameWords, postScriptFamily } from "./naming.js";

describe("checkCustomFamilyName", () => {
  const lato = { originalFamily: "Lato", rfn: ["Lato"] };

  it("accepts a name unrelated to the original", () => {
    expect(checkCustomFamilyName("Acme Text", lato)).toEqual([]);
  });

  it("refuses a Reserved Font Name word", () => {
    const problems = checkCustomFamilyName("Lato Tabular", lato);
    expect(problems.some((p) => p.includes('Reserved Font Name "Lato"'))).toBe(true);
  });

  it("refuses an RFN glued into another word", () => {
    expect(checkCustomFamilyName("Acmelato", lato).length).toBeGreaterThan(0);
  });

  it("refuses words of the original family even without an RFN", () => {
    const problems = checkCustomFamilyName("Inter Tight Custom", { originalFamily: "Inter", rfn: [] });
    expect(problems[0]).toMatch(/reuses "inter"/);
  });

  it("refuses bad characters and long names", () => {
    expect(checkCustomFamilyName("Acmé", lato).length).toBeGreaterThan(0);
    expect(checkCustomFamilyName("A".repeat(32), lato).length).toBeGreaterThan(0);
    expect(checkCustomFamilyName("  ", lato)).toEqual(["The family name is empty."]);
  });
});

describe("helpers", () => {
  it("slugs and PostScript names", () => {
    expect(familySlug("Acme Text 2")).toBe("acme-text-2");
    expect(familySlug("Écrit Sans")).toBe("ecrit-sans");
    expect(postScriptFamily("Acme Text")).toBe("AcmeText");
  });

  it("lists forbidden words", () => {
    expect(forbiddenNameWords({ originalFamily: "PT Serif", rfn: ["PT Sans", "ParaType"] })).toEqual([
      "pt",
      "serif",
      "sans",
      "paratype",
    ]);
  });
});
