import { iconLicensePolicy, measureIconStyle, type IconLibrary, type IconStyle } from "@design-agent/rules";
import type { IconAdapter, IconRecord } from "./adapters.js";

/** The index of every Iconify collection, pinned like the curated tarballs. */
export const ICONIFY_INDEX = {
  package: "@iconify/collections",
  version: "1.0.766",
  tarball: "https://registry.npmjs.org/@iconify/collections/-/collections-1.0.766.tgz",
  integrity: "sha512-oB5ag6fYcOlayKbZI1oiL7J3oNnzJehs/vhRngjAA7mtxWckrAYmjQ2v9BFUL867X3vSwu/QEGwEL5kiakzqNA==",
} as const;

/** Bump when style measurement changes, so cached sets are measured again. */
export const ICONIFY_MEASURE_VERSION = 3;

/** One collection as the Iconify index and a set's info.json describe it. */
export interface IconifyInfo {
  name: string;
  total?: number;
  version?: string;
  author?: { name?: string; url?: string };
  license?: { title?: string; spdx?: string; url?: string };
  height?: number | number[];
  category?: string;
  tags?: string[];
  palette?: boolean;
  hidden?: boolean;
  samples?: string[];
}

interface IconifyIcon {
  body: string;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
  hidden?: boolean;
}

interface IconifyAlias extends Partial<Omit<IconifyIcon, "body">> {
  parent: string;
  rotate?: number;
  hFlip?: boolean;
  vFlip?: boolean;
}

export interface IconifyJson {
  prefix: string;
  icons: Record<string, IconifyIcon>;
  aliases?: Record<string, IconifyAlias>;
  width?: number;
  height?: number;
  left?: number;
  top?: number;
}

/** A package on the npm registry, pinned by version and integrity. */
export interface PinnedPackage {
  version: string;
  tarball: string;
  integrity: string;
}

export function iconifyPackage(prefix: string): string {
  return `@iconify-json/${prefix}`;
}

const STYLE_WORDS = new Set([
  "outline", "outlined", "rounded", "round", "sharp", "solid", "fill", "filled", "bold", "light", "thin",
  "duotone", "twotone", "two-tone", "regular", "line", "linear", "broken", "bulk", "stroke",
]);
/** Fluent and Heroicons put the drawing size in the name: home-24-regular, home-20-solid. */
const SIZE_WORDS = new Set(["12", "16", "20", "24", "28", "32", "48"]);
/** A suffix is a style only when this share of the set's icons has it (and at least MIN_STYLE icons). */
const MIN_STYLE_SHARE = 0.1;
const MIN_STYLE = 20;
export const DEFAULT_STYLE = "default";

/** Splits trailing style and size words off an Iconify name: home-outline-rounded -> home, outline-rounded. */
export function splitStyle(name: string): { base: string; style: string } {
  const parts = name.split("-");
  const style: string[] = [];
  while (parts.length > 1) {
    const last = parts[parts.length - 1] ?? "";
    if (!STYLE_WORDS.has(last) && !SIZE_WORDS.has(last)) break;
    style.unshift(last);
    parts.pop();
  }
  // Google's ic set puts the style first: outline-home, round-home, baseline-home.
  if (style.length === 0) {
    while (parts.length > 1 && PREFIX_WORDS.has(parts[0] ?? "")) style.push(parts.shift() as string);
  }
  return { base: parts.join("-"), style: style.length > 0 ? style.join("-") : DEFAULT_STYLE };
}

const PREFIX_WORDS = new Set([...STYLE_WORDS, "baseline"]);
const OUTLINE_WORDS = new Set(["outline", "outlined", "line", "linear"]);
/** Words that name a shape variant rather than a line weight or a line drawing. */
const SHAPE_WORDS = new Set(["round", "rounded", "sharp", "baseline", "fill", "filled", "solid"]);

/**
 * Sets with an outline style draw their other shape variants filled: mdi home beside
 * home-outline, Material Symbols rounded beside outline-rounded, Google's baseline, round
 * and sharp beside outline. Styles named by line weight (bold, light, broken) are left alone.
 */
export function filledBesideOutline(styleIds: string[]): Set<string> {
  const words = (id: string) => (id === DEFAULT_STYLE ? [] : id.split("-"));
  if (!styleIds.some((id) => words(id).some((w) => OUTLINE_WORDS.has(w)))) return new Set();
  return new Set(styleIds.filter((id) => words(id).every((w) => SHAPE_WORDS.has(w) || SIZE_WORDS.has(w))));
}

/**
 * Groups an Iconify set's flat names into icons with styles. Iconify keeps a library's
 * styles as name suffixes in one set (acorn, acorn-bold, acorn-fill). A suffix that only
 * a few icons carry (mdi's format-bold) stays part of the name.
 */
export function groupIconifyNames(names: string[]): Map<string, Record<string, string>> {
  const split = names.map((name) => ({ name, ...splitStyle(name) }));
  const bases = new Set(split.map((s) => s.base));
  const counts = new Map<string, number>();
  for (const s of split) counts.set(s.style, (counts.get(s.style) ?? 0) + 1);
  const min = Math.max(MIN_STYLE, bases.size * MIN_STYLE_SHARE);
  const grouped = new Map<string, Record<string, string>>();
  for (const s of split) {
    const accepted = s.style === DEFAULT_STYLE || (counts.get(s.style) ?? 0) >= min;
    const base = accepted ? s.base : s.name;
    const style = accepted ? s.style : DEFAULT_STYLE;
    const styles = grouped.get(base) ?? {};
    // A real icon name wins over a suffix split that lands on the same base and style.
    if (styles[style] === undefined || s.name === base) styles[style] = s.name;
    grouped.set(base, styles);
  }
  return grouped;
}

