import { describe, expect, it } from "vitest";
import type { ArtDirectionFile, GuardrailsFile, LandingDeal } from "@design-agent/rules";
import { guardrailsHash } from "./guardrails-hash.js";

describe("guardrailsHash", () => {
  const guardrails: GuardrailsFile = {
    version: 1,
    radius: { maxPx: 8 },
    color: { maxAccents: 1 },
  };

  const deal: LandingDeal = {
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
    dealtAt: "2026-11-19T10:00:00.000Z",
  };

  it("the hash without a deal equals the old hash for the same guardrails", () => {
    const hashWithoutArg = guardrailsHash(guardrails);
    const hashWithNull = guardrailsHash(guardrails, null);
    const hashWithUndefined = guardrailsHash(guardrails, undefined);

    expect(hashWithNull).toBe(hashWithoutArg);
    expect(hashWithUndefined).toBe(hashWithoutArg);
  });

  it("adding a deal changes the hash", () => {
    const hashWithoutDeal = guardrailsHash(guardrails);
    const hashWithDeal = guardrailsHash(guardrails, deal);

    expect(hashWithDeal).not.toBe(hashWithoutDeal);
  });

  it("changing only dealtAt does not change the hash", () => {
    const hashWithDeal = guardrailsHash(guardrails, deal);
    const dealWithNewTime: LandingDeal = {
      ...deal,
      dealtAt: "2026-11-19T15:30:00.000Z",
    };

    expect(guardrailsHash(guardrails, dealWithNewTime)).toBe(hashWithDeal);
  });

  it("adding a veto changes the hash", () => {
    const hashWithDeal = guardrailsHash(guardrails, deal);
    const dealWithVeto: LandingDeal = {
      ...deal,
      vetoes: [
        {
          part: "button",
          option: "solid-square",
          reason: "Radius conflict with 8px maxPx",
          at: "2026-11-19T10:30:00.000Z",
        },
      ],
    };

    const hashWithVeto = guardrailsHash(guardrails, dealWithVeto);
    expect(hashWithVeto).not.toBe(hashWithDeal);

    // Changing only the veto's timestamp ("at") also does not change the hash
    const dealWithVetoNewTime: LandingDeal = {
      ...deal,
      vetoes: [
        {
          part: "button",
          option: "solid-square",
          reason: "Radius conflict with 8px maxPx",
          at: "2026-11-19T16:00:00.000Z",
        },
      ],
    };
    expect(guardrailsHash(guardrails, dealWithVetoNewTime)).toBe(hashWithVeto);
  });

  it("without art direction the hash matches the two-argument call, and adding or changing posture changes the hash", () => {
    const swiss: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    const editorial: ArtDirectionFile = {
      version: 1,
      meta: { posture: "editorial_print" },
    };

    const twoArgNoDeal = guardrailsHash(guardrails, null);
    expect(guardrailsHash(guardrails, null, null)).toBe(twoArgNoDeal);
    expect(guardrailsHash(guardrails, null, undefined)).toBe(twoArgNoDeal);

    const twoArgWithDeal = guardrailsHash(guardrails, deal);
    expect(guardrailsHash(guardrails, deal, null)).toBe(twoArgWithDeal);
    expect(guardrailsHash(guardrails, deal, undefined)).toBe(twoArgWithDeal);

    const hashSwiss = guardrailsHash(guardrails, deal, swiss);
    expect(hashSwiss).not.toBe(twoArgWithDeal);

    const hashSwissNoDeal = guardrailsHash(guardrails, null, swiss);
    expect(hashSwissNoDeal).not.toBe(twoArgNoDeal);

    const hashEditorial = guardrailsHash(guardrails, deal, editorial);
    expect(hashEditorial).not.toBe(hashSwiss);
  });
});
