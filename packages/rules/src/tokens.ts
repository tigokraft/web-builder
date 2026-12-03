import type {
  TokensFile,
  FlattenedToken,
  Platform,
  ValidationResult,
  Issue,
} from "./schema.js";
import { flattenTokens, getDarkModeValue, resolveDarkMode } from "./schema.js";
import { strictest } from "./platforms.js";
import { gamutMapOklch, oklchToRgb, parseCssColor } from "./color/oklch.js";
import { colorFormatTokenIssues } from "./color/format.js";
import { colorTokenIssues } from "./color/token-checks.js";
import { semanticColorIssues } from "./color/semantic.js";

const MIN_FONT_SIZE_PX = 12;

export function parsePx(
  val: string | number | undefined | null
): number | null {
  if (typeof val === "number") {
    return isNaN(val) ? null : val;
  }
  if (typeof val !== "string") {
    return null;
  }
  const str = val.trim();
  if (str === "") return null;

  if (str.endsWith("rem")) {
    const num = parseFloat(str.slice(0, -3).trim());
    return isNaN(num) ? null : num * 16;
  }
  if (str.endsWith("px")) {
    const num = parseFloat(str.slice(0, -2).trim());
    return isNaN(num) ? null : num;
  }
  const num = parseFloat(str);
  if (!isNaN(num) && /^-?\d+(\.\d+)?$/.test(str)) {
    return num;
  }
  return null;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function parseColor(color: string): RGB | null {
  if (typeof color !== "string") return null;
  const str = color.trim().toLowerCase();
  if (str === "black") return { r: 0, g: 0, b: 0 };
  if (str === "white") return { r: 255, g: 255, b: 255 };

  if (str.startsWith("#")) {
    const hex = str.slice(1);
    if (/^[0-9a-f]+$/.test(hex)) {
      if (hex.length === 3 || hex.length === 4) {
        const h0 = hex[0];
        const h1 = hex[1];
        const h2 = hex[2];
        if (hex.length === 4 && hex[3] === "0") return null;
        if (h0 !== undefined && h1 !== undefined && h2 !== undefined) {
          const r = parseInt(h0 + h0, 16);
          const g = parseInt(h1 + h1, 16);
          const b = parseInt(h2 + h2, 16);
          if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return { r, g, b };
        }
      } else if (hex.length === 6 || hex.length === 8) {
        if (hex.length === 8 && hex.slice(6, 8) === "00") return null;
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        if (!isNaN(r) && !isNaN(g) && !isNaN(b)) return { r, g, b };
      }
    }
  }

  const rgbMatch = str.match(
    /^rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)\s*\)$/
  );
  if (rgbMatch) {
    const m1 = rgbMatch[1];
    const m2 = rgbMatch[2];
    const m3 = rgbMatch[3];
    if (m1 !== undefined && m2 !== undefined && m3 !== undefined) {
      const r = parseInt(m1, 10);
      const g = parseInt(m2, 10);
      const b = parseInt(m3, 10);
      if (
        !isNaN(r) &&
        !isNaN(g) &&
        !isNaN(b) &&
        r <= 255 &&
        g <= 255 &&
        b <= 255
      ) {
        return { r, g, b };
      }
    }
  }

  const parsed = parseCssColor(str);
  if (!parsed || parsed.alpha <= 0) return null;

  const rgb = parsed.inGamut
    ? parsed.rgb
    : oklchToRgb(gamutMapOklch(parsed.oklch));
  const toByte = (v: number): number =>
    Math.round(Math.min(1, Math.max(0, v)) * 255);
  return {
    r: toByte(rgb.r),
    g: toByte(rgb.g),
    b: toByte(rgb.b),
  };
}

