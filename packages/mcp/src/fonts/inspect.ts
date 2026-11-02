import type { FontAxis, FontMetrics } from "@design-agent/rules";
import { coveredSubsets } from "@design-agent/rules";
import { readCmap } from "./cmap.js";
import { familyName, getName, NAME_ID, readNames } from "./name-table.js";
import type { Sfnt } from "./sfnt.js";
import { readFixed, SFNT_CFF } from "./sfnt.js";

export interface FontInfo {
  family: string;
  subfamily: string;
  designer: string;
  version: string;
  copyright: string;
  licenseDescription: string;
  licenseUrl: string;
  fsType: number;
  weightClass: number;
  italic: boolean;
  outlines: "truetype" | "cff";
  axes: FontAxis[];
  features: string[];
  codepoints: Set<number>;
  metrics: FontMetrics;
}

const LETTER_FREQ: Record<string, number> = {
  a: 8.167, b: 1.492, c: 2.782, d: 4.253, e: 12.702, f: 2.228, g: 2.015,
  h: 6.094, i: 6.966, j: 0.153, k: 0.772, l: 4.025, m: 2.406, n: 6.749,
  o: 7.507, p: 1.929, q: 0.095, r: 5.987, s: 6.327, t: 9.056, u: 2.758,
  v: 0.978, w: 2.36, x: 0.15, y: 1.974, z: 0.074,
};

function featureTags(table: Buffer | undefined): string[] {
  if (!table || table.length < 10) return [];
  const list = table.readUInt16BE(6);
  if (!list) return [];
  const count = table.readUInt16BE(list);
  const tags = new Set<string>();
  for (let i = 0; i < count; i++) {
    const r = list + 2 + i * 6;
    tags.add(table.toString("latin1", r, r + 4));
  }
  return [...tags];
}

function readAxes(sfnt: Sfnt): FontAxis[] {
  const fvar = sfnt.tables.get("fvar");
  if (!fvar) return [];
  const offset = fvar.readUInt16BE(4);
  const count = fvar.readUInt16BE(8);
  const size = fvar.readUInt16BE(10);
  return Array.from({ length: count }, (_, i) => {
    const at = offset + i * size;
    return {
      tag: fvar.toString("latin1", at, at + 4),
      min: readFixed(fvar, at + 4),
      default: readFixed(fvar, at + 8),
      max: readFixed(fvar, at + 12),
    };
  });
}

function advances(sfnt: Sfnt): (gid: number) => number {
  const hhea = sfnt.tables.get("hhea");
  const hmtx = sfnt.tables.get("hmtx");
  if (!hhea || !hmtx) return () => 0;
  const n = hhea.readUInt16BE(34);
  return (gid) => hmtx.readUInt16BE(Math.min(gid, n - 1) * 4);
}

/** Top of a glyph's bounding box from glyf, or 0 when unknown. */
function glyphTop(sfnt: Sfnt, gid: number | undefined): number {
  const head = sfnt.tables.get("head");
  const loca = sfnt.tables.get("loca");
  const glyf = sfnt.tables.get("glyf");
  if (gid === undefined || !head || !loca || !glyf) return 0;
  const long = head.readInt16BE(50) === 1;
  const start = long ? loca.readUInt32BE(gid * 4) : loca.readUInt16BE(gid * 2) * 2;
  const end = long ? loca.readUInt32BE(gid * 4 + 4) : loca.readUInt16BE(gid * 2 + 2) * 2;
  return end > start ? glyf.readInt16BE(start + 8) : 0;
}

export function inspectFont(sfnt: Sfnt): FontInfo {
  const names = readNames(sfnt);
  const head = sfnt.tables.get("head");
  const os2 = sfnt.tables.get("OS/2");
  const post = sfnt.tables.get("post");
  const upem = head ? head.readUInt16BE(18) : 1000;
  const cmap = readCmap(sfnt).map;
  const advance = advances(sfnt);

  let xHeight = os2 && os2.readUInt16BE(0) >= 2 && os2.length >= 90 ? os2.readInt16BE(86) : 0;
  if (!(xHeight > 0)) xHeight = glyphTop(sfnt, cmap.get(0x78));
  let capHeight = os2 && os2.readUInt16BE(0) >= 2 && os2.length >= 90 ? os2.readInt16BE(88) : 0;
  if (!(capHeight > 0)) capHeight = glyphTop(sfnt, cmap.get(0x48));
  let total = 0;
  let weights = 0;
  for (const [ch, freq] of Object.entries(LETTER_FREQ)) {
    const gid = cmap.get(ch.charCodeAt(0));
    if (gid === undefined) continue;
    total += advance(gid) * freq;
    weights += freq;
  }
  const r4 = (n: number): number => Math.round(n * 10000) / 10000;
  const widthClass = os2 ? os2.readUInt16BE(6) : 5;
  const fsSelection = os2 ? os2.readUInt16BE(62) : 0;
  const macStyle = head ? head.readUInt16BE(44) : 0;
  const italicAngle = post ? readFixed(post, 4) : 0;
  const subfamily = (getName(names, NAME_ID.typographicSubfamily) ?? getName(names, NAME_ID.subfamily) ?? "Regular").trim();

  return {
    family: familyName(names),
    subfamily,
    designer: (getName(names, NAME_ID.designer) ?? "").trim(),
    version: (getName(names, NAME_ID.version) ?? "").trim(),
    copyright: (getName(names, NAME_ID.copyright) ?? "").trim(),
    licenseDescription: (getName(names, NAME_ID.licenseDescription) ?? "").trim(),
    licenseUrl: (getName(names, NAME_ID.licenseUrl) ?? "").trim(),
    fsType: os2 ? os2.readUInt16BE(8) : 0,
    weightClass: os2 ? os2.readUInt16BE(4) : 400,
    italic: (fsSelection & 0x01) !== 0 || (macStyle & 0x02) !== 0 || italicAngle !== 0 || /italic|oblique/i.test(subfamily),
    outlines: sfnt.flavor === SFNT_CFF ? "cff" : "truetype",
    axes: readAxes(sfnt),
    features: [...new Set([...featureTags(sfnt.tables.get("GSUB")), ...featureTags(sfnt.tables.get("GPOS"))])].sort(),
    codepoints: new Set(cmap.keys()),
    metrics: {
      unitsPerEm: upem,
      xHeightRatio: xHeight > 0 ? r4(xHeight / upem) : 0.5,
      capHeightRatio: capHeight > 0 ? r4(capHeight / upem) : 0.7,
      avgCharWidthRatio: weights > 0 ? r4(total / weights / upem) : 0.5,
      widthClass: widthClass >= 1 && widthClass <= 9 ? widthClass : 5,
    },
  };
}

export function fontSubsets(info: FontInfo): string[] {
  return coveredSubsets(info.codepoints);
}

/** CSS font-weight for a face: the wght range of a variable font, else usWeightClass. */
export function cssWeight(info: FontInfo): string {
  const wght = info.axes.find((a) => a.tag === "wght");
  if (wght && wght.min !== wght.max) return `${wght.min} ${wght.max}`;
  return String(wght ? wght.default : info.weightClass);
}
