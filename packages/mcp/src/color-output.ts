import { toOklchCss } from "@design-agent/rules";

const COLOR_VALUE_RE = /^(?:#[0-9a-f]{3,8}|rgba?\([^()]*\)|hsla?\([^()]*\))$/i;

/**
 * Copies a value for an agent-facing result with every hex, rgb() or hsl()
 * string rewritten as `oklch()`, and `hex`-named keys renamed (`hex` to
 * `color`, `roleHex` to `roleColor`), so tools only ever show OKLCH.
 */
export function withOklchColors<T>(value: T): T {
  return convert(value) as T;
}

function renameKey(key: string): string {
  if (key === "hex") return "color";
  return key.replace(/Hex$/, "Color").replace(/Hex(?=[A-Z])/, "Color");
}

function convert(value: unknown): unknown {
  if (typeof value === "string") {
    return COLOR_VALUE_RE.test(value.trim()) ? (toOklchCss(value) ?? value) : value;
  }
  if (Array.isArray(value)) return value.map(convert);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      out[renameKey(key)] = convert(child);
    }
    return out;
  }
  return value;
}
