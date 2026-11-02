import type { FontsFile, FontPick } from "@design-agent/rules";

const FONTS_PREFIX = "design/fonts/";

/** Uniquely-keyed picks (a family may fill several roles). */
function distinctPicks(fonts: FontsFile): FontPick[] {
  const { heading, body, mono } = fonts.selection;
  const picks: FontPick[] = [];
  for (const pick of [heading, body, ...(mono ? [mono] : [])]) {
    if (!picks.some((p) => p.id === pick.id)) picks.push(pick);
  }
  return picks;
}

function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, "\\$&")}"`;
}

/**
 * One @font-face per downloaded file. urlFor maps the repo-relative file path
 * from fonts.json to the url the consumer can load (relative, absolute or
 * data:).
 */
export function buildFontFaceCss(
  fonts: FontsFile,
  urlFor: (filePath: string) => string
): string {
  const blocks: string[] = [];
  for (const pick of distinctPicks(fonts)) {
    for (const file of pick.files) {
      const lines = [
        `  font-family: ${cssString(pick.family)};`,
        `  font-style: ${file.style};`,
        `  font-weight: ${file.weight};`,
        `  font-display: swap;`,
        `  src: url(${cssString(urlFor(file.path))}) format("woff2");`,
        ...(file.unicodeRange ? [`  unicode-range: ${file.unicodeRange};`] : []),
      ];
      blocks.push(`@font-face {\n${lines.join("\n")}\n}`);
    }
  }
  return blocks.join("\n");
}

/** Path of a font file relative to design/fonts, without a leading "./". */
export function fontPathInFontsDir(filePath: string): string {
  return filePath.startsWith(FONTS_PREFIX)
    ? filePath.slice(FONTS_PREFIX.length)
    : filePath;
}

/** fonts.css lives in design/fonts, so urls are relative to it. */
export function relativeFontUrl(filePath: string): string {
  return `./${fontPathInFontsDir(filePath)}`;
}

/** Canvas urls: absolute on the design server. */
export function servedFontUrl(filePath: string): string {
  return `/fonts/${fontPathInFontsDir(filePath)}`;
}
