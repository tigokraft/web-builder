import { describe, expect, it } from "vitest";
import {
  actionIssues,
  edgeGap,
  isConfirmLabel,
  isDestructiveLabel,
} from "./actions.js";
import {
  EMPTY_USABILITY_FINDINGS,
  type UsabilityAction,
  type UsabilityContext,
  type UsabilityFindings,
} from "./types.js";

const ctx: UsabilityContext = { path: "screens.a", where: "at desktop light", isScreen: true };

function run(overrides: Partial<UsabilityFindings>) {
  return actionIssues({ ...EMPTY_USABILITY_FINDINGS, ...overrides }, ctx);
}

function action(text: string, x: number, overrides: Partial<UsabilityAction> = {}): UsabilityAction {
  return {
    text,
    x,
    y: 0,
    width: 80,
    height: 36,
    groups: [1, 2, 3],
    fill: "rgb(0, 0, 0)",
    color: "rgb(255, 255, 255)",
    ...overrides,
  };
}

describe("ctl-destructive-gap", () => {
  it("classifies labels", () => {
    expect(isDestructiveLabel("Delete project")).toBe(true);
    expect(isDestructiveLabel("Cancel subscription")).toBe(true);
    expect(isDestructiveLabel("Cancel")).toBe(false);
    expect(isConfirmLabel("Save changes")).toBe(true);
    expect(isConfirmLabel("Confirm delete")).toBe(false);
  });

  it("measures edge gaps", () => {
    expect(edgeGap({ x: 0, y: 0, width: 10, height: 10 }, { x: 18, y: 0, width: 10, height: 10 })).toBe(8);
    expect(edgeGap({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 5, width: 10, height: 10 })).toBe(0);
  });

  it("warns when Delete sits next to Save in one group", () => {
    const issues = run({ actions: [action("Delete", 0), action("Save", 88)] });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.rule).toBe("ctl-destructive-gap");
    expect(issues[0]?.message).toContain("8px");
    expect(issues[0]?.message).toContain("styled the same");
  });

  it("passes separated actions and actions in other groups", () => {
    expect(
      run({
        actions: [
          action("Delete", 0),
          action("Save", 400),
          action("Remove", 0, { y: 200, groups: [7, 8, 9] }),
          action("Update", 84, { y: 200, groups: [10, 11, 12] }),
        ],
      })
    ).toHaveLength(0);
  });
});

describe("hit-target", () => {
  it("reports undersized targets as warnings", () => {
    const issues = run({ smallTargets: [{ text: "", width: 16, height: 16 }] });
    expect(issues[0]?.rule).toBe("hit-target");
    expect(issues[0]?.message).toContain("16×16px");
  });
});

describe("lnk-prose-cue", () => {
  it("warns only below 3:1", () => {
    const issues = run({
      proseLinks: [
        { text: "terms", contrastWithText: 1.4 },
        { text: "pricing", contrastWithText: 3.2 },
      ],
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("1.40:1");
  });
});

describe("ovl-stacked-modal", () => {
  it("warns when dialogs overlap", () => {
    const issues = run({
      modals: [
        { text: "Edit profile", x: 100, y: 100, width: 500, height: 400 },
        { text: "Discard changes?", x: 200, y: 200, width: 300, height: 160 },
      ],
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain("2 dialogs");
  });

  it("passes dialogs laid out side by side", () => {
    expect(
      run({
        modals: [
          { text: "A", x: 0, y: 0, width: 300, height: 200 },
          { text: "B", x: 340, y: 0, width: 300, height: 200 },
        ],
      })
    ).toHaveLength(0);
  });
});
