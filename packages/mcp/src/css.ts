import type { FlattenedToken, TokensFile } from "@design-agent/rules";
import {
  SpringEasingValueSchema,
  flattenTokens,
  parseCssColor,
  resolveDarkMode,
  springEasingCss,
  toSrgbHex,
} from "@design-agent/rules";

const OKLCH_OR_OKLAB_RE = /^okl(?:ch|ab)\(/i;

function isDimensionGroup(path: string): boolean {
  return (
    path.startsWith("space.") ||
    path === "space" ||
    path.startsWith("radius.") ||
    path === "radius" ||
    path.startsWith("size.") ||
    path === "size" ||
    path.startsWith("font.size.") ||
    path === "font.size"
  );
}

function isDuration(path: string, type?: string): boolean {
  return (
    type === "duration" ||
    path.startsWith("motion.duration.") ||
    path === "motion.duration"
  );
}

function isCubicBezier(path: string, type?: string): boolean {
  return (
    type === "cubicBezier" ||
    type === "cubic-bezier" ||
    path.startsWith("motion.easing.") ||
    path === "motion.easing"
  );
}

function isSpringEasing(path: string, type?: string): boolean {
  return (
    type === "spring" ||
    path.startsWith("motion.easing.") ||
    path === "motion.easing"
  );
}

function isCubicBezierTuple(
  val: unknown
): val is [number, number, number, number] {
  if (!Array.isArray(val) || val.length !== 4) {
    return false;
  }
  return val.every((n) => typeof n === "number" && !Number.isNaN(n));
}

export function formatCssValue(
  path: string,
  val: unknown,
  type?: string
): string | null {
  if (val === undefined || val === null) return null;

  if (Array.isArray(val)) {
    if (isCubicBezier(path, type) && isCubicBezierTuple(val)) {
      return `cubic-bezier(${val.join(", ")})`;
    }
    return null;
  }

  if (typeof val === "object") {
    if (isSpringEasing(path, type)) {
      const parsed = SpringEasingValueSchema.safeParse(val);
      if (parsed.success) {
        return springEasingCss(parsed.data);
      }
    }
    return null;
  }

  if (typeof val === "number") {
    if (Number.isNaN(val)) return null;
    if (isCubicBezier(path, type)) return null;
    if (isDuration(path, type)) {
      return `${val}ms`;
    }
    if (isDimensionGroup(path)) {
      return `${val}px`;
    }
    return String(val);
  }

  if (typeof val === "string") {
    const trimmed = val.trim();
    if (isDuration(path, type)) {
      if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
        return `${trimmed}ms`;
      }
      return trimmed;
    }
    if (isDimensionGroup(path) && /^-?\d+(\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    return trimmed;
  }

  return String(val);
}

/**
 * Returns the sRGB hex fallback for an oklch()/oklab() value along with the
 * original value for a `@supports (color: oklch(0 0 0))` override block.
 */
export function resolveCssColorFallback(formatted: string): {
  fallback: string;
  supportsValue: string | null;
} {
  if (!OKLCH_OR_OKLAB_RE.test(formatted)) {
    return { fallback: formatted, supportsValue: null };
  }
  const parsed = parseCssColor(formatted);
  if (!parsed) {
    return { fallback: formatted, supportsValue: null };
  }
  return {
    fallback: toSrgbHex(parsed.oklch, parsed.alpha),
    supportsValue: formatted,
  };
}

/**
 * Appends a CSS custom property declaration with its fallback value to
 * `normalLines`, and queues the original OKLCH/OKLab value into `supportsLines`.
 */
export function pushCssDeclaration(
  varName: string,
  formatted: string,
  normalLines: string[],
  supportsLines: string[]
): void {
  const { fallback, supportsValue } = resolveCssColorFallback(formatted);
  normalLines.push(`  ${varName}: ${fallback};`);
  if (supportsValue !== null) {
    supportsLines.push(`  ${varName}: ${supportsValue};`);
  }
}

function indentBlock(block: string): string {
  return block
    .split("\n")
    .map((line) => `  ${line}`)
    .join("\n");
}

function buildDarkBlocks(darkLines: string[]): string[] {
  if (darkLines.length === 0) return [];
  return [
    `:root[data-theme=dark] {\n${darkLines.join("\n")}\n}`,
    `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=light]) {\n${darkLines
      .map((line) => `  ${line}`)
      .join("\n")}\n  }\n}`,
  ];
}

export interface CssBlocksInput {
  lightSelector: string;
  supportsLightSelector?: string;
  lightLines: string[];
  darkLines: string[];
  supportsLightLines: string[];
  supportsDarkLines: string[];
}

/**
 * Formats light and dark declaration blocks followed by an optional
 * `@supports (color: oklch(0 0 0))` block when any OKLCH/OKLab values exist.
 */
export function formatCssTokenBlocks({
  lightSelector,
  supportsLightSelector = lightSelector,
  lightLines,
  darkLines,
  supportsLightLines,
  supportsDarkLines,
}: CssBlocksInput): string {
  const blocks: string[] = [];
  blocks.push(`${lightSelector} {\n${lightLines.join("\n")}\n}`);
  blocks.push(...buildDarkBlocks(darkLines));

  const supportsBlocks: string[] = [];
  if (supportsLightLines.length > 0) {
    supportsBlocks.push(
      `${supportsLightSelector} {\n${supportsLightLines.join("\n")}\n}`
    );
  }
  supportsBlocks.push(...buildDarkBlocks(supportsDarkLines));

  if (supportsBlocks.length > 0) {
    blocks.push(
      `@supports (color: oklch(0 0 0)) {\n${supportsBlocks
        .map(indentBlock)
        .join("\n\n")}\n}`
    );
  }

  return blocks.join("\n\n") + "\n";
}

export function tokensToCss(tokens: TokensFile | FlattenedToken[]): string {
  const flattened: FlattenedToken[] = Array.isArray(tokens)
    ? tokens
    : flattenTokens(tokens);

  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }

  const lightLines: string[] = [];
  const darkLines: string[] = [];
  const supportsLightLines: string[] = [];
  const supportsDarkLines: string[] = [];

  for (const t of flattened) {
    const varName = `--${t.path.replace(/\./g, "-")}`;

    if (t.resolvedValue !== undefined && t.resolvedValue !== null) {
      const formatted = formatCssValue(t.path, t.resolvedValue, t.token?.$type);
      if (formatted !== null) {
        pushCssDeclaration(varName, formatted, lightLines, supportsLightLines);
      }
    }

    const darkVal = resolveDarkMode(t.token, tokenMap);
    if (darkVal !== undefined && darkVal !== null) {
      if (typeof darkVal === "object") {
        continue;
      }
      const formattedDark = formatCssValue(t.path, darkVal, t.token?.$type);
      if (formattedDark !== null) {
        pushCssDeclaration(varName, formattedDark, darkLines, supportsDarkLines);
      }
    }
  }

  return formatCssTokenBlocks({
    lightSelector: ":root",
    lightLines,
    darkLines,
    supportsLightLines,
    supportsDarkLines,
  });
}
