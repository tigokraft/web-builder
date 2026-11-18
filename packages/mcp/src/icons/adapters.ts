import { type IconLibrary, type IconLibraryId, renderNodes, type SvgNode, svgDocument } from "@design-agent/rules";

/** One icon as its package ships it: raw SVG per style. */
export interface IconRecord {
  name: string;
  tags: string[];
  category?: string;
  svg: Record<string, string>;
}

export interface IconSet {
  library: IconLibraryId;
  version: string;
  license: string;
  icons: IconRecord[];
  /** Iconify sets: the library with its measured styles. */
  meta?: IconLibrary;
  /** Iconify sets: the measurement version the meta was made with. */
  measuredWith?: number;
}

export interface IconAdapter {
  /** Which tarball paths the adapter reads. */
  keep: (path: string) => boolean;
  build: (files: Map<string, Uint8Array>) => { license: string; icons: IconRecord[]; library?: IconLibrary };
}

const text = (files: Map<string, Uint8Array>, path: string): string | undefined => {
  const bytes = files.get(path);
  return bytes ? Buffer.from(bytes).toString("utf-8") : undefined;
};

const basename = (path: string, ext: string): string => {
  const file = path.slice(path.lastIndexOf("/") + 1);
  return file.endsWith(ext) ? file.slice(0, -ext.length) : file;
};

/** Home01 -> home-01, AArrowDown -> a-arrow-down, ArrowDownAZ -> arrow-down-a-z. */
export function kebab(pascal: string): string {
  return pascal
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .replace(/([A-Z])(?=[A-Z][a-z])/g, "$1-")
    .replace(/([A-Z])(?=[A-Z](?:$|[^a-z]))/g, "$1-")
    .replace(/([a-zA-Z])(\d)/g, "$1-$2")
    .replace(/(\d)([a-zA-Z])/g, "$1-$2")
    .toLowerCase();
}

function upsert(map: Map<string, IconRecord>, name: string): IconRecord {
  let rec = map.get(name);
  if (!rec) {
    rec = { name, tags: [], svg: {} };
    map.set(name, rec);
  }
  return rec;
}

function sorted(map: Map<string, IconRecord>): IconRecord[] {
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Directory-of-SVG packages: style comes from the folder, the name from the file. */
function svgFolders(
  folders: Record<string, string>,
  license: string,
  meta?: (files: Map<string, Uint8Array>, icons: Map<string, IconRecord>) => void,
  extra: string[] = []
): IconAdapter {
  const prefixes = Object.entries(folders);
  return {
    keep: (p) => p === license || extra.includes(p) || prefixes.some(([, dir]) => p.startsWith(dir) && p.endsWith(".svg")),
    build: (files) => {
      const icons = new Map<string, IconRecord>();
      for (const [path, bytes] of files) {
        const entry = prefixes.find(([, dir]) => path.startsWith(dir) && path.endsWith(".svg"));
        if (!entry || path.slice(entry[1].length).includes("/")) continue;
        upsert(icons, basename(path, ".svg")).svg[entry[0]] = Buffer.from(bytes).toString("utf-8");
      }
      meta?.(files, icons);
      return { license: text(files, license) ?? "", icons: sorted(icons) };
    },
  };
}

const lucide = svgFolders({ outline: "icons/" }, "LICENSE", (files, icons) => {
  const tags = JSON.parse(text(files, "tags.json") ?? "{}") as Record<string, string[]>;
  for (const [name, list] of Object.entries(tags)) {
    const rec = icons.get(name);
    if (rec) rec.tags = list;
  }
}, ["tags.json"]);

const iconoir = svgFolders({ regular: "icons/regular/", solid: "icons/solid/" }, "LICENSE");

const tabler = svgFolders({ outline: "icons/outline/", filled: "icons/filled/" }, "LICENSE", (files, icons) => {
  const meta = JSON.parse(text(files, "icons.json") ?? "{}") as Record<string, { tags?: unknown[]; category?: string }>;
  for (const [name, m] of Object.entries(meta)) {
    const rec = icons.get(name);
    if (!rec) continue;
    rec.tags = (m.tags ?? []).map(String);
    if (m.category) rec.category = m.category;
  }
}, ["icons.json"]);

const PHOSPHOR_WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"];

const phosphor: IconAdapter = {
  keep: (p) => p === "LICENSE" || p === "dist/index.mjs" || (p.startsWith("assets/") && p.endsWith(".svg")),
  build: (files) => {
    const icons = new Map<string, IconRecord>();
    for (const [path, bytes] of files) {
      const m = path.match(/^assets\/([a-z]+)\/([^/]+)\.svg$/);
      if (!m || !PHOSPHOR_WEIGHTS.includes(m[1] ?? "")) continue;
      const weight = m[1] ?? "regular";
      const file = m[2] ?? "";
      const name = weight === "regular" ? file : file.replace(new RegExp(`-${weight}$`), "");
      upsert(icons, name).svg[weight] = Buffer.from(bytes).toString("utf-8");
    }
    const index = text(files, "dist/index.mjs") ?? "";
    const re = /name:\s*"([^"]+)",\s*pascal_name:[^\n]*\n\s*categories:\s*\[([^\]]*)\][\s\S]*?tags:\s*\[([^\]]*)\]/g;
    for (const m of index.matchAll(re)) {
      const rec = icons.get(m[1] ?? "");
      if (!rec) continue;
      rec.tags = [...(m[3] ?? "").matchAll(/"([^"]*)"/g)].map((t) => t[1] ?? "").filter((t) => t && !t.startsWith("*"));
      const cat = (m[2] ?? "").match(/\.(\w+)/)?.[1];
      if (cat) rec.category = cat.toLowerCase();
    }
    return { license: text(files, "LICENSE") ?? "", icons: sorted(icons) };
  },
};

