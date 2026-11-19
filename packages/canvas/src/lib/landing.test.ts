import { describe, it, expect } from "vitest";
import { dealRows } from "./landing";
import { LANDING_PART_NAMES, type LandingDeal } from "@design-agent/rules";

describe("dealRows", () => {
  const sampleDeal: LandingDeal = {
    kind: "software",
    parts: {
      hero: "split-ui",
      nav: "bar-split",
      footer: "single-line",
      close: "inline-form",
      rhythm: "editorial",
      button: "outline",
    },
    vetoes: [
      {
        part: "hero",
        option: "ui-full",
        reason: "Too dense for target audience",
        at: "2026-11-19T08:00:00.000Z",
      },
      {
        part: "button",
        option: "solid-pill",
        reason: "Brand guidelines require outline",
        at: "2026-11-19T08:05:00.000Z",
      },
      {
        part: "hero",
        option: "ui-detail",
        reason: "Screenshot resolution too low",
        at: "2026-11-19T08:10:00.000Z",
      },
    ],
    dealtAt: "2026-11-19T08:15:00.000Z",
  };

  it("returns rows in LANDING_PART_NAMES order", () => {
    const rows = dealRows(sampleDeal);
    expect(rows.map((r) => r.part)).toEqual([
      "hero",
      "nav",
      "footer",
      "close",
      "rhythm",
      "button",
    ]);
    expect(rows.map((r) => r.part)).toEqual(LANDING_PART_NAMES);
  });

  it("populates option description from partOptions", () => {
    const rows = dealRows(sampleDeal);
    const heroRow = rows.find((r) => r.part === "hero");
    expect(heroRow?.option).toBe("split-ui");
    expect(heroRow?.description).toBe(
      "Headline and one action on the left, the live product UI on the right."
    );

    const navRow = rows.find((r) => r.part === "nav");
    expect(navRow?.option).toBe("bar-split");
    expect(navRow?.description).toBe(
      "Logo centred, links split on either side."
    );

    const rhythmRow = rows.find((r) => r.part === "rhythm");
    expect(rhythmRow?.option).toBe("editorial");
    expect(rhythmRow?.description).toBe(
      "Asymmetric columns with a wide margin for labels."
    );
  });

  it("returns empty string description when option is unknown", () => {
    const dealWithUnknown: LandingDeal = {
      ...sampleDeal,
      parts: {
        ...sampleDeal.parts,
        hero: "unknown-hero-opt",
        nav: "unknown-nav-opt",
        button: "unknown-btn-opt",
      },
    };
    const rows = dealRows(dealWithUnknown);
    const hero = rows.find((r) => r.part === "hero");
    expect(hero?.option).toBe("unknown-hero-opt");
    expect(hero?.description).toBe("");

    const nav = rows.find((r) => r.part === "nav");
    expect(nav?.option).toBe("unknown-nav-opt");
    expect(nav?.description).toBe("");

    const button = rows.find((r) => r.part === "button");
    expect(button?.option).toBe("unknown-btn-opt");
    expect(button?.description).toBe("");
  });

  it("groups vetoes by part in order with option and reason", () => {
    const rows = dealRows(sampleDeal);
    const heroRow = rows.find((r) => r.part === "hero");
    expect(heroRow?.vetoes).toEqual([
      { option: "ui-full", reason: "Too dense for target audience" },
      { option: "ui-detail", reason: "Screenshot resolution too low" },
    ]);

    const buttonRow = rows.find((r) => r.part === "button");
    expect(buttonRow?.vetoes).toEqual([
      { option: "solid-pill", reason: "Brand guidelines require outline" },
    ]);

    const navRow = rows.find((r) => r.part === "nav");
    expect(navRow?.vetoes).toEqual([]);

    const footerRow = rows.find((r) => r.part === "footer");
    expect(footerRow?.vetoes).toEqual([]);
  });

  it("resolves hero descriptions correctly for different brief kinds", () => {
    const placeDeal: LandingDeal = {
      kind: "place",
      parts: {
        hero: "room",
        nav: "minimal",
        footer: "contact-card",
        close: "contact-split",
        rhythm: "bands",
        button: "text-arrow",
      },
      vetoes: [],
      dealtAt: "2026-11-19T09:00:00.000Z",
    };
    const rows = dealRows(placeDeal);
    const heroRow = rows.find((r) => r.part === "hero");
    expect(heroRow?.option).toBe("room");
    expect(heroRow?.description).toBe(
      "The interior fills the screen with the name, today's hours and the address."
    );
  });
});
