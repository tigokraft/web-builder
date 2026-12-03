import { describe, it, expect } from "vitest";
import { resolveArtDirection } from "../art-direction.js";
import { MAX_CRAFT_ISSUES_PER_RULE } from "./types.js";
import {
  EMPTY_COMPOSITION_FINDINGS,
  NINE_GRID_WEIGHTS,
  alignmentRails,
  compositionIssues,
  densityCv,
  focalDominance,
  foldOf,
  vmeBalance,
  type CompositionBlock,
  type CompositionBorder,
  type CompositionContext,
  type CompositionCta,
  type CompositionElement,
  type CompositionFindings,
  type CompositionSection,
} from "./composition.js";

const VIEWPORT = { width: 1200, height: 900 };

const BASE_CTX: CompositionContext = {
  path: "screens.landing",
  where: "at desktop light",
  isScreen: true,
};

function makeElement(
  overrides: Partial<CompositionElement> = {}
): CompositionElement {
  return {
    id: "el",
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    lc: 90,
    chroma: 0,
    fontScale: 1,
    isText: false,
    sparsity: 1,
    ...overrides,
  };
}

function makeBlock(
  overrides: Partial<CompositionBlock> = {}
): CompositionBlock {
  return {
    id: "blk",
    section: "main",
    x: 0,
    y: 0,
    width: 300,
    height: 120,
    exception: null,
    ...overrides,
  };
}

function makeCta(overrides: Partial<CompositionCta> = {}): CompositionCta {
  return {
    id: "cta",
    x: 100,
    y: 100,
    width: 160,
    height: 44,
    ...overrides,
  };
}

function makeBorder(
  overrides: Partial<CompositionBorder> = {}
): CompositionBorder {
  return {
    containerId: "c1",
    orientation: "h",
    position: 100,
    start: 0,
    end: 200,
    width: 1,
    ...overrides,
  };
}

function makeSection(
  overrides: Partial<CompositionSection> = {}
): CompositionSection {
  return {
    id: "sec",
    top: 0,
    height: 600,
    inkCoverage: 0.4,
    ...overrides,
  };
}

function makeFindings(
  overrides: Partial<CompositionFindings> = {}
): CompositionFindings {
  return {
    ...EMPTY_COMPOSITION_FINDINGS,
    viewport: { ...VIEWPORT },
    documentHeight: 1800,
    ...overrides,
  };
}

