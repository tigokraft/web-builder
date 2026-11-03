import { postScriptFamily } from "@design-agent/rules";
import type { Sfnt } from "./sfnt.js";

export interface NameRecord {
  platformID: number;
  encodingID: number;
  languageID: number;
  nameID: number;
  value: string;
}

export const NAME_ID = {
  copyright: 0,
  family: 1,
  subfamily: 2,
  uniqueId: 3,
  fullName: 4,
  version: 5,
  postScript: 6,
  designer: 9,
  licenseDescription: 13,
  licenseUrl: 14,
  typographicFamily: 16,
  typographicSubfamily: 17,
  compatibleFull: 18,
  wwsFamily: 21,
  variationsPostScriptPrefix: 25,
} as const;

function decode(platformID: number, encodingID: number, bytes: Buffer): string {
  if (platformID === 0 || platformID === 3) {
    const chars: string[] = [];
    for (let i = 0; i + 1 < bytes.length; i += 2) chars.push(String.fromCharCode(bytes.readUInt16BE(i)));
    return chars.join("");
  }
  if (platformID === 1 && encodingID === 0) return bytes.toString("latin1");
  return bytes.toString("latin1");
}

function encode(platformID: number, value: string): Buffer {
  if (platformID === 0 || platformID === 3) {
    const out = Buffer.alloc(value.length * 2);
    for (let i = 0; i < value.length; i++) out.writeUInt16BE(value.charCodeAt(i), i * 2);
    return out;
  }
  return Buffer.from(value.replace(/[^\x00-\x7f]/g, "?"), "latin1");
}

export function parseNameTable(table: Buffer): NameRecord[] {
  const count = table.readUInt16BE(2);
  const storage = table.readUInt16BE(4);
  const records: NameRecord[] = [];
  for (let i = 0; i < count; i++) {
    const rec = 6 + i * 12;
    const platformID = table.readUInt16BE(rec);
    const encodingID = table.readUInt16BE(rec + 2);
    const languageID = table.readUInt16BE(rec + 4);
    const nameID = table.readUInt16BE(rec + 6);
    const length = table.readUInt16BE(rec + 8);
    const offset = table.readUInt16BE(rec + 10);
    const start = storage + offset;
    if (start + length > table.length) continue;
    records.push({
      platformID,
      encodingID,
      languageID,
      nameID,
      value: decode(platformID, encodingID, table.subarray(start, start + length)),
    });
  }
  return records;
}

/** Writes a format 0 name table; records are sorted as the spec requires. */
export function buildNameTable(records: NameRecord[]): Buffer {
  const sorted = [...records].sort(
    (a, b) =>
      a.platformID - b.platformID ||
      a.encodingID - b.encodingID ||
      a.languageID - b.languageID ||
      a.nameID - b.nameID
  );
  const header = Buffer.alloc(6 + sorted.length * 12);
  header.writeUInt16BE(0, 0);
  header.writeUInt16BE(sorted.length, 2);
  header.writeUInt16BE(header.length, 4);
  const strings: Buffer[] = [];
  const seen = new Map<string, number>();
  let offset = 0;
  sorted.forEach((r, i) => {
    const bytes = encode(r.platformID, r.value);
    const key = bytes.toString("hex");
    let at = seen.get(key);
    if (at === undefined) {
      at = offset;
      seen.set(key, at);
      strings.push(bytes);
      offset += bytes.length;
    }
    const rec = 6 + i * 12;
    header.writeUInt16BE(r.platformID, rec);
    header.writeUInt16BE(r.encodingID, rec + 2);
    header.writeUInt16BE(r.languageID, rec + 4);
    header.writeUInt16BE(r.nameID, rec + 6);
    header.writeUInt16BE(bytes.length, rec + 8);
    header.writeUInt16BE(at, rec + 10);
  });
  return Buffer.concat([header, ...strings]);
}

/** English (or first) value of a name ID: Windows en-US, then Unicode, then Mac. */
export function getName(records: NameRecord[], nameID: number): string | undefined {
  const matching = records.filter((r) => r.nameID === nameID);
  const pick =
    matching.find((r) => r.platformID === 3 && r.languageID === 0x409) ??
    matching.find((r) => r.platformID === 3) ??
    matching.find((r) => r.platformID === 0) ??
    matching.find((r) => r.platformID === 1 && r.languageID === 0) ??
    matching[0];
  return pick?.value;
}

export function readNames(sfnt: Sfnt): NameRecord[] {
  const table = sfnt.tables.get("name");
  return table ? parseNameTable(table) : [];
}

/** Typographic family (ID 16) or legacy family (ID 1). */
export function familyName(records: NameRecord[]): string {
  return (getName(records, NAME_ID.typographicFamily) ?? getName(records, NAME_ID.family) ?? "").trim();
}

export interface RenameOptions {
  newFamily: string;
  originalFamily: string;
  /** Words that must not survive in any identifying name. */
  forbiddenWords: string[];
  /** Appended to name ID 0. */
  copyrightAddition: string;
  /** Appended to name ID 5. */
  versionSuffix: string;
}

