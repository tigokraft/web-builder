import { describe, expect, it, vi } from "vitest";
import { fetchRobots, isAllowed, parseRobots } from "./robots.js";

describe("robots.txt parser and matcher", () => {
  it("handles disallow all", () => {
    const robotsText = `
User-agent: *
Disallow: /
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/")).toBe(false);
    expect(isAllowed(rules, "/foo")).toBe(false);
    expect(isAllowed(rules, "/foo/bar?q=1")).toBe(false);
  });

  it("handles allow override with longest match winning", () => {
    const robotsText = `
User-agent: *
Disallow: /admin
Allow: /admin/public
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/admin/public")).toBe(true);
    expect(isAllowed(rules, "/admin/public/profile")).toBe(true);
    expect(isAllowed(rules, "/admin/private")).toBe(false);
    expect(isAllowed(rules, "/admin")).toBe(false);
  });

  it("handles tie between allow and disallow (allow wins)", () => {
    const robotsText = `
User-agent: *
Disallow: /same
Allow: /same
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/same")).toBe(true);
  });

  it("handles star wildcard", () => {
    const robotsText = `
User-agent: *
Disallow: /private/*/secret
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/private/user1/secret")).toBe(false);
    expect(isAllowed(rules, "/private/user2/other")).toBe(true);
  });

  it("handles dollar end anchor", () => {
    const robotsText = `
User-agent: *
Disallow: /only-this$
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/only-this")).toBe(false);
    expect(isAllowed(rules, "/only-this/sub")).toBe(true);
    expect(isAllowed(rules, "/only-this-longer")).toBe(true);
  });

  it("handles empty Disallow allowing all", () => {
    const robotsText = `
User-agent: *
Disallow: /
Disallow:
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/")).toBe(true);
    expect(isAllowed(rules, "/anything")).toBe(true);
  });

  it("ignores rules for other user-agents", () => {
    const robotsText = `
User-agent: Googlebot
Disallow: /

User-agent: *
Disallow: /private
`;
    const rules = parseRobots(robotsText);
    expect(isAllowed(rules, "/")).toBe(true);
    expect(isAllowed(rules, "/public")).toBe(true);
    expect(isAllowed(rules, "/private")).toBe(false);
  });

  describe("fetchRobots", () => {
    it("parses robots.txt on 200 response", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        text: async () => "User-agent: *\nDisallow: /secret\n",
      });
      vi.stubGlobal("fetch", mockFetch);

      try {
        const rules = await fetchRobots("https://example.com");
        expect(isAllowed(rules, "/secret")).toBe(false);
        expect(isAllowed(rules, "/public")).toBe(true);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("returns empty rules (allows all) on non-200 response", async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      });
      vi.stubGlobal("fetch", mockFetch);

      try {
        const rules = await fetchRobots("https://example.com");
        expect(rules).toEqual([]);
        expect(isAllowed(rules, "/anything")).toBe(true);
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it("returns empty rules on fetch error", async () => {
      const mockFetch = vi.fn().mockRejectedValue(new Error("Network failed"));
      vi.stubGlobal("fetch", mockFetch);

      try {
        const rules = await fetchRobots("https://example.com");
        expect(rules).toEqual([]);
        expect(isAllowed(rules, "/anything")).toBe(true);
      } finally {
        vi.unstubAllGlobals();
      }
    });
  });
});
