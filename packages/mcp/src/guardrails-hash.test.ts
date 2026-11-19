import { describe, expect, it } from "vitest";
import type { GuardrailsFile, LandingDeal } from "@design-agent/rules";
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
});
