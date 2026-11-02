import type { DetectedLicenseId } from "./custom.js";
import { isOpenLicense } from "./custom.js";

/** Strings read from a font's name table and OS/2 table. */
export interface LicenseEvidence {
  /** name ID 0 */
  copyright?: string;
  /** name ID 13 */
  licenseDescription?: string;
  /** name ID 14 */
  licenseUrl?: string;
  /** OS/2 fsType */
  fsType?: number;
}

export interface DetectedLicense {
  id: DetectedLicenseId;
  /** Reserved Font Names declared in the copyright or license strings. */
  rfn: string[];
  /** Which strings decided the id, e.g. "name ID 13". */
  evidence: string[];
  /** Open license: the font may be modified (and must then be renamed). */
  modifiable: boolean;
  /** fsType allows web embedding (not "restricted license" or bitmap only). */
  embeddable: boolean;
  warnings: string[];
}

const FS_TYPE_RESTRICTED = 0x0002;
const FS_TYPE_PREVIEW_PRINT = 0x0004;
const FS_TYPE_EDITABLE = 0x0008;
const FS_TYPE_NO_SUBSETTING = 0x0100;
const FS_TYPE_BITMAP_ONLY = 0x0200;

const MATCHERS: Array<{ id: DetectedLicenseId; re: RegExp }> = [
  {
    id: "OFL-1.1",
    re: /SIL Open Font Licen[cs]e|Open Font License|openfontlicense\.org|scripts\.sil\.org\/OFL|\bOFL\b/i,
  },
  { id: "Apache-2.0", re: /Apache License|apache\.org\/licenses/i },
  { id: "UFL-1.0", re: /Ubuntu Font Licen[cs]e|font\.ubuntu\.com\/(?:ufl|licen[cs]e)/i },
];

const PROPRIETARY_HINTS =
  /End User License|EULA|may not be (?:modified|redistributed|embedded)|commercial licen[cs]e|desktop licen[cs]e|webfont licen[cs]e|purchase|trademark of .*(?:Inc|Ltd|GmbH|LLC)|myfonts|monotype|linotype|adobe systems/i;

/**
 * Reserved Font Names from a copyright header or OFL.txt. Only the header
 * declares them; the license body defines the term, so text from the license
 * heading on is ignored.
 */
export function parseReservedFontNames(text: string): string[] {
  const cut = text.search(/SIL OPEN FONT LICENSE Version|-{10,}/i);
  const flat = (cut > 0 ? text.slice(0, cut) : text).replace(/\s+/g, " ");
  const names = new Set<string>();
  const quoted = /["“‘']([^"”’“‘']+)["”’']/g;
  const re = /Reserved Font Names?((?:\s*(?:,|and|&)?\s*["“‘'][^"”’“‘']+["”’'])+)/gi;
  for (const m of flat.matchAll(re)) {
    for (const q of (m[1] ?? "").matchAll(quoted)) {
      const name = (q[1] ?? "").trim();
      if (
        name &&
        name.length <= 60 &&
        !/^reserved font names?$|refers to|specified as such/i.test(name)
      ) {
        names.add(name);
      }
    }
  }
  return [...names];
}

export function describeFsType(fsType: number): string[] {
  const out: string[] = [];
  if (fsType & FS_TYPE_RESTRICTED) out.push("restricted license embedding");
  if (fsType & FS_TYPE_PREVIEW_PRINT) out.push("preview and print embedding only");
  if (fsType & FS_TYPE_EDITABLE) out.push("editable embedding");
  if (fsType & FS_TYPE_NO_SUBSETTING) out.push("no subsetting");
  if (fsType & FS_TYPE_BITMAP_ONLY) out.push("bitmap embedding only");
  return out;
}

/**
 * Classifies a font license from its name table: OFL, Apache or UFL when the
 * license strings name one, proprietary when they name another license or
 * restrict use, unknown when the font says nothing.
 */
export function detectFontLicense(input: LicenseEvidence): DetectedLicense {
  const fields: Array<[string, string | undefined]> = [
    ["name ID 13", input.licenseDescription],
    ["name ID 14", input.licenseUrl],
    ["name ID 0", input.copyright],
  ];
  let id: DetectedLicenseId = "unknown";
  const evidence: string[] = [];
  for (const { id: candidate, re } of MATCHERS) {
    const hits = fields.filter(([, v]) => v && re.test(v)).map(([k]) => k);
    if (hits.length > 0) {
      id = candidate;
      evidence.push(...hits);
      break;
    }
  }
  if (id === "unknown") {
    const proprietary = fields.filter(([, v]) => v && PROPRIETARY_HINTS.test(v)).map(([k]) => k);
    const named = fields
      .slice(0, 2)
      .filter(([, v]) => v && v.trim().length > 0)
      .map(([k]) => k);
    if (proprietary.length > 0 || named.length > 0) {
      id = "proprietary";
      evidence.push(...new Set([...proprietary, ...named]));
    }
  }

  const rfn = [
    ...new Set([
      ...parseReservedFontNames(input.copyright ?? ""),
      ...parseReservedFontNames(input.licenseDescription ?? ""),
    ]),
  ];

  const fsType = input.fsType ?? 0;
  const fsFlags = describeFsType(fsType);
  const restricted = (fsType & 0x000f) === FS_TYPE_RESTRICTED;
  const bitmapOnly = (fsType & FS_TYPE_BITMAP_ONLY) !== 0;
  const open = isOpenLicense(id);
  const embeddable = open || (!restricted && !bitmapOnly);

  const warnings: string[] = [];
  if (id === "proprietary") {
    warnings.push(
      "The license is not OFL, Apache or UFL. The font cannot be modified, and web use needs a web-font license the user holds."
    );
  } else if (id === "unknown") {
    warnings.push(
      "The font names no license (name IDs 0, 13 and 14). Treat it as proprietary: it cannot be modified, and web use needs the user's confirmation that they hold a web-font license."
    );
  }
  if (!open && restricted) {
    warnings.push("OS/2 fsType is 'restricted license embedding': the font must not be embedded in web pages.");
  }
  if (!open && bitmapOnly) {
    warnings.push("OS/2 fsType allows bitmap embedding only: the font must not be embedded as an outline font.");
  }
  if (!open && fsType & FS_TYPE_NO_SUBSETTING) {
    warnings.push("OS/2 fsType forbids subsetting.");
  }
  if (open && fsFlags.length > 0 && fsType !== 0) {
    warnings.push(
      `OS/2 fsType sets ${fsFlags.join(", ")}; the ${id} license governs use, so this is informational.`
    );
  }

  return { id, rfn, evidence, modifiable: open, embeddable, warnings };
}