describe("composition helpers", () => {
  it("exports expected nine-grid weights summing to 0.97", () => {
    expect(NINE_GRID_WEIGHTS).toHaveLength(9);
    const total = NINE_GRID_WEIGHTS.reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(0.97, 6);
  });

  describe("vmeBalance", () => {
    it("returns score 1 and centered centroid when total weight is 0", () => {
      const res = vmeBalance([], VIEWPORT);
      expect(res).toEqual({
        bm: 1,
        score: 1,
        centroid: { x: 600, y: 450 },
        totalWeight: 0,
      });
    });

    it("scores near 1 for a centered symmetric layout", () => {
      const elements = [
        makeElement({ id: "left", x: 150, y: 300, width: 200, height: 300 }),
        makeElement({ id: "center", x: 500, y: 300, width: 200, height: 300 }),
        makeElement({ id: "right", x: 850, y: 300, width: 200, height: 300 }),
      ];
      const res = vmeBalance(elements, VIEWPORT);
      expect(res.bm).toBeGreaterThan(0.97);
      expect(res.score).toBeGreaterThan(0.95);
      expect(res.centroid.x).toBeGreaterThan(580);
      expect(res.centroid.x).toBeLessThan(620);
      expect(res.centroid.y).toBeCloseTo(450, 4);
      expect(res.totalWeight).toBeGreaterThan(0);
    });

    it("scores low for a corner-heavy layout and ignores fold 1 elements", () => {
      const elements = [
        makeElement({
          id: "corner",
          x: 0,
          y: 0,
          width: 120,
          height: 90,
          lc: 100,
          sparsity: 1,
        }),
        makeElement({
          id: "below-fold",
          x: 900,
          y: 950,
          width: 300,
          height: 300,
          lc: 100,
          sparsity: 1,
        }),
      ];
      const res = vmeBalance(elements, VIEWPORT);
      expect(res.centroid.x).toBeCloseTo(60, 4);
      expect(res.centroid.y).toBeCloseTo(45, 4);
      expect(res.bm).toBeLessThan(0.2);
      expect(res.score).toBeLessThan(0.05);
    });
  });

  describe("alignmentRails", () => {
    it("clusters edges within tolerance and computes CM", () => {
      const blocks: CompositionBlock[] = [
        makeBlock({ id: "b1", x: 100, y: 100 }),
        makeBlock({ id: "b2", x: 101, y: 300 }),
        makeBlock({ id: "b3", x: 500, y: 102 }),
        makeBlock({ id: "b4", x: 500, y: 301 }),
      ];
      const res = alignmentRails(blocks, 2);
      expect(res.vertical).toHaveLength(2);
      expect(res.horizontal).toHaveLength(2);
      expect(res.cm).toBeCloseTo(0.5, 6);
      expect(res.orphans).toEqual([]);
    });

    it("detects orphan at 5px from a 3-block rail, ignores 1px and 20px", () => {
      const blocks: CompositionBlock[] = [
        makeBlock({ id: "r1", x: 100, y: 0 }),
        makeBlock({ id: "r2", x: 100, y: 150 }),
        makeBlock({ id: "r3", x: 100, y: 300 }),
        makeBlock({ id: "same-rail", x: 101, y: 450 }),
        makeBlock({ id: "orphan-5", x: 105, y: 600 }),
        makeBlock({ id: "far-20", x: 120, y: 750 }),
      ];
      const res = alignmentRails(blocks, 2);
      expect(res.orphans).toHaveLength(1);
      expect(res.orphans[0]?.blockId).toBe("orphan-5");
      expect(res.orphans[0]?.distance).toBeCloseTo(4.75, 2);
    });
  });

  describe("foldOf and densityCv", () => {
    it("computes 0-based fold index", () => {
      expect(foldOf(0, 900)).toBe(0);
      expect(foldOf(899, 900)).toBe(0);
      expect(foldOf(900, 900)).toBe(1);
      expect(foldOf(1850, 900)).toBe(2);
      expect(foldOf(100, 0)).toBe(0);
    });

    it("computes population CV of section inkCoverage", () => {
      expect(densityCv([])).toBe(0);
      expect(densityCv([makeSection({ inkCoverage: 0.5 })])).toBe(0);
      expect(
        densityCv([
          makeSection({ id: "a", inkCoverage: 0 }),
          makeSection({ id: "b", inkCoverage: 0 }),
        ])
      ).toBe(0);
      const cv = densityCv([
        makeSection({ id: "a", inkCoverage: 0.2 }),
        makeSection({ id: "b", inkCoverage: 0.4 }),
        makeSection({ id: "c", inkCoverage: 0.6 }),
      ]);
      expect(cv).toBeCloseTo(Math.sqrt(0.08 / 3) / 0.4, 6);
    });
  });

  describe("focalDominance", () => {
    it("returns 0 when fewer than 4 elements and max/median otherwise", () => {
      expect(focalDominance([])).toEqual({ ratio: 0, topId: null });
      const three = [
        makeElement({ id: "a", width: 400, height: 200 }),
        makeElement({ id: "b", width: 100, height: 100 }),
        makeElement({ id: "c", width: 100, height: 100 }),
      ];
      expect(focalDominance(three)).toEqual({ ratio: 0, topId: "a" });

      const four = [
        makeElement({
          id: "hero",
          width: 400,
          height: 100,
          lc: 100,
          chroma: 0.2,
          fontScale: 2,
          isText: true,
        }),
        makeElement({
          id: "p1",
          width: 100,
          height: 100,
          lc: 80,
          chroma: 0,
          fontScale: 1,
          isText: true,
        }),
        makeElement({
          id: "p2",
          width: 100,
          height: 100,
          lc: 80,
          chroma: 0,
          fontScale: 1,
          isText: true,
        }),
        makeElement({
          id: "p3",
          width: 100,
          height: 100,
          lc: 80,
          chroma: 0,
          fontScale: 1,
          isText: true,
        }),
      ];
      const res = focalDominance(four);
      expect(res.topId).toBe("hero");
      const heroI = 200 * 1 * 1.4 * 2;
      const peerI = 100 * 0.8 * 1 * 1;
      expect(res.ratio).toBeCloseTo(heroI / peerI, 6);
    });
  });
});

