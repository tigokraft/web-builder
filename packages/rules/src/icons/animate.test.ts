import { describe, expect, it } from "vitest";
import { motionPhysicsIssues, parseMotionDeclarations } from "../motion-physics.js";
import { ICON_ANIMATION_PATTERNS, iconAnimation } from "./animate.js";
import { iconAnimationIssues, isIconSelector } from "./animation-checks.js";

describe("iconAnimation", () => {
  it.each(ICON_ANIMATION_PATTERNS)("%s passes the motion and icon checks", (pattern) => {
    const anim = iconAnimation({ pattern });
    expect(anim.css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(anim.css).not.toMatch(/\b(width|height|top|left|margin)\s*:/);
    const issues = [
      ...motionPhysicsIssues({ path: "screens.t", css: anim.css }),
      ...iconAnimationIssues({ path: "screens.t", css: anim.css }),
    ];
    expect(issues.filter((i) => i.severity === "error")).toEqual([]);
    expect(issues.filter((i) => i.rule.startsWith("icon-anim"))).toEqual([]);
  });

  it("loops only for loading patterns and settles attention cues", () => {
    const loops = ICON_ANIMATION_PATTERNS.filter((p) => iconAnimation({ pattern: p }).iterations === null);
    expect(loops).toEqual(["spin", "pulse"]);
    expect(iconAnimation({ pattern: "bounce" }).iterations).toBeLessThanOrEqual(3);
  });

  it("rotates SVG parts around their own box", () => {
    for (const pattern of ["spin", "pop", "toggle-rotate", "menu-close"] as const) {
      expect(iconAnimation({ pattern }).css).toContain("transform-box: fill-box");
    }
  });

  it("uses the given selector", () => {
    const css = iconAnimation({ pattern: "spin", selector: ".save-button svg" }).css;
    expect(parseMotionDeclarations(css).animations[0]?.selector).toBe(".save-button svg");
  });
});

describe("iconAnimationIssues", () => {
  it("recognizes icon selectors", () => {
    expect(isIconSelector(".bell svg")).toBe(true);
    expect(isIconSelector("[data-icon='bell']")).toBe(true);
    expect(isIconSelector(".icon-bell")).toBe(true);
    expect(isIconSelector(".nav-icon")).toBe(true);
    expect(isIconSelector(".card")).toBe(false);
    expect(isIconSelector(".rectangle-card")).toBe(false);
  });

  it("flags endless attention cues but not loading spinners", () => {
    const css = `.bell svg { animation: ring 800ms ease infinite; }
.loading-icon { animation: spin 1s linear infinite; }
@keyframes ring { 50% { rotate: 10deg; } }
@keyframes spin { to { rotate: 360deg; } }`;
    expect(iconAnimationIssues({ path: "screens.t", css }).map((i) => i.rule)).toEqual(["icon-anim-loop"]);
  });

  it("flags slow icon feedback, frantic spinners and path morphing", () => {
    const css = `.like svg { animation: pop 700ms ease; }
.spinner svg { animation: spin 300ms linear infinite; }
.menu path { transition: d 300ms ease; }
@keyframes pop { 50% { scale: 1.2; } }
@keyframes spin { to { rotate: 360deg; } }`;
    expect(iconAnimationIssues({ path: "screens.t", css }).map((i) => i.rule).sort()).toEqual([
      "icon-anim-duration",
      "icon-anim-duration",
      "icon-anim-morph",
    ]);
  });
});
