import { describe, it, expect } from "vitest";
import { flattenTokens } from "./types";
import type {
  BranchSummary,
  CanvasState,
  Comment,
  CommentTriage,
  DecisionRecord,
  DesignNode,
  DesignNodeState,
  PendingProposal,
  Screen,
} from "./types";

describe("canvas types", () => {
  it("flattens tokens correctly using rule re-export", () => {
    const tokens = {
      color: {
        surface: {
          default: {
            $value: "#ffffff",
          },
        },
      },
    };
    const flattened = flattenTokens(tokens);
    expect(flattened).toHaveLength(1);
    expect(flattened[0]?.path).toBe("color.surface.default");
    expect(flattened[0]?.resolvedValue).toBe("#ffffff");
  });

  it("supports Screen and CanvasState structures", () => {
    const screen: Screen = {
      id: "screen-1",
      name: "Dashboard",
      html: "<div>Dashboard</div>",
      components: ["comp-1"],
    };
    expect(screen.id).toBe("screen-1");

    const state: CanvasState = {
      project: null,
      tokens: null,
      cssVars: "",
      components: [],
      screens: [screen],
      comments: { comments: [], reviews: [] },
      validation: {
        tokens: { ok: true, issues: [] },
        components: { ok: true, issues: [] },
      },
      pendingReview: null,
    };
    expect(state.screens).toHaveLength(1);
  });

  it("supports designState, decisions, branches and comment triage on CanvasState", () => {
    const nodeState: DesignNodeState = "approved_locked";
    const node: DesignNode = {
      id: "screen:home",
      kind: "screen",
      state: nodeState,
      lock: {
        at: "2026-05-01T00:00:00.000Z",
        reason: "Approved layout",
        by: "user",
      },
      upstream: ["tokens:color.surface"],
    };
    const proposal: PendingProposal = {
      id: "prop-1",
      feedback: "Adjust hero contrast",
      hypotheses: [
        {
          statement: "Darken surface token",
          predicts: "Higher text contrast",
          targets: ["tokens:color.surface"],
          blastRadius: ["tokens:color.surface", "screen:home"],
          lockedImpact: ["screen:home"],
        },
      ],
    };
    const decision: DecisionRecord = {
      id: "ddr-1",
      title: "Use warm neutral surface",
      context: "Hero felt sterile",
      decision: "Set surface to warm off-white",
      alternatives: [
        { option: "Pure white", whyRejected: "Too clinical" },
        { option: "Dark slate", whyRejected: "Breaks editorial mood" },
      ],
      consequences: ["Requires darker body text"],
      nodes: ["tokens:color.surface"],
      commentIds: ["c-1"],
      status: "accepted",
      createdAt: "2026-05-01T00:00:00.000Z",
    };
    const branch: BranchSummary = {
      id: "warm-editorial",
      label: "Warm Editorial",
      rationale: "Paper surface with high contrast ink",
      probability: 0.7,
      createdAt: "2026-05-01T01:00:00.000Z",
      base: "current",
      artDirection: null,
      cssVars: ":root { --color-bg: #faf6ef; }",
    };
    const triage: CommentTriage = "do";
    const comment: Comment = {
      id: "c-1",
      target: { kind: "screen", id: "home" },
      author: "user",
      body: "Boost contrast",
      createdAt: "2026-05-01T00:00:00.000Z",
      resolved: false,
      triage,
    };

    const state: CanvasState = {
      project: null,
      tokens: null,
      cssVars: "",
      components: [],
      screens: [],
      comments: { comments: [comment], reviews: [] },
      validation: {
        tokens: { ok: true, issues: [] },
        components: { ok: true, issues: [] },
      },
      pendingReview: null,
      designState: {
        nodes: [node],
        pendingProposals: [proposal],
      },
      decisions: [decision],
      branches: [branch],
    };

    expect(state.designState?.nodes).toHaveLength(1);
    expect(state.decisions).toHaveLength(1);
    expect(state.branches).toHaveLength(1);
    expect(state.comments.comments[0]?.triage).toBe("do");
  });
});
