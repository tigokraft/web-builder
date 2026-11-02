import { buildCmap, readCmap } from "./cmap.js";
import type { Sfnt } from "./sfnt.js";

/**
 * OpenType feature freezing, the method of opentype-feature-freezer: GSUB
 * single (type 1) and alternate (type 3, first alternate) substitutions of the
 * chosen features are applied to the cmap, so the substituted glyphs become
 * the defaults without font-feature-settings. Ligature, multiple and
 * contextual lookups cannot be frozen this way and are reported.
 */

interface FeatureRecord {
  tag: string;
  lookups: number[];
}

interface Lookup {
  type: number;
  /** Subtable offsets, absolute in the GSUB table, extension-resolved. */
  subtables: Array<{ type: number; offset: number }>;
}

function readCoverage(t: Buffer, at: number): number[] {
  const format = t.readUInt16BE(at);
  if (format === 1) {
    const count = t.readUInt16BE(at + 2);
    return Array.from({ length: count }, (_, i) => t.readUInt16BE(at + 4 + i * 2));
  }
  if (format === 2) {
    const count = t.readUInt16BE(at + 2);
    const glyphs: number[] = [];
    for (let i = 0; i < count; i++) {
      const r = at + 4 + i * 6;
      const start = t.readUInt16BE(r);
      const end = t.readUInt16BE(r + 2);
      const index = t.readUInt16BE(r + 4);
      for (let g = start; g <= end; g++) glyphs[index + (g - start)] = g;
    }
    return glyphs;
  }
  throw new Error(`unknown coverage format ${format}`);
}

function readFeatures(t: Buffer): FeatureRecord[] {
  const list = t.readUInt16BE(6);
  const count = t.readUInt16BE(list);
  return Array.from({ length: count }, (_, i) => {
    const r = list + 2 + i * 6;
    const tag = t.toString("latin1", r, r + 4);
    const feature = list + t.readUInt16BE(r + 4);
    const n = t.readUInt16BE(feature + 2);
    return {
      tag,
      lookups: Array.from({ length: n }, (_, k) => t.readUInt16BE(feature + 4 + k * 2)),
    };
  });
}

/** Feature indices for a script (and language), or null when the script is absent. */
function featureIndicesFor(t: Buffer, script: string, language?: string): number[] | null {
  const list = t.readUInt16BE(4);
  const count = t.readUInt16BE(list);
  for (let i = 0; i < count; i++) {
    const r = list + 2 + i * 6;
    if (t.toString("latin1", r, r + 4) !== script.padEnd(4, " ")) continue;
    const scriptAt = list + t.readUInt16BE(r + 4);
    let langSys = t.readUInt16BE(scriptAt) ? scriptAt + t.readUInt16BE(scriptAt) : 0;
    if (language) {
      langSys = 0;
      const n = t.readUInt16BE(scriptAt + 2);
      for (let k = 0; k < n; k++) {
        const lr = scriptAt + 4 + k * 6;
        if (t.toString("latin1", lr, lr + 4) === language.padEnd(4, " ")) {
          langSys = scriptAt + t.readUInt16BE(lr + 4);
        }
      }
    }
    if (!langSys) return null;
    const required = t.readUInt16BE(langSys + 2);
    const n = t.readUInt16BE(langSys + 4);
    const indices = Array.from({ length: n }, (_, k) => t.readUInt16BE(langSys + 6 + k * 2));
    return required === 0xffff ? indices : [required, ...indices];
  }
  return null;
}

function readLookup(t: Buffer, index: number): Lookup {
  const list = t.readUInt16BE(8);
  const at = list + t.readUInt16BE(list + 2 + index * 2);
  const type = t.readUInt16BE(at);
  const n = t.readUInt16BE(at + 4);
  const subtables: Lookup["subtables"] = [];
  for (let i = 0; i < n; i++) {
    const sub = at + t.readUInt16BE(at + 6 + i * 2);
    if (type === 7) {
      subtables.push({ type: t.readUInt16BE(sub + 2), offset: sub + t.readUInt32BE(sub + 4) });
    } else {
      subtables.push({ type, offset: sub });
    }
  }
  return { type: subtables[0]?.type ?? type, subtables };
}

