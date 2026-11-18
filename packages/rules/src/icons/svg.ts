/** An element as icon packages ship it in JS: [tag, attributes]. */
export type SvgNode = [string, Record<string, unknown>];

/** SVG attributes that are camelCase in markup and must not be converted to kebab-case. */
const CAMEL_ATTRS = new Set([
  "viewBox",
  "preserveAspectRatio",
  "maskUnits",
  "maskContentUnits",
  "gradientUnits",
  "gradientTransform",
  "patternUnits",
  "patternContentUnits",
  "patternTransform",
  "clipPathUnits",
  "pathLength",
  "stdDeviation",
]);

/** Attributes in JS node data that are framework props, not SVG. */
const SKIP_ATTRS = new Set(["key", "children", "ref"]);

export function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function attrName(name: string): string {
  if (CAMEL_ATTRS.has(name) || name.includes("-") || name.includes(":")) return name;
  return name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
}

function attrsToString(attrs: Record<string, unknown>): string {
  return Object.entries(attrs)
    .filter(([k, v]) => !SKIP_ATTRS.has(k) && v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${attrName(k)}="${escapeAttr(String(v))}"`)
    .join("");
}

export function renderNodes(nodes: SvgNode[]): string {
  return nodes
    .map(([tag, attrs]) => {
      const children = Array.isArray(attrs["children"]) ? renderNodes(attrs["children"] as SvgNode[]) : "";
      return children ? `<${tag}${attrsToString(attrs)}>${children}</${tag}>` : `<${tag}${attrsToString(attrs)}/>`;
    })
    .join("");
}

export function svgDocument(inner: string, attrs: Record<string, string | number>): string {
  return `<svg xmlns="http://www.w3.org/2000/svg"${attrsToString(attrs)}>${inner}</svg>`;
}

export interface NormalizeOptions {
  library: string;
  name: string;
  /** New stroke width; applied only when adjustable. */
  strokeWidth?: number;
  adjustable: boolean;
  size?: number;
  /** Path units per unit of the 24 grid, for sets drawn on another grid (Phosphor in Iconify: 256 / 24). */
  strokeScale?: number;
}

const ROOT_KEEP = new Set([
  "viewBox",
  "fill",
  "stroke",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-miterlimit",
  "fill-rule",
  "clip-rule",
  "color",
]);

export function parseAttrs(tag: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const m of tag.matchAll(/([:\w-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    out.push([m[1] ?? "", m[3] ?? m[4] ?? ""]);
  }
  return out;
}

/** Hex and rgb colors that some packages hard-code instead of currentColor. */
const HARD_COLOR = /^(#[0-9a-f]{3,8}|rgb\([^)]*\)|black)$/i;

/** Masks paint luminance (white keeps, black cuts), so their colors stay as drawn. */
function recolorOutsideMasks(markup: string): string {
  return markup
    .split(/(<mask\b[\s\S]*?<\/mask>)/g)
    .map((part) =>
      part.startsWith("<mask")
        ? part
        : part.replace(/\s(fill|stroke)="([^"]*)"/g, (all, attr: string, value: string) =>
            HARD_COLOR.test(value.trim()) ? ` ${attr}="currentColor"` : all
          )
    )
    .join("");
}

/**
 * Turns a package's SVG into the form the skill inlines: currentColor, the
 * chosen stroke width, no width/height/class from the package, and
 * data-icon="library:name" so validate can check where it came from.
 */
export function normalizeSvg(svg: string, options: NormalizeOptions): string {
  let s = svg
    .replace(/<\?xml[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<title>[\s\S]*?<\/title>/g, "")
    .trim();
  const open = s.match(/<svg\b[^>]*>/);
  const close = s.lastIndexOf("</svg>");
  if (!open || close < 0) throw new Error(`"${options.name}" is not an SVG document`);
  let inner = s.slice((open.index ?? 0) + open[0].length, close);

  const width =
    options.adjustable && options.strokeWidth !== undefined
      ? String(Math.round(options.strokeWidth * (options.strokeScale ?? 1) * 1000) / 1000)
      : undefined;
  inner = inner
    .replace(/\{color\}/g, "currentColor")
    .replace(/\{strokeWidth\}/g, width ?? "1.5")
    .replace(/\/\/>/g, "/>")
    // Tabler's invisible bounding box path.
    .replace(/<path\s+stroke="none"\s+d="M0 0h24v24H0z"\s+fill="none"\s*\/>/g, "");
  inner = recolorOutsideMasks(inner);
  if (width !== undefined) inner = inner.replace(/\sstroke-width="[^"]*"/g, ` stroke-width="${width}"`);
  inner = inner.replace(/>\s+</g, "><").replace(/\s+/g, " ").replace(/\s+\/>/g, "/>").trim();

  const attrs: Record<string, string> = {};
  for (const [k, v] of parseAttrs(open[0])) {
    if (!ROOT_KEEP.has(k)) continue;
    attrs[k] = HARD_COLOR.test(v.trim()) && (k === "fill" || k === "stroke") ? "currentColor" : v;
  }
  if (width !== undefined && attrs["stroke-width"] !== undefined) attrs["stroke-width"] = width;
  const viewBox = attrs["viewBox"] ?? "0 0 24 24";
  delete attrs["viewBox"];
  const size = options.size ?? 24;
  return svgDocument(inner, {
    viewBox,
    width: size,
    height: size,
    ...attrs,
    class: "icon",
    "data-icon": `${options.library}:${options.name}`,
    "aria-hidden": "true",
    focusable: "false",
  });
}

/** Builds an SVG sprite: one <symbol id="icon-NAME"> per icon, used with <svg><use href="#icon-NAME"/></svg>. */
export function buildSprite(icons: Array<{ id: string; svg: string }>): string {
  const symbols = icons.map(({ id, svg }) => {
    const open = svg.match(/<svg\b[^>]*>/);
    const close = svg.lastIndexOf("</svg>");
    if (!open || close < 0) throw new Error(`"${id}" is not an SVG document`);
    const keep = parseAttrs(open[0]).filter(([k]) => ROOT_KEEP.has(k));
    const attrs = keep.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join("");
    const inner = svg.slice((open.index ?? 0) + open[0].length, close);
    return `<symbol id="${escapeAttr(id)}"${attrs}>${inner}</symbol>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none">\n${symbols.join("\n")}\n</svg>\n`;
}

export interface SvgRef {
  library?: string;
  name?: string;
  /** data-allow-svg marks an SVG that is not an icon (charts, spinners, illustrations); data-logo marks a logo. */
  allowed: boolean;
}

/** Lists every <svg> element in markup with its data-icon reference. */
export function findSvgRefs(html: string): SvgRef[] {
  const refs: SvgRef[] = [];
  for (const m of html.matchAll(/<svg\b[^>]*>/gi)) {
    const attrs = new Map(parseAttrs(m[0]));
    // Logos are checked by validateLogos, not as icons.
    const allowed = /\sdata-allow-svg\b/i.test(m[0]) || /\sdata-logo=/i.test(m[0]);
    const icon = attrs.get("data-icon");
    if (!icon) {
      refs.push({ allowed });
      continue;
    }
    const idx = icon.indexOf(":");
    refs.push(idx > 0 ? { library: icon.slice(0, idx), name: icon.slice(idx + 1), allowed } : { name: icon, allowed });
  }
  return refs;
}
