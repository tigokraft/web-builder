import { describe, it, expect } from "vitest";
import {
  GATE_NODE_KINDS,
  HypothesisSchema,
  ProposalSchema,
  StateFileSchema,
  approveNodes,
  buildDesignGraph,
  cssVarRefs,
  descendants,
  extractSections,
  lockNodes,
  lockedImpact,
  markInReview,
  nodesForGate,
  reconcileState,
  stableStringify,
  stripSections,
  tokenGroupOf,
  unlockNodes,
  type Component,
  type DesignSnapshot,
  type TokensFile,
} from "./index.js";

function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function makeSnapshot(overrides?: {
  accentHex?: string;
  buttonLabel?: string;
  fonts?: unknown | null;
  posture?: string;
}): DesignSnapshot {
  const accentHex = overrides?.accentHex ?? "#2563eb";
  const buttonLabel = overrides?.buttonLabel ?? "Save";
  const posture = overrides?.posture ?? "classical_swiss";
  const fonts =
    overrides?.fonts !== undefined
      ? overrides.fonts
      : { selection: { heading: "Inter", body: "Inter" } };

  const tokens: TokensFile = {
    color: {
      accent: {
        "500": { $value: accentHex, $type: "color" },
      },
      text: {
        default: { $value: "#111827", $type: "color" },
      },
    },
    font: {
      family: {
        body: { $value: "Inter, sans-serif", $type: "fontFamily" },
      },
    },
  };

  const buttonComponent: Component = {
    id: "btn",
    name: "Button",
    description: "Primary action button",
    variants: ["primary"],
    states: ["default", "hover", "pressed", "focus", "disabled"],
    tokens: ["color.accent.500"],
    html: `<button style="background: var(--color-accent-500)">${buttonLabel}</button>`,
  };

  return {
    direction: {
      guardrails: { version: 1 },
      posture,
    },
    fonts,
    tokens,
    components: [buttonComponent],
    screens: [
      {
        id: "app",
        html: `<main style="color: var(--color-text-default)">Dashboard</main>`,
        components: [],
      },
      {
        id: "landing",
        html: [
          `<div class="shell" style="color: var(--color-text-default)">`,
          `<section data-section="hero"><div data-section="nested">skip me</div><h1>Hero</h1></section>`,
          `<section data-section="cta" style="border-color: var(--color-accent-500)">Join</section>`,
          `</div>`,
        ].join(""),
        components: ["btn"],
      },
    ],
  };
}