/** glyph -> substitute for one single or alternate subtable. */
function readSubstitutions(t: Buffer, type: number, at: number): Map<number, number> {
  const out = new Map<number, number>();
  const format = t.readUInt16BE(at);
  const coverage = readCoverage(t, at + t.readUInt16BE(at + 2));
  if (type === 1 && format === 1) {
    const delta = t.readInt16BE(at + 4);
    for (const g of coverage) out.set(g, (g + delta + 0x10000) % 0x10000);
  } else if (type === 1 && format === 2) {
    coverage.forEach((g, i) => out.set(g, t.readUInt16BE(at + 6 + i * 2)));
  } else if (type === 3 && format === 1) {
    coverage.forEach((g, i) => {
      const set = at + t.readUInt16BE(at + 6 + i * 2);
      if (t.readUInt16BE(set) > 0) out.set(g, t.readUInt16BE(set + 2));
    });
  }
  return out;
}

const LOOKUP_TYPE_NAMES: Record<number, string> = {
  2: "multiple",
  4: "ligature",
  5: "contextual",
  6: "chained contextual",
  8: "reverse chained",
};

export interface FreezeFeatureReport {
  tag: string;
  /** Codepoints whose default glyph changed because of this feature. */
  remapped: number;
  /** Lookup kinds that were skipped because freezing cannot express them. */
  skipped: string[];
}

export interface FreezeReport {
  features: FreezeFeatureReport[];
  remapped: number;
}

export interface FreezeOptions {
  features: string[];
  script?: string;
  language?: string;
}

/** Freezes features into the cmap in place. Throws when nothing can be frozen. */
export function freezeFeatures(sfnt: Sfnt, options: FreezeOptions): FreezeReport {
  const gsub = sfnt.tables.get("GSUB");
  if (!gsub) throw new Error("font has no GSUB table, so it has no substitution features to freeze");
  const all = readFeatures(gsub);
  let allowed: Set<number> | null = null;
  if (options.script) {
    const indices = featureIndicesFor(gsub, options.script, options.language);
    if (!indices) {
      throw new Error(
        `script "${options.script}"${options.language ? ` language "${options.language}"` : ""} is not in the font's GSUB`
      );
    }
    allowed = new Set(indices);
  }

  const missing = options.features.filter(
    (tag) => !all.some((f, i) => f.tag === tag && (!allowed || allowed.has(i)))
  );
  if (missing.length > 0) {
    const available = [...new Set(all.map((f) => f.tag))].sort().join(", ");
    throw new Error(`the font has no ${missing.join(", ")} feature. Available: ${available}`);
  }

  const cmap = readCmap(sfnt);
  const reports: FreezeFeatureReport[] = [];
  const lookupCache = new Map<number, Lookup>();
  const lookup = (i: number): Lookup => {
    let l = lookupCache.get(i);
    if (!l) {
      l = readLookup(gsub, i);
      lookupCache.set(i, l);
    }
    return l;
  };

  const changed = new Set<number>();
  for (const tag of options.features) {
    const indices = [
      ...new Set(
        all.flatMap((f, i) => (f.tag === tag && (!allowed || allowed.has(i)) ? f.lookups : []))
      ),
    ].sort((a, b) => a - b);
    const skipped = new Set<string>();
    let remapped = 0;
    for (const index of indices) {
      const l = lookup(index);
      const tables = l.subtables
        .filter((s) => {
          if (s.type === 1 || s.type === 3) return true;
          skipped.add(LOOKUP_TYPE_NAMES[s.type] ?? `type ${s.type}`);
          return false;
        })
        .map((s) => readSubstitutions(gsub, s.type, s.offset));
      if (tables.length === 0) continue;
      for (const [cp, gid] of cmap.map) {
        const table = tables.find((m) => m.has(gid));
        const next = table?.get(gid);
        if (next !== undefined && next !== gid) {
          cmap.map.set(cp, next);
          changed.add(cp);
          remapped++;
        }
      }
    }
    reports.push({ tag, remapped, skipped: [...skipped].sort() });
  }

  const empty = reports.filter((r) => r.remapped === 0);
  if (empty.length > 0) {
    throw new Error(
      empty
        .map(
          (r) =>
            `${r.tag} changes no encoded character${r.skipped.length > 0 ? ` (it uses ${r.skipped.join(", ")} lookups, which cannot be frozen)` : ""}`
        )
        .join("; ") + ". Use font-feature-settings in CSS for it instead."
    );
  }

  sfnt.tables.set("cmap", buildCmap(cmap));
  return { features: reports, remapped: changed.size };
}
