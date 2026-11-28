import { describe, expect, it } from "vitest";
import {
  componentCopyIssues,
  loadCopyCheckContext,
  screenCopyIssues,
  type CopyCheckContext,
} from "./copy-check.js";

describe("screenCopyIssues", () => {
  const statStripHtml = `<main>
    <h1>Overview</h1>
    <div class="stats">
      <div>10k customers</div>
      <div>99.9% uptime</div>
      <div>24/7 support</div>
    </div>
  </main>`;

  it("a marketing screen with a stat strip of figures not in facts gives a stat-strip error", () => {
    const screen = {
      id: "landing",
      profile: "marketing" as const,
      html: statStripHtml,
    };
    const ctx: CopyCheckContext = {
      people: [],
      year: 2026,
      brief: {
        kind: "software",
        facts: [],
        people: [],
      },
      projectName: "Acme",
    };

    const issues = screenCopyIssues(screen, ctx);
    const statError = issues.find(
      (i) => i.rule === "stat-strip" && i.severity === "error"
    );
    expect(statError).toBeDefined();
  });

  it("the same with all figures in brief.facts gives none", () => {
    const screen = {
      id: "landing",
      profile: "marketing" as const,
      html: statStripHtml,
    };
    const ctx: CopyCheckContext = {
      people: [],
      year: 2026,
      brief: {
        kind: "software",
        facts: ["10k customers", "99.9% uptime", "24/7 support"],
        people: [],
      },
      projectName: "Acme",
    };

    const issues = screenCopyIssues(screen, ctx);
    expect(issues.some((i) => i.rule === "stat-strip")).toBe(false);
    expect(issues).toHaveLength(0);
  });

  it("a dashboard screen with the same strip gives none", () => {
    const screen = {
      id: "dashboard",
      profile: "dashboard" as const,
      html: statStripHtml,
    };
    const ctx: CopyCheckContext = {
      people: [],
      year: 2026,
      brief: {
        kind: "software",
        facts: [],
        people: [],
      },
      projectName: "Acme",
    };

    const issues = screenCopyIssues(screen, ctx);
    expect(issues.some((i) => i.rule === "stat-strip")).toBe(false);
    expect(issues).toHaveLength(0);
  });

  it("stock name Jane Doe errors unless in people", () => {
    const screen = {
      id: "team",
      profile: "marketing" as const,
      html: `<main><p>Contact Jane Doe for questions.</p></main>`,
    };

    const ctxWithoutJane: CopyCheckContext = {
      people: [],
      year: 2026,
    };
    const issuesWithout = screenCopyIssues(screen, ctxWithoutJane);
    expect(
      issuesWithout.some(
        (i) => i.rule === "stock-name" && i.severity === "error"
      )
    ).toBe(true);

    const ctxWithJane: CopyCheckContext = {
      people: ["Jane Doe"],
      year: 2026,
    };
    const issuesWith = screenCopyIssues(screen, ctxWithJane);
    expect(issuesWith.some((i) => i.rule === "stock-name")).toBe(false);
  });

  it("a stale copyright year warns", () => {
    const screen = {
      id: "footer",
      profile: "marketing" as const,
      html: `<footer><p>© 2021 Acme Corp. All rights reserved.</p></footer>`,
    };
    const ctx: CopyCheckContext = {
      people: ["Acme Corp"],
      year: 2026,
    };

    const issues = screenCopyIssues(screen, ctx);
    const staleIssue = issues.find(
      (i) => i.rule === "stale-copyright" && i.severity === "warning"
    );
    expect(staleIssue).toBeDefined();
  });
});

describe("loadCopyCheckContext", () => {
  it("loads context from project and guardrails", async () => {
    const store = {
      readProject: async () => ({
        name: "My App",
        platforms: ["web" as const],
        stage: "screens" as const,
        inspiration: [],
        brief: {
          kind: "software" as const,
          facts: ["Fast"],
          people: ["Alice", "Bob"],
        },
      }),
      readGuardrails: async () => ({
        version: 1 as const,
        layout: {
          profile: "marketing" as const,
        },
      }),
    };

    const ctx = await loadCopyCheckContext(store);
    expect(ctx.people).toEqual(["Alice", "Bob"]);
    expect(ctx.year).toBe(new Date().getFullYear());
    expect(ctx.projectName).toBe("My App");
    expect(ctx.defaultProfile).toBe("marketing");
    expect(ctx.brief?.kind).toBe("software");
  });

  it("handles missing project and guardrails gracefully", async () => {
    const store = {
      readProject: async () => null,
      readGuardrails: async () => null,
    };

    const ctx = await loadCopyCheckContext(store);
    expect(ctx.people).toEqual([]);
    expect(ctx.year).toBe(new Date().getFullYear());
    expect(ctx.projectName).toBeUndefined();
    expect(ctx.defaultProfile).toBeUndefined();
    expect(ctx.brief).toBeUndefined();
  });
});

describe("componentCopyIssues", () => {
  it("lints component visible text and includes people and year", () => {
    const comp = {
      id: "card",
      html: "<div><p>Contact Jane Doe.</p></div>",
    };
    const ctxWithoutJane: CopyCheckContext = {
      people: [],
      year: 2026,
    };
    const issuesWithout = componentCopyIssues(comp, ctxWithoutJane);
    expect(
      issuesWithout.some(
        (i) => i.rule === "stock-name" && i.severity === "error"
      )
    ).toBe(true);

    const ctxWithJane: CopyCheckContext = {
      people: ["Jane Doe"],
      year: 2026,
    };
    const issuesWith = componentCopyIssues(comp, ctxWithJane);
    expect(issuesWith.some((i) => i.rule === "stock-name")).toBe(false);
  });
});
