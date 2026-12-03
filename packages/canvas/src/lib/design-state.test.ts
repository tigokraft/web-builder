import { describe, it, expect } from "vitest";
import {
  TRIAGE_ORDER,
  badgeFor,
  groupByTriage,
  nodeFor,
  nodeIdFor,
  nodeTargetFor,
  sectionNodesOf,
  sortDecisionsNewestFirst,
  triageDescription,
  triageLabel,
} from "./design-state";
import type { CanvasState, Comment, DecisionRecord, DesignNode } from "./types";

function baseState(nodes: DesignNode[] = []): CanvasState {
  return {
    project: null,
    tokens: null,
    cssVars: "",
    components: [],
    screens: [],
    comments: { comments: [], reviews: [] },
    validation: {
      tokens: { ok: true, issues: [] },
      components: { ok: true, issues: [] },
    },
    pendingReview: null,
    designState: {
      nodes,
      pendingProposals: [],
    },
  };
}

function makeComment(
  id: string,
  triage?: Comment["triage"]
): Comment {
  return {
    id,
    target: { kind: "screen", id: "home" },
    author: "user",
    body: `Comment ${id}`,
    createdAt: "2026-05-01T00:00:00.000Z",
    resolved: false,
    ...(triage ? { triage } : {}),
  };
}

describe("nodeIdFor", () => {
  it("maps kit frames to component:ID and screen frames to screen:ID", () => {
    expect(nodeIdFor("kit", "button")).toBe("component:button");
    expect(nodeIdFor("screens", "landing")).toBe("screen:landing");
  });

  it("returns null for other views or empty frame ids", () => {
    expect(nodeIdFor("inspiration", "ref-1")).toBeNull();
    expect(nodeIdFor("tokens", "color")).toBeNull();
    expect(nodeIdFor("branches", "b1")).toBeNull();
    expect(nodeIdFor("decisions", "d1")).toBeNull();
    expect(nodeIdFor("kit", "")).toBeNull();
    expect(nodeIdFor("screens", "")).toBeNull();
  });
});

describe("nodeFor", () => {
  it("finds a matching node when designState is present", () => {
    const node: DesignNode = {
      id: "component:button",
      kind: "component",
      state: "approved",
      upstream: [],
    };
    const state = baseState([node]);
    expect(nodeFor(state, "component:button")).toEqual(node);
    expect(nodeFor(state, "component:missing")).toBeNull();
  });

  it("returns null when state, designState, or id is absent", () => {
    expect(nodeFor(null, "component:button")).toBeNull();
    expect(nodeFor(undefined, "component:button")).toBeNull();
    const withoutDesignState: CanvasState = {
      ...baseState(),
      designState: undefined,
    };
    expect(nodeFor(withoutDesignState, "component:button")).toBeNull();
    expect(nodeFor(baseState(), null)).toBeNull();
  });
});

describe("badgeFor", () => {
  it("maps every design node state to label, tone, and explanatory title", () => {
    expect(badgeFor({ state: "draft" })).toEqual({
      label: "Draft",
      tone: "neutral",
      title: "Draft",
    });

    expect(badgeFor({ state: "in_review" })).toEqual({
      label: "In review",
      tone: "neutral",
      title: "Waiting for review",
    });

    expect(badgeFor({ state: "approved" })).toEqual({
      label: "Approved",
      tone: "positive",
      title: "Approved",
    });

    expect(badgeFor({ state: "stale_upstream_changed" })).toEqual({
      label: "Stale",
      tone: "warning",
      title: "Something upstream changed after this was approved or edited",
    });

    expect(
      badgeFor({
        state: "approved_locked",
        lock: {
          at: "2026-05-01T00:00:00.000Z",
          reason: "Hero hierarchy approved by client",
          by: "user",
        },
      })
    ).toEqual({
      label: "Locked",
      tone: "accent",
      title: "Hero hierarchy approved by client",
    });

    expect(badgeFor({ state: "approved_locked" })).toEqual({
      label: "Locked",
      tone: "accent",
      title: "Protected anchor",
    });
  });
});

