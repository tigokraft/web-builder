import type { ReviewGate } from "@design-agent/rules";
import type { CanvasSelection, CanvasView } from "./types";

export interface ReviewTarget {
  view: CanvasView;
  selection: CanvasSelection | null;
}

/** The view that shows the subject of a review gate. */
export function targetForGate(
  gate: ReviewGate,
  screens: readonly { id: string }[]
): ReviewTarget {
  switch (gate) {
    case "guardrails":
      return { view: "guardrails", selection: null };
    case "fonts":
      return { view: "fonts", selection: null };
    case "tokens":
      return { view: "tokens", selection: null };
    case "kit":
      return { view: "kit", selection: null };
    case "icon-license":
      return { view: "icons", selection: null };
    case "screens": {
      const first = screens[0];
      return {
        view: "screens",
        selection: first ? { kind: "screen", id: first.id } : null,
      };
    }
  }
}

export interface AutoNavigateInput {
  reviewId: string;
  requestedAt: string;
  /** Id of the last review the canvas already navigated for. */
  handledReviewId: string | null;
  /** Epoch ms of the user's last manual navigation, 0 if none. */
  lastUserNavAt: number;
}

/**
 * Navigate once per review, and only if the user has not navigated since the
 * review was requested.
 */
export function shouldAutoNavigate(input: AutoNavigateInput): boolean {
  if (input.reviewId === input.handledReviewId) return false;
  const requested = Date.parse(input.requestedAt);
  if (Number.isNaN(requested)) return input.lastUserNavAt === 0;
  return input.lastUserNavAt < requested;
}
