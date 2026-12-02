export interface Rgb01 {
  r: number;
  g: number;
  b: number;
}

export interface Oklab {
  L: number;
  a: number;
  b: number;
}

export interface Oklch {
  L: number;
  C: number;
  h: number;
}

export type ColorSource = "hex" | "rgb" | "hsl" | "oklch" | "oklab" | "named";

export interface ParsedColor {
  rgb: Rgb01;
  alpha: number;
  oklch: Oklch;
  inGamut: boolean;
  source: ColorSource;
}

const GAMUT_EPSILON = 0.0001;
const ACHROMATIC_EPSILON = 0.0001;
const CSS4_JND = 0.02;

const CSS_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/;
const HEX_RE = /^[0-9a-f]+$/;

function normalizeHue(deg: number): number {
  const h = ((deg % 360) + 360) % 360;
  return h === 0 ? 0 : h;
}

function clamp01(v: number): number {
  if (v <= 0) return 0;
  if (v >= 1) return 1;
  return v;
}

function clampRgb01(rgb: Rgb01): Rgb01 {
  return {
    r: clamp01(rgb.r),
    g: clamp01(rgb.g),
    b: clamp01(rgb.b),
  };
}

/**
 * Converts a single sRGB channel to linear-light sRGB (IEC 61966-2-1, sign-preserving).
 */
export function srgbToLinear(c: number): number {
  const sign = c < 0 ? -1 : 1;
  const abs = Math.abs(c);
  if (abs <= 0.04045) {
    return c / 12.92;
  }
  return sign * Math.pow((abs + 0.055) / 1.055, 2.4);
}

/**
 * Converts a single linear-light sRGB channel to sRGB (IEC 61966-2-1, sign-preserving).
 */
export function linearToSrgb(c: number): number {
  const sign = c < 0 ? -1 : 1;
  const abs = Math.abs(c);
  if (abs <= 0.0031308) {
    return 12.92 * c;
  }
  return sign * (1.055 * Math.pow(abs, 1 / 2.4) - 0.055);
}

/**
 * Converts sRGB (0-1, possibly out of gamut) to Oklab using Björn Ottosson's (2020) matrices.
 */
export function rgbToOklab(rgb: Rgb01): Oklab {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;

  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);

  return {
    L: 0.2104542553 * l_ + 0.7936177850 * m_ - 0.0040720468 * s_,
    a: 1.9779984951 * l_ - 2.4285922050 * m_ + 0.4505937099 * s_,
    b: 0.0259040371 * l_ + 0.7827717662 * m_ - 0.8086757660 * s_,
  };
}

/**
 * Converts Oklab to sRGB (0-1, possibly out of gamut) using Björn Ottosson's (2020) inverse matrices.
 */
export function oklabToRgb(lab: Oklab): Rgb01 {
  const l_ = lab.L + 0.3963377774 * lab.a + 0.2158037573 * lab.b;
  const m_ = lab.L - 0.1055613458 * lab.a - 0.0638541728 * lab.b;
  const s_ = lab.L - 0.0894841775 * lab.a - 1.2914855480 * lab.b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;

  return {
    r: linearToSrgb(rLin),
    g: linearToSrgb(gLin),
    b: linearToSrgb(bLin),
  };
}

/**
 * Converts Oklab to OKLCH (hue in [0, 360), normalized to 0 when C < 0.0001).
 */
export function oklabToOklch(lab: Oklab): Oklch {
  const C = Math.hypot(lab.a, lab.b);
  if (C < ACHROMATIC_EPSILON) {
    return { L: lab.L, C, h: 0 };
  }
  const h = normalizeHue((Math.atan2(lab.b, lab.a) * 180) / Math.PI);
  return { L: lab.L, C, h };
}

/**
 * Converts OKLCH to Oklab.
 */
export function oklchToOklab(lch: Oklch): Oklab {
  if (lch.C === 0) {
    return { L: lch.L, a: 0, b: 0 };
  }
  const rad = (lch.h * Math.PI) / 180;
  return {
    L: lch.L,
    a: lch.C * Math.cos(rad),
    b: lch.C * Math.sin(rad),
  };
}

/**
 * Converts sRGB (0-1) directly to OKLCH.
 */
export function rgbToOklch(rgb: Rgb01): Oklch {
  return oklabToOklch(rgbToOklab(rgb));
}

/**
 * Converts OKLCH directly to sRGB (0-1, possibly out of gamut).
 */
export function oklchToRgb(lch: Oklch): Rgb01 {
  return oklabToRgb(oklchToOklab(lch));
}

/**
 * Checks whether an sRGB color lies within [0, 1] per channel within epsilon.
 */
