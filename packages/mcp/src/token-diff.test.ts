import { describe, expect, it } from "vitest";
import { diffTokens, formatTokenDiff, tokenGroup } from "./token-diff.js";

describe("token-diff", () => {
  it("groups by top two path segments", () => {
    expect(tokenGroup("color.text.primary")).toBe("color.text");
    expect(tokenGroup("radius")).toBe("radius");
  });

  it("treats a missing before as all added", () => {
    const diff = diffTokens(undefined, {
      radius: { md: { $value: "8px" }, lg: { $value: "12px" } },
    });
    expect(diff.added).toEqual([
      { group: "radius.lg", paths: ["radius.lg"] },
      { group: "radius.md", paths: ["radius.md"] },
    ]);
    expect(diff.totalTokens).toBe(2);
  });

  it("detects added, changed and removed", () => {
    const diff = diffTokens(
      { space: { "1": { $value: "4px" }, "2": { $value: "8px" } } },
      { space: { "1": { $value: "6px" }, "3": { $value: "12px" } } }
    );
    expect(diff.changed[0]?.paths).toEqual(["space.1"]);
    expect(diff.added[0]?.paths).toEqual(["space.3"]);
    expect(diff.removed[0]?.paths).toEqual(["space.2"]);
    const text = formatTokenDiff(diff, true);
    expect(text.startsWith("WARNING:")).toBe(true);
    expect(text).toContain("Total tokens: 2.");
  });
});