/** Name IDs that identify the font to users and software. */
const IDENTIFYING_IDS = new Set<number>([1, 3, 4, 6, 16, 18, 20, 21, 25]);

function isIdentifying(nameID: number): boolean {
  return IDENTIFYING_IDS.has(nameID) || nameID >= 256;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Renames a font for an OFL Modified Version: the family in every identifying
 * record becomes newFamily, ID 3 gets a new unique id, ID 0 gains the
 * modification notice, ID 5 a version suffix. License IDs 13 and 14 stay.
 * Throws when a forbidden word survives in an identifying record.
 */
export function renameFont(sfnt: Sfnt, options: RenameOptions): NameRecord[] {
  const records = readNames(sfnt);
  if (records.length === 0) throw new Error("font has no name table");
  const oldFamily = options.originalFamily;
  const oldPs = postScriptFamily(oldFamily);
  const newPs = postScriptFamily(options.newFamily);
  const familyRe = new RegExp(escapeRegExp(oldFamily), "gi");
  const psRe = new RegExp(escapeRegExp(oldPs), "gi");
  const legacyFamily = getName(records, NAME_ID.family) ?? oldFamily;
  const subfamily = (
    getName(records, NAME_ID.typographicSubfamily) ??
    getName(records, NAME_ID.subfamily) ??
    "Regular"
  ).trim();
  const legacySubfamily = (getName(records, NAME_ID.subfamily) ?? "Regular").trim();
  const legacyStyleWords = legacyFamily.replace(familyRe, "").trim();
  const newLegacyFamily = [options.newFamily, legacyStyleWords].filter(Boolean).join(" ");
  const version = (getName(records, NAME_ID.version) ?? "Version 1.000").trim();
  const newVersion = `${version}; ${options.versionSuffix}`;
  const versionNumber = /\d+(?:\.\d+)*/.exec(version)?.[0] ?? "1.000";
  const psName = `${newPs}-${subfamily.replace(/\s+/g, "")}`.slice(0, 63);

  const replaced = (value: string, nameID: number): string => {
    switch (nameID) {
      case NAME_ID.family:
        return newLegacyFamily;
      case NAME_ID.uniqueId:
        // Only the version number: version strings often carry the original's URL.
        return `${versionNumber};${options.versionSuffix};${psName}`;
      case NAME_ID.fullName:
        return subfamily === "Regular" ? options.newFamily : `${options.newFamily} ${subfamily}`;
      case NAME_ID.postScript:
        return psName;
      case NAME_ID.typographicFamily:
      case NAME_ID.wwsFamily:
        return options.newFamily;
      case NAME_ID.variationsPostScriptPrefix:
        return newPs;
      default:
        return value.replace(familyRe, options.newFamily).replace(psRe, newPs);
    }
  };

  const out: NameRecord[] = [];
  for (const r of records) {
    // Mac records duplicate Windows ones; drop the identifying ones rather than
    // keep a Mac Roman copy of the old name.
    if (r.platformID === 1 && isIdentifying(r.nameID)) continue;
    let value = r.value;
    if (isIdentifying(r.nameID)) value = replaced(value, r.nameID);
    if (r.nameID === NAME_ID.copyright) value = `${value.trim()}\n${options.copyrightAddition}`;
    if (r.nameID === NAME_ID.version) value = newVersion;
    out.push({ ...r, value });
  }
  const has = (id: number): boolean => out.some((r) => r.nameID === id && r.platformID === 3);
  const winRecord = (nameID: number, value: string): NameRecord => ({
    platformID: 3,
    encodingID: 1,
    languageID: 0x409,
    nameID,
    value,
  });
  if (!has(NAME_ID.family)) out.push(winRecord(NAME_ID.family, newLegacyFamily));
  if (!has(NAME_ID.subfamily)) out.push(winRecord(NAME_ID.subfamily, legacySubfamily));
  if (!has(NAME_ID.fullName)) out.push(winRecord(NAME_ID.fullName, replaced("", NAME_ID.fullName)));
  if (!has(NAME_ID.postScript)) out.push(winRecord(NAME_ID.postScript, psName));

  const leftovers = forbiddenNameHits(out, options.forbiddenWords);
  if (leftovers.length > 0) {
    throw new Error(
      `renaming left original names in: ${leftovers.map((l) => `name ID ${l.nameID} "${l.value}"`).join("; ")}`
    );
  }
  sfnt.tables.set("name", buildNameTable(out));
  return out;
}

/** Identifying records that still contain a forbidden word. */
export function forbiddenNameHits(records: NameRecord[], forbiddenWords: string[]): NameRecord[] {
  // Digits recur in version strings and weights; they identify nothing.
  const checked = forbiddenWords.filter((w) => !/^\d+$/.test(w));
  if (checked.length === 0) return [];
  return records.filter((r) => {
    if (!isIdentifying(r.nameID)) return false;
    const lower = r.value.toLowerCase();
    const words = new Set(lower.split(/[^\p{L}\p{N}]+/u).filter(Boolean));
    return checked.some((w) => words.has(w) || (w.length >= 4 && lower.replace(/[^a-z0-9]/g, "").includes(w)));
  });
}
