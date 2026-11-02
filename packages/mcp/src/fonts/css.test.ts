import { describe, expect, it } from "vitest";
import type { FontPick, FontsFile } from "@design-agent/rules";
import { buildFontFaceCss, relativeFontUrl, servedFontUrl } from "./css.js";

function pick(id: string, family: string, files: FontPick["files"]): FontPick {
  return {
    id,
    family,
    fallback: "sans-serif",
    files,
    license: { id: "OFL-1.1", file: `design/fonts/${id}/OFL.txt` },
  };
}

const inter = pick("inter", "Inter", [
  {
    path: "design/fonts/inter/inter-latin-normal.woff2",
    style: "normal",
    weight: "100 900",
    unicodeRange: "U+0000-00FF",
  },
  {
    path: "design/fonts/inter/inter-latin-italic.woff2",
    style: "italic",
    weight: "100 900",
  },
]);

const fonts: FontsFile = {
  version: 1,
  selection: {
    heading: pick("newsreader", "Newsreader", [
      {
        path: "design/fonts/newsreader/newsreader-latin-normal.woff2",
        style: "normal",
        weight: "200 800",
      },
    ]),
    body: inter,
    mono: inter,
  },
  pairing: { score: 80, verdict: "accept", reasons: [] },
  rationale: "r",
  setAt: "2026-11-02T00:00:00.000Z",
};

describe("buildFontFaceCss", () => {
  it("writes one @font-face per file of each distinct family", () => {
    const css = buildFontFaceCss(fonts, relativeFontUrl);
    expect(css.match(/@font-face/g)).toHaveLength(3);
    expect(css).toContain(`@font-face {
  font-family: "Newsreader";
  font-style: normal;
  font-weight: 200 800;
  font-display: swap;
  src: url("./newsreader/newsreader-latin-normal.woff2") format("woff2");
}`);
    expect(css).toContain(`  src: url("./inter/inter-latin-normal.woff2") format("woff2");
  unicode-range: U+0000-00FF;`);
    expect(css).toContain("font-style: italic;");
  });

  it("uses the url mapper", () => {
    const css = buildFontFaceCss(fonts, servedFontUrl);
    expect(css).toContain('url("/fonts/inter/inter-latin-italic.woff2")');
    expect(buildFontFaceCss(fonts, () => "data:x")).toContain('url("data:x")');
  });

  it("escapes quotes in family names", () => {
    const odd: FontsFile = {
      ...fonts,
      selection: { ...fonts.selection, heading: pick("odd", 'A"B', inter.files) },
    };
    expect(buildFontFaceCss(odd, relativeFontUrl)).toContain('font-family: "A\\"B";');
  });
});
