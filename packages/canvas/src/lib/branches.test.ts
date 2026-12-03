import { describe, it, expect } from "vitest";
import { columnsFor, formatProbability } from "./branches";
import type { BranchSummary, CanvasState } from "./types";

function makeState(branches?: BranchSummary[]): CanvasState {
  return {
    project: null,
    tokens: null,
    cssVars: ":root { --color-bg: #ffffff; }",
    components: [],
    screens: [],
    comments: { comments: [], reviews: [] },
    validation: {
      tokens: { ok: true, issues: [] },
      components: { ok: true, issues: [] },
    },
    pendingReview: null,
    ...(branches !== undefined ? { branches } : {}),
  };
}

describe("branches helpers", () => {
  it("returns empty columns when state is null or undefined", () => {
    expect(columnsFor(null)).toEqual([]);
    expect(columnsFor(undefined)).toEqual([]);
  });

  it("places Current first followed by branches sorted by createdAt", () => {
    const later: BranchSummary = {
      id: "warm-editorial",
      label: "Warm Editorial",
      rationale: "Softer paper surface and serif pairing",
      probability: 0.35,
      createdAt: "2026-05-02T12:00:00.000Z",
      base: "current",
      artDirection: null,
      cssVars: ":root { --color-bg: #faf6ef; }",
    };
    const earlier: BranchSummary = {
      id: "crisp-mono",
      label: "Crisp Mono",
      rationale: "High-contrast monochrome palette",
      probability: 0.65,
      createdAt: "2026-05-01T08:00:00.000Z",
      base: "current",
      artDirection: null,
      cssVars: ":root { --color-bg: #f4f4f5; }",
    };

    const state = makeState([later, earlier]);
    const cols = columnsFor(state);

    expect(cols).toHaveLength(3);
    expect(cols[0]?.id).toBe("current");
    expect(cols[0]?.isCurrent).toBe(true);
    expect(cols[0]?.label).toBe("Current");
    expect(cols[0]?.cssVars).toBe(":root { --color-bg: #ffffff; }");

    expect(cols[1]?.id).toBe("crisp-mono");
    expect(cols[1]?.isCurrent).toBe(false);
    expect(cols[1]?.probability).toBe(0.65);
    expect(cols[1]?.cssVars).toBe(":root { --color-bg: #f4f4f5; }");

    expect(cols[2]?.id).toBe("warm-editorial");
    expect(cols[2]?.isCurrent).toBe(false);
    expect(cols[2]?.probability).toBe(0.35);

    // Does not mutate input branches array
    expect(state.branches?.[0]?.id).toBe("warm-editorial");
  });

  it("breaks equal createdAt ties by branch id", () => {
    const b: BranchSummary = {
      id: "beta",
      label: "Beta",
      rationale: "Second alphabetically",
      probability: 0.4,
      createdAt: "2026-05-01T08:00:00.000Z",
      base: "current",
      cssVars: "",
    };
    const a: BranchSummary = {
      id: "alpha",
      label: "Alpha",
      rationale: "First alphabetically",
      probability: 0.6,
      createdAt: "2026-05-01T08:00:00.000Z",
      base: "current",
      cssVars: "",
    };

    const cols = columnsFor(makeState([b, a]));
    expect(cols.map((c) => c.id)).toEqual(["current", "alpha", "beta"]);
  });

  it("returns only Current when branches are empty or omitted", () => {
    expect(columnsFor(makeState(undefined)).map((c) => c.id)).toEqual(["current"]);
    expect(columnsFor(makeState([])).map((c) => c.id)).toEqual(["current"]);
  });

  it("formats probabilities as percentages", () => {
    expect(formatProbability(0.65)).toBe("65%");
    expect(formatProbability(0.333)).toBe("33%");
    expect(formatProbability(0)).toBe("0%");
    expect(formatProbability(1)).toBe("100%");
    expect(formatProbability(1.2)).toBe("100%");
    expect(formatProbability(-0.1)).toBe("0%");
    expect(formatProbability(null)).toBe("");
    expect(formatProbability(undefined)).toBe("");
    expect(formatProbability(Number.NaN)).toBe("");
  });
});
