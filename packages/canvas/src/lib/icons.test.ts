import { describe, expect, it } from "vitest";
import type { CanvasIcons } from "./types";
import { customCount, customSetSummary, iconCards, secondarySets, sizedSvg } from "./icons";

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

describe("secondary sets", () => {
  const file = {
    ...ICONS.file,
    secondary: [
      {
        library: "mdi",
        origin: "iconify" as const,
        name: "Material Design Icons",
        style: "outline",
        strokeWidth: 1.5,
        source: { package: "@iconify-json/mdi", version: "1.2.3" },
        license: "Apache-2.0",
        licenseStatus: "allowed" as const,
        match: ["kind: fill in both", "line: 1.5px and 1.5px"],
      },
    ],
    icons: [...ICONS.file.icons, { name: "house", style: "outline", set: "mdi", file: "design/icons/mdi/outline/house.svg" }],
  };

  it("keeps a secondary icon on its own card with its own svg", () => {
    const cards = iconCards({ file, svgs: { "house|regular": "<svg>a</svg>", "mdi:house|outline": "<svg>b</svg>" } });
    expect(cards.map((c) => [c.name, c.set, c.styles[0]?.svg])).toEqual([
      ["receipt-lines", undefined, null],
      ["house", undefined, "<svg>a</svg>"],
      ["mdi:house", "mdi", "<svg>b</svg>"],
    ]);
  });

  it("lists each set with its source, license and match", () => {
    expect(secondarySets(file)).toEqual([
      {
        library: "mdi",
        label: "Material Design Icons outline, 1.5px line",
        source: "Iconify mdi 1.2.3",
        license: "Apache-2.0, used without asking",
        match: ["kind: fill in both", "line: 1.5px and 1.5px"],
      },
    ]);
    expect(secondarySets(ICONS.file)).toEqual([]);
  });
});

describe("sizedSvg", () => {
  it("replaces the root size", () => {
    expect(sizedSvg('<svg width="24" height="24"><rect width="2" height="2"/></svg>', 16)).toBe(
      '<svg width="16" height="16"><rect width="2" height="2"/></svg>'
    );
  });
});

describe("customSetSummary", () => {
  const custom = (name: string) => ({ name, style: "outline", file: `design/icons/custom/outline/${name}.svg`, custom: { description: "d", queries: [name], createdAt: "2026-11-18T00:00:00Z" } });
  const file = {
    ...ICONS.file,
    library: "custom",
    origin: "custom" as const,
    style: "outline",
    strokeWidth: 2,
    styles: { outline: { kind: "stroke" as const, corners: "sharp" as const, strokeWidth: 2, strokeAdjustable: true, caps: "square" as const } },
    icons: Array.from({ length: 8 }, (_, i) => custom(`icon-${i}`)),
  };
  const kit = { id: "k", gate: "kit" as const, status: "submitted" as const, requestedAt: "2026-11-18T00:00:00Z", submittedAt: "2026-11-18T01:00:00Z", decision: "approved" as const };

  it("names the spec and the reference", () => {
    expect(customSetSummary(file, [])).toEqual({
      spec: "Stroke, sharp corners, square caps, 2px line",
      approved: 0,
      reference: "curated stroke icon bands until 8 are approved at the kit gate (0 so far)",
    });
    expect(customSetSummary(file, [kit])?.reference).toBe("your 8 approved icons");
    expect(customSetSummary(ICONS.file, [])).toBeNull();
  });
});
