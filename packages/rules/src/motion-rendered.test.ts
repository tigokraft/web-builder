import { describe, expect, it } from "vitest";
import { renderedMotionIssues, type RenderedAnimation } from "./motion-rendered.js";

const ctx = { path: "screens.home.desktop.light", where: "at desktop light" };

function anim(over: Partial<RenderedAnimation>): RenderedAnimation {
  return {
    kind: "css-animation",
    name: "slide",
    target: '"Hero"',
    width: 800,
    height: 400,
    durationMs: 300,
    delayMs: 0,
    iterations: 1,
    easing: "ease-out",
    properties: ["transform"],
    ...over,
  };
}

const rules = (animations: RenderedAnimation[], reduced: RenderedAnimation[] | null = null) =>
  renderedMotionIssues({ animations, reduced }, ctx).map((i) => i.rule);

describe("renderedMotionIssues", () => {
  it("passes a one-shot entrance", () => {
    expect(rules([anim({})])).toEqual([]);
  });

  it("flags endless or long movement on large elements, not spinners", () => {
    expect(rules([anim({ iterations: null })])).toEqual(["mot-loop"]);
    expect(rules([anim({ iterations: 3, durationMs: 2000 })])).toEqual(["mot-loop"]);
    expect(rules([anim({ iterations: null, width: 24, height: 24, properties: ["rotate"] })])).toEqual([]);
    expect(rules([anim({ iterations: null, properties: ["background-color"] })])).toEqual([]);
  });

  it("checks script animations for layout properties and length", () => {
    expect(rules([anim({ kind: "script", properties: ["width", "opacity"] })])).toEqual(["mot-layout-property"]);
    expect(rules([anim({ kind: "script", durationMs: 1600 })])).toEqual(["mot-duration"]);
    expect(rules([anim({ kind: "css-animation", properties: ["width"], durationMs: 1600 })])).toEqual([]);
  });

  it("flags movement that survives prefers-reduced-motion", () => {
    expect(rules([anim({})], [anim({})])).toEqual(["mot-reduced-motion-ignored"]);
    expect(rules([anim({})], [anim({ properties: ["opacity"] })])).toEqual([]);
    expect(rules([anim({})], [anim({ durationMs: 0.01 })])).toEqual([]);
    expect(rules([anim({})], [anim({ width: 24, height: 24, iterations: null })])).toEqual([]);
    const issue = renderedMotionIssues({ animations: [], reduced: [anim({ kind: "script" })] }, ctx)[0];
    expect(issue?.fix).toMatch(/matchMedia/);
    expect(issue?.message).toMatch(/reduce at desktop light\.$/);
  });

  it("caps each rule at 3 issues", () => {
    expect(rules(Array.from({ length: 6 }, () => anim({ iterations: null })))).toHaveLength(3);
  });
});

describe("rendered icon animation", () => {
  it("lets loading icons loop and flags endless cues on other icons", () => {
    const icon = { width: 24, height: 24, icon: true, iterations: null, properties: ["rotate"] };
    expect(rules([anim({ ...icon, loading: true })])).toEqual([]);
    expect(rules([anim({ ...icon, loading: false, name: "ring" })])).toEqual(["icon-anim-loop"]);
  });

  it("flags SVG shapes rotating around the viewBox corner", () => {
    const part = { width: 10, height: 10, icon: true, svgChild: true, properties: ["rotate"] };
    expect(rules([anim({ ...part, transformBox: "view-box", transformOrigin: "0px 0px" })])).toEqual(["icon-anim-origin"]);
    expect(rules([anim({ ...part, transformBox: "fill-box", transformOrigin: "5px 5px" })])).toEqual([]);
  });
});
