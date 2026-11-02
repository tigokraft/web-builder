import { describe, it, expect } from "vitest";
import { shouldAutoNavigate, targetForGate } from "./review-nav";

describe("targetForGate", () => {
  it("maps each non-screen gate to its own view without a selection", () => {
    expect(targetForGate("guardrails", [])).toEqual({
      view: "guardrails",
      selection: null,
    });
    expect(targetForGate("fonts", [])).toEqual({ view: "fonts", selection: null });
    expect(targetForGate("tokens", [])).toEqual({ view: "tokens", selection: null });
    expect(targetForGate("kit", [{ id: "a" }])).toEqual({
      view: "kit",
      selection: null,
    });
  });

  it("selects the first screen for the screens gate", () => {
    expect(targetForGate("screens", [{ id: "dash" }, { id: "landing" }])).toEqual({
      view: "screens",
      selection: { kind: "screen", id: "dash" },
    });
  });

  it("shows the screens view without a selection when there are no screens", () => {
    expect(targetForGate("screens", [])).toEqual({
      view: "screens",
      selection: null,
    });
  });
});

describe("shouldAutoNavigate", () => {
  const requestedAt = "2026-11-02T10:00:00.000Z";
  const at = Date.parse(requestedAt);

  it("navigates for a new review when the user has not navigated", () => {
    expect(
      shouldAutoNavigate({ reviewId: "r1", requestedAt, handledReviewId: null, lastUserNavAt: 0 })
    ).toBe(true);
  });

  it("does not navigate twice for the same review", () => {
    expect(
      shouldAutoNavigate({ reviewId: "r1", requestedAt, handledReviewId: "r1", lastUserNavAt: 0 })
    ).toBe(false);
  });

  it("navigates for a new review when the user navigated before it opened", () => {
    expect(
      shouldAutoNavigate({ reviewId: "r2", requestedAt, handledReviewId: "r1", lastUserNavAt: at - 1000 })
    ).toBe(true);
  });

  it("does not navigate when the user navigated after the review opened", () => {
    expect(
      shouldAutoNavigate({ reviewId: "r2", requestedAt, handledReviewId: "r1", lastUserNavAt: at + 1000 })
    ).toBe(false);
  });
});
