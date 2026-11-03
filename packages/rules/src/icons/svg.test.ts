import { describe, expect, it } from "vitest";
import { attrName, buildSprite, findSvgRefs, normalizeSvg, renderNodes } from "./svg.js";

const TABLER = `<svg
  xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none"
  stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
  class="icon icon-tabler icons-tabler-outline icon-tabler-home">
  <path stroke="none" d="M0 0h24v24H0z" fill="none" />
  <path d="M5 12l-2 0l9 -9l9 9l-2 0" />
</svg>`;

describe("attrName", () => {
  it("converts camelCase props and keeps SVG camelCase attributes", () => {
    expect(attrName("strokeWidth")).toBe("stroke-width");
    expect(attrName("fillRule")).toBe("fill-rule");
    expect(attrName("viewBox")).toBe("viewBox");
    expect(attrName("maskUnits")).toBe("maskUnits");
    expect(attrName("stroke-linecap")).toBe("stroke-linecap");
  });
});

describe("renderNodes", () => {
  it("renders JS node data and drops framework props", () => {
    expect(renderNodes([["path", { d: "M1 1", strokeWidth: "1.5", key: "0" }]])).toBe(
      '<path d="M1 1" stroke-width="1.5"/>'
    );
  });
});

describe("normalizeSvg", () => {
  it("strips package attributes and tags the source", () => {
    const out = normalizeSvg(TABLER, { library: "tabler", name: "home", adjustable: true });
    expect(out).not.toContain("icon-tabler");
    expect(out).not.toContain("M0 0h24v24H0z");
    expect(out).toContain('data-icon="tabler:home"');
    expect(out).toContain('viewBox="0 0 24 24"');
    expect(out).toContain('stroke-width="2"');
    expect(out).toContain('aria-hidden="true"');
  });

  it("applies the stroke width only when adjustable", () => {
    expect(normalizeSvg(TABLER, { library: "tabler", name: "home", adjustable: true, strokeWidth: 1.5 })).toContain(
      'stroke-width="1.5"'
    );
    expect(normalizeSvg(TABLER, { library: "tabler", name: "home", adjustable: false, strokeWidth: 1.5 })).toContain(
      'stroke-width="2"'
    );
  });

  it("replaces placeholders and hard-coded colors but keeps mask colors", () => {
    const svg =
      '<svg viewBox="0 0 24 25"><path d="M1 1" stroke="{color}" stroke-width="{strokeWidth}"//><path d="M2 2" fill="#323544"/><mask id="m"><rect fill="#fff"/></mask></svg>';
    const out = normalizeSvg(svg, { library: "lineicons", name: "home-2", adjustable: true, strokeWidth: 2 });
    expect(out).toContain('stroke="currentColor" stroke-width="2"/>');
    expect(out).toContain('fill="currentColor"');
    expect(out).toContain('<rect fill="#fff"/>');
    expect(out).toContain('viewBox="0 0 24 25"');
  });

  it("rejects non-SVG input", () => {
    expect(() => normalizeSvg("<div/>", { library: "x", name: "y", adjustable: false })).toThrow(/not an SVG/);
  });
});

describe("buildSprite", () => {
  it("wraps each icon in a symbol", () => {
    const icon = normalizeSvg(TABLER, { library: "tabler", name: "home", adjustable: true });
    const sprite = buildSprite([{ id: "icon-home", svg: icon }]);
    expect(sprite).toContain('<symbol id="icon-home" viewBox="0 0 24 24"');
    expect(sprite).toContain('<path d="M5 12l-2 0l9 -9l9 9l-2 0"/>');
  });
});

describe("findSvgRefs", () => {
  it("reads data-icon and data-allow-svg", () => {
    const refs = findSvgRefs('<svg data-icon="lucide:house"></svg><svg data-allow-svg></svg><svg></svg>');
    expect(refs).toEqual([
      { library: "lucide", name: "house", allowed: false },
      { allowed: true },
      { allowed: false },
    ]);
  });
});
