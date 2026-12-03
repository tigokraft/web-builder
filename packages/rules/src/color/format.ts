import type { FlattenedToken, Issue } from "../schema.js";
import { getDarkModeValue } from "../schema.js";
import { parseCssColor, type Oklch } from "./oklch.js";

/** Every authored color is `oklch()`; other syntaxes are converted, never kept. */
export const COLOR_FORMAT_RULE = "color-format";

function trimNumber(n: number, decimals: number): string {
  const fixed = Number(n.toFixed(decimals));
  return String(Object.is(fixed, -0) ? 0 : fixed);
}

/** Formats `oklch(L C h)` with L in 0–1, or `oklch(L C h / a)` when alpha < 1. */
export function formatOklch(c: Oklch, alpha = 1): string {
  const l = trimNumber(Math.min(1, Math.max(0, c.L)), 4);
  const chroma = trimNumber(Math.max(0, c.C), 4);
  const h = c.C < 0.0005 ? "0" : trimNumber(((c.h % 360) + 360) % 360, 2);
  const a = Number.isFinite(alpha) ? Math.min(1, Math.max(0, alpha)) : 1;
  return a < 1
    ? `oklch(${l} ${chroma} ${h} / ${trimNumber(a, 3)})`
    : `oklch(${l} ${chroma} ${h})`;
}

/** Converts any color `parseCssColor` reads (hex, rgb, hsl, oklab, named) to `oklch()`; `null` when unreadable. */
export function toOklchCss(value: string): string | null {
  const parsed = parseCssColor(value);
  if (!parsed) return null;
  return formatOklch(parsed.oklch, parsed.alpha);
}

export function isOklchLiteral(value: string): boolean {
  return /^oklch\(\s*[^()]*\)$/i.test(value.trim());
}

function isAlias(value: string): boolean {
  return /^\{[^{}]+\}$/.test(value.trim());
}

/** CSS named colors other than `transparent` and `currentcolor`. */
const NAMED_COLORS = new Set(
  (
    "aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown " +
    "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan " +
    "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid " +
    "darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet " +
    "deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro " +
    "ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki " +
    "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow " +
    "lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray " +
    "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine " +
    "mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen " +
    "mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace " +
    "olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred " +
    "papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue " +
    "saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey " +
    "snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow " +
    "yellowgreen"
  ).split(" ")
);

/** Properties whose bare keywords are colors. Custom properties count too. */
const COLOR_PROPERTY_RE =
  /^(?:--.*|color|background(?:-color)?|border(?:-(?:top|right|bottom|left|block|inline)(?:-(?:start|end))?)?(?:-color)?|outline(?:-color)?|fill|stroke|stop-color|flood-color|lighting-color|caret-color|accent-color|column-rule(?:-color)?|text-decoration(?:-color)?|text-emphasis(?:-color)?|box-shadow|text-shadow|scrollbar-color|-webkit-tap-highlight-color|-webkit-text-fill-color|-webkit-text-stroke(?:-color)?)$/i;

const FUNCTION_RE = /\b(rgba?|hsla?|hwb|lab|lch|oklab|color)\(\s*[^()]*\)/gi;
const HEX_RE = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi;
const INTERPOLATION_RE =
  /\bin\s+(srgb-linear|srgb|hsl|hwb|lab|lch|xyz-d50|xyz-d65|xyz|display-p3|a98-rgb|prophoto-rgb|rec2020)\b/gi;

export interface ColorLiteral {
  /** The literal as written. */
  literal: string;
  /** Its `oklch()` form, or `null` when it is an interpolation space or cannot be converted. */
  oklch: string | null;
}

function scanValue(property: string, value: string, out: ColorLiteral[]): void {
  const clean = value.replace(/url\([^)]*\)|"[^"]*"|'[^']*'/gi, " ");
  for (const m of clean.matchAll(HEX_RE)) {
    out.push({ literal: m[0], oklch: toOklchCss(m[0]) });
  }
  for (const m of clean.matchAll(FUNCTION_RE)) {
    out.push({ literal: m[0], oklch: toOklchCss(m[0]) });
  }
  for (const m of clean.matchAll(INTERPOLATION_RE)) {
    out.push({ literal: m[0], oklch: null });
  }
  if (COLOR_PROPERTY_RE.test(property)) {
    for (const word of clean.toLowerCase().match(/(?<![\w-])[a-z]+(?![\w-(])/g) ?? []) {
      if (NAMED_COLORS.has(word)) {
        out.push({ literal: word, oklch: toOklchCss(word) ?? namedFallback(word) });
      }
    }
  }
}

