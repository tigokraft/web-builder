import type { SubsetOperation } from "./custom.js";

/** unicode-range of each Google Fonts subset, as served by the CSS2 API. */
export const SUBSET_RANGES: Record<string, string> = {
  latin:
    "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD",
  "latin-ext":
    "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF",
  cyrillic: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116",
  "cyrillic-ext": "U+0460-052F, U+1C80-1C8A, U+20B4, U+2DE0-2DFF, U+A640-A69F, U+FE2E-FE2F",
  greek: "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF",
  "greek-ext": "U+1F00-1FFF",
  vietnamese:
    "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB",
};

/** Characters a font must have to count as covering a subset. */
const SUBSET_SAMPLES: Record<string, string> = {
  latin: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789",
  "latin-ext": "ĀāĂăĄąĆćČčĎďĐđĒēĘęĚěĞğĪīĮįİıĹĺĽľŁłŃńŇňŐőŒœŔŕŘřŚśŞşŠšŢţŤťŪūŮůŰűŲųŹźŻżŽž",
  cyrillic: "АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя",
  "cyrillic-ext": "ҒғҚқҢңҮүҰұҺһӘәӨө",
  greek: "ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψω",
  "greek-ext": "ἀἁἂἃἄἅἆἇ",
  vietnamese: "ĂăÂâĐđÊêÔôƠơƯưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ",
};

/** Codepoints of a CSS unicode-range list such as "U+0000-00FF, U+0131, U+4??". */
export function parseUnicodeRange(range: string): number[] {
  const out: number[] = [];
  for (const raw of range.split(",")) {
    const part = raw.trim().toUpperCase();
    if (!part) continue;
    const m = /^U\+([0-9A-F?]{1,6})(?:-([0-9A-F]{1,6}))?$/.exec(part);
    if (!m) throw new Error(`"${raw.trim()}" is not a unicode-range entry like U+0041 or U+0000-00FF`);
    const startText = m[1] as string;
    let start: number;
    let end: number;
    if (startText.includes("?")) {
      if (m[2]) throw new Error(`"${raw.trim()}" mixes a wildcard and a range`);
      start = parseInt(startText.replace(/\?/g, "0"), 16);
      end = parseInt(startText.replace(/\?/g, "F"), 16);
    } else {
      start = parseInt(startText, 16);
      end = m[2] ? parseInt(m[2], 16) : start;
    }
    if (end < start || end > 0x10ffff) throw new Error(`"${raw.trim()}" is not a valid range`);
    for (let c = start; c <= end; c++) out.push(c);
  }
  return out;
}

export function knownSubsets(): string[] {
  return Object.keys(SUBSET_RANGES);
}

/** Codepoints a subset operation keeps. Unknown subset names throw. */
export function subsetCodepoints(op: SubsetOperation): Set<number> {
  const out = new Set<number>();
  for (const name of op.subsets ?? []) {
    const range = SUBSET_RANGES[name];
    if (!range) throw new Error(`unknown subset "${name}". Known: ${knownSubsets().join(", ")}`);
    for (const c of parseUnicodeRange(range)) out.add(c);
  }
  for (const range of op.unicodeRanges ?? []) {
    for (const c of parseUnicodeRange(range)) out.add(c);
  }
  for (const ch of op.text ?? "") out.add(ch.codePointAt(0) as number);
  // Space and the replacement glyph keep text layout sane.
  out.add(0x20);
  return out;
}

/** Subsets whose sample characters all have glyphs. */
export function coveredSubsets(codepoints: Set<number>): string[] {
  return Object.entries(SUBSET_SAMPLES)
    .filter(([, sample]) => [...sample].every((ch) => codepoints.has(ch.codePointAt(0) as number)))
    .map(([name]) => name);
}

/** CSS unicode-range for a set of codepoints, merged into runs. */
export function toUnicodeRange(codepoints: Iterable<number>): string {
  const sorted = [...new Set(codepoints)].sort((a, b) => a - b);
  const parts: string[] = [];
  const hex = (n: number): string => n.toString(16).toUpperCase().padStart(4, "0");
  for (let i = 0; i < sorted.length; ) {
    let j = i;
    while (j + 1 < sorted.length && (sorted[j + 1] as number) === (sorted[j] as number) + 1) j++;
    const a = sorted[i] as number;
    const b = sorted[j] as number;
    parts.push(a === b ? `U+${hex(a)}` : `U+${hex(a)}-${hex(b)}`);
    i = j + 1;
  }
  return parts.join(", ");
}
