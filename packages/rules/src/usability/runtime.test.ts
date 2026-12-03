import { describe, expect, it } from "vitest";
import { runtimeIssues } from "./runtime.js";
import {
  EMPTY_USABILITY_FINDINGS,
  type UsabilityContext,
  type UsabilityFindings,
} from "./types.js";

const screen: UsabilityContext = { path: "screens.a", where: "at desktop light", isScreen: true };

function run(overrides: Partial<UsabilityFindings>, ctx = screen) {
  return runtimeIssues({ ...EMPTY_USABILITY_FINDINGS, ...overrides }, ctx);
}

describe("runtimeIssues", () => {
  it("reports broken images and page errors", () => {
    const issues = run({
      brokenImages: ["assets/hero.jpg", `data:image/png;base64,${"A".repeat(50)}`],
      runtimeErrors: ["ReferenceError: chart is not defined"],
    });
    expect(issues.map((i) => i.rule)).toEqual(["rt-broken-image", "rt-broken-image", "rt-error"]);
    expect(issues[1]?.message).toContain("data URI");
  });

  it("flags heavy inline styles and absolute layouts on screens", () => {
    const issues = run({ elementCount: 100, inlineStyleCount: 30, absoluteCount: 45 });
    expect(issues.map((i) => i.rule)).toEqual(["css-inline-style", "css-absolute-position"]);
    expect(issues[0]?.message).toContain("30%");
  });

  it("skips style ratios on small documents and components", () => {
    expect(run({ elementCount: 40, inlineStyleCount: 40, absoluteCount: 40 })).toHaveLength(0);
    expect(
      run(
        { elementCount: 100, inlineStyleCount: 60, absoluteCount: 60 },
        { ...screen, isScreen: false }
      )
    ).toHaveLength(0);
  });
});