export function isInSrgbGamut(rgb: Rgb01, epsilon = GAMUT_EPSILON): boolean {
  return (
    rgb.r >= -epsilon &&
    rgb.r <= 1 + epsilon &&
    rgb.g >= -epsilon &&
    rgb.g <= 1 + epsilon &&
    rgb.b >= -epsilon &&
    rgb.b <= 1 + epsilon
  );
}

/**
 * Computes Euclidean distance in Oklab space.
 */
export function deltaEOK(a: Oklab, b: Oklab): number {
  return Math.hypot(a.L - b.L, a.a - b.a, a.b - b.b);
}

/**
 * Maps an OKLCH color into the sRGB gamut using CSS Color 4 binary-search
 * chroma reduction with local MINDE (JND = 0.02, EPSILON = 0.0001).
 */
export function gamutMapOklch(c: Oklch): Oklch {
  if (c.L >= 1) {
    return { L: 1, C: 0, h: 0 };
  }
  if (c.L <= 0) {
    return { L: 0, C: 0, h: 0 };
  }

  const C = Math.max(0, c.C);
  const h = C < ACHROMATIC_EPSILON ? 0 : normalizeHue(c.h);
  const origin: Oklch = { L: c.L, C, h };

  if (isInSrgbGamut(oklchToRgb(origin))) {
    return origin;
  }

  let min = 0;
  let max = C;
  let minInGamut = true;
  let best: Oklch = rgbToOklch(clampRgb01(oklchToRgb({ L: c.L, C: 0, h: 0 })));

  while (max - min > GAMUT_EPSILON) {
    const chroma = (min + max) / 2;
    const current: Oklch = { L: c.L, C: chroma, h };
    const currentRgb = oklchToRgb(current);

    if (minInGamut && isInSrgbGamut(currentRgb, 0)) {
      min = chroma;
      best = current;
      continue;
    }

    const clippedRgb = clampRgb01(currentRgb);
    const E = deltaEOK(rgbToOklab(clippedRgb), oklchToOklab(current));

    if (E < CSS4_JND) {
      best = rgbToOklch(clippedRgb);
      if (CSS4_JND - E < GAMUT_EPSILON) {
        return best;
      }
      minInGamut = false;
      min = chroma;
    } else {
      max = chroma;
    }
  }

  return best;
}

/**
 * Formats an OKLCH color as #rrggbb (or #rrggbbaa when alpha < 1) after gamut mapping.
 */
export function toSrgbHex(c: Oklch, alpha = 1): string {
  const mapped = gamutMapOklch(c);
  const rgb = oklchToRgb(mapped);
  const toByteHex = (v: number): string => {
    const clamped = clamp01(v);
    return Math.round(clamped * 255)
      .toString(16)
      .padStart(2, "0");
  };
  const hex = `#${toByteHex(rgb.r)}${toByteHex(rgb.g)}${toByteHex(rgb.b)}`;
  const safeAlpha = Number.isFinite(alpha) ? clamp01(alpha) : 1;
  if (safeAlpha < 1) {
    return `${hex}${toByteHex(safeAlpha)}`;
  }
  return hex;
}

/**
 * Computes the smallest absolute angular difference in degrees between two hues.
 */