/** Reads [tag, {attr: value}] arrays from an ES module without running it. */
export function parseNodeArray(source: string): SvgNode[] {
  const nodes: SvgNode[] = [];
  for (const m of source.matchAll(/\[\s*"(\w+)"\s*,\s*\{([^}]*)\}\s*\]/g)) {
    const attrs: Record<string, unknown> = {};
    for (const a of (m[2] ?? "").matchAll(/(\w+)\s*:\s*(?:"([^"]*)"|'([^']*)'|(-?[\d.]+))/g)) {
      attrs[a[1] ?? ""] = a[2] ?? a[3] ?? a[4];
    }
    nodes.push([m[1] ?? "path", attrs]);
  }
  return nodes;
}

const hugeicons: IconAdapter = {
  keep: (p) => p === "LICENSE.md" || p === "dist/esm/index.js" || /^dist\/esm\/[A-Za-z0-9]+Icon\.js$/.test(p),
  build: (files) => {
    const icons = new Map<string, IconRecord>();
    const byFile = new Map<string, IconRecord>();
    for (const [path, bytes] of files) {
      const m = path.match(/^dist\/esm\/([A-Za-z0-9]+)Icon\.js$/);
      if (!m) continue;
      const nodes = parseNodeArray(Buffer.from(bytes).toString("utf-8"));
      if (nodes.length === 0) continue;
      const rec = upsert(icons, kebab(m[1] ?? ""));
      rec.svg["stroke-rounded"] = svgDocument(renderNodes(nodes), { viewBox: "0 0 24 24", fill: "none" });
      byFile.set(`${m[1]}Icon`, rec);
    }
    const index = text(files, "dist/esm/index.js") ?? "";
    for (const m of index.matchAll(/export\s*\{([^}]*)\}\s*from\s*'\.\/(\w+)\.js'/g)) {
      const rec = byFile.get(m[2] ?? "");
      if (!rec) continue;
      const aliases = [...(m[1] ?? "").matchAll(/as\s+(\w+)/g)]
        .map((a) => a[1] ?? "")
        .filter((a) => !a.endsWith("Icon") && !a.endsWith("FreeIcons"))
        .map((a) => kebab(a).replace(/-/g, " "));
      rec.tags = [...new Set(aliases)];
    }
    return { license: text(files, "LICENSE.md") ?? "", icons: sorted(icons) };
  },
};

const LINEICONS_STYLES = ["Bulk", "Duotone", "Outlined", "Solid", "Stroke"];