describe("design state DAG", () => {
  describe("stableStringify and token helpers", () => {
    it("sorts object keys deterministically and omits undefined object properties", () => {
      const a = stableStringify({ b: 2, a: { z: 1, m: undefined, a: [1, undefined, 2] } });
      const b = stableStringify({ a: { a: [1, undefined, 2], z: 1 }, b: 2 });
      expect(a).toBe(b);
      expect(a).toBe('{"a":{"a":[1,null,2],"z":1},"b":2}');
    });

    it("computes token groups from first two dot segments", () => {
      expect(tokenGroupOf("color.accent.500")).toBe("color.accent");
      expect(tokenGroupOf("space")).toBe("space");
      expect(tokenGroupOf("font.family.body")).toBe("font.family");
    });

    it("extracts sorted unique token paths from CSS var() references", () => {
      const varToPath = new Map<string, string>([
        ["--color-accent-500", "color.accent.500"],
        ["--color-text-default", "color.text.default"],
      ]);
      const html = `
        <div style="color: var( --color-text-default , var(--color-accent-500) ); background: var(--unknown-var); border: 1px solid var(--color-text-default)"></div>
      `;
      expect(cssVarRefs(html, varToPath)).toEqual([
        "color.accent.500",
        "color.text.default",
      ]);
    });
  });

  describe("extractSections and stripSections", () => {
    it("handles nested same-name tags, single-quoted attributes, and skips nested sections", () => {
      const html = [
        `<header>Top</header>`,
        `<div data-section='hero' class="wrap">`,
        `<div class="inner"><div data-section="inner-skip">nested</div></div>`,
        `</div>`,
        `<section data-section="  pricing  "><span>$10</span></section>`,
        `<div data-section="">empty</div>`,
        `<div other-data-section="ignore">nope</div>`,
        `<footer>Bottom</footer>`,
      ].join("");

      const extracted = extractSections(html);
      expect(extracted).toEqual([
        {
          id: "hero",
          html: `<div data-section='hero' class="wrap"><div class="inner"><div data-section="inner-skip">nested</div></div></div>`,
        },
        {
          id: "pricing",
          html: `<section data-section="  pricing  "><span>$10</span></section>`,
        },
      ]);

      expect(stripSections(html)).toBe(
        `<header>Top</header><div data-section="">empty</div><div other-data-section="ignore">nope</div><footer>Bottom</footer>`
      );
    });

    it("returns duplicate section ids in document order and handles unclosed/void elements", () => {
      const dupHtml = `<section data-section="card">A</section><section data-section="card">B</section>`;
      expect(extractSections(dupHtml)).toEqual([
        { id: "card", html: `<section data-section="card">A</section>` },
        { id: "card", html: `<section data-section="card">B</section>` },
      ]);

      const unclosed = `<p>lead</p><div data-section="tail"><span>open`;
      expect(extractSections(unclosed)).toEqual([
        { id: "tail", html: `<div data-section="tail"><span>open` },
      ]);
      expect(stripSections(unclosed)).toBe(`<p>lead</p>`);

      const voidEl = `<img data-section="hero" src="x.png"><p>after</p>`;
      expect(extractSections(voidEl)).toEqual([
        { id: "hero", html: `<img data-section="hero" src="x.png"><p>after</p>` },
      ]);
    });
  });

  describe("buildDesignGraph", () => {
    it("builds graph ids and upstream edges for direction, fonts, token groups, components, screens, and sections", () => {
      const snapshot = makeSnapshot();
      const graph = buildDesignGraph(snapshot, fnv1a);

      expect(Object.keys(graph.nodes).sort()).toEqual([
        "component:btn",
        "direction",
        "fonts",
        "screen:app",
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
        "tokens:color.accent",
        "tokens:color.text",
        "tokens:font.family",
      ]);

      expect(graph.nodes["direction"]?.upstream).toEqual([]);
      expect(graph.nodes["fonts"]?.upstream).toEqual(["direction"]);
      expect(graph.nodes["tokens:color.accent"]?.upstream).toEqual(["direction"]);
      expect(graph.nodes["tokens:color.text"]?.upstream).toEqual(["direction"]);
      expect(graph.nodes["tokens:font.family"]?.upstream).toEqual([
        "direction",
        "fonts",
      ]);
      expect(graph.nodes["component:btn"]?.upstream).toEqual([
        "tokens:color.accent",
      ]);
      expect(graph.nodes["screen:app"]?.upstream).toEqual(["tokens:color.text"]);
      expect(graph.nodes["section:landing#hero"]?.upstream).toEqual([
        "component:btn",
      ]);
      expect(graph.nodes["section:landing#cta"]?.upstream).toEqual([
        "component:btn",
        "tokens:color.accent",
      ]);
      expect(graph.nodes["screen:landing"]?.upstream).toEqual([
        "component:btn",
        "tokens:color.text",
      ]);
      expect(graph.nodes["section:landing#nested"]).toBeUndefined();
    });

    it("suffixes duplicate section ids within one screen as -2, -3 in document order", () => {
      const snapshot: DesignSnapshot = {
        direction: null,
        fonts: null,
        tokens: null,
        components: [],
        screens: [
          {
            id: "home",
            html: [
              `<section data-section="card">1</section>`,
              `<section data-section="card">2</section>`,
              `<section data-section="card">3</section>`,
            ].join(""),
            components: [],
          },
        ],
      };

      const graph = buildDesignGraph(snapshot, fnv1a);
      expect(Object.keys(graph.nodes).sort()).toEqual([
        "screen:home",
        "section:home#card",
        "section:home#card-2",
        "section:home#card-3",
      ]);
    });
  });

  describe("reconcileState, staleness, approvals, and locks", () => {
    it("reconciles from null with all nodes added as draft", () => {
      const graph = buildDesignGraph(makeSnapshot(), fnv1a);
      const res = reconcileState(null, graph, "2026-01-01T00:00:00Z");

      expect(res.added).toEqual(Object.keys(graph.nodes).sort());
      expect(res.changed).toEqual([]);
      expect(res.stale).toEqual([]);
      expect(res.removed).toEqual([]);
      expect(res.lockedChanged).toEqual([]);
      expect(res.lockedStale).toEqual([]);

      for (const node of Object.values(res.state.nodes)) {
        expect(node.state).toBe("draft");
        expect(node.updatedAt).toBe("2026-01-01T00:00:00Z");
      }
    });

    it("propagates staleness when an upstream token changes and protects locked nodes", () => {
      const graph1 = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";
      const t1 = "2026-01-01T01:00:00Z";
      const t2 = "2026-01-01T02:00:00Z";

      let state = reconcileState(null, graph1, t0).state;
      state = approveNodes(state, graph1, Object.keys(graph1.nodes), t0);

      // Edit a token in color.accent
      const graph2 = buildDesignGraph(
        makeSnapshot({ accentHex: "#ef4444" }),
        fnv1a
      );
      const rec = reconcileState(state, graph2, t1);

      expect(rec.changed).toEqual(["tokens:color.accent"]);
      expect(rec.stale).toEqual([
        "component:btn",
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
      ]);
      expect(rec.state.nodes["tokens:color.accent"]?.state).toBe("draft");
      expect(rec.state.nodes["component:btn"]?.state).toBe(
        "stale_upstream_changed"
      );
      expect(rec.state.nodes["screen:landing"]?.state).toBe(
        "stale_upstream_changed"
      );
      expect(rec.state.nodes["section:landing#cta"]?.state).toBe(
        "stale_upstream_changed"
      );
      expect(rec.state.nodes["section:landing#hero"]?.state).toBe(
        "stale_upstream_changed"
      );
      // Unrelated nodes stay approved with original updatedAt
      expect(rec.state.nodes["tokens:color.text"]?.state).toBe("approved");
      expect(rec.state.nodes["tokens:color.text"]?.updatedAt).toBe(t0);
      expect(rec.state.nodes["screen:app"]?.state).toBe("approved");
      expect(rec.state.nodes["fonts"]?.state).toBe("approved");

      // Reconciling again does not re-report already-stale nodes
      const recRepeat = reconcileState(rec.state, graph2, t2);
      expect(recRepeat.stale).toEqual([]);
      expect(recRepeat.state.nodes["component:btn"]?.updatedAt).toBe(t1);
    });

    it("keeps locked component as approved_locked and lists it in lockedStale or lockedChanged", () => {
      const graph1 = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";
      const t1 = "2026-01-01T01:00:00Z";
      const t2 = "2026-01-01T02:00:00Z";

      let state = reconcileState(null, graph1, t0).state;
      state = approveNodes(state, graph1, Object.keys(graph1.nodes), t0);
      state = lockNodes(
        state,
        graph1,
        ["component:btn"],
        "Finalized CTA button",
        "user",
        t0
      );

      // Upstream token changes -> locked component stays approved_locked and appears in lockedStale
      const graph2 = buildDesignGraph(
        makeSnapshot({ accentHex: "#16a34a" }),
        fnv1a
      );
      const recUp = reconcileState(state, graph2, t1);
      expect(recUp.lockedStale).toEqual(["component:btn"]);
      expect(recUp.stale).toEqual([
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
      ]);
      expect(recUp.state.nodes["component:btn"]?.state).toBe("approved_locked");
      expect(recUp.state.nodes["component:btn"]?.lock?.reason).toBe(
        "Finalized CTA button"
      );

      // Locked component itself changes -> stays approved_locked, listed in lockedChanged
      const graph3 = buildDesignGraph(
        makeSnapshot({ accentHex: "#16a34a", buttonLabel: "Submit" }),
        fnv1a
      );
      const recOwn = reconcileState(recUp.state, graph3, t2);
      expect(recOwn.lockedChanged).toEqual(["component:btn"]);
      expect(recOwn.state.nodes["component:btn"]?.state).toBe("approved_locked");
      expect(recOwn.state.nodes["component:btn"]?.updatedAt).toBe(t2);
    });

    it("editing a stale node makes it draft and resyncs, and approveNodes clears staleness", () => {
      const graph1 = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";
      const t1 = "2026-01-01T01:00:00Z";
      const t2 = "2026-01-01T02:00:00Z";
      const t3 = "2026-01-01T03:00:00Z";

      let state = reconcileState(null, graph1, t0).state;
      state = approveNodes(state, graph1, Object.keys(graph1.nodes), t0);

      // Token changes -> component:btn and sections become stale
      const graph2 = buildDesignGraph(
        makeSnapshot({ accentHex: "#9333ea" }),
        fnv1a
      );
      state = reconcileState(state, graph2, t1).state;
      expect(state.nodes["component:btn"]?.state).toBe(
        "stale_upstream_changed"
      );
      expect(state.nodes["section:landing#cta"]?.state).toBe(
        "stale_upstream_changed"
      );

      // Edit the stale component:btn -> becomes draft and resyncs upstream hash
      const graph3 = buildDesignGraph(
        makeSnapshot({ accentHex: "#9333ea", buttonLabel: "Continue" }),
        fnv1a
      );
      state = reconcileState(state, graph3, t2).state;
      expect(state.nodes["component:btn"]?.state).toBe("draft");
      expect(state.nodes["component:btn"]?.upstream["tokens:color.accent"]).toBe(
        graph3.nodes["tokens:color.accent"]?.effectiveHash
      );

      // approveNodes clears staleness on section:landing#cta and resyncs upstream
      state = approveNodes(
        state,
        graph3,
        ["section:landing#cta"],
        t3
      );
      expect(state.nodes["section:landing#cta"]?.state).toBe("approved");
      expect(
        state.nodes["section:landing#cta"]?.upstream["tokens:color.accent"]
      ).toBe(graph3.nodes["tokens:color.accent"]?.effectiveHash);
      expect(
        state.nodes["section:landing#cta"]?.upstream["component:btn"]
      ).toBe(graph3.nodes["component:btn"]?.effectiveHash);
    });

    it("propagates staleness transitively from direction to every downstream node and clears after full approval", () => {
      const graph1 = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";
      const t1 = "2026-01-01T01:00:00Z";
      const t2 = "2026-01-01T02:00:00Z";
      const t3 = "2026-01-01T03:00:00Z";

      let state = reconcileState(null, graph1, t0).state;
      state = approveNodes(state, graph1, Object.keys(graph1.nodes), t0);

      const graph2 = buildDesignGraph(
        makeSnapshot({ posture: "editorial_print" }),
        fnv1a
      );
      const rec = reconcileState(state, graph2, t1);

      expect(rec.changed).toEqual(["direction"]);
      expect(rec.stale).toEqual([
        "component:btn",
        "fonts",
        "screen:app",
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
        "tokens:color.accent",
        "tokens:color.text",
        "tokens:font.family",
      ]);

      const approvedAll = approveNodes(
        rec.state,
        graph2,
        Object.keys(graph2.nodes),
        t2
      );
      const recAfterApprove = reconcileState(approvedAll, graph2, t3);
      expect(recAfterApprove.added).toEqual([]);
      expect(recAfterApprove.changed).toEqual([]);
      expect(recAfterApprove.stale).toEqual([]);
      expect(recAfterApprove.removed).toEqual([]);
      expect(recAfterApprove.lockedChanged).toEqual([]);
      expect(recAfterApprove.lockedStale).toEqual([]);
      for (const node of Object.values(recAfterApprove.state.nodes)) {
        expect(node.state).toBe("approved");
        expect(node.updatedAt).toBe(t2);
      }
    });

    it("updates effectiveHash for component:btn when color.accent changes while own hash stays the same", () => {
      const graph1 = buildDesignGraph(makeSnapshot(), fnv1a);
      const graph2 = buildDesignGraph(
        makeSnapshot({ accentHex: "#f59e0b" }),
        fnv1a
      );

      const btn1 = graph1.nodes["component:btn"];
      const btn2 = graph2.nodes["component:btn"];
      expect(btn1).toBeDefined();
      expect(btn2).toBeDefined();
      expect(btn2?.hash).toBe(btn1?.hash);
      expect(btn2?.effectiveHash).not.toBe(btn1?.effectiveHash);
    });

    it("supports lockNodes/unlockNodes round trip, markInReview, and throws on unknown ids", () => {
      const graph = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";
      const t1 = "2026-01-01T01:00:00Z";
      const t2 = "2026-01-01T02:00:00Z";

      const initial = reconcileState(null, graph, t0).state;
      const inReview = markInReview(initial, ["direction", "fonts"], t1);
      expect(inReview.nodes["direction"]?.state).toBe("in_review");
      expect(inReview.nodes["fonts"]?.state).toBe("in_review");
      // Input state must not be mutated
      expect(initial.nodes["direction"]?.state).toBe("draft");

      const locked = lockNodes(
        inReview,
        graph,
        ["direction"],
        "Brand locked",
        "user",
        t1
      );
      expect(locked.nodes["direction"]?.state).toBe("approved_locked");
      expect(locked.nodes["direction"]?.lock).toEqual({
        at: t1,
        reason: "Brand locked",
        by: "user",
      });

      const unlocked = unlockNodes(locked, ["direction"], t2);
      expect(unlocked.nodes["direction"]?.state).toBe("approved");
      expect(unlocked.nodes["direction"]?.lock).toBeUndefined();
      expect(unlocked.nodes["direction"]?.updatedAt).toBe(t2);

      expect(() =>
        lockNodes(initial, graph, ["missing:node"], "nope", "agent", t1)
      ).toThrow(/missing:node/);
      expect(() =>
        unlockNodes(initial, ["missing:node"], t1)
      ).toThrow(/missing:node/);
    });

    it("drops removed nodes and preserves proposals across reconciliation", () => {
      const snap1 = makeSnapshot();
      const graph1 = buildDesignGraph(snap1, fnv1a);
      const initial = reconcileState(null, graph1, "t0").state;
      const withProposal = {
        ...initial,
        proposals: [
          ProposalSchema.parse({
            id: "p1",
            createdAt: "t0",
            feedback: "Make CTA warmer",
            hypotheses: [
              {
                statement: "Warm accent increases contrast",
                predicts: "Higher APCA contrast on CTA",
                evidence: ["apca-contrast"],
                targets: ["tokens:color.accent"],
              },
              {
                statement: "Keep cool accent with darker text",
                predicts: "Text luminance drops",
                evidence: ["comment-1"],
                targets: ["tokens:color.text"],
              },
            ],
            status: "pending",
          }),
        ],
      };

      const snap2 = makeSnapshot({ fonts: null });
      const graph2 = buildDesignGraph(snap2, fnv1a);
      const rec = reconcileState(withProposal, graph2, "t1");
      expect(rec.removed).toEqual(["fonts"]);
      expect(rec.state.nodes["fonts"]).toBeUndefined();
      expect(rec.state.proposals).toHaveLength(1);
      expect(rec.state.proposals[0]?.id).toBe("p1");
    });
  });

  describe("graph queries and gates", () => {
    it("computes descendants and lockedImpact", () => {
      const graph = buildDesignGraph(makeSnapshot(), fnv1a);
      const t0 = "2026-01-01T00:00:00Z";

      expect(descendants(graph, ["tokens:color.accent"])).toEqual([
        "component:btn",
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
      ]);

      expect(descendants(graph, ["fonts"])).toEqual(["tokens:font.family"]);

      let state = reconcileState(null, graph, t0).state;
      state = lockNodes(
        state,
        graph,
        ["tokens:color.accent", "section:landing#cta"],
        "Locked for review",
        "user",
        t0
      );

      expect(lockedImpact(state, graph, ["tokens:color.accent"])).toEqual([
        "section:landing#cta",
        "tokens:color.accent",
      ]);
    });

    it("maps review gates to node kinds and returns matching nodes", () => {
      const graph = buildDesignGraph(makeSnapshot(), fnv1a);

      expect(GATE_NODE_KINDS).toEqual({
        guardrails: ["direction"],
        fonts: ["fonts"],
        tokens: ["token-group"],
        kit: ["component"],
        screens: ["screen", "section"],
        "icon-license": [],
      });

      expect(nodesForGate(graph, "guardrails")).toEqual(["direction"]);
      expect(nodesForGate(graph, "fonts")).toEqual(["fonts"]);
      expect(nodesForGate(graph, "tokens")).toEqual([
        "tokens:color.accent",
        "tokens:color.text",
        "tokens:font.family",
      ]);
      expect(nodesForGate(graph, "kit")).toEqual(["component:btn"]);
      expect(nodesForGate(graph, "screens")).toEqual([
        "screen:app",
        "screen:landing",
        "section:landing#cta",
        "section:landing#hero",
      ]);
      expect(nodesForGate(graph, "icon-license")).toEqual([]);
    });
  });

  describe("schemas", () => {
    it("StateFileSchema parses an empty object with version 1 and defaults", () => {
      const parsed = StateFileSchema.parse({});
      expect(parsed).toEqual({
        version: 1,
        nodes: {},
        proposals: [],
      });
    });

    it("rejects invalid version and enforces proposal hypothesis bounds", () => {
      expect(() => StateFileSchema.parse({ version: 2 })).toThrow();
      expect(() =>
        HypothesisSchema.parse({
          statement: "Fix contrast",
          predicts: "Ratio >= 4.5",
          evidence: [],
          targets: ["tokens:color.text"],
        })
      ).toThrow();
    });
  });
});