export function hueDifference(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

function parseNumber(token: string): number | null {
  if (!CSS_NUMBER_RE.test(token)) return null;
  const n = Number(token);
  return Number.isFinite(n) ? n : null;
}

function parsePercentage(token: string): number | null {
  if (!token.endsWith("%")) return null;
  return parseNumber(token.slice(0, -1));
}

function parseHue(token: string, allowNone: boolean): number | null {
  if (allowNone && token === "none") return 0;

  let deg: number | null = null;
  if (token.endsWith("grad")) {
    const n = parseNumber(token.slice(0, -4));
    if (n !== null) deg = n * 0.9;
  } else if (token.endsWith("rad")) {
    const n = parseNumber(token.slice(0, -3));
    if (n !== null) deg = (n * 180) / Math.PI;
  } else if (token.endsWith("deg")) {
    deg = parseNumber(token.slice(0, -3));
  } else if (token.endsWith("turn")) {
    const n = parseNumber(token.slice(0, -4));
    if (n !== null) deg = n * 360;
  } else {
    deg = parseNumber(token);
  }

  return deg === null ? null : normalizeHue(deg);
}

function parseAlpha(token: string, allowNone: boolean): number | null {
  if (allowNone && token === "none") return 0;
  const pct = parsePercentage(token);
  if (pct !== null) return clamp01(pct / 100);
  const num = parseNumber(token);
  if (num !== null) return clamp01(num);
  return null;
}

function parseHexColor(str: string): ParsedColor | null {
  const hex = str.slice(1);
  if (!HEX_RE.test(hex)) return null;

  let r: number;
  let g: number;
  let b: number;
  let alpha = 1;

  if (hex.length === 3 || hex.length === 4) {
    const h0 = hex[0];
    const h1 = hex[1];
    const h2 = hex[2];
    if (h0 === undefined || h1 === undefined || h2 === undefined) return null;
    r = parseInt(h0 + h0, 16) / 255;
    g = parseInt(h1 + h1, 16) / 255;
    b = parseInt(h2 + h2, 16) / 255;
    if (hex.length === 4) {
      const h3 = hex[3];
      if (h3 === undefined) return null;
      alpha = parseInt(h3 + h3, 16) / 255;
    }
  } else if (hex.length === 6 || hex.length === 8) {
    r = parseInt(hex.slice(0, 2), 16) / 255;
    g = parseInt(hex.slice(2, 4), 16) / 255;
    b = parseInt(hex.slice(4, 6), 16) / 255;
    if (hex.length === 8) {
      alpha = parseInt(hex.slice(6, 8), 16) / 255;
    }
  } else {
    return null;
  }

  const rgb: Rgb01 = { r, g, b };
  return {
    rgb,
    alpha,
    oklch: rgbToOklch(rgb),
    inGamut: true,
    source: "hex",
  };
}

interface ParsedFunctionArgs {
  commaSeparated: boolean;
  channels: [string, string, string];
  alphaToken: string | null;
}

function splitFunctionArgs(body: string, allowComma: boolean): ParsedFunctionArgs | null {
  const trimmed = body.trim();
  if (trimmed === "" || trimmed.includes("(") || trimmed.includes(")")) {
    return null;
  }

  if (trimmed.includes(",")) {
    if (!allowComma || trimmed.includes("/")) return null;
    const parts = trimmed.split(",").map((p) => p.trim());
    if (parts.length !== 3 && parts.length !== 4) return null;
    const c0 = parts[0];
    const c1 = parts[1];
    const c2 = parts[2];
    if (!c0 || !c1 || !c2) return null;
    let alphaToken: string | null = null;
    if (parts.length === 4) {
      const a = parts[3];
      if (!a) return null;
      alphaToken = a;
    }
    return { commaSeparated: true, channels: [c0, c1, c2], alphaToken };
  }

  const slashParts = trimmed.split("/");
  if (slashParts.length > 2) return null;

  const left = slashParts[0]?.trim() ?? "";
  const channelTokens = left.split(/\s+/).filter((t) => t.length > 0);
  if (channelTokens.length !== 3) return null;
  const c0 = channelTokens[0];
  const c1 = channelTokens[1];
  const c2 = channelTokens[2];
  if (c0 === undefined || c1 === undefined || c2 === undefined) return null;

  let alphaToken: string | null = null;
  if (slashParts.length === 2) {
    const right = slashParts[1]?.trim() ?? "";
    if (!right || /\s/.test(right)) return null;
    alphaToken = right;
  }

  return { commaSeparated: false, channels: [c0, c1, c2], alphaToken };
}

function parseRgbChannel(
  token: string,
  allowNone: boolean
): { value: number; kind: "pct" | "num" | "none" } | null {
  if (allowNone && token === "none") {
    return { value: 0, kind: "none" };
  }
  const pct = parsePercentage(token);
  if (pct !== null) {
    return { value: pct / 100, kind: "pct" };
  }
  const num = parseNumber(token);
  if (num !== null) {
    return { value: num / 255, kind: "num" };
  }
  return null;
}

function parseRgbFunction(body: string): ParsedColor | null {
  const args = splitFunctionArgs(body, true);
  if (!args) return null;

  const allowNone = !args.commaSeparated;
  const r = parseRgbChannel(args.channels[0], allowNone);
  const g = parseRgbChannel(args.channels[1], allowNone);
  const b = parseRgbChannel(args.channels[2], allowNone);
  if (!r || !g || !b) return null;

  if (args.commaSeparated && (r.kind !== g.kind || g.kind !== b.kind)) {
    return null;
  }

  const alpha =
    args.alphaToken !== null ? parseAlpha(args.alphaToken, allowNone) : 1;
  if (alpha === null) return null;

  const rgb: Rgb01 = { r: r.value, g: g.value, b: b.value };
  return {
    rgb,
    alpha,
    oklch: rgbToOklch(rgb),
    inGamut: isInSrgbGamut(rgb),
    source: "rgb",
  };
}

function hslToRgb(hDeg: number, sPct: number, lPct: number): Rgb01 {
  const h = normalizeHue(hDeg);
  const s = Math.max(0, sPct) / 100;
  const l = lPct / 100;
  const f = (n: number): number => {
    const k = (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return { r: f(0), g: f(8), b: f(4) };
}

function parseHslComponent(
  token: string,
  allowNone: boolean,
  allowNumber: boolean
): number | null {
  if (allowNone && token === "none") return 0;
  const pct = parsePercentage(token);
  if (pct !== null) return pct;
  if (allowNumber) {
    return parseNumber(token);
  }
  return null;
}

function parseHslFunction(body: string): ParsedColor | null {
  const args = splitFunctionArgs(body, true);
  if (!args) return null;

  const allowNone = !args.commaSeparated;
  const allowNumber = !args.commaSeparated;

  const h = parseHue(args.channels[0], allowNone);
  const s = parseHslComponent(args.channels[1], allowNone, allowNumber);
  const l = parseHslComponent(args.channels[2], allowNone, allowNumber);
  if (h === null || s === null || l === null) return null;

  const alpha =
    args.alphaToken !== null ? parseAlpha(args.alphaToken, allowNone) : 1;
  if (alpha === null) return null;

  const rgb = hslToRgb(h, s, l);
  return {
    rgb,
    alpha,
    oklch: rgbToOklch(rgb),
    inGamut: isInSrgbGamut(rgb),
    source: "hsl",
  };
}

function parseOklabL(token: string): number | null {
  if (token === "none") return 0;
  const pct = parsePercentage(token);
  if (pct !== null) return pct / 100;
  return parseNumber(token);
}

function parseOklabAB(token: string): number | null {
  if (token === "none") return 0;
  const pct = parsePercentage(token);
  if (pct !== null) return (pct / 100) * 0.4;
  return parseNumber(token);
}

function parseOklchC(token: string): number | null {
  if (token === "none") return 0;
  const pct = parsePercentage(token);
  if (pct !== null) return Math.max(0, (pct / 100) * 0.4);
  const num = parseNumber(token);
  return num === null ? null : Math.max(0, num);
}

function parseOklchFunction(body: string): ParsedColor | null {
  const args = splitFunctionArgs(body, false);
  if (!args) return null;

  const L = parseOklabL(args.channels[0]);
  const C = parseOklchC(args.channels[1]);
  const hRaw = parseHue(args.channels[2], true);
  if (L === null || C === null || hRaw === null) return null;

  const alpha = args.alphaToken !== null ? parseAlpha(args.alphaToken, true) : 1;
  if (alpha === null) return null;

  const oklch: Oklch = {
    L,
    C,
    h: C < ACHROMATIC_EPSILON ? 0 : hRaw,
  };
  const rgb = oklchToRgb(oklch);
  return {
    rgb,
    alpha,
    oklch,
    inGamut: isInSrgbGamut(rgb),
    source: "oklch",
  };
}

function parseOklabFunction(body: string): ParsedColor | null {
  const args = splitFunctionArgs(body, false);
  if (!args) return null;

  const L = parseOklabL(args.channels[0]);
  const a = parseOklabAB(args.channels[1]);
  const b = parseOklabAB(args.channels[2]);
  if (L === null || a === null || b === null) return null;

  const alpha = args.alphaToken !== null ? parseAlpha(args.alphaToken, true) : 1;
  if (alpha === null) return null;

  const lab: Oklab = { L, a, b };
  const rgb = oklabToRgb(lab);
  return {
    rgb,
    alpha,
    oklch: oklabToOklch(lab),
    inGamut: isInSrgbGamut(rgb),
    source: "oklab",
  };
}

/**
 * Parses CSS color strings (#hex, rgb/rgba, hsl/hsla, oklch, oklab, and named black/white/transparent).
 */
export function parseCssColor(value: string): ParsedColor | null {
  if (typeof value !== "string") return null;
  const str = value.trim().toLowerCase();
  if (str === "") return null;

  if (str === "black") {
    const rgb: Rgb01 = { r: 0, g: 0, b: 0 };
    return {
      rgb,
      alpha: 1,
      oklch: { L: 0, C: 0, h: 0 },
      inGamut: true,
      source: "named",
    };
  }
  if (str === "white") {
    const rgb: Rgb01 = { r: 1, g: 1, b: 1 };
    return {
      rgb,
      alpha: 1,
      oklch: rgbToOklch(rgb),
      inGamut: true,
      source: "named",
    };
  }
  if (str === "transparent") {
    const rgb: Rgb01 = { r: 0, g: 0, b: 0 };
    return {
      rgb,
      alpha: 0,
      oklch: { L: 0, C: 0, h: 0 },
      inGamut: true,
      source: "named",
    };
  }

  if (str.startsWith("#")) {
    return parseHexColor(str);
  }

  const fnMatch = str.match(/^([a-z]+)\((.*)\)$/);
  if (!fnMatch) return null;

  const fnName = fnMatch[1];
  const fnBody = fnMatch[2];
  if (fnName === undefined || fnBody === undefined) return null;

  switch (fnName) {
    case "rgb":
    case "rgba":
      return parseRgbFunction(fnBody);
    case "hsl":
    case "hsla":
      return parseHslFunction(fnBody);
    case "oklch":
      return parseOklchFunction(fnBody);
    case "oklab":
      return parseOklabFunction(fnBody);
    default:
      return null;
  }
}
