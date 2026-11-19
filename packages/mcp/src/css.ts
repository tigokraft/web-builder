import type { FlattenedToken, TokensFile } from "@design-agent/rules";
import { flattenTokens, resolveDarkMode } from "@design-agent/rules";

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

  if (typeof val === "object") return null;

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

  for (const t of flattened) {
    if (t.resolvedValue !== undefined && t.resolvedValue !== null) {
      const formatted = formatCssValue(t.path, t.resolvedValue, t.token?.$type);
      if (formatted !== null) {
        const varName = `--${t.path.replace(/\./g, "-")}`;
        lightLines.push(`  ${varName}: ${formatted};`);
      }
    }

    const darkVal = resolveDarkMode(t.token, tokenMap);
    if (darkVal !== undefined && darkVal !== null) {
      if (typeof darkVal === "object") {
        continue;
      }
      const formattedDark = formatCssValue(t.path, darkVal, t.token?.$type);
      if (formattedDark !== null) {
        const varName = `--${t.path.replace(/\./g, "-")}`;
        darkLines.push(`  ${varName}: ${formattedDark};`);
      }
    }
  }

  const blocks: string[] = [];

  blocks.push(`:root {\n${lightLines.join("\n")}\n}`);

  if (darkLines.length > 0) {
    blocks.push(`:root[data-theme=dark] {\n${darkLines.join("\n")}\n}`);
    blocks.push(
      `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme=light]) {\n${darkLines
        .map((line) => `  ${line}`)
        .join("\n")}\n  }\n}`
    );
  }

  return blocks.join("\n\n") + "\n";
}
