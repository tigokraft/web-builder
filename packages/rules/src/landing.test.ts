import { describe, it, expect } from "vitest";
import {
  BriefKindSchema,
  LANDING_PLANS,
  sectionIds,
  validateLandingPlan,
  type LandingScreenInput,
} from "./index.js";

describe("landing section plans and validation", () => {
  describe("LANDING_PLANS", () => {
    it("every kind has a plan with unique ids and at least one required id", () => {
      const kinds = BriefKindSchema.options;
      expect(kinds).toEqual(["software", "product", "service", "place", "game"]);

      for (const kind of kinds) {
        const plan = LANDING_PLANS[kind];
        expect(plan).toBeDefined();
        expect(plan.length).toBeGreaterThan(0);

        const ids = plan.map((section) => section.id);
        const uniqueIds = new Set(ids);
        expect(uniqueIds.size).toBe(ids.length);

        const hasRequired = plan.some((section) => section.required);
        expect(hasRequired).toBe(true);

        for (const section of plan) {
          expect(section.id.trim()).toBe(section.id);
          expect(section.question.trim().length).toBeGreaterThan(0);
        }
      }
    });

    it("hero is required in every kind", () => {
      const kinds = BriefKindSchema.options;
      for (const kind of kinds) {
        const plan = LANDING_PLANS[kind];
        const hero = plan.find((section) => section.id === "hero");
        expect(hero).toBeDefined();
        expect(hero?.required).toBe(true);
        expect(hero?.question).toBeTruthy();
      }
    });

    it("verifies reading order and required flags for each kind", () => {
      expect(LANDING_PLANS.software.map((s) => [s.id, s.required, s.question])).toEqual([
        ["hero", true, "what does it do"],
        ["product", true, "show it working"],
        ["workflow", false, "how does it fit my day"],
        ["integrations", false, "does it work with my tools"],
        ["proof", false, "who uses it"],
        ["pricing", true, "what does it cost"],
        ["faq", false, "what about my specific doubt"],
        ["close", true, "how do I start"],
      ]);

      expect(LANDING_PLANS.product.map((s) => [s.id, s.required, s.question])).toEqual([
        ["hero", true, "what is it"],
        ["detail", true, "what is it made of and how does it work"],
        ["use", false, "what is using it like"],
        ["specs", false, "sizes and materials"],
        ["proof", false, "what do owners say"],
        ["buy", true, "what does it cost and where do I get it"],
        ["shipping", false, "delivery and returns"],
        ["close", true, "how do I order"],
      ]);

      expect(LANDING_PLANS.service.map((s) => [s.id, s.required, s.question])).toEqual([
        ["hero", true, "what do you do and for whom"],
        ["services", true, "what exactly can I get"],
        ["process", false, "what happens when I book"],
        ["people", false, "who will I deal with"],
        ["proof", false, "who have you helped"],
        ["pricing", false, "what does it cost"],
        ["area", false, "where and when do you work"],
        ["contact", true, "how do I reach you"],
      ]);

      expect(LANDING_PLANS.place.map((s) => [s.id, s.required, s.question])).toEqual([
        ["hero", true, "where is it and what is it"],
        ["inside", true, "what is it like inside"],
        ["menu", true, "what can I order or get there"],
        ["hours", true, "when is it open"],
        ["location", true, "how do I get there"],
        ["events", false, "what is on"],
        ["people", false, "who runs it"],
        ["close", false, "how do I book or visit"],
      ]);

      expect(LANDING_PLANS.game.map((s) => [s.id, s.required, s.question])).toEqual([
        ["hero", true, "what is it"],
        ["play", true, "what do I do in it"],
        ["world", false, "what is the setting"],
        ["modes", false, "solo or multiplayer"],
        ["platforms", true, "where can I play it"],
        ["media", false, "screenshots and trailer"],
        ["community", false, "who plays it"],
        ["close", true, "how do I get it or wishlist it"],
      ]);
    });
  });

  describe("sectionIds", () => {
    it("extracts sectionIds in document order and handles quote styles, whitespace, and empty values", () => {
      const html = `
        <div class="page">
          <header data-section="hero">
            <h1>App Title</h1>
          </header>
          <section data-section='product'>
            <p>Product showcase</p>
          </section>
          <div data-section="  workflow  "></div>
          <div data-section=""></div>
          <div data-section='   '></div>
          <div data-section = "pricing"></div>
          <footer data-section='close'></footer>
        </div>
      `;
      expect(sectionIds(html)).toEqual([
        "hero",
        "product",
        "workflow",
        "pricing",
        "close",
      ]);
    });

    it("returns empty array when no data-section attributes exist", () => {
      expect(sectionIds("<div><p>Hello world</p></div>")).toEqual([]);
    });

    it("ignores prefix matching like other-data-section", () => {
      const html = `<div other-data-section="ignore" data-section="hero"></div>`;
      expect(sectionIds(html)).toEqual(["hero"]);
    });
  });

  describe("validateLandingPlan", () => {
    it("non-marketing screens give no issues", () => {
      const nonMarketingScreen: LandingScreenInput = {
        id: "app-dashboard",
        html: `<div><div data-section="unlisted-custom-id"></div></div>`,
        marketing: false,
      };

      // Even when brief is undefined
      expect(validateLandingPlan([nonMarketingScreen], undefined)).toEqual([]);

      // Even when required sections are missing and unknown sections are used
      expect(
        validateLandingPlan([nonMarketingScreen], {
          kind: "software",
          facts: [],
          people: [],
        })
      ).toEqual([]);
    });

    it("case a: warns when brief is missing for marketing screens", () => {
      const screen1: LandingScreenInput = {
        id: "landing",
        html: `<section data-section="hero"></section>`,
        marketing: true,
      };
      const screen2: LandingScreenInput = {
        id: "dashboard",
        html: `<div></div>`,
        marketing: false,
      };

      const issues = validateLandingPlan([screen1, screen2], undefined);
      expect(issues).toHaveLength(1);
      const issue = issues[0];
      expect(issue).toBeDefined();
      expect(issue?.rule).toBe("landing-plan");
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("screens.landing");
      expect(issue?.message).toBe(
        "The project brief has no kind so the section plan cannot be checked"
      );
      expect(issue?.fix).toBe("Call project_set with brief.kind");
    });

    it("case b: warns when marketing screen has no data-section at all", () => {
      const screen: LandingScreenInput = {
        id: "landing",
        html: `<div><header><h1>Welcome</h1></header><main><p>Content</p></main></div>`,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toHaveLength(1);
      const issue = issues[0];
      expect(issue).toBeDefined();
      expect(issue?.rule).toBe("landing-plan");
      expect(issue?.severity).toBe("warning");
      expect(issue?.path).toBe("screens.landing");
      expect(issue?.message).toBe("The screen marks no sections");
      expect(issue?.fix).toBe(
        "Mark each section with data-section set to an id from the plan for software: hero, product, workflow, integrations, proof, pricing, faq, close"
      );
    });

    it("case c: warns for each missing required section", () => {
      // Software required sections: hero, product, pricing, close.
      // Screen only has hero and product -> missing pricing and close.
      const screen: LandingScreenInput = {
        id: "home",
        html: `
          <section data-section="hero"></section>
          <section data-section="product"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toHaveLength(2);
      expect(issues[0]).toEqual({
        rule: "landing-plan",
        severity: "warning",
        path: "screens.home",
        message: 'Missing required software section "pricing" (what does it cost)',
        fix: "Add the section or say in the critique why the page skips it",
      });
      expect(issues[1]).toEqual({
        rule: "landing-plan",
        severity: "warning",
        path: "screens.home",
        message: 'Missing required software section "close" (how do I start)',
        fix: "Add the section or say in the critique why the page skips it",
      });
    });

    it("case d: warns for each id not in the kind's plan", () => {
      // Software plan has: hero, product, workflow, integrations, proof, pricing, faq, close.
      // Provide all required sections plus unknown ids: testimonials, team.
      const screen: LandingScreenInput = {
        id: "landing",
        html: `
          <section data-section="hero"></section>
          <section data-section="product"></section>
          <section data-section="pricing"></section>
          <section data-section="close"></section>
          <section data-section="testimonials"></section>
          <section data-section="team"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toHaveLength(2);
      expect(issues[0]).toEqual({
        rule: "landing-plan",
        severity: "warning",
        path: "screens.landing",
        message:
          'Section "testimonials" is not in the plan for software (hero, product, workflow, integrations, proof, pricing, faq, close)',
        fix: "Use a plan id or say in the critique why the page needs it",
      });
      expect(issues[1]).toEqual({
        rule: "landing-plan",
        severity: "warning",
        path: "screens.landing",
        message:
          'Section "team" is not in the plan for software (hero, product, workflow, integrations, proof, pricing, faq, close)',
        fix: "Use a plan id or say in the critique why the page needs it",
      });
    });

    it("case d: repeated unlisted id on one screen produces only one warning", () => {
      const screen: LandingScreenInput = {
        id: "landing",
        html: `
          <section data-section="hero"></section>
          <section data-section="product"></section>
          <section data-section="pricing"></section>
          <section data-section="close"></section>
          <section data-section="custom"></section>
          <section data-section="custom"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toHaveLength(1);
      expect(issues[0]?.message).toContain(
        'Section "custom" is not in the plan for software'
      );
    });

    it("a full software page with only required ids gives no issues (and order is not checked)", () => {
      // Required for software: hero, product, pricing, close.
      // Notice the order is reversed / shuffled; order is NOT checked.
      const screen: LandingScreenInput = {
        id: "landing",
        html: `
          <section data-section="close"></section>
          <section data-section="pricing"></section>
          <section data-section="product"></section>
          <section data-section="hero"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toEqual([]);
    });

    it("optional ids give no issues and repeated valid ids give no issues", () => {
      // All 8 software sections (4 required, 4 optional) + duplicate hero
      const screen: LandingScreenInput = {
        id: "landing",
        html: `
          <section data-section="hero"></section>
          <section data-section="product"></section>
          <section data-section="workflow"></section>
          <section data-section="integrations"></section>
          <section data-section="proof"></section>
          <section data-section="pricing"></section>
          <section data-section="faq"></section>
          <section data-section="close"></section>
          <section data-section="hero"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "software",
        facts: [],
        people: [],
      });
      expect(issues).toEqual([]);
    });

    it("validates other kinds correctly (e.g. place)", () => {
      // Place required: hero, inside, menu, hours, location.
      // Optional: events, people, close.
      const screen: LandingScreenInput = {
        id: "cafe",
        html: `
          <section data-section="hero"></section>
          <section data-section="inside"></section>
          <section data-section="menu"></section>
          <section data-section="hours"></section>
          <section data-section="location"></section>
        `,
        marketing: true,
      };
      const issues = validateLandingPlan([screen], {
        kind: "place",
        facts: [],
        people: [],
      });
      expect(issues).toEqual([]);
    });
  });
});
