import { describe, it, expect } from "vitest";
import { scorePair, rankPairs } from "./pairing.js";
import { FontRecordSchema } from "./schema.js";
import type { FontRecord } from "./schema.js";

function font(overrides: Partial<FontRecord> & { id: string }): FontRecord {
  return {
    family: overrides.id,
    dir: `ofl/${overrides.id}`,
    class: "neo-grotesque",
    roles: ["text", "ui"],
    voice: ["neutral"],
    notes: "",
    license: { id: "OFL-1.1", rfn: [] },
    designer: `designer-${overrides.id}`,
    category: "SANS_SERIF",
    axes: [{ tag: "wght", min: 100, default: 400, max: 900 }],
    styles: [
      { weight: 400, italic: false },
      { weight: 700, italic: false },
    ],
    weightRange: [100, 900],
    hasItalic: true,
    metrics: {
      unitsPerEm: 1000,
      xHeightRatio: 0.5,
      capHeightRatio: 0.7,
      avgCharWidthRatio: 0.5,
      widthClass: 5,
    },
    features: ["tnum"],
    subsets: ["latin", "latin-ext"],
    files: [],
    provenance: { commit: "abc", fetchedAt: "2026-11-01" },
    ...overrides,
  };
}

const sans = font({ id: "sans-a" });
const serif = font({
  id: "serif-a",
  class: "transitional-serif",
  category: "SERIF",
});

describe("scorePair gate", () => {
  it("rejects a display-only body", () => {
    const body = font({ id: "disp", class: "display", roles: ["display"] });
    const result = scorePair(sans, body, {});
    expect(result.verdict).toBe("reject");
    expect(result.score).toBe(0);
    expect(result.gateFailures.length).toBeGreaterThan(0);
  });

  it("rejects a body without the brief subsets", () => {
    const body = font({ id: "latin-only", subsets: ["latin"] });
    const result = scorePair(sans, body, { subsets: ["latin", "cyrillic"] });
    expect(result.verdict).toBe("reject");
    expect(result.gateFailures.join(" ")).toContain("cyrillic");
  });

  it("rejects a body without italic or 700", () => {
    const noItalic = font({ id: "no-ital", hasItalic: false });
    expect(scorePair(sans, noItalic, {}).gateFailures.join(" ")).toContain(
      "italic"
    );
    const noBold = font({
      id: "no-bold",
      axes: [],
      styles: [{ weight: 400, italic: false }],
    });
    expect(scorePair(sans, noBold, {}).gateFailures.join(" ")).toContain(
      "400 and 700"
    );
  });

  it("accepts italic via a slnt axis", () => {
    const body = font({
      id: "slnt",
      hasItalic: false,
      axes: [
        { tag: "wght", min: 100, default: 400, max: 900 },
        { tag: "slnt", min: -10, default: 0, max: 0 },
      ],
    });
    expect(scorePair(sans, body, {}).gateFailures).toEqual([]);
  });
});

