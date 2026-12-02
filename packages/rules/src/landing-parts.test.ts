import { describe, it, expect } from "vitest";
import {
  BriefKindSchema,
  LANDING_PART_NAMES,
  LANDING_PARTS,
  partOptions,
  LandingVetoSchema,
  LandingDealSchema,
  LandingHistoryEntrySchema,
  LandingHistoryFileSchema,
  dealLanding,
  validateLandingDeal,
  type LandingDeal,
  type LandingDealInputComponent,
  type LandingDealInputScreen,
  type LandingHistoryEntry,
} from "./index.js";

describe("landing parts catalog and deal", () => {
  describe("catalog", () => {
    it("catalog has 4 unique options per part and per kind for hero", () => {
      const kinds = BriefKindSchema.options;
      expect(kinds).toEqual(["software", "product", "service", "place", "game"]);

      for (const kind of kinds) {
        const heroOpts = LANDING_PARTS.hero[kind];
        expect(heroOpts).toHaveLength(4);
        const ids = heroOpts.map((o) => o.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(4);

        for (const opt of heroOpts) {
          expect(opt.id.trim()).toBe(opt.id);
          expect(opt.description.trim().length).toBeGreaterThan(0);
        }

        expect(partOptions("hero", kind)).toBe(heroOpts);
      }

      const otherParts = ["nav", "footer", "close", "rhythm", "button"] as const;
      for (const part of otherParts) {
        const opts = LANDING_PARTS[part];
        expect(opts).toHaveLength(4);
        const ids = opts.map((o) => o.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(4);

        for (const opt of opts) {
          expect(opt.id.trim()).toBe(opt.id);
          expect(opt.description.trim().length).toBeGreaterThan(0);
        }

        for (const kind of kinds) {
          expect(partOptions(part, kind)).toBe(opts);
        }
      }
    });

    it("matches exact descriptions from the parts catalog", () => {
      expect(LANDING_PARTS.hero.software).toEqual([
        {
          id: "ui-full",
          description:
            "The product UI fills the first screen under a one-line headline.",
        },
        {
          id: "split-ui",
          description:
            "Headline and one action on the left, the live product UI on the right.",
        },
        {
          id: "ui-detail",
          description:
            "One cropped detail of the UI at large scale beside a short headline.",
        },
        {
          id: "ui-sequence",
          description:
            "Headline over three UI states in a row, one task from start to finish.",
        },
      ]);

      expect(LANDING_PARTS.nav).toEqual([
        {
          id: "bar-left",
          description:
            "Logo on the left, links on the right, one action at the end.",
        },
        {
          id: "bar-split",
          description: "Logo centred, links split on either side.",
        },
        {
          id: "minimal",
          description:
            "Logo and one action; other links behind a menu button.",
        },
        {
          id: "rail",
          description:
            "A vertical rail on the left edge at desktop, a top bar at mobile.",
        },
      ]);
    });

    it("validates Zod schemas and const aliases", () => {
      const veto = {
        part: "hero",
        option: "ui-full",
        reason: "too bold",
        at: "2026-01-01T00:00:00Z",
      };
      expect(LandingVetoSchema.parse(veto)).toEqual(veto);

      const deal = {
        kind: "software",
        parts: {
          hero: "ui-full",
          nav: "bar-left",
          footer: "columns",
          close: "action-band",
          rhythm: "alternating",
          button: "solid-pill",
        },
        vetoes: [veto],
        dealtAt: "2026-01-01T00:00:00Z",
      };
      expect(LandingDealSchema.parse(deal)).toEqual(deal);

      const entry = {
        project: "proj-1",
        kind: "software",
        parts: deal.parts,
        dealtAt: "2026-01-01T00:00:00Z",
      };
      expect(LandingHistoryEntrySchema.parse(entry)).toEqual(entry);

      const file = { entries: [entry] };
      expect(LandingHistoryFileSchema.parse(file)).toEqual(file);
    });
  });

  describe("dealLanding", () => {
    it("dealLanding with a fixed rng is deterministic", () => {
      const fixedRng = () => 0.5;
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "test-proj",
        rng: fixedRng,
        now: "2026-01-01T00:00:00Z",
      });
      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "test-proj",
        rng: fixedRng,
        now: "2026-01-01T00:00:00Z",
      });

      expect(deal1).toEqual(deal2);
      expect(LandingDealSchema.parse(deal1)).toEqual(deal1);
    });

    it("avoids options from the last 3 same-kind entries of other projects", () => {
      const history: LandingHistoryEntry[] = [
        {
          project: "proj-other-1",
          kind: "software",
          parts: {
            hero: "ui-full",
            nav: "bar-left",
            footer: "columns",
            close: "action-band",
            rhythm: "alternating",
            button: "solid-pill",
          },
          dealtAt: "2026-01-03T00:00:00Z",
        },
        {
          project: "proj-other-2",
          kind: "software",
          parts: {
            hero: "split-ui",
            nav: "bar-split",
            footer: "single-line",
            close: "inline-form",
            rhythm: "centred",
            button: "solid-square",
          },
          dealtAt: "2026-01-02T00:00:00Z",
        },
        {
          project: "proj-other-3",
          kind: "software",
          parts: {
            hero: "ui-detail",
            nav: "minimal",
            footer: "wordmark",
            close: "contact-split",
            rhythm: "editorial",
            button: "outline",
          },
          dealtAt: "2026-01-01T00:00:00Z",
        },
      ];

      const deal = dealLanding({
        kind: "software",
        history,
        project: "my-project",
        rng: () => 0,
        now: "2026-01-04T00:00:00Z",
      });

      // The 4th options must be picked because the first 3 were in recent entries
      expect(deal.parts.hero).toBe("ui-sequence");
      expect(deal.parts.nav).toBe("rail");
      expect(deal.parts.footer).toBe("contact-card");
      expect(deal.parts.close).toBe("last-answer");
      expect(deal.parts.rhythm).toBe("bands");
      expect(deal.parts.button).toBe("text-arrow");
    });

    it("ignores entries of other kinds and of this project", () => {
      const history: LandingHistoryEntry[] = [
        // This project's own entry: must be ignored
        {
          project: "my-project",
          kind: "software",
          parts: {
            hero: "ui-sequence",
            nav: "rail",
            footer: "contact-card",
            close: "last-answer",
            rhythm: "bands",
            button: "text-arrow",
          },
          dealtAt: "2026-01-03T00:00:00Z",
        },
        // Another project but different kind: must be ignored
        {
          project: "proj-other-1",
          kind: "place",
          parts: {
            hero: "room",
            nav: "rail",
            footer: "contact-card",
            close: "last-answer",
            rhythm: "bands",
            button: "text-arrow",
          },
          dealtAt: "2026-01-02T00:00:00Z",
        },
      ];

      // Since the 2 entries are ignored, all 4 options are preferred. With rng() => 0, picks the 1st option.
      const deal = dealLanding({
        kind: "software",
        history,
        project: "my-project",
        rng: () => 0,
        now: "2026-01-04T00:00:00Z",
      });

      expect(deal.parts.hero).toBe("ui-full");
      expect(deal.parts.nav).toBe("bar-left");
    });

    it("falls back to least recently used when all are recent", () => {
      // 3 options were used in the 3 most recent entries, and the 4th candidate is vetoed.
      // So all remaining candidates are in the recent 3 (preferred is empty).
      const history: LandingHistoryEntry[] = [
        {
          project: "p1",
          kind: "software",
          parts: {
            hero: "ui-full",
            nav: "bar-left",
            footer: "columns",
            close: "action-band",
            rhythm: "alternating",
            button: "solid-pill",
          },
          dealtAt: "2026-01-03T00:00:00Z",
        },
        {
          project: "p2",
          kind: "software",
          parts: {
            hero: "split-ui",
            nav: "bar-split",
            footer: "single-line",
            close: "inline-form",
            rhythm: "centred",
            button: "solid-square",
          },
          dealtAt: "2026-01-02T00:00:00Z",
        },
        {
          project: "p3",
          kind: "software",
          parts: {
            hero: "ui-detail",
            nav: "minimal",
            footer: "wordmark",
            close: "contact-split",
            rhythm: "editorial",
            button: "outline",
          },
          dealtAt: "2026-01-01T00:00:00Z",
        },
      ];

      // Create a current deal where hero is ui-sequence, then veto ui-sequence
      const currentDeal: LandingDeal = {
        kind: "software",
        parts: {
          hero: "ui-sequence",
          nav: "bar-left",
          footer: "columns",
          close: "action-band",
          rhythm: "alternating",
          button: "solid-pill",
        },
        vetoes: [],
        dealtAt: "2026-01-01T00:00:00Z",
      };

      const deal = dealLanding({
        kind: "software",
        history,
        project: "my-project",
        current: currentDeal,
        veto: [{ part: "hero", reason: "disliked" }],
        rng: () => 0,
        now: "2026-01-04T00:00:00Z",
      });

      // Candidates for hero: ui-full (Jan 3), split-ui (Jan 2), ui-detail (Jan 1).
      // ui-detail is least recently used (oldest latest use).
      expect(deal.parts.hero).toBe("ui-detail");
    });

    it("keeps unvetoed parts on redeal", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        veto: [{ part: "button", reason: "need border only" }],
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });

      expect(deal2.parts.hero).toBe(deal1.parts.hero);
      expect(deal2.parts.nav).toBe(deal1.parts.nav);
      expect(deal2.parts.footer).toBe(deal1.parts.footer);
      expect(deal2.parts.close).toBe(deal1.parts.close);
      expect(deal2.parts.rhythm).toBe(deal1.parts.rhythm);
      expect(deal2.parts.button).not.toBe(deal1.parts.button);
    });

    it("replaces a vetoed part with a different option and records the veto with reason", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        veto: [{ part: "hero", reason: "too crowded" }],
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });

      expect(deal2.parts.hero).not.toBe(deal1.parts.hero);
      expect(deal2.vetoes).toEqual([
        {
          part: "hero",
          option: deal1.parts.hero,
          reason: "too crowded",
          at: "2026-01-02T00:00:00Z",
        },
      ]);
    });

    it("never deals a vetoed option again", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });
      const firstHero = deal1.parts.hero;

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        veto: [{ part: "hero", reason: "first veto" }],
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });
      const secondHero = deal2.parts.hero;

      const deal3 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal2,
        veto: [{ part: "hero", reason: "second veto" }],
        rng: () => 0,
        now: "2026-01-03T00:00:00Z",
      });
      const thirdHero = deal3.parts.hero;

      expect(thirdHero).not.toBe(firstHero);
      expect(thirdHero).not.toBe(secondHero);
      expect(deal3.vetoes).toHaveLength(2);
    });

    it("throws when all options of a part are vetoed", () => {
      let deal = dealLanding({
        kind: "service",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      // Veto 3 more times so all 4 options are vetoed
      deal = dealLanding({
        kind: "service",
        history: [],
        project: "p1",
        current: deal,
        veto: [{ part: "hero", reason: "veto 1" }],
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });

      deal = dealLanding({
        kind: "service",
        history: [],
        project: "p1",
        current: deal,
        veto: [{ part: "hero", reason: "veto 2" }],
        rng: () => 0,
        now: "2026-01-03T00:00:00Z",
      });

      deal = dealLanding({
        kind: "service",
        history: [],
        project: "p1",
        current: deal,
        veto: [{ part: "hero", reason: "veto 3" }],
        rng: () => 0,
        now: "2026-01-04T00:00:00Z",
      });

      // All 4 options are now in deal.vetoes for hero. Vetoing again must throw.
      expect(() => {
        dealLanding({
          kind: "service",
          history: [],
          project: "p1",
          current: deal,
          veto: [{ part: "hero", reason: "veto 4" }],
          rng: () => 0,
          now: "2026-01-05T00:00:00Z",
        });
      }).toThrow(/hero/i);
    });

    it("throws when vetoing a part with no current deal", () => {
      expect(() => {
        dealLanding({
          kind: "service",
          history: [],
          project: "p1",
          veto: [{ part: "hero", reason: "no deal yet" }],
          rng: () => 0,
          now: "2026-01-01T00:00:00Z",
        });
      }).toThrow(/Cannot veto part "hero" with no current deal/i);
    });

    it("kind change clears vetoes and redeals", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        veto: [{ part: "hero", reason: "veto" }],
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });
      expect(deal2.vetoes).toHaveLength(1);

      // Change kind to "place"
      const deal3 = dealLanding({
        kind: "place",
        history: [],
        project: "p1",
        current: deal2,
        rng: () => 0,
        now: "2026-01-03T00:00:00Z",
      });

      expect(deal3.kind).toBe("place");
      expect(deal3.vetoes).toEqual([]);
      const placeHeroOptions = LANDING_PARTS.hero.place.map((o) => o.id);
      expect(placeHeroOptions).toContain(deal3.parts.hero);
    });

    it("allowed restricts the dealt button option", () => {
      const deal = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        allowed: { button: ["outline", "text-arrow"] },
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      expect(["outline", "text-arrow"]).toContain(deal.parts.button);
      expect(deal.parts.button).toBe("outline");
    });

    it("re-deals a current option outside allowed without recording a veto", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });
      expect(deal1.parts.button).toBe("solid-pill");

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        allowed: { button: ["outline", "text-arrow"] },
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });

      expect(["outline", "text-arrow"]).toContain(deal2.parts.button);
      expect(deal2.parts.button).not.toBe("solid-pill");
      expect(deal2.vetoes).toEqual([]);
      expect(deal2.parts.hero).toBe(deal1.parts.hero);
      expect(deal2.parts.nav).toBe(deal1.parts.nav);
      expect(deal2.parts.footer).toBe(deal1.parts.footer);
      expect(deal2.parts.close).toBe(deal1.parts.close);
      expect(deal2.parts.rhythm).toBe(deal1.parts.rhythm);
    });

    it("ignores an empty allowed list for a part", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        allowed: { button: [] },
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });

      expect(deal1.parts.button).toBe("solid-pill");

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        allowed: { button: [] },
        rng: () => 0.99,
        now: "2026-01-02T00:00:00Z",
      });

      expect(deal2.parts.button).toBe("solid-pill");
    });

    it("throws when allowed plus vetoes exhaust all options for a part", () => {
      const deal1 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        allowed: { button: ["outline", "text-arrow"] },
        rng: () => 0,
        now: "2026-01-01T00:00:00Z",
      });
      expect(deal1.parts.button).toBe("outline");

      const deal2 = dealLanding({
        kind: "software",
        history: [],
        project: "p1",
        current: deal1,
        veto: [{ part: "button", reason: "no outline" }],
        allowed: { button: ["outline", "text-arrow"] },
        rng: () => 0,
        now: "2026-01-02T00:00:00Z",
      });
      expect(deal2.parts.button).toBe("text-arrow");

      expect(() => {
        dealLanding({
          kind: "software",
          history: [],
          project: "p1",
          current: deal2,
          veto: [{ part: "button", reason: "no text-arrow" }],
          allowed: { button: ["outline", "text-arrow"] },
          rng: () => 0,
          now: "2026-01-03T00:00:00Z",
        });
      }).toThrow(
        'All options for part "button" are vetoed or excluded by the art direction'
      );
    });
  });

  describe("validateLandingDeal", () => {
    const validDeal: LandingDeal = {
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "bar-left",
        footer: "columns",
        close: "action-band",
        rhythm: "alternating",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: "2026-01-01T00:00:00Z",
    };

    it("case a: deal null produces one error per marketing screen and ignores non-marketing screens", () => {
      const screens: LandingDealInputScreen[] = [
        { id: "landing", html: "<div>content</div>", marketing: true },
        { id: "dashboard", html: "<div>dashboard</div>", marketing: false },
      ];

      const issues = validateLandingDeal([], screens, null);
      expect(issues).toEqual([
        {
          rule: "landing-deal",
          severity: "error",
          path: "screens.landing",
          message: "no parts dealt",
          fix: "call landing_deal at the guardrails stage",
        },
      ]);
    });

    it("case b: warns on unknown data-part value in components or screens", () => {
      const components: LandingDealInputComponent[] = [
        { id: "comp-1", html: '<div data-part="sidebar">sidebar</div>' },
      ];
      const screens: LandingDealInputScreen[] = [
        {
          id: "landing",
          html: '<div data-part="widget" data-rhythm="alternating">widget</div>',
          marketing: true,
        },
      ];

      const issues = validateLandingDeal(components, screens, validDeal);

      const compWarn = issues.find((i) => i.path === "components.comp-1");
      expect(compWarn).toBeDefined();
      expect(compWarn?.severity).toBe("warning");
      expect(compWarn?.message).toContain("sidebar");

      const screenWarn = issues.find(
        (i) => i.path === "screens.landing" && i.severity === "warning"
      );
      expect(screenWarn).toBeDefined();
      expect(screenWarn?.message).toContain("widget");
    });

    it("case c: errors when data-option differs from dealt option or is missing", () => {
      const components: LandingDealInputComponent[] = [
        {
          id: "comp-1",
          html: '<div data-part="hero" data-option="split-ui">hero</div>',
        },
        {
          id: "comp-2",
          html: '<div data-part="nav">nav</div>',
        },
      ];
      const screens: LandingDealInputScreen[] = [
        {
          id: "landing",
          html: `
            <div data-rhythm="alternating">
              <nav data-part="nav" data-option="bar-split"></nav>
              <section data-part="hero" data-option="ui-full"></section>
              <footer data-part="footer" data-option="columns"></footer>
            </div>
          `,
          marketing: true,
        },
      ];

      const issues = validateLandingDeal(components, screens, validDeal);

      const comp1Error = issues.find((i) => i.path === "components.comp-1");
      expect(comp1Error).toBeDefined();
      expect(comp1Error?.severity).toBe("error");
      expect(comp1Error?.message).toContain("split-ui");
      expect(comp1Error?.message).toContain("ui-full");
      expect(comp1Error?.fix).toBe(
        "build the dealt option or veto it with landing_deal and a reason"
      );

      const comp2Error = issues.find((i) => i.path === "components.comp-2");
      expect(comp2Error).toBeDefined();
      expect(comp2Error?.severity).toBe("error");
      expect(comp2Error?.message).toContain("missing");
      expect(comp2Error?.message).toContain("bar-left");

      const screenError = issues.find(
        (i) => i.path === "screens.landing" && i.message.includes("bar-split")
      );
      expect(screenError).toBeDefined();
      expect(screenError?.severity).toBe("error");
      expect(screenError?.message).toContain("bar-left");
    });

    it("case d: warns when kit has components but misses hero, nav, footer, close, or button", () => {
      // Kit has 1 component that only covers hero
      const components: LandingDealInputComponent[] = [
        {
          id: "hero-comp",
          html: '<div data-part="hero" data-option="ui-full">hero</div>',
        },
      ];

      const issues = validateLandingDeal(components, [], validDeal);
      const kitWarnings = issues.filter(
        (i) => i.path === "components" && i.severity === "warning"
      );

      // nav, footer, close, button are missing -> 4 warnings
      expect(kitWarnings).toHaveLength(4);
      const messages = kitWarnings.map((w) => w.message);
      expect(messages.some((m) => m.includes("nav"))).toBe(true);
      expect(messages.some((m) => m.includes("footer"))).toBe(true);
      expect(messages.some((m) => m.includes("close"))).toBe(true);
      expect(messages.some((m) => m.includes("button"))).toBe(true);

      for (const w of kitWarnings) {
        expect(w.fix).toBe("add a kit component for the dealt option");
      }

      // If kit has 0 components, no kit warnings are emitted
      const emptyKitIssues = validateLandingDeal([], [], validDeal);
      expect(emptyKitIssues.filter((i) => i.path === "components")).toHaveLength(0);
    });

    it("case e: errors on marketing screen missing hero, nav, footer, close (when section present), and rhythm", () => {
      const screens: LandingDealInputScreen[] = [
        {
          id: "landing",
          html: `
            <div>
              <section data-section="hero">hero section</section>
              <section data-section="close">closing section</section>
            </div>
          `,
          marketing: true,
        },
      ];

      const issues = validateLandingDeal([], screens, validDeal);
      const screenIssues = issues.filter((i) => i.path === "screens.landing");

      expect(screenIssues.some((i) => i.message.includes('data-part="hero"'))).toBe(true);
      expect(screenIssues.some((i) => i.message.includes('data-part="nav"'))).toBe(true);
      expect(screenIssues.some((i) => i.message.includes('data-part="footer"'))).toBe(true);
      expect(screenIssues.some((i) => i.message.includes('data-part="close"'))).toBe(true);
      expect(screenIssues.some((i) => i.message.includes("data-rhythm"))).toBe(true);

      const rhythmIssue = screenIssues.find((i) => i.message.includes("data-rhythm"));
      expect(rhythmIssue?.fix).toBe("set data-rhythm on the screen root to the dealt rhythm");
    });

    it("a marketing screen without a hero section and without a hero part passes", () => {
      const screens: LandingDealInputScreen[] = [
        {
          id: "pricing",
          html: `
            <div data-rhythm="alternating">
              <header data-part="nav" data-option="bar-left"></header>
              <footer data-part="footer" data-option="columns"></footer>
            </div>
          `,
          marketing: true,
        },
      ];

      const issues = validateLandingDeal([], screens, validDeal);
      expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    });

    it("a marketing screen with a hero section but no hero part errors", () => {
      const screens: LandingDealInputScreen[] = [
        {
          id: "pricing",
          html: `
            <div data-rhythm="alternating">
              <header data-part="nav" data-option="bar-left"></header>
              <section data-section="hero">Hero without part</section>
              <footer data-part="footer" data-option="columns"></footer>
            </div>
          `,
          marketing: true,
        },
      ];

      const issues = validateLandingDeal([], screens, validDeal);
      const heroError = issues.find(
        (i) => i.path === "screens.pricing" && i.message.includes('data-part="hero"')
      );
      expect(heroError).toBeDefined();
      expect(heroError?.severity).toBe("error");
    });

    it("case e: errors when screen data-rhythm differs from dealt rhythm", () => {
      const screens: LandingDealInputScreen[] = [
        {
          id: "landing",
          html: `
            <div data-rhythm="centred">
              <nav data-part="nav" data-option="bar-left"></nav>
              <section data-part="hero" data-option="ui-full"></section>
              <footer data-part="footer" data-option="columns"></footer>
            </div>
          `,
          marketing: true,
        },
      ];

      const issues = validateLandingDeal([], screens, validDeal);
      const rhythmIssue = issues.find(
        (i) => i.path === "screens.landing" && i.message.includes("data-rhythm")
      );
      expect(rhythmIssue).toBeDefined();
      expect(rhythmIssue?.severity).toBe("error");
      expect(rhythmIssue?.fix).toBe("set data-rhythm on the screen root to the dealt rhythm");
    });

    it("clean marketing screen and kit pass with zero issues", () => {
      const components: LandingDealInputComponent[] = [
        { id: "hero", html: '<div data-part="hero" data-option="ui-full"></div>' },
        { id: "nav", html: '<header data-part="nav" data-option="bar-left"></header>' },
        { id: "footer", html: '<footer data-part="footer" data-option="columns"></footer>' },
        { id: "close", html: '<section data-part="close" data-option="action-band"></section>' },
        { id: "btn", html: '<button data-part="button" data-option="solid-pill"></button>' },
      ];

      const screens: LandingDealInputScreen[] = [
        {
          id: "home",
          html: `
            <div data-rhythm="alternating">
              <header data-part="nav" data-option="bar-left"></header>
              <section data-part="hero" data-option="ui-full"></section>
              <section data-section="close" data-part="close" data-option="action-band"></section>
              <footer data-part="footer" data-option="columns"></footer>
            </div>
          `,
          marketing: true,
        },
        {
          id: "dashboard",
          html: '<div><div data-part="unknown">ignored dashboard</div></div>',
          marketing: false,
        },
      ];

      const issues = validateLandingDeal(components, screens, validDeal);
      expect(issues).toEqual([]);
    });

    it("dashboard screen is ignored", () => {
      const screens: LandingDealInputScreen[] = [
        {
          id: "dashboard",
          html: '<div data-part="invalid">non marketing</div>',
          marketing: false,
        },
      ];

      const issues = validateLandingDeal([], screens, validDeal);
      expect(issues).toEqual([]);
    });
  });
});
