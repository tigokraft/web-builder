import { describe, expect, it } from "vitest";
import { iconLicensePolicy } from "./license.js";

describe("iconLicensePolicy", () => {
  it("uses permissive licenses without asking", () => {
    for (const id of ["MIT", "ISC", "Apache-2.0", "CC0-1.0", "BSD-3-Clause"]) expect(iconLicensePolicy(id).status).toBe("allowed");
  });

  it("uses CC BY with credits", () => {
    const p = iconLicensePolicy("CC-BY-4.0");
    expect(p.status).toBe("attribution");
    expect(p.obligations.join(" ")).toContain("credits.json");
  });

  it("asks before copyleft, share-alike, non-commercial and unknown licenses", () => {
    expect(iconLicensePolicy("GPL-3.0").status).toBe("approval");
    expect(iconLicensePolicy("CC-BY-SA-4.0").status).toBe("approval");
    expect(iconLicensePolicy("CC-BY-NC-4.0")).toMatchObject({ status: "approval", commercial: false });
    expect(iconLicensePolicy("OFL-1.1").status).toBe("approval");
    expect(iconLicensePolicy(undefined)).toMatchObject({ status: "approval", commercial: false });
  });
});
