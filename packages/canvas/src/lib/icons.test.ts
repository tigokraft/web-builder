import { describe, expect, it } from "vitest";
import type { CanvasIcons } from "./types";
import { customCount, iconCards, sizedSvg } from "./icons";

const ICONS: CanvasIcons = {
  file: {
    version: 1,
    library: "phosphor",
    style: "regular",
    activeStyle: "fill",
    strokeWidth: 1.5,
    sizes: [16, 24],
    source: { package: "@phosphor-icons/core", version: "2.1.1" },
    license: "MIT",
    score: 72,
    verdict: "accept",
    reasons: [],
    rationale: "Friendly brief.",
    icons: [
      { name: "house", style: "fill", file: "design/icons/fill/house.svg", usage: "active tab" },
      { name: "house", style: "regular", file: "design/icons/regular/house.svg" },
      {
        name: "receipt-lines",
        style: "regular",
        file: "design/icons/custom/regular/receipt-lines.svg",
        custom: { description: "Receipt with lines", queries: ["receipt", "bill"], createdAt: "2026-11-03T00:00:00.000Z" },
      },
    ],
    setAt: "2026-11-03T00:00:00.000Z",
  },
  svgs: { "house|regular": '<svg width="24" height="24"></svg>' },
};

describe("iconCards", () => {
  it("groups styles by name with custom icons first and the active style last", () => {
    const cards = iconCards(ICONS);
    expect(cards.map((c) => c.name)).toEqual(["receipt-lines", "house"]);
    expect(cards[1]?.styles.map((s) => s.style)).toEqual(["regular", "fill"]);
    expect(cards[1]?.styles[1]?.svg).toBeNull();
    expect(cards[1]?.usage).toEqual(["active tab"]);
    expect(customCount(ICONS)).toBe(1);
    expect(iconCards(null)).toEqual([]);
  });
});

describe("sizedSvg", () => {
  it("replaces the root size", () => {
    expect(sizedSvg('<svg width="24" height="24"><rect width="2" height="2"/></svg>', 16)).toBe(
      '<svg width="16" height="16"><rect width="2" height="2"/></svg>'
    );
  });
});