export function relativeLuminance(rgb: RGB): number {
  const linearize = (val: number) => {
    const c = val / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return (
    0.2126 * linearize(rgb.r) +
    0.7152 * linearize(rgb.g) +
    0.0722 * linearize(rgb.b)
  );
}

export function contrastRatio(color1: string, color2: string): number | null {
  const c1 = parseColor(color1);
  const c2 = parseColor(color2);
  if (!c1 || !c2) return null;
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function countAccentTokens(
  tokens: TokensFile | FlattenedToken[]
): number {
  const flattened: FlattenedToken[] = Array.isArray(tokens)
    ? tokens
    : flattenTokens(tokens);

  let accentCount = 0;
  for (const token of flattened) {
    const parts = token.path.split(".");
    if (parts.length === 3 && parts[0] === "color" && parts[1] === "accent") {
      const namePart = parts[2];
      if (namePart !== undefined) {
        const name = namePart.toLowerCase();
        const isState =
          name.includes("hover") ||
          name.includes("pressed") ||
          name.includes("subtle") ||
          name.includes("muted") ||
          name.includes("disabled") ||
          name.includes("focus") ||
          name.includes("active") ||
          name.includes("selected");

        const isForeground =
          name === "fg" ||
          name === "foreground" ||
          name === "contrast" ||
          name === "text";

        const isOnVariant =
          /^on[-_]/i.test(namePart) ||
          /^[oO]n[A-Z]/.test(namePart);

        const isExcluded = isState || isForeground || isOnVariant;

        if (!isExcluded) {
          accentCount++;
        }
      }
    }
  }
  return accentCount;
}

export function validateTokens(
  tokens: TokensFile | FlattenedToken[],
  platforms: Platform[] = ["web"]
): ValidationResult {
  const flattened: FlattenedToken[] = Array.isArray(tokens)
    ? tokens
    : flattenTokens(tokens);

  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }

  const issues: Issue[] = [];
  const thresholds = strictest(platforms);

  // 1. (alias) unresolved alias or cycle: error
  for (const token of flattened) {
    if (token.aliasError) {
      issues.push({
        rule: "alias",
        severity: "error",
        path: token.path,
        message: token.aliasError,
      });
    }
  }

  // 2. (spacing-grid) every token under space must be 0, 1, 2, or a multiple of 4. error. fix suggests nearest multiple of 4.
  for (const token of flattened) {
    if (token.path.startsWith("space.") || token.path === "space") {
      const px = parsePx(token.resolvedValue);
      if (px !== null) {
        if (px !== 0 && px !== 1 && px !== 2 && px % 4 !== 0) {
          const nearest = Math.round(px / 4) * 4;
          issues.push({
            rule: "spacing-grid",
            severity: "error",
            path: token.path,
            message: `Token "${token.path}" (${token.resolvedValue}) has spacing ${px}px, which must be 0, 1, 2, or a multiple of 4.`,
            fix: `${nearest}px`,
          });
        }
      }
    }
  }

  // 3. (radius-scale) every radius token is a multiple of 2, or 9999 or the string full; non-full radius values must be strictly increasing in declaration order. error.
  let lastNonFullRadius: { path: string; val: number } | null = null;
  for (const token of flattened) {
    if (token.path.startsWith("radius.") || token.path === "radius") {
      const valStr = String(token.resolvedValue ?? "").trim().toLowerCase();
      const isFull =
        valStr === "full" ||
        token.resolvedValue === 9999 ||
        valStr === "9999" ||
        valStr === "9999px";

      if (!isFull) {
        const px = parsePx(token.resolvedValue);
        if (px === null || px % 2 !== 0) {
          issues.push({
            rule: "radius-scale",
            severity: "error",
            path: token.path,
            message: `Radius token "${token.path}" (${token.resolvedValue}) must be a multiple of 2, or 9999, or "full".`,
          });
        }
        if (px !== null) {
          if (lastNonFullRadius !== null && px <= lastNonFullRadius.val) {
            issues.push({
              rule: "radius-scale",
              severity: "error",
              path: token.path,
              message: `Radius token "${token.path}" (${px}px) must be strictly greater than preceding radius token "${lastNonFullRadius.path}" (${lastNonFullRadius.val}px).`,
            });
          }
          lastNonFullRadius = { path: token.path, val: px };
        }
      }
    }
  }

  // Helper for dark mode resolved values
  function getDarkResolved(t: FlattenedToken): string | number | undefined {
    return resolveDarkMode(t.token, tokenMap);
  }

  // 4. (contrast-text) every color under color.text.* (except color.text.disabled and color.text.disabled.*) checked against every color under color.surface.* and color.bg.*, in light values and in dark mode values when present: WCAG 2.x contrast ratio (relative luminance with sRGB linearization) must be at least 4.5. error. Message includes the ratio with 2 decimals.
  const textTokens = flattened.filter(
    (t) =>
      t.path.startsWith("color.text.") &&
      t.path !== "color.text.disabled" &&
      !t.path.startsWith("color.text.disabled.")
  );
  const surfaceTokens = flattened.filter(
    (t) => t.path.startsWith("color.surface.") || t.path.startsWith("color.bg.")
  );

  for (const text of textTokens) {
    const textVal =
      text.resolvedValue !== undefined ? String(text.resolvedValue) : "";
    const textDark = getDarkResolved(text);

    for (const surface of surfaceTokens) {
      const surfaceVal =
        surface.resolvedValue !== undefined ? String(surface.resolvedValue) : "";
      const surfaceDark = getDarkResolved(surface);

      // Light mode check
      if (textVal && surfaceVal) {
        const ratio = contrastRatio(textVal, surfaceVal);
        if (ratio !== null && ratio < 4.5) {
          issues.push({
            rule: "contrast-text",
            severity: "error",
            path: text.path,
            message: `Contrast ratio between ${text.path} (${textVal}) and ${surface.path} (${surfaceVal}) is ${ratio.toFixed(2)}, below required 4.50.`,
          });
        }
      }

      // Dark mode check when present in both
      if (textDark !== undefined && surfaceDark !== undefined) {
        const darkRatio = contrastRatio(String(textDark), String(surfaceDark));
        if (darkRatio !== null && darkRatio < 4.5) {
          issues.push({
            rule: "contrast-text",
            severity: "error",
            path: text.path,
            message: `Dark mode contrast ratio between ${text.path} (${textDark}) and ${surface.path} (${surfaceDark}) is ${darkRatio.toFixed(2)}, below required 4.50.`,
          });
        }
      }
    }
  }

  // 5. (contrast-ui) color.border.* and color.focus.* against the same surfaces: at least 3.0. error.
  const uiTokens = flattened.filter(
    (t) =>
      t.path.startsWith("color.border.") || t.path.startsWith("color.focus.")
  );

  for (const ui of uiTokens) {
    const uiVal =
      ui.resolvedValue !== undefined ? String(ui.resolvedValue) : "";
    const uiDark = getDarkResolved(ui);

    for (const surface of surfaceTokens) {
      const surfaceVal =
        surface.resolvedValue !== undefined ? String(surface.resolvedValue) : "";
      const surfaceDark = getDarkResolved(surface);

      // Light mode check
      if (uiVal && surfaceVal) {
        const ratio = contrastRatio(uiVal, surfaceVal);
        if (ratio !== null && ratio < 3.0) {
          const isBorder =
            ui.path.startsWith("color.border.") || ui.path === "color.border";
          const fixHint = isBorder
            ? " If this border is decorative, move it to color.divider.*."
            : "";
          issues.push({
            rule: "contrast-ui",
            severity: "error",
            path: ui.path,
            message: `Contrast ratio between ${ui.path} (${uiVal}) and ${surface.path} (${surfaceVal}) is ${ratio.toFixed(2)}, below required 3.00.${fixHint}`,
            fix: isBorder
              ? "If this border is decorative, move it to color.divider.*"
              : undefined,
          });
        }
      }

      // Dark mode check when present in both
      if (uiDark !== undefined && surfaceDark !== undefined) {
        const darkRatio = contrastRatio(String(uiDark), String(surfaceDark));
        if (darkRatio !== null && darkRatio < 3.0) {
          const isBorder =
            ui.path.startsWith("color.border.") || ui.path === "color.border";
          const fixHint = isBorder
            ? " If this border is decorative, move it to color.divider.*."
            : "";
          issues.push({
            rule: "contrast-ui",
            severity: "error",
            path: ui.path,
            message: `Dark mode contrast ratio between ${ui.path} (${uiDark}) and ${surface.path} (${surfaceDark}) is ${darkRatio.toFixed(2)}, below required 3.00.${fixHint}`,
            fix: isBorder
              ? "If this border is decorative, move it to color.divider.*"
              : undefined,
          });
        }
      }
    }
  }

  // 6. (contrast-on) for every color.on.X token, if color.X exists, ratio at least 4.5. error.
  const onTokens = flattened.filter((t) => t.path.startsWith("color.on."));
  for (const onToken of onTokens) {
    const suffix = onToken.path.slice("color.on.".length);
    const bgToken = tokenMap.get(`color.${suffix}`);
    if (bgToken) {
      const onVal =
        onToken.resolvedValue !== undefined ? String(onToken.resolvedValue) : "";
      const bgVal =
        bgToken.resolvedValue !== undefined ? String(bgToken.resolvedValue) : "";

      if (onVal && bgVal) {
        const ratio = contrastRatio(onVal, bgVal);
        if (ratio !== null && ratio < 4.5) {
          issues.push({
            rule: "contrast-on",
            severity: "error",
            path: onToken.path,
            message: `Contrast ratio between ${onToken.path} (${onVal}) and ${bgToken.path} (${bgVal}) is ${ratio.toFixed(2)}, below required 4.50.`,
          });
        }
      }

      // Dark mode when present in both
      const onDark = getDarkResolved(onToken);
      const bgDark = getDarkResolved(bgToken);
      if (onDark !== undefined && bgDark !== undefined) {
        const darkRatio = contrastRatio(String(onDark), String(bgDark));
        if (darkRatio !== null && darkRatio < 4.5) {
          issues.push({
            rule: "contrast-on",
            severity: "error",
            path: onToken.path,
            message: `Dark mode contrast ratio between ${onToken.path} (${onDark}) and ${bgToken.path} (${bgDark}) is ${darkRatio.toFixed(2)}, below required 4.50.`,
          });
        }
      }
    }
  }

  // 7. (dark-mode) a color token under text, surface, bg, border, divider, focus or on without a dark mode value: warning.
  const isTargetColorToken = (p: string) =>
    p.startsWith("color.text.") ||
    p === "color.text" ||
    p.startsWith("color.surface.") ||
    p === "color.surface" ||
    p.startsWith("color.bg.") ||
    p === "color.bg" ||
    p.startsWith("color.border.") ||
    p === "color.border" ||
    p.startsWith("color.divider.") ||
    p === "color.divider" ||
    p.startsWith("color.focus.") ||
    p === "color.focus" ||
    p.startsWith("color.on.") ||
    p === "color.on";

  for (const token of flattened) {
    if (isTargetColorToken(token.path)) {
      const darkVal = getDarkModeValue(token.token);
      if (darkVal === undefined) {
        issues.push({
          rule: "dark-mode",
          severity: "warning",
          path: token.path,
          message: `Color token "${token.path}" is missing a dark mode value in $extensions["design-agent"].modes.dark.`,
        });
      }
    }
  }

  // 8. (type-scale) font.size tokens sorted ascending; ratios between consecutive sizes should be within 0.08 of their median ratio. warning.
  const fontSizeTokens = flattened.filter(
    (t) => t.path.startsWith("font.size.") || t.path === "font.size"
  );
  const fontSizes: number[] = [];
  for (const t of fontSizeTokens) {
    const px = parsePx(t.resolvedValue);
    if (px !== null && px > 0) {
      fontSizes.push(px);
    }
  }
  const uniqueSizes = Array.from(new Set(fontSizes)).sort((a, b) => a - b);
  if (uniqueSizes.length >= 3) {
    const ratios: number[] = [];
    for (let i = 0; i < uniqueSizes.length - 1; i++) {
      const curr = uniqueSizes[i];
      const next = uniqueSizes[i + 1];
      if (curr !== undefined && next !== undefined && curr > 0) {
        ratios.push(next / curr);
      }
    }
    if (ratios.length > 0) {
      const sortedRatios = [...ratios].sort((a, b) => a - b);
      const mid = Math.floor(sortedRatios.length / 2);
      const midVal = sortedRatios[mid];
      const midPrev = sortedRatios[mid - 1];
      const medianRatio =
        sortedRatios.length % 2 === 0 &&
        midPrev !== undefined &&
        midVal !== undefined
          ? (midPrev + midVal) / 2
          : midVal;

      if (medianRatio !== undefined) {
        for (let i = 0; i < ratios.length; i++) {
          const ratio = ratios[i];
          const currSize = uniqueSizes[i];
          const nextSize = uniqueSizes[i + 1];
          if (
            ratio !== undefined &&
            currSize !== undefined &&
            nextSize !== undefined &&
            Math.abs(ratio - medianRatio) > 0.08
          ) {
            issues.push({
              rule: "type-scale",
              severity: "warning",
              path: "font.size",
              message: `Type scale ratio between ${currSize}px and ${nextSize}px is ${ratio.toFixed(2)}, which deviates from median ratio ${medianRatio.toFixed(2)} by more than 0.08.`,
            });
          }
        }
      }
    }
  }

  // 9. (body-size) font.size.body (else font.size.base) below strictest minBodySize: error.
  const bodySizePath = tokenMap.has("font.size.body")
    ? "font.size.body"
    : "font.size.base";
  const bodySizeToken = tokenMap.get(bodySizePath);
  if (bodySizeToken) {
    const px = parsePx(bodySizeToken.resolvedValue);
    if (px !== null && px < thresholds.minBodySize) {
      issues.push({
        rule: "body-size",
        severity: "error",
        path: bodySizePath,
        message: `${bodySizePath} (${px}px) is below strictest minimum body size (${thresholds.minBodySize}px).`,
        fix: `${thresholds.minBodySize}px`,
      });
    }
  }

  // 9b. (font-size-min) any token under font.size below 12px: error.
  for (const token of fontSizeTokens) {
    const px = parsePx(token.resolvedValue);
    if (px !== null && px < MIN_FONT_SIZE_PX) {
      issues.push({
        rule: "font-size-min",
        severity: "error",
        path: token.path,
        message: `Font size token "${token.path}" (${px}px) is below the ${MIN_FONT_SIZE_PX}px minimum for any text.`,
        fix: `${MIN_FONT_SIZE_PX}px`,
      });
    }
  }

  // 10. (font-weights) more than 3 distinct values under font.weight: warning.
  const fontWeightTokens = flattened.filter(
    (t) => t.path.startsWith("font.weight.") || t.path === "font.weight"
  );
  const distinctWeights = new Set<string>();
  for (const t of fontWeightTokens) {
    if (t.resolvedValue !== undefined && t.resolvedValue !== null) {
      distinctWeights.add(String(t.resolvedValue));
    }
  }
  if (distinctWeights.size > 3) {
    issues.push({
      rule: "font-weights",
      severity: "warning",
      path: "font.weight",
      message: `Found ${distinctWeights.size} distinct font weights under font.weight; recommended maximum is 3.`,
    });
  }

  // 11. (line-height) font.lineHeight.body (else font.lineHeight.base) outside 1.4 to 1.6 (unitless): error.
  const lineHeightPath = tokenMap.has("font.lineHeight.body")
    ? "font.lineHeight.body"
    : "font.lineHeight.base";
  const bodyLineHeightToken = tokenMap.get(lineHeightPath);
  if (bodyLineHeightToken && bodyLineHeightToken.resolvedValue !== undefined) {
    let lh: number | null = null;
    if (typeof bodyLineHeightToken.resolvedValue === "number") {
      lh = bodyLineHeightToken.resolvedValue;
    } else if (typeof bodyLineHeightToken.resolvedValue === "string") {
      const s = bodyLineHeightToken.resolvedValue.trim();
      if (s.endsWith("%")) {
        lh = parseFloat(s) / 100;
      } else if (!/(px|rem)$/.test(s)) {
        lh = parseFloat(s);
      }
    }
    if (lh !== null && !isNaN(lh) && (lh < 1.4 || lh > 1.6)) {
      issues.push({
        rule: "line-height",
        severity: "error",
        path: lineHeightPath,
        message: `${lineHeightPath} (${lh}) is outside the required 1.4 to 1.6 range.`,
        fix: "1.5",
      });
    }
  }

  // 12. (hit-target) every token under size.control or size.target below strictest minTarget: error; below recommendedTarget: warning.
  for (const token of flattened) {
    const isControlOrTarget =
      token.path.startsWith("size.control.") ||
      token.path === "size.control" ||
      token.path.startsWith("size.target.") ||
      token.path === "size.target";

    if (isControlOrTarget) {
      const px = parsePx(token.resolvedValue);
      if (px !== null) {
        if (px < thresholds.minTarget) {
          issues.push({
            rule: "hit-target",
            severity: "error",
            path: token.path,
            message: `Size token "${token.path}" (${px}px) is below strictest minimum target (${thresholds.minTarget}px).`,
            fix: `${thresholds.minTarget}px`,
          });
        } else if (px < thresholds.recommendedTarget) {
          issues.push({
            rule: "hit-target",
            severity: "warning",
            path: token.path,
            message: `Size token "${token.path}" (${px}px) is below strictest recommended target (${thresholds.recommendedTarget}px).`,
            fix: `${thresholds.recommendedTarget}px`,
          });
        }
      }
    }
  }

  // 13. (accent-count) more than 2 tokens directly under color.accent excluding names containing hover, pressed, subtle, muted: warning.
  const accentCount = countAccentTokens(flattened);
  if (accentCount > 2) {
    issues.push({
      rule: "accent-count",
      severity: "warning",
      path: "color.accent",
      message: `Found ${accentCount} accent colors directly under color.accent; recommended maximum is 2.`,
    });
  }

  // 14. (tokens-incomplete) required token groups must each have at least one token. error.
  const requiredGroups: { label: string; prefixes: string[]; example: string }[] = [
    { label: "color.text", prefixes: ["color.text"], example: "color.text.primary" },
    {
      label: "color.surface or color.bg",
      prefixes: ["color.surface", "color.bg"],
      example: "color.surface.default",
    },
    { label: "font.family", prefixes: ["font.family"], example: "font.family.body" },
    { label: "font.size", prefixes: ["font.size"], example: "font.size.body" },
    { label: "space or spacing", prefixes: ["space", "spacing"], example: "space.4" },
    { label: "radius", prefixes: ["radius"], example: "radius.md" },
  ];
  const hasUnder = (prefix: string) =>
    flattened.some((t) => t.path === prefix || t.path.startsWith(`${prefix}.`));
  const missingGroups = requiredGroups.filter(
    (g) => !g.prefixes.some(hasUnder)
  );
  if (missingGroups.length > 0) {
    const names = missingGroups.map((g) => g.label).join(", ");
    const examples = missingGroups.map((g) => g.example).join(", ");
    issues.push({
      rule: "tokens-incomplete",
      severity: "error",
      path: "",
      message: `Token set is missing required groups: ${names}.`,
      fix: `Add at least one token per missing group (for example ${examples}) with tokens_set; it merges into existing tokens.`,
    });
  }

  issues.push(...colorFormatTokenIssues(flattened));
  issues.push(...colorTokenIssues(flattened, tokenMap));
  issues.push(...semanticColorIssues(flattened, tokenMap));

  const ok = issues.every((i) => i.severity !== "error");
  return { ok, issues };
}
