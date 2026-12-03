import { describe, expect, it } from "vitest";
import { WordmarkInputSchema, wordmarkIssues, wordmarkSlug } from "./wordmark.js";

const rules = (input: Parameters<typeof wordmarkIssues>[0]) => wordmarkIssues(input).map((i) => `${i.rule}:${i.severity}`);

describe("wordmarkIssues", () => {
  it("passes lowercase with mild tracking", () => {
    expect(wordmarkIssues({ text: "ledger", tracking: -20 })).toEqual([]);
  });

  it("asks capitals to open up", () => {
    expect(rules({ text: "LEDGER" })).toEqual(["wordmark-caps-tracking:warning"]);
    expect(rules({ text: "LEDGER", tracking: 40 })).toEqual([]);
    expect(rules({ text: "L" })).toEqual([]);
  });

  it("warns on tracking that makes letters touch", () => {
    expect(rules({ text: "ledger", tracking: -80 })).toEqual(["wordmark-tracking:warning"]);
  });

  it("refuses pairs outside the text and warns on large ones", () => {
    expect(rules({ text: "Ledger", kerning: { AV: -20 } })).toEqual(["wordmark-kerning:error"]);
    expect(rules({ text: "Ledger", kerning: { le: -20 } })).toEqual(["wordmark-kerning:error"]);
    expect(rules({ text: "Ledger", kerning: { Le: -150 } })).toEqual(["wordmark-kerning:warning"]);
    expect(rules({ text: "Ledger", kerning: { Le: -30 } })).toEqual([]);
  });
});

describe("WordmarkInputSchema", () => {
  it("accepts feature strings and rejects malformed axes", () => {
    expect(WordmarkInputSchema.safeParse({ text: "x", features: ["ss01", "-liga", "cv05=2"] }).success).toBe(true);
    expect(WordmarkInputSchema.safeParse({ text: "x", axes: { weight: 700 } }).success).toBe(false);
  });
});

describe("wordmarkSlug", () => {
  it("kebab-cases and strips accents", () => {
    expect(wordmarkSlug("Café Noir!")).toBe("cafe-noir");
    expect(wordmarkSlug("★")).toBe("wordmark");
  });
});
