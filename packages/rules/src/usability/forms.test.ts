import { describe, expect, it } from "vitest";
import { formIssues, isConsentLabel } from "./forms.js";
import {
  EMPTY_USABILITY_FINDINGS,
  type UsabilityContext,
  type UsabilityField,
} from "./types.js";

const ctx: UsabilityContext = {
  path: "screens.signup.desktop.light",
  where: "at desktop light",
  isScreen: true,
};

function field(overrides: Partial<UsabilityField> = {}): UsabilityField {
  return {
    kind: "email",
    text: "you@example.com",
    hasPlaceholder: true,
    hasAccessibleName: false,
    hasNearbyText: false,
    isSearch: false,
    ...overrides,
  };
}

function run(fields: UsabilityField[], labels: string[] = []) {
  return formIssues(
    {
      ...EMPTY_USABILITY_FINDINGS,
      fields,
      checkedBoxes: labels.map((label) => ({ label })),
    },
    ctx
  );
}

describe("frm-label", () => {
  it("flags placeholder-only fields", () => {
    const issues = run([field()]);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("frm-label");
    expect(issues[0]?.severity).toBe("warning");
    expect(issues[0]?.message).toContain("placeholder as the only label");
    expect(issues[0]?.message).toMatch(/at desktop light\.$/);
  });

  it("flags fields with no label at all", () => {
    const issues = run([field({ hasPlaceholder: false, text: "" })]);
    expect(issues[0]?.message).toContain("has no visible label");
  });

  it("flags visible text that is not associated", () => {
    const issues = run([field({ hasNearbyText: true })]);
    expect(issues[0]?.message).toContain("not tied to it");
  });

  it("passes nearby text with an accessible name and named search fields", () => {
    expect(
      run([
        field({ hasNearbyText: true, hasAccessibleName: true }),
        field({ kind: "search", isSearch: true }),
      ])
    ).toHaveLength(0);
  });

  it("caps issues per rule and counts the rest", () => {
    const issues = run(Array.from({ length: 8 }, () => field()));
    expect(issues).toHaveLength(5);
    expect(issues[4]?.message).toContain("(and 3 more)");
  });
});

describe("frm-prechecked-consent", () => {
  it("flags pre-checked marketing and terms boxes", () => {
    const issues = run(
      [],
      [
        "Send me product news and offers",
        "I agree to the Terms of Service",
        "Add travel insurance for $12",
      ]
    );
    expect(issues.map((i) => i.rule)).toEqual([
      "frm-prechecked-consent",
      "frm-prechecked-consent",
      "frm-prechecked-consent",
    ]);
  });

  it("leaves convenience preferences alone", () => {
    expect(isConsentLabel("Remember me")).toBe(false);
    expect(isConsentLabel("Keep me signed in")).toBe(false);
    expect(isConsentLabel("Billing address same as shipping")).toBe(false);
    expect(isConsentLabel("Dark mode")).toBe(false);
  });
});