describe("sectionNodesOf", () => {
  it("returns only section nodes belonging to the requested screen", () => {
    const hero: DesignNode = {
      id: "section:home#hero",
      kind: "section",
      state: "approved_locked",
      upstream: [],
    };
    const footer: DesignNode = {
      id: "section:home#footer",
      kind: "section",
      state: "draft",
      upstream: [],
    };
    const otherScreenSection: DesignNode = {
      id: "section:home-v2#hero",
      kind: "section",
      state: "approved_locked",
      upstream: [],
    };
    const homeScreen: DesignNode = {
      id: "screen:home",
      kind: "screen",
      state: "draft",
      upstream: [],
    };
    const state = baseState([homeScreen, hero, otherScreenSection, footer]);

    expect(sectionNodesOf(state, "home")).toEqual([hero, footer]);
    expect(sectionNodesOf(state, "missing")).toEqual([]);
    expect(sectionNodesOf(null, "home")).toEqual([]);
  });
});

describe("triage helpers", () => {
  it("defines TRIAGE_ORDER and labels", () => {
    expect(TRIAGE_ORDER).toEqual(["do", "try", "consider"]);
    expect(triageLabel("do")).toBe("DO");
    expect(triageLabel("try")).toBe("TRY");
    expect(triageLabel("consider")).toBe("CONSIDER");
    expect(triageLabel(null)).toBe("Untriaged");
    expect(triageLabel(undefined)).toBe("Untriaged");
    expect(triageDescription("do")).toContain("must change");
    expect(triageDescription("try")).toContain("experiment");
    expect(triageDescription("consider")).toContain("optional");
  });

  it("groups comments by DO, TRY, CONSIDER, then Untriaged, omitting empty groups", () => {
    const comments = [
      makeComment("u1"),
      makeComment("c1", "consider"),
      makeComment("d1", "do"),
      makeComment("u2"),
      makeComment("d2", "do"),
    ];

    expect(groupByTriage(comments)).toEqual([
      { triage: "do", label: "DO", comments: [comments[2], comments[4]] },
      { triage: "consider", label: "CONSIDER", comments: [comments[1]] },
      { triage: null, label: "Untriaged", comments: [comments[0], comments[3]] },
    ]);
    expect(groupByTriage([])).toEqual([]);
  });
});

describe("decision helpers", () => {
  it("resolves component and screen node ids to canvas navigation targets", () => {
    expect(nodeTargetFor("component:card")).toEqual({
      view: "kit",
      selection: { kind: "component", id: "card" },
    });
    expect(nodeTargetFor("screen:pricing")).toEqual({
      view: "screens",
      selection: { kind: "screen", id: "pricing" },
    });
    expect(nodeTargetFor("section:pricing#hero")).toBeNull();
    expect(nodeTargetFor("tokens:color.accent")).toBeNull();
    expect(nodeTargetFor("component:")).toBeNull();
    expect(nodeTargetFor("screen:")).toBeNull();
  });

  it("sorts decisions newest first", () => {
    const older: DecisionRecord = {
      id: "ddr-1",
      title: "Older",
      context: "ctx",
      decision: "dec",
      alternatives: [
        { option: "A", whyRejected: "no" },
        { option: "B", whyRejected: "no" },
      ],
      consequences: [],
      nodes: [],
      commentIds: [],
      status: "accepted",
      createdAt: "2026-05-01T10:00:00.000Z",
    };
    const newer: DecisionRecord = {
      ...older,
      id: "ddr-2",
      title: "Newer",
      createdAt: "2026-05-02T10:00:00.000Z",
    };
    expect(sortDecisionsNewestFirst([older, newer]).map((d) => d.id)).toEqual([
      "ddr-2",
      "ddr-1",
    ]);
  });
});
