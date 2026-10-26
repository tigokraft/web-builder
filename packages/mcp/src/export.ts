import type { FlattenedToken, TokensFile } from "@design-agent/rules";
import {
  flattenTokens,
  parseColor,
  parsePx,
  resolveDarkMode,
} from "@design-agent/rules";
import { formatCssValue, tokensToCss } from "./css.js";

export type ExportFormat = "css" | "tailwind" | "swift" | "compose";

export interface ExportResult {
  filename: string;
  content: string;
}

export function toLowerCamelCase(str: string): string {
  const parts = str.split(/[._-]+/).filter(Boolean);
  if (parts.length === 0) return "";
  return parts
    .map((part, index) => {
      if (index === 0) {
        return part.charAt(0).toLowerCase() + part.slice(1);
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

export function toIdentifier(str: string): string {
  const camel = toLowerCamelCase(str);
  return /^[0-9]/.test(camel) ? `_${camel}` : camel;
}

function getTailwindVarName(path: string): string {
  if (path.startsWith("color.")) {
    return `--color-${path.slice(6).replace(/\./g, "-")}`;
  }
  if (path.startsWith("space.")) {
    return `--spacing-${path.slice(6).replace(/\./g, "-")}`;
  }
  if (path.startsWith("radius.")) {
    return `--radius-${path.slice(7).replace(/\./g, "-")}`;
  }
  if (path.startsWith("font.size.")) {
    return `--text-${path.slice(10).replace(/\./g, "-")}`;
  }
  if (path.startsWith("font.family.")) {
    return `--font-${path.slice(12).replace(/\./g, "-")}`;
  }
  if (path.startsWith("shadow.")) {
    return `--shadow-${path.slice(7).replace(/\./g, "-")}`;
  }
  return `--${path.replace(/\./g, "-")}`;
}

function exportTailwind(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>
): string {
  const themeLines: string[] = [];
  const darkLines: string[] = [];

  for (const t of flattened) {
    if (t.resolvedValue !== undefined && t.resolvedValue !== null) {
      if (typeof t.resolvedValue === "object") {
        continue;
      }
      const formatted = formatCssValue(t.path, t.resolvedValue);
      if (formatted !== null) {
        const varName = getTailwindVarName(t.path);
        themeLines.push(`  ${varName}: ${formatted};`);
      }
    }

    const darkVal = resolveDarkMode(t.token, tokenMap);
    if (darkVal !== undefined && darkVal !== null) {
      if (typeof darkVal === "object") {
        continue;
      }
      const formattedDark = formatCssValue(t.path, darkVal);
      if (formattedDark !== null) {
        const varName = getTailwindVarName(t.path);
        darkLines.push(`  ${varName}: ${formattedDark};`);
      }
    }
  }

  const blocks: string[] = [];
  blocks.push(`@theme {\n${themeLines.join("\n")}\n}`);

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

function toSwiftDouble(n: number): string {
  const d = Math.round((n / 255) * 10000) / 10000;
  const s = d.toString();
  return s.includes(".") ? s : `${s}.0`;
}

function exportSwift(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>
): string {
  const colorLines: string[] = [];
  const spaceLines: string[] = [];
  const radiusLines: string[] = [];
  const fontSizeLines: string[] = [];

  for (const t of flattened) {
    if (t.resolvedValue === undefined || t.resolvedValue === null) continue;
    if (typeof t.resolvedValue === "object") continue;

    if (t.path.startsWith("color.") || t.path === "color") {
      const subPath = t.path.startsWith("color.") ? t.path.slice(6) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const parsed = parseColor(String(t.resolvedValue));
      if (parsed) {
        const r = toSwiftDouble(parsed.r);
        const g = toSwiftDouble(parsed.g);
        const b = toSwiftDouble(parsed.b);

        const darkVal = resolveDarkMode(t.token, tokenMap);
        const parsedDark =
          darkVal !== undefined && darkVal !== null && typeof darkVal !== "object"
            ? parseColor(String(darkVal))
            : null;

        if (parsedDark) {
          const rDark = toSwiftDouble(parsedDark.r);
          const gDark = toSwiftDouble(parsedDark.g);
          const bDark = toSwiftDouble(parsedDark.b);
          colorLines.push(
            `#if canImport(UIKit)\n        static let ${ident} = SwiftUI.Color(UIColor { traits in traits.userInterfaceStyle == .dark ? UIColor(red: ${rDark}, green: ${gDark}, blue: ${bDark}, alpha: 1.0) : UIColor(red: ${r}, green: ${g}, blue: ${b}, alpha: 1.0) })\n#else\n        static let ${ident} = SwiftUI.Color(red: ${r}, green: ${g}, blue: ${b})\n#endif`
          );
        } else {
          colorLines.push(
            `        static let ${ident} = SwiftUI.Color(red: ${r}, green: ${g}, blue: ${b})`
          );
        }
      }
    } else if (t.path.startsWith("space.") || t.path === "space") {
      const subPath = t.path.startsWith("space.") ? t.path.slice(6) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        spaceLines.push(`        static let ${ident}: CGFloat = ${num}`);
      }
    } else if (t.path.startsWith("radius.") || t.path === "radius") {
      const subPath = t.path.startsWith("radius.") ? t.path.slice(7) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        radiusLines.push(`        static let ${ident}: CGFloat = ${num}`);
      }
    } else if (t.path.startsWith("font.size.") || t.path === "font.size") {
      const subPath = t.path.startsWith("font.size.") ? t.path.slice(10) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        fontSizeLines.push(`        static let ${ident}: CGFloat = ${num}`);
      }
    }
  }

  const formatBlock = (name: string, lines: string[]): string => {
    if (lines.length === 0) {
      return `    enum ${name} {\n    }`;
    }
    return `    enum ${name} {\n${lines.join("\n")}\n    }`;
  };

  const code = [
    "import SwiftUI",
    "#if canImport(UIKit)",
    "import UIKit",
    "#endif",
    "",
    "enum DesignTokens {",
    formatBlock("Colors", colorLines),
    "",
    formatBlock("Spacing", spaceLines),
    "",
    formatBlock("Radii", radiusLines),
    "",
    formatBlock("FontSizes", fontSizeLines),
    "}",
    "",
  ].join("\n");

  return code;
}

function toComposeColorHex(rgb: { r: number; g: number; b: number }): string {
  const hex = [rgb.r, rgb.g, rgb.b]
    .map((v) => v.toString(16).padStart(2, "0").toUpperCase())
    .join("");
  return `0xFF${hex}`;
}

function exportCompose(
  flattened: FlattenedToken[],
  tokenMap: Map<string, FlattenedToken>
): string {
  const lines: string[] = [];

  for (const t of flattened) {
    if (t.resolvedValue === undefined || t.resolvedValue === null) continue;
    if (typeof t.resolvedValue === "object") continue;

    if (t.path.startsWith("color.") || t.path === "color") {
      const subPath = t.path.startsWith("color.") ? t.path.slice(6) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const parsed = parseColor(String(t.resolvedValue));
      if (parsed) {
        lines.push(`    val ${ident} = Color(${toComposeColorHex(parsed)})`);
      }

      const darkVal = resolveDarkMode(t.token, tokenMap);
      if (darkVal !== undefined && darkVal !== null && typeof darkVal !== "object") {
        const parsedDark = parseColor(String(darkVal));
        if (parsedDark) {
          lines.push(
            `    val ${ident}Dark = Color(${toComposeColorHex(parsedDark)})`
          );
        }
      }
    } else if (t.path.startsWith("space.") || t.path === "space") {
      const subPath = t.path.startsWith("space.") ? t.path.slice(6) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        lines.push(`    val ${ident} = ${num}.dp`);
      }
    } else if (t.path.startsWith("radius.") || t.path === "radius") {
      const subPath = t.path.startsWith("radius.") ? t.path.slice(7) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        lines.push(`    val ${ident} = ${num}.dp`);
      }
    } else if (t.path.startsWith("font.size.") || t.path === "font.size") {
      const subPath = t.path.startsWith("font.size.") ? t.path.slice(10) : "";
      if (!subPath) continue;
      const ident = toIdentifier(subPath);
      const num = parsePx(t.resolvedValue);
      if (num !== null) {
        lines.push(`    val ${ident} = ${num}.sp`);
      }
    }
  }

  const code = [
    "package designtokens",
    "",
    "import androidx.compose.ui.graphics.Color",
    "import androidx.compose.ui.unit.dp",
    "import androidx.compose.ui.unit.sp",
    "",
    "object DesignTokens {",
    lines.join("\n"),
    "}",
    "",
  ].join("\n");

  return code;
}

export function exportTokens(
  tokens: TokensFile | FlattenedToken[],
  format: ExportFormat
): ExportResult {
  const flattened = Array.isArray(tokens) ? tokens : flattenTokens(tokens);
  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }

  switch (format) {
    case "css":
      return {
        filename: "tokens.css",
        content: tokensToCss(flattened),
      };
    case "tailwind":
      return {
        filename: "tailwind.css",
        content: exportTailwind(flattened, tokenMap),
      };
    case "swift":
      return {
        filename: "DesignTokens.swift",
        content: exportSwift(flattened, tokenMap),
      };
    case "compose":
      return {
        filename: "DesignTokens.kt",
        content: exportCompose(flattened, tokenMap),
      };
    default: {
      const exhaustiveCheck: never = format;
      throw new Error(`Unsupported export format: ${String(exhaustiveCheck)}`);
    }
  }
}