function namedFallback(word: string): string | null {
  return word === "black" ? "oklch(0 0 0)" : word === "white" ? "oklch(1 0 0)" : null;
}

function scanDeclarations(css: string, out: ColorLiteral[]): void {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, " ");
  for (const m of stripped.matchAll(/([-\w]+)\s*:\s*([^;{}]+)/g)) {
    const property = m[1];
    const value = m[2];
    if (property !== undefined && value !== undefined) {
      scanValue(property.trim(), value, out);
    }
  }
}

const SVG_COLOR_ATTRS = ["fill", "stroke", "stop-color", "flood-color", "lighting-color", "color"];

/**
 * Finds color literals that are not `oklch()` in HTML: `<style>` blocks,
 * `style` attributes, and SVG color attributes. `transparent`,
 * `currentColor`, `none` and `var()` pass.
 */
export function findNonOklchColors(html: string): ColorLiteral[] {
  const out: ColorLiteral[] = [];
  for (const m of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (m[1] !== undefined) scanDeclarations(m[1], out);
  }
  for (const m of html.matchAll(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi)) {
    const body = m[2] ?? m[3];
    if (body !== undefined) scanDeclarations(body, out);
  }
  for (const attr of SVG_COLOR_ATTRS) {
    const re = new RegExp(`\\s${attr}\\s*=\\s*("([^"]*)"|'([^']*)')`, "gi");
    for (const m of html.matchAll(re)) {
      const value = m[2] ?? m[3];
      if (value !== undefined) scanValue(attr, value, out);
    }
  }
  return out;
}

function describe(literals: ColorLiteral[]): { message: string; fix: string } {
  const unique = new Map<string, ColorLiteral>();
  for (const l of literals) unique.set(l.literal.toLowerCase(), l);
  const list = [...unique.values()];
  const shown = list.slice(0, 5);
  const names = shown.map((l) => `"${l.literal}"`).join(", ");
  const more = list.length > shown.length ? ` and ${list.length - shown.length} more` : "";
  const conversions = shown
    .filter((l) => l.oklch !== null)
    .map((l) => `${l.literal} → ${l.oklch}`)
    .join("; ");
  const spaces = shown.some((l) => l.oklch === null);
  const fix = [
    conversions.length > 0 ? `Write colors as oklch(): ${conversions}.` : "Write colors as oklch().",
    spaces ? "Interpolate gradients and color-mix() in oklch (or oklab), never srgb, hsl or lab." : "",
    "Prefer var(--color-...) tokens over literals.",
  ]
    .filter((s) => s.length > 0)
    .join(" ");
  return { message: `${names}${more}`, fix };
}

/** `color-format` errors for HTML that writes color in any syntax other than `oklch()`. */
export function colorFormatHtmlIssues(path: string, html: string): Issue[] {
  const literals = findNonOklchColors(html);
  if (literals.length === 0) return [];
  const { message, fix } = describe(literals);
  return [
    {
      rule: COLOR_FORMAT_RULE,
      severity: "error",
      path,
      message: `Colors must be oklch(); found ${message}.`,
      fix,
    },
  ];
}

function isColorToken(t: FlattenedToken): boolean {
  return t.token.$type === "color" || t.path === "color" || t.path.startsWith("color.");
}

/** `color-format` errors for color tokens (light and dark) not written as `oklch()` or an alias. */
export function colorFormatTokenIssues(flattened: readonly FlattenedToken[]): Issue[] {
  const issues: Issue[] = [];
  for (const t of flattened) {
    if (!isColorToken(t)) continue;
    const modes: Array<["light" | "dark", unknown]> = [
      ["light", t.token.$value],
      ["dark", getDarkModeValue(t.token)],
    ];
    for (const [mode, raw] of modes) {
      if (typeof raw !== "string" || raw.trim().length === 0) continue;
      if (isAlias(raw) || isOklchLiteral(raw)) continue;
      const converted = toOklchCss(raw);
      const where = mode === "dark" ? `Dark value of "${t.path}"` : `Token "${t.path}"`;
      issues.push({
        rule: COLOR_FORMAT_RULE,
        severity: "error",
        path: t.path,
        message: `${where} is "${raw}"; color tokens must be oklch().`,
        fix: converted !== null ? `Use ${converted}.` : "Write the color as oklch(L C h).",
      });
    }
  }
  return issues;
}