describe("compositionIssues", () => {
  it("returns no issues for EMPTY_COMPOSITION_FINDINGS and does not mutate frozen input", () => {
    const frozen = Object.freeze({
      ...EMPTY_COMPOSITION_FINDINGS,
      viewport: Object.freeze({ width: 1200, height: 900 }),
      elements: Object.freeze([] as CompositionElement[]),
      blocks: Object.freeze([] as CompositionBlock[]),
      ctas: Object.freeze([] as CompositionCta[]),
      borders: Object.freeze([] as CompositionBorder[]),
      sections: Object.freeze([] as CompositionSection[]),
    }) as unknown as CompositionFindings;

    expect(compositionIssues(EMPTY_COMPOSITION_FINDINGS, BASE_CTX)).toEqual([]);
    expect(compositionIssues(frozen, BASE_CTX)).toEqual([]);
  });

  describe("cmp-balance", () => {
    it("warns on preset vmeBalanceRange[0], errors when explicit, and warns above vmeBalanceRange[1]", () => {
      const resolved = resolveArtDirection({
        version: 1,
        meta: { posture: "classical_swiss" },
        spatial: { vmeBalanceRange: [0.55, 0.8] },
      });

      const cornerHeavy = makeFindings({
        elements: [
          makeElement({ id: "e1", x: 10, y: 10, width: 150, height: 150 }),
          makeElement({ id: "e2", x: 20, y: 20, width: 140, height: 140 }),
          makeElement({ id: "e3", x: 30, y: 30, width: 120, height: 120 }),
        ],
      });
      const presetLowIssues = compositionIssues(cornerHeavy, {
        ...BASE_CTX,
        resolved,
      }).filter((i) => i.rule === "cmp-balance");
      expect(presetLowIssues).toHaveLength(1);
      expect(presetLowIssues[0]?.severity).toBe("warning");
      expect(presetLowIssues[0]?.message).toContain("0.55");

      const explicitLowIssues = compositionIssues(cornerHeavy, {
        ...BASE_CTX,
        resolved,
        explicit: { vmeBalanceRange: true },
      }).filter((i) => i.rule === "cmp-balance");
      expect(explicitLowIssues).toHaveLength(1);
      expect(explicitLowIssues[0]?.severity).toBe("error");
      expect(explicitLowIssues[0]?.message).toContain("0.55");

      const centered = makeFindings({
        elements: [
          makeElement({ id: "c1", x: 200, y: 200, width: 200, height: 500 }),
          makeElement({ id: "c2", x: 500, y: 200, width: 200, height: 500 }),
          makeElement({ id: "c3", x: 800, y: 200, width: 200, height: 500 }),
        ],
      });
      const highIssues = compositionIssues(centered, {
        ...BASE_CTX,
        resolved,
        explicit: { vmeBalanceRange: true },
      }).filter((i) => i.rule === "cmp-balance");
      expect(highIssues).toHaveLength(1);
      expect(highIssues[0]?.severity).toBe("warning");
      expect(highIssues[0]?.message).toContain("0.8");

      // Without resolved: symmetric default warns below 0.72; asymmetric partial warns below 0.45
      const offCenter = makeFindings({
        elements: [
          makeElement({ id: "o1", x: 300, y: 350, width: 100, height: 200 }),
          makeElement({ id: "o2", x: 450, y: 350, width: 100, height: 200 }),
          makeElement({ id: "o3", x: 550, y: 350, width: 100, height: 200 }),
        ],
      });
      // Centroid at x~506, y=450 -> score ~0.534 (between 0.45 and 0.72)
      const defaultWarn = compositionIssues(offCenter, BASE_CTX).filter(
        (i) => i.rule === "cmp-balance"
      );
      expect(defaultWarn).toHaveLength(1);
      expect(defaultWarn[0]?.severity).toBe("warning");
      expect(defaultWarn[0]?.message).toContain("0.72");

      const asymCtx: CompositionContext = {
        ...BASE_CTX,
        resolved: {
          ...resolved,
          spatial: {
            ...resolved.spatial,
            balanceStrategy: "asymmetric_strong_axis",
            vmeBalanceRange: undefined as unknown as [number, number],
          },
        },
      };
      expect(
        compositionIssues(offCenter, asymCtx).filter(
          (i) => i.rule === "cmp-balance"
        )
      ).toEqual([]);
    });

    it("skips cmp-balance when not a screen or fewer than 3 weighted elements", () => {
      const cornerHeavy = makeFindings({
        elements: [
          makeElement({ id: "e1", x: 0, y: 0, width: 100, height: 100 }),
          makeElement({ id: "e2", x: 10, y: 10, width: 100, height: 100 }),
        ],
      });
      expect(
        compositionIssues(cornerHeavy, BASE_CTX).filter(
          (i) => i.rule === "cmp-balance"
        )
      ).toEqual([]);

      const threeCorner = makeFindings({
        elements: [
          makeElement({ id: "e1", x: 0, y: 0, width: 100, height: 100 }),
          makeElement({ id: "e2", x: 10, y: 10, width: 100, height: 100 }),
          makeElement({ id: "e3", x: 20, y: 20, width: 100, height: 100 }),
        ],
      });
      expect(
        compositionIssues(threeCorner, { ...BASE_CTX, isScreen: false }).filter(
          (i) => i.rule === "cmp-balance"
        )
      ).toEqual([]);
    });
  });

  describe("cmp-orphan-edge", () => {
    it("errors on orphan 5px off a 3-block rail, ignores 1px, 20px, and exceptions", () => {
      const findings = makeFindings({
        blocks: [
          makeBlock({ id: "r1", x: 100, y: 0 }),
          makeBlock({ id: "r2", x: 100, y: 120 }),
          makeBlock({ id: "r3", x: 100, y: 240 }),
          makeBlock({ id: "same-1px", x: 101, y: 360 }),
          makeBlock({ id: "orphan-5px", x: 105, y: 480 }),
          makeBlock({
            id: "exempt-9px",
            x: 109,
            y: 600,
            exception: "asymmetric-overlap",
          }),
          makeBlock({ id: "far-20px", x: 120, y: 720 }),
        ],
      });

      const issues = compositionIssues(findings, BASE_CTX).filter(
        (i) => i.rule === "cmp-orphan-edge"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("error");
      expect(issues[0]?.message).toContain("orphan-5px");
    });
  });

  describe("cmp-rails and cmp-grid-snap", () => {
    it("flags high vertical rail ratio and classical_swiss CM > 0.5", () => {
      const scattered = makeFindings({
        blocks: [
          makeBlock({ id: "b1", x: 40, y: 40 }),
          makeBlock({ id: "b2", x: 90, y: 140 }),
          makeBlock({ id: "b3", x: 140, y: 240 }),
          makeBlock({ id: "b4", x: 190, y: 340 }),
          makeBlock({ id: "b5", x: 240, y: 440 }),
          makeBlock({ id: "b6", x: 290, y: 540 }),
        ],
      });

      const defaultRails = compositionIssues(scattered, BASE_CTX).filter(
        (i) => i.rule === "cmp-rails"
      );
      expect(defaultRails).toHaveLength(1);
      expect(defaultRails[0]?.severity).toBe("warning");

      const swiss = resolveArtDirection({
        version: 1,
        meta: { posture: "classical_swiss" },
      });
      const swissRails = compositionIssues(scattered, {
        ...BASE_CTX,
        resolved: swiss,
      }).filter((i) => i.rule === "cmp-rails");
      expect(swissRails).toHaveLength(2);
      expect(swissRails.every((i) => i.severity === "warning")).toBe(true);

      // nv=3, nh=4 across 6 blocks: vertical/n = 0.5 <= 0.65, but CM = 7/12 > 0.5
      const highCmOnly = makeFindings({
        blocks: [
          makeBlock({ id: "m1", x: 100, y: 0 }),
          makeBlock({ id: "m2", x: 100, y: 120 }),
          makeBlock({ id: "m3", x: 400, y: 240 }),
          makeBlock({ id: "m4", x: 400, y: 360 }),
          makeBlock({ id: "m5", x: 700, y: 0 }),
          makeBlock({ id: "m6", x: 700, y: 120 }),
        ],
      });
      expect(
        compositionIssues(highCmOnly, BASE_CTX).filter(
          (i) => i.rule === "cmp-rails"
        )
      ).toEqual([]);
      const swissCmOnly = compositionIssues(highCmOnly, {
        ...BASE_CTX,
        resolved: swiss,
      }).filter((i) => i.rule === "cmp-rails");
      expect(swissCmOnly).toHaveLength(1);
      expect(swissCmOnly[0]?.severity).toBe("warning");
      expect(swissCmOnly[0]?.message).toContain("CM=");
    });

    it("warns on cmp-grid-snap below 0.85 and excludes exception blocks", () => {
      const sixWithOneOff = makeFindings({
        blocks: [
          makeBlock({ id: "a1", x: 100, y: 0 }),
          makeBlock({ id: "a2", x: 100, y: 100 }),
          makeBlock({ id: "a3", x: 100, y: 200 }),
          makeBlock({ id: "b1", x: 500, y: 0 }),
          makeBlock({ id: "b2", x: 500, y: 100 }),
          makeBlock({ id: "off", x: 260, y: 300 }),
        ],
      });
      const snapFail = compositionIssues(sixWithOneOff, BASE_CTX).filter(
        (i) => i.rule === "cmp-grid-snap"
      );
      expect(snapFail).toHaveLength(1);
      expect(snapFail[0]?.severity).toBe("warning");
      expect(snapFail[0]?.message).toContain("off");

      const withException = makeFindings({
        blocks: [
          makeBlock({ id: "a1", x: 100, y: 0 }),
          makeBlock({ id: "a2", x: 100, y: 100 }),
          makeBlock({ id: "a3", x: 100, y: 200 }),
          makeBlock({ id: "b1", x: 500, y: 0 }),
          makeBlock({ id: "b2", x: 500, y: 100 }),
          makeBlock({ id: "b3", x: 500, y: 200 }),
          makeBlock({ id: "off", x: 260, y: 300, exception: "focal-bleed" }),
        ],
      });
      expect(
        compositionIssues(withException, BASE_CTX).filter(
          (i) => i.rule === "cmp-grid-snap"
        )
      ).toEqual([]);
    });
  });

  describe("cmp-primary-cta", () => {
    it("errors on two CTAs in fold 0, allows one per fold, and honours limit 2", () => {
      const twoInFold0 = makeFindings({
        ctas: [
          makeCta({ id: "cta-1", y: 200 }),
          makeCta({ id: "cta-2", y: 600 }),
        ],
      });
      const errIssues = compositionIssues(twoInFold0, BASE_CTX).filter(
        (i) => i.rule === "cmp-primary-cta"
      );
      expect(errIssues).toHaveLength(1);
      expect(errIssues[0]?.severity).toBe("error");
      expect(errIssues[0]?.message).toContain("cta-1");
      expect(errIssues[0]?.message).toContain("cta-2");

      const splitFolds = makeFindings({
        ctas: [
          makeCta({ id: "cta-0", y: 300 }),
          makeCta({ id: "cta-1", y: 1200 }),
        ],
      });
      expect(
        compositionIssues(splitFolds, BASE_CTX).filter(
          (i) => i.rule === "cmp-primary-cta"
        )
      ).toEqual([]);

      const limitTwo = resolveArtDirection({
        version: 1,
        meta: { posture: "controlled_antidesign" },
        pacing: { maxPrimaryCtasPerViewport: 2 },
      });
      expect(
        compositionIssues(twoInFold0, { ...BASE_CTX, resolved: limitTwo }).filter(
          (i) => i.rule === "cmp-primary-cta"
        )
      ).toEqual([]);
    });
  });

  describe("cmp-chunks", () => {
    it("warns when more than 5 blocks have centers in one fold", () => {
      const sixInFold0 = makeFindings({
        blocks: [
          makeBlock({ id: "c1", section: "hero", x: 100, y: 100 }),
          makeBlock({ id: "c2", section: "hero", x: 100, y: 200 }),
          makeBlock({ id: "c3", section: "hero", x: 100, y: 300 }),
          makeBlock({ id: "c4", section: "hero", x: 500, y: 100 }),
          makeBlock({ id: "c5", section: "hero", x: 500, y: 200 }),
          makeBlock({ id: "c6", section: "hero", x: 500, y: 300 }),
        ],
      });
      const issues = compositionIssues(sixInFold0, BASE_CTX).filter(
        (i) => i.rule === "cmp-chunks"
      );
      expect(issues).toHaveLength(1);
      expect(issues[0]?.severity).toBe("warning");
      expect(issues[0]?.message).toContain("6 blocks");
    });
  });

  describe("cmp-focal", () => {
    it("warns below 2.2 for marketing/hero and 1.6 otherwise across postures", () => {
      // Top element ratio = 1.8 (between 1.6 and 2.0)
      const ratio18 = makeFindings({
        sections: [makeSection({ id: "hero", top: 0, height: 900 })],
        elements: [
          makeElement({
            id: "headline",
            x: 100,
            y: 100,
            width: 324,
            height: 100,
            lc: 100,
            chroma: 0,
            fontScale: 1,
            isText: true,
          }),
          makeElement({
            id: "sub1",
            x: 100,
            y: 250,
            width: 100,
            height: 100,
            lc: 100,
            chroma: 0,
            fontScale: 1,
            isText: true,
          }),
          makeElement({
            id: "sub2",
            x: 250,
            y: 250,
            width: 100,
            height: 100,
            lc: 100,
            chroma: 0,
            fontScale: 1,
            isText: true,
          }),
          makeElement({
            id: "sub3",
            x: 400,
            y: 250,
            width: 100,
            height: 100,
            lc: 100,
            chroma: 0,
            fontScale: 1,
            isText: true,
          }),
        ],
      });

      // Missing profile with section named "hero" -> 2.2 threshold -> warning
      const heroWarn = compositionIssues(ratio18, BASE_CTX).filter(
        (i) => i.rule === "cmp-focal"
      );
      expect(heroWarn).toHaveLength(1);
      expect(heroWarn[0]?.severity).toBe("warning");

      // Dashboard profile -> 1.6 threshold -> passes at 1.8
      expect(
        compositionIssues(ratio18, {
          ...BASE_CTX,
          profile: "dashboard",
        }).filter((i) => i.rule === "cmp-focal")
      ).toEqual([]);

      // Editorial print posture -> warning below 2.2 (warnings-only policy)
      const editorial = resolveArtDirection({
        version: 1,
        meta: { posture: "editorial_print" },
      });
      const editorialWarn = compositionIssues(ratio18, {
        ...BASE_CTX,
        profile: "marketing",
        resolved: editorial,
      }).filter((i) => i.rule === "cmp-focal");
      expect(editorialWarn).toHaveLength(1);
      expect(editorialWarn[0]?.severity).toBe("warning");
    });
  });

  describe("cmp-double-border", () => {
    it("flags 2px error and 4px warning, ignores 0px, 6px, and non-overlapping extents", () => {
      const findings = makeFindings({
        borders: [
          makeBorder({
            containerId: "a",
            orientation: "h",
            position: 100,
            start: 0,
            end: 200,
          }),
          makeBorder({
            containerId: "b-2px",
            orientation: "h",
            position: 102,
            start: 50,
            end: 250,
          }),
          makeBorder({
            containerId: "c-4px",
            orientation: "v",
            position: 300,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "d-4px",
            orientation: "v",
            position: 304,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "e-0px",
            orientation: "h",
            position: 400,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "f-0px",
            orientation: "h",
            position: 400,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "g-6px",
            orientation: "h",
            position: 500,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "h-6px",
            orientation: "h",
            position: 506,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "i-no-overlap",
            orientation: "h",
            position: 600,
            start: 0,
            end: 100,
          }),
          makeBorder({
            containerId: "j-no-overlap",
            orientation: "h",
            position: 602,
            start: 150,
            end: 250,
          }),
        ],
      });

      const issues = compositionIssues(findings, BASE_CTX).filter(
        (i) => i.rule === "cmp-double-border"
      );
      expect(issues).toHaveLength(2);
      expect(issues[0]?.severity).toBe("error");
      expect(issues[0]?.message).toContain("b-2px");
      expect(issues[1]?.severity).toBe("warning");
      expect(issues[1]?.message).toContain("d-4px");
    });
  });

  describe("cmp-coverage", () => {
    it("checks fold 0 area coverage against figureGround bands", () => {
      // 40% coverage of 1200x900 = 432,000 px^2
      const fortyPct = makeFindings({
        elements: [
          makeElement({ id: "block", x: 0, y: 0, width: 480, height: 900 }),
        ],
      });

      // Balanced (0.30 - 0.65) passes
      expect(
        compositionIssues(fortyPct, BASE_CTX).filter(
          (i) => i.rule === "cmp-coverage"
        )
      ).toEqual([]);

      // Figure dominant (0.45 - 0.75) warns at 0.40
      const dense = resolveArtDirection({
        version: 1,
        meta: { posture: "utilitarian_dense" },
        spatial: { figureGround: "figure_dominant_dense" },
      });
      const denseIssues = compositionIssues(fortyPct, {
        ...BASE_CTX,
        resolved: dense,
      }).filter((i) => i.rule === "cmp-coverage");
      expect(denseIssues).toHaveLength(1);
      expect(denseIssues[0]?.severity).toBe("warning");
    });
  });

  describe("cmp-density-cv", () => {
    it("enforces alternation on editorial/marketing and caps variance on dashboard", () => {
      const flatSections = makeFindings({
        sections: [
          makeSection({ id: "s1", top: 0, height: 600, inkCoverage: 0.4 }),
          makeSection({ id: "s2", top: 600, height: 600, inkCoverage: 0.4 }),
          makeSection({ id: "s3", top: 1200, height: 600, inkCoverage: 0.4 }),
        ],
      });

      const editorial = resolveArtDirection({
        version: 1,
        meta: { posture: "editorial_print" },
      });
      const presetEditorialIssues = compositionIssues(flatSections, {
        ...BASE_CTX,
        resolved: editorial,
      }).filter((i) => i.rule === "cmp-density-cv");
      expect(presetEditorialIssues).toHaveLength(1);
      expect(presetEditorialIssues[0]?.severity).toBe("warning");

      const explicitEditorialIssues = compositionIssues(flatSections, {
        ...BASE_CTX,
        resolved: editorial,
        explicit: { densityAlternationMinCv: true },
      }).filter((i) => i.rule === "cmp-density-cv");
      expect(explicitEditorialIssues).toHaveLength(1);
      expect(explicitEditorialIssues[0]?.severity).toBe("error");

      // Dashboard skips minimum on flat sections
      expect(
        compositionIssues(flatSections, {
          ...BASE_CTX,
          profile: "dashboard",
        }).filter((i) => i.rule === "cmp-density-cv")
      ).toEqual([]);

      // Dashboard warns when CV > 0.35
      const spikySections = makeFindings({
        sections: [
          makeSection({ id: "s1", top: 0, height: 600, inkCoverage: 0.1 }),
          makeSection({ id: "s2", top: 600, height: 600, inkCoverage: 0.5 }),
          makeSection({ id: "s3", top: 1200, height: 600, inkCoverage: 0.9 }),
        ],
      });
      const dashIssues = compositionIssues(spikySections, {
        ...BASE_CTX,
        profile: "dashboard",
      }).filter((i) => i.rule === "cmp-density-cv");
      expect(dashIssues).toHaveLength(1);
      expect(dashIssues[0]?.severity).toBe("warning");
    });
  });

  it("caps issues per rule at MAX_CRAFT_ISSUES_PER_RULE", () => {
    const borders: CompositionBorder[] = [];
    for (let i = 0; i < 7; i++) {
      const base = i * 100;
      borders.push(
        makeBorder({
          containerId: `left-${i}`,
          orientation: "h",
          position: base,
          start: 0,
          end: 200,
        }),
        makeBorder({
          containerId: `right-${i}`,
          orientation: "h",
          position: base + 2,
          start: 0,
          end: 200,
        })
      );
    }

    const issues = compositionIssues(makeFindings({ borders }), BASE_CTX).filter(
      (i) => i.rule === "cmp-double-border"
    );
    expect(issues).toHaveLength(MAX_CRAFT_ISSUES_PER_RULE);
    expect(issues[MAX_CRAFT_ISSUES_PER_RULE - 1]?.message).toContain(
      "(and 2 more)"
    );
  });
});
