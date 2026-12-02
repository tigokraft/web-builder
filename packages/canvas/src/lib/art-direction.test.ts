import { describe, it, expect } from "vitest";
import {
  compileArtDirectionToGuardrails,
  type ArtDirectionFile,
} from "@design-agent/rules";
import {
  artDirectionSentences,
  compiledFields,
  postureLabel,
} from "./art-direction";
import type { Guardrails } from "./types";

describe("postureLabel", () => {
  it("maps every posture to its human label", () => {
    expect(postureLabel("classical_swiss")).toBe("Classical Swiss");
    expect(postureLabel("editorial_print")).toBe("Editorial print");
    expect(postureLabel("expressive_consumer")).toBe("Expressive consumer");
    expect(postureLabel("utilitarian_dense")).toBe("Utilitarian dense");
    expect(postureLabel("controlled_antidesign")).toBe("Controlled anti-design");
  });
});

describe("artDirectionSentences", () => {
  it("formats six plain sentences for a classical_swiss file", () => {
    const file: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    const sentences = artDirectionSentences(file);
    expect(sentences).toHaveLength(6);

    expect(sentences[0]).toContain("1 family");
    expect(sentences[0]).toContain("single family grotesk");
    expect(sentences[0]).toContain("display at least 2.5 times body");

    expect(sentences[1]).toContain("monochrome plus one");
    expect(sentences[1]).toContain("5%");
    expect(sentences[1]).toContain("pure achromatic");

    expect(sentences[2]).toContain("0, 2, 4px");
    expect(sentences[2]).toContain("flat hairline");
    expect(sentences[2]).toContain("no gradients");

    expect(sentences[3]).toContain("balanced");
    expect(sentences[3]).toContain("1 primary action per viewport");

    expect(sentences[4]).toContain("carbon productive bezier");
    expect(sentences[4]).toContain("0 expressive moments per screen");

    expect(sentences[5]).toContain("side-tab-stripe");
    expect(sentences[5]).toContain("exception budget 1");
  });

  it("strips 9999 pill sentinel from radius scale and respects overrides", () => {
    const file: ArtDirectionFile = {
      version: 1,
      meta: { posture: "expressive_consumer" },
      typography: { maxTypeFamilies: 2, h1ToBodyMinRatio: 3 },
      surface: {
        radiusScalePx: [0, 8, 16, 9999],
        ornament: { allowGradients: true, allowDropShadows: true },
      },
    };
    const sentences = artDirectionSentences(file);
    expect(sentences[0]).toContain("2 families");
    expect(sentences[0]).toContain("display at least 3 times body");
    expect(sentences[2]).toContain("0, 8, 16px");
    expect(sentences[2]).not.toContain("9999");
    expect(sentences[2]).toContain("gradients and shadows allowed");
  });
});

describe("compiledFields", () => {
  it("detects fields added by art-direction compilation and ignores raw fields", () => {
    const artDirection: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    const raw: Guardrails = {
      version: 1,
      fonts: { maxFamilies: 2 },
      forbid: [{ id: "gradient", description: "No gradients" }],
    };
    const effective = compileArtDirectionToGuardrails(
      {
        version: 1,
        fonts: { maxFamilies: 2 },
        forbid: [{ id: "gradient", description: "No gradients" }],
      },
      artDirection
    );

    const fields = compiledFields(raw, effective);
    expect(fields.has("fonts.maxFamilies")).toBe(false);
    expect(fields.has("forbid.gradient")).toBe(false);
    expect(fields.has("radius.allowedPx")).toBe(true);
    expect(fields.has("radius.maxPx")).toBe(true);
    expect(fields.has("color.maxAccents")).toBe(true);
    expect(fields.has("layout.minWhitespaceRatio")).toBe(true);
    expect(fields.has("forbid.box-shadow")).toBe(true);
  });

  it("returns empty set when effective is null or matches raw", () => {
    const raw: Guardrails = {
      version: 1,
      fonts: { maxFamilies: 1 },
      radius: { allowedPx: [0, 4], maxPx: 4 },
      color: { maxAccents: 1 },
      layout: { minWhitespaceRatio: 0.4 },
    };
    expect(compiledFields(raw, null).size).toBe(0);
    expect(compiledFields(raw, raw).size).toBe(0);
  });

  it("marks all compiled fields when raw is null", () => {
    const effective = compileArtDirectionToGuardrails(
      { version: 1 },
      { version: 1, meta: { posture: "classical_swiss" } }
    );
    const fields = compiledFields(null, effective);
    expect(fields).toEqual(
      new Set([
        "fonts.maxFamilies",
        "radius.allowedPx",
        "radius.maxPx",
        "color.maxAccents",
        "layout.minWhitespaceRatio",
        "forbid.gradient",
        "forbid.box-shadow",
      ])
    );
  });
});