function unescapeJs(s: string): string {
  return s.replace(/\\(.)/g, "$1");
}

const lineicons: IconAdapter = {
  keep: (p) => p === "dist/index.esm.js" || p === "package.json",
  build: (files) => {
    const icons = new Map<string, IconRecord>();
    const src = text(files, "dist/index.esm.js") ?? "";
    const re =
      /\{name:"([A-Za-z0-9]+)",svg:'((?:[^'\\]|\\.)*)',viewBox:"([^"]+)",[^{}]*?category:"([^"]*)",variant:"free",style:"([a-z]+)"\}/g;
    for (const m of src.matchAll(re)) {
      const full = m[1] ?? "";
      const suffix = LINEICONS_STYLES.find((s) => full.endsWith(s));
      if (!suffix) continue;
      const rec = upsert(icons, kebab(full.slice(0, -suffix.length)));
      rec.svg[m[5] ?? suffix.toLowerCase()] = svgDocument(unescapeJs(m[2] ?? ""), { viewBox: m[3] ?? "0 0 24 24", fill: "none" });
      if (m[4]) rec.category = m[4];
    }
    const pkg = JSON.parse(text(files, "package.json") ?? "{}") as { license?: string; version?: string };
    const license = `Lineicons Free (@lineiconshq/free-icons ${pkg.version ?? ""}), license: ${pkg.license ?? "MIT"}.\nhttps://lineicons.com\n`;
    return { license, icons: sorted(icons) };
  },
};

interface NeatSpec {
  l: Array<[SvgNode[], number]>;
  m: SvgNode[][];
}

const NEAT_STYLES = ["rounded-stroke", "rounded-solid", "sharp-stroke", "sharp-solid"];

export function neatSvg(name: string, spec: NeatSpec): string {
  const id = (i: number) => `ni-${name}-m${i}`;
  const defs = spec.m.length
    ? `<defs>${spec.m
        .map(
          (nodes, i) =>
            `<mask id="${id(i)}" maskUnits="userSpaceOnUse" x="-2" y="-2" width="28" height="28"><rect x="-2" y="-2" width="28" height="28" fill="#fff"/>${renderNodes(nodes)}</mask>`
        )
        .join("")}</defs>`
    : "";
  const groups = spec.l
    .map(([nodes, mi]) => (mi < 0 ? `<g>${renderNodes(nodes)}</g>` : `<g mask="url(#${id(mi)})">${renderNodes(nodes)}</g>`))
    .join("");
  return svgDocument(defs + groups, { viewBox: "0 0 24 24", fill: "none" });
}

const neat: IconAdapter = {
  keep: (p) => p === "LICENSE.txt" || p === "meta.json" || /^dist\/[a-z-]+\/icons\/[a-z0-9-]+\.js$/.test(p),
  build: (files) => {
    const icons = new Map<string, IconRecord>();
    const meta = JSON.parse(text(files, "meta.json") ?? "{}") as { icons?: Array<{ name: string; category?: string }> };
    for (const m of meta.icons ?? []) {
      const rec = upsert(icons, m.name);
      if (m.category) rec.category = m.category.toLowerCase();
    }
    for (const [path, bytes] of files) {
      const m = path.match(/^dist\/([a-z-]+)\/icons\/([a-z0-9-]+)\.js$/);
      if (!m || !NEAT_STYLES.includes(m[1] ?? "")) continue;
      const js = Buffer.from(bytes).toString("utf-8");
      const start = js.indexOf("createIcon(");
      const open = js.indexOf("{", start);
      const close = js.lastIndexOf("})");
      if (start < 0 || open < 0 || close < open) continue;
      const spec = JSON.parse(js.slice(open, close + 1)) as NeatSpec;
      const name = m[2] ?? "";
      upsert(icons, name).svg[m[1] ?? ""] = neatSvg(name, spec);
    }
    return { license: text(files, "LICENSE.txt") ?? "", icons: sorted(icons) };
  },
};

/** Adapters for the curated libraries, by id. */
export const ICON_ADAPTERS: Record<string, IconAdapter> = {
  neat,
  lucide,
  phosphor,
  hugeicons,
  iconoir,
  tabler,
  lineicons,
};