describe("scorePair scoring", () => {
  it("gives a serif heading with a sans body contrast 30", () => {
    const result = scorePair(serif, sans, {});
    expect(result.gateFailures).toEqual([]);
    expect(result.reasons[0]).toContain("contrast 30");
    // 30 contrast + 25 proportion + 11 role fit + 8 voice
    expect(result.score).toBe(74);
    expect(result.verdict).toBe("accept");
    expect(result.sizeAdjust).toBeUndefined();
  });

  it("gives a same-class pair contrast 0", () => {
    const other = font({ id: "sans-b" });
    const result = scorePair(sans, other, {});
    expect(result.reasons[0]).toContain("contrast 0");
  });

  it("gives a different class in the same group contrast 15", () => {
    const geo = font({ id: "geo", class: "geometric-sans" });
    expect(scorePair(sans, geo, {}).reasons[0]).toContain("contrast 15");
  });

  it("sets sizeAdjust when x-heights differ by more than 15%", () => {
    const small = font({
      id: "small-x",
      class: "transitional-serif",
      metrics: { ...serif.metrics, xHeightRatio: 0.4 },
    });
    const result = scorePair(small, sans, {});
    expect(result.sizeAdjust).toBe(1.25);
    expect(result.reasons.join(" ")).toContain("proportion 0");
  });

  it("subtracts 5 when average character widths differ by more than 15%", () => {
    const wide = font({
      id: "wide",
      metrics: { ...sans.metrics, avgCharWidthRatio: 0.65 },
    });
    const base = scorePair(serif, sans, {});
    const mismatched = scorePair(serif, wide, {});
    expect(base.score - mismatched.score).toBe(5);
    expect(mismatched.reasons.join(" ")).toContain(
      "average character width differs 23%: -5"
    );
  });

  it("ignores average character width differences up to 15%", () => {
    const close = font({
      id: "close",
      metrics: { ...sans.metrics, avgCharWidthRatio: 0.58 },
    });
    const result = scorePair(serif, close, {});
    expect(result.score).toBe(scorePair(serif, sans, {}).score);
    expect(result.reasons.join(" ")).not.toContain("average character width");
  });

  it("scores voice overlap against the brief", () => {
    const warm = font({ id: "warm", voice: ["warm", "calm"] });
    const result = scorePair(sans, warm, { voice: ["warm", "bold"] });
    expect(result.reasons.join(" ")).toContain("voice 8: 1 of 2");
  });

  it("applies the dataHeavy penalty when body lacks tnum", () => {
    const noTnum = font({ id: "no-tnum", features: [] });
    const plain = scorePair(serif, noTnum, {});
    const heavy = scorePair(serif, noTnum, { dataHeavy: true });
    expect(plain.score - heavy.score).toBe(5);
    const withTnum = scorePair(serif, sans, { dataHeavy: true });
    expect(withTnum.score).toBe(scorePair(serif, sans, {}).score);
  });

  it("credits a same-family pair with contrast 15 and proportion 25", () => {
    const result = scorePair(sans, sans, {});
    expect(result.gateFailures).toEqual([]);
    const text = result.reasons.join(" ");
    expect(text).toContain("contrast 15: single family");
    expect(text).toContain("proportion 25: single family");
    expect(text).toContain("shared origin 10");
    expect(result.sizeAdjust).toBeUndefined();
    // 15 + 25 + 11 role fit + 10 origin + 8 voice
    expect(result.score).toBe(69);
    expect(result.verdict).toBe("warn");
  });

  it("accepts a versatile single family that matches the brief voice", () => {
    const superFamily = font({
      id: "super",
      roles: ["text", "display"],
      voice: ["editorial", "elegant"],
      axes: [
        { tag: "wght", min: 100, default: 400, max: 900 },
        { tag: "opsz", min: 9, default: 14, max: 144 },
      ],
    });
    const result = scorePair(superFamily, superFamily, {
      voice: ["editorial", "elegant"],
    });
    // 15 + 25 + 15 role fit + 10 origin + 15 voice
    expect(result.score).toBe(80);
    expect(result.verdict).toBe("accept");
    expect(result.score).toBeGreaterThanOrEqual(70);
  });

  it("puts a single family with mismatched voice in warn", () => {
    const superFamily = font({
      id: "super",
      roles: ["text", "display"],
      voice: ["editorial", "elegant"],
      axes: [
        { tag: "wght", min: 100, default: 400, max: 900 },
        { tag: "opsz", min: 9, default: 14, max: 144 },
      ],
    });
    const result = scorePair(superFamily, superFamily, {
      voice: ["playful", "bold"],
    });
    expect(result.score).toBe(65);
    expect(result.verdict).toBe("warn");
  });

  it("gates a same-family pair with a narrow weight range", () => {
    const narrow = font({ id: "narrow", weightRange: [400, 700] });
    const result = scorePair(narrow, narrow, {});
    expect(result.verdict).toBe("reject");
    expect(result.gateFailures.join(" ")).toContain("300 to 700");
  });

  it("gives the same designer shared origin 6", () => {
    const sibling = font({ id: "sibling", designer: sans.designer });
    expect(scorePair(sans, sibling, {}).reasons.join(" ")).toContain(
      "shared origin 6"
    );
  });
});

describe("rankPairs", () => {
  const catalog = [
    sans,
    serif,
    font({ id: "geo", class: "geometric-sans" }),
    font({ id: "disp", class: "display", roles: ["display"] }),
  ];

  it("orders by score, then heading id, then body id, and drops rejects", () => {
    const ranked = rankPairs(catalog, {}, { limit: 50 });
    expect(ranked.every((r) => r.verdict !== "reject")).toBe(true);
    expect(ranked.every((r) => r.bodyId !== "disp")).toBe(true);
    for (let i = 1; i < ranked.length; i++) {
      const prev = ranked[i - 1]!;
      const cur = ranked[i]!;
      expect(prev.score).toBeGreaterThanOrEqual(cur.score);
      if (prev.score === cur.score) {
        const key = (r: typeof prev) => `${r.headingId}|${r.bodyId}`;
        expect(key(prev) <= key(cur)).toBe(true);
      }
    }
  });

  it("can return a same-family pair", () => {
    const superFamily = font({
      id: "super",
      roles: ["text", "display"],
      axes: [
        { tag: "wght", min: 100, default: 400, max: 900 },
        { tag: "opsz", min: 9, default: 14, max: 144 },
      ],
    });
    const ranked = rankPairs([superFamily], {}, {});
    expect(ranked).toHaveLength(1);
    expect(ranked[0]!.headingId).toBe("super");
    expect(ranked[0]!.bodyId).toBe("super");
    expect(ranked[0]!.verdict).toBe("accept");
  });

  it("respects limit", () => {
    expect(rankPairs(catalog, {}, { limit: 2 })).toHaveLength(2);
    expect(rankPairs(catalog, {})).toHaveLength(5);
  });

  it("restricts candidates by headingIds and bodyIds", () => {
    const ranked = rankPairs(
      catalog,
      {},
      { headingIds: ["serif-a"], bodyIds: ["sans-a", "geo"] }
    );
    expect(ranked.length).toBe(2);
    expect(ranked.every((r) => r.headingId === "serif-a")).toBe(true);
    expect(ranked[0]!.score).toBeGreaterThanOrEqual(ranked[1]!.score);
  });
});

describe("FontRecordSchema", () => {
  it("parses a minimal valid record", () => {
    expect(FontRecordSchema.safeParse(sans).success).toBe(true);
  });

  it("rejects an unknown license id", () => {
    const bad = { ...sans, license: { id: "MIT", rfn: [] } };
    expect(FontRecordSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects empty roles", () => {
    expect(FontRecordSchema.safeParse({ ...sans, roles: [] }).success).toBe(
      false
    );
  });
});
