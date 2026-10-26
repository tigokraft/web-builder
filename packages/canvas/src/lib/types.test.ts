import { describe, it, expect } from "vitest";
import { flattenTokens } from "./types";
import type { CanvasState, Screen } from "./types";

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
});
