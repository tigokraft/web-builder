import { describe, expect, it } from "vitest";
import { licenseRequestSource, logoCards } from "./logos";

describe("logoCards", () => {
  it("lists logos by title with source, license and svg", () => {
    const cards = logoCards({
      file: {
        version: 1,
        sources: { "simple-icons": { package: "simple-icons", version: "16.38.0", integrity: "sha512-x" }, logos: { package: "@iconify-json/logos", version: "1.2.20", integrity: "sha512-y" } },
        logos: [
          { name: "stripe", source: "simple-icons", title: "Stripe", file: "f", width: 24, height: 24, hex: "635BFF", license: "CC0-1.0", licenseStatus: "allowed", guidelines: "https://stripe.com/brand", addedAt: "x" },
          { name: "github-icon", source: "logos", title: "GitHub", file: "g", width: 256, height: 250, license: "CC0-1.0", licenseStatus: "allowed", usage: "integrations", addedAt: "x" },
        ],
        updatedAt: "x",
      },
      svgs: { "simple-icons:stripe": "<svg>s</svg>" },
    });
    expect(cards).toEqual([
      { ref: "logos:github-icon", title: "GitHub", source: "SVG Logos 1.2.20", svg: null, license: "CC0-1.0, used without asking", usage: "integrations" },
      { ref: "simple-icons:stripe", title: "Stripe", source: "Simple Icons 16.38.0", svg: "<svg>s</svg>", license: "CC0-1.0, used without asking", guidelines: "https://stripe.com/brand", hex: "#635BFF" },
    ]);
    expect(logoCards(null)).toEqual([]);
  });

  it("names where a license request comes from", () => {
    const base = { name: "n", package: "p", version: "1", license: "GPL-3.0", reason: "r", obligations: [], requestedAt: "x" };
    expect(licenseRequestSource({ ...base, library: "simple-icons" })).toBe("the Simple Icons package 1");
    expect(licenseRequestSource({ ...base, library: "upload-acme", package: "design/icons/sources/upload-acme" })).toBe("your upload in design/icons/sources/upload-acme");
    expect(licenseRequestSource({ ...base, library: "mdi" })).toBe("Iconify mdi 1");
  });
});