function iconSvg(json: IconifyJson, icon: IconifyIcon): string {
  const w = icon.width ?? json.width ?? 16;
  const h = icon.height ?? json.height ?? 16;
  const x = icon.left ?? json.left ?? 0;
  const y = icon.top ?? json.top ?? 0;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}">${icon.body}</svg>`;
}

/** Visible icons with their markup; aliases count when they draw their parent unchanged. */
export function iconifySvgs(json: IconifyJson): Map<string, string> {
  const out = new Map<string, string>();
  for (const [name, icon] of Object.entries(json.icons)) {
    if (!icon.hidden) out.set(name, iconSvg(json, icon));
  }
  for (const [name, alias] of Object.entries(json.aliases ?? {})) {
    const parent = json.icons[alias.parent];
    if (!parent || alias.hidden || alias.rotate || alias.hFlip || alias.vFlip) continue;
    if (alias.width !== undefined || alias.height !== undefined || alias.left !== undefined || alias.top !== undefined) continue;
    out.set(name, iconSvg(json, parent));
  }
  return out;
}

function grid(info: IconifyInfo, json: IconifyJson): number {
  const h = Array.isArray(info.height) ? info.height[0] : info.height;
  return Math.max(1, Math.round(h ?? json.height ?? 24));
}

function licenseText(prefix: string, info: IconifyInfo): string {
  const lines = [
    `${info.name} (Iconify: ${prefix})`,
    `License: ${info.license?.title ?? "unknown"}${info.license?.spdx ? ` (${info.license.spdx})` : ""}`,
    ...(info.license?.url ? [info.license.url] : []),
    ...(info.author?.name ? [`Author: ${info.author.name}${info.author.url ? ` ${info.author.url}` : ""}`] : []),
  ];
  return `${lines.join("\n")}\n`;
}

/** The library as the tools see it, before its styles are measured. */
export function iconifyLibraryStub(prefix: string, info: IconifyInfo, pkg: PinnedPackage): IconLibrary {
  const policy = iconLicensePolicy(info.license?.spdx, info.license?.title);
  return {
    id: prefix,
    origin: "iconify",
    name: info.name,
    homepage: info.author?.url && /^https?:\/\//.test(info.author.url) ? info.author.url : `https://icon-sets.iconify.design/${prefix}/`,
    license: {
      id: info.license?.spdx || info.license?.title || "unknown",
      commercial: policy.commercial,
      notes: `${policy.reason}. ${policy.obligations.join(" ")}`,
      ...(info.license?.url ? { url: info.license.url } : {}),
    },
    source: { package: iconifyPackage(prefix), ...pkg },
    grid: 24,
    styles: [{ id: DEFAULT_STYLE, kind: "stroke", corners: "rounded", strokeWidth: 1.5, strokeAdjustable: false, count: info.total ?? 0 }],
    voice: [],
    packages: { react: "@iconify/react", vue: "@iconify/vue", svelte: "@iconify/svelte", static: iconifyPackage(prefix) },
    notes: `${info.category ?? "Iconify"} set${info.author?.name ? ` by ${info.author.name}` : ""}; styles measured from the icons.`,
  };
}

/** Reads an @iconify-json package: groups styles, measures each one and describes the library. */
export function iconifyAdapter(stub: IconLibrary): IconAdapter {
  return {
    keep: (p) => p === "icons.json" || p === "info.json" || p === "metadata.json",
    build: (files) => {
      const read = (p: string): unknown => {
        const bytes = files.get(p);
        return bytes ? JSON.parse(Buffer.from(bytes).toString("utf-8")) : undefined;
      };
      const json = read("icons.json") as IconifyJson | undefined;
      if (!json?.icons) throw new Error(`${stub.source.package} has no icons.json`);
      const info = (read("info.json") as IconifyInfo | undefined) ?? { name: stub.name };
      const meta = read("metadata.json") as { categories?: Record<string, string[]> } | undefined;
      const category = new Map<string, string>();
      for (const [cat, names] of Object.entries(meta?.categories ?? {})) for (const n of names) if (!category.has(n)) category.set(n, cat);

      const svgs = iconifySvgs(json);
      const groups = groupIconifyNames([...svgs.keys()]);
      const icons: IconRecord[] = [];
      const byStyle = new Map<string, string[]>();
      for (const [base, styles] of groups) {
        const rec: IconRecord = { name: base, tags: [], svg: {} };
        for (const [style, name] of Object.entries(styles)) {
          const svg = svgs.get(name) as string;
          rec.svg[style] = svg;
          byStyle.set(style, [...(byStyle.get(style) ?? []), svg]);
          rec.category ??= category.get(name);
        }
        if (rec.category === undefined) delete rec.category;
        icons.push(rec);
      }
      icons.sort((a, b) => a.name.localeCompare(b.name));

      const styles: IconStyle[] = [...byStyle]
        // Ties go to the unsuffixed style, the set's own default.
        .sort((a, b) => b[1].length - a[1].length || Number(b[0] === DEFAULT_STYLE) - Number(a[0] === DEFAULT_STYLE) || a[0].localeCompare(b[0]))
        .map(([id, list]) => ({ id, count: list.length, ...measureIconStyle(list, id) }));
      const filled = filledBesideOutline(styles.map((st) => st.id));
      for (const st of styles) if (filled.has(st.id) && st.kind === "stroke" && st.cornersEstimated) st.kind = "fill";
      const policy = iconLicensePolicy(info.license?.spdx, info.license?.title);
      const library: IconLibrary = {
        ...stub,
        name: info.name || stub.name,
        license: { ...stub.license, commercial: policy.commercial },
        grid: grid(info, json),
        styles,
      };
      return { license: licenseText(stub.id, info), icons, library };
    },
  };
}
