import { describe, it, expect } from "vitest";
import {
  fontStack,
  fontTargets,
  fontsStatusLabel,
  formatSizeAdjust,
  specimenPalette,
} from "./fonts";
import type { FontPick, FontsFile } from "./types";

function pick(id: string, family: string, fallback: string): FontPick {
  return {
    id,
    family,
    fallback,
    files: [{ path: `${id}/${id}.woff2`, style: "normal", weight: "400" }],
    license: { id: "OFL-1.1", file: `${id}/OFL.txt` },
  };
}

function fixture(withMono: boolean): FontsFile {
  return {
    version: 1,
    selection: {
      heading: pick("fraunces", "Fraunces", "Georgia, serif"),
      body: pick("inter", "Inter", "system-ui, sans-serif"),
      ...(withMono
        ? { mono: pick("jetbrains-mono", "JetBrains Mono", "monospace") }
        : {}),
    },
    pairing: { score: 82, verdict: "accept", reasons: [], sizeAdjust: 0.9234 },
    rationale: "Serif headings over a plain sans body.",
    setAt: "2026-11-02T00:00:00.000Z",
  };
}

describe("font specimen helpers", () => {
  it("maps picks to comment targets heading, body and mono", () => {
    expect(fontTargets(fixture(false)).map((t) => t.id)).toEqual([
      "heading",
      "body",
    ]);
    const withMono = fontTargets(fixture(true));
    expect(withMono.map((t) => t.id)).toEqual(["heading", "body", "mono"]);
    expect(withMono[2]?.pick.family).toBe("JetBrains Mono");
    expect(fontTargets(null)).toEqual([]);
  });

  it("builds a quoted family plus fallback stack", () => {
    expect(fontStack(pick("a", "Source Serif 4", "Georgia, serif"))).toBe(
      '"Source Serif 4", Georgia, serif'
    );
    expect(fontStack(pick("a", 'Bad"Name', ""))).toBe('"BadName"');
  });

  it("labels fonts status and rounds size adjust", () => {
    expect(fontsStatusLabel(undefined)).toBe("No fonts yet");
    expect(fontsStatusLabel("changes-requested")).toBe("Changes requested");
    expect(formatSizeAdjust(0.9234)).toBe("0.923");
  });

  it("takes specimen colors from tokens and falls back to neutrals", () => {
    const fallback = specimenPalette(null);
    expect(fallback.light.bg).toBe("#ffffff");

    const palette = specimenPalette({
      color: {
        surface: {
          default: {
            $value: "#fafafa",
            $extensions: { "design-agent": { modes: { dark: "#101010" } } },
          },
        },
        text: { default: { $value: "#222222" } },
      },
    } as never);
    expect(palette.light.bg).toBe("#fafafa");
    expect(palette.light.fg).toBe("#222222");
    expect(palette.dark.bg).toBe("#101010");
    expect(palette.dark.fg).toBe(fallback.dark.fg);
  });
});
