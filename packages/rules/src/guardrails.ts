import { z } from "zod";
import type {
  TokensFile,
  FlattenedToken,
  ComponentsFile,
  ValidationResult,
  Issue,
} from "./schema.js";
import { flattenTokens, resolveDarkMode, IssueSeveritySchema } from "./schema.js";
import type { IssueSeverity } from "./schema.js";
import { parsePx, countAccentTokens } from "./tokens.js";
import { parseCssColor, hueDifference } from "./color/oklch.js";

// Fonts section
export const GuardrailsFontsSchema = z.object({
  maxFamilies: z.number().optional(),
  allowedFamilies: z.array(z.string()).optional(),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsFonts = z.infer<typeof GuardrailsFontsSchema>;

// Radius section
export const GuardrailsRadiusSchema = z.object({
  maxPx: z.number().optional(),
  allowedPx: z.array(z.number()).optional(),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsRadius = z.infer<typeof GuardrailsRadiusSchema>;

// Color section
export const GuardrailsColorSchema = z.object({
  maxAccents: z.number().optional(),
  neutralChroma: z
    .tuple([z.number().min(0).max(0.05), z.number().min(0).max(0.05)])
    .optional()
    .describe(
      "Allowed OKLCH chroma range [min, max] for neutral tokens (0 to 0.05)."
    ),
  neutralHueDeg: z
    .number()
    .min(0)
    .max(360)
    .optional()
    .describe(
      "Target OKLCH hue in degrees (0 to 360) for tinted neutral tokens."
    ),
  forbidPureBlackWhite: z
    .boolean()
    .optional()
    .describe(
      "Forbids pure black and white (oklch(0 0 0), oklch(1 0 0) or any other spelling) on surface, bg, and text tokens."
    ),
  maxVividAreaPct: z
    .number()
    .min(0)
    .max(100)
    .optional()
    .describe(
      "Maximum percentage of rendered viewport area allowed for vivid pixels (0 to 100)."
    ),
  maxColorfulness: z
    .number()
    .min(0)
    .max(150)
    .optional()
    .describe("Maximum Hasler-Susstrunk colorfulness M cap (0 to 150)."),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsColor = z.infer<typeof GuardrailsColorSchema>;

// Layout section
export const GuardrailsLayoutProfileOverridesSchema = z.object({
  minWhitespaceRatio: z.number().min(0).max(1).optional(),
  firstViewportMinWhitespaceRatio: z.number().min(0).max(1).optional(),
  maxWhitespaceRatio: z.number().min(0).max(1).optional(),
  maxDistinctFontSizes: z.number().int().optional(),
  maxAlignmentEdges: z.number().int().optional(),
  maxDistinctColors: z.number().int().optional(),
  maxSectionHeightRatio: z.number().min(0).max(5).optional(),
  minSectionHeightRatio: z.number().min(0).max(5).optional(),
  heroFoldRatio: z.number().min(0).max(5).optional(),
  maxEdgeImbalancePx: z.number().int().min(0).optional(),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsLayoutProfileOverrides = z.infer<
  typeof GuardrailsLayoutProfileOverridesSchema
>;

export const GuardrailsLayoutProfilesSchema = z.object({
  marketing: GuardrailsLayoutProfileOverridesSchema.optional(),
  dashboard: GuardrailsLayoutProfileOverridesSchema.optional(),
  mobile: GuardrailsLayoutProfileOverridesSchema.optional(),
});
export type GuardrailsLayoutProfiles = z.infer<
  typeof GuardrailsLayoutProfilesSchema
>;

export const GuardrailsLayoutSchema = z.object({
  profile: z.enum(["marketing", "dashboard", "mobile"]).optional(),
  profiles: GuardrailsLayoutProfilesSchema.optional(),
  minWhitespaceRatio: z.number().min(0).max(1).optional(),
  firstViewportMinWhitespaceRatio: z.number().min(0).max(1).optional(),
  maxWhitespaceRatio: z.number().min(0).max(1).optional(),
  maxDistinctFontSizes: z.number().int().optional(),
  maxAlignmentEdges: z.number().int().optional(),
  maxDistinctColors: z.number().int().optional(),
  maxSectionHeightRatio: z.number().min(0).max(5).optional(),
  minSectionHeightRatio: z.number().min(0).max(5).optional(),
  heroFoldRatio: z.number().min(0).max(5).optional(),
  maxEdgeImbalancePx: z.number().int().min(0).optional(),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsLayout = z.infer<typeof GuardrailsLayoutSchema>;

// Forbid entry
export const GuardrailsForbidEntrySchema = z.object({
  id: z.string(),
  description: z.string(),
  pattern: z.string().optional(),
  severity: IssueSeveritySchema.optional(),
});
export type GuardrailsForbidEntry = z.infer<typeof GuardrailsForbidEntrySchema>;

// GuardrailsFile
export const GuardrailsFileSchema = z.object({
  version: z.literal(1),
  fonts: GuardrailsFontsSchema.optional(),
  radius: GuardrailsRadiusSchema.optional(),
  color: GuardrailsColorSchema.optional(),
  layout: GuardrailsLayoutSchema.optional(),
  forbid: z.array(GuardrailsForbidEntrySchema).optional(),
  notes: z.array(z.string()).optional(),
});
export type GuardrailsFile = z.infer<typeof GuardrailsFileSchema>;
export const GuardrailsFile = GuardrailsFileSchema;

export const BUILTIN_FORBID_PATTERNS: Record<string, string> = {
  gradient: "(repeating-)?(linear|radial|conic)-gradient",
  "text-shadow": "text-shadow",
  important: "!\\s*important",
  emoji: "\\p{Extended_Pictographic}",
  "inline-font-family": "font-family\\s*:(?!\\s*var\\()",
};

export interface GuardrailScreen {
  id: string;
  html: string;
}

export function extractPrimaryFamily(stack: string): string {
  const first = stack.split(",")[0] ?? "";
  return first.trim().replace(/^['"]+|['"]+$/g, "").trim();
}

function createRegex(pattern: string): RegExp | null {
  try {
    return new RegExp(pattern, "iu");
  } catch {
    try {
      return new RegExp(pattern, "i");
    } catch {
      return null;
    }
  }
}

const NEUTRAL_RAMPS = new Set([
  "gray",
  "grey",
  "neutral",
  "slate",
  "sand",
  "stone",
  "mauve",
  "sage",
  "olive",
  "zinc",
]);

const PURE_BLACK_WHITE_VALUES = new Set([
  "#000",
  "#000000",
  "#fff",
  "#ffffff",
  "black",
  "white",
]);

function isSurfaceBgOrTextPath(path: string): boolean {
  return (
    path.startsWith("color.surface.") ||
    path === "color.surface" ||
    path.startsWith("color.bg.") ||
    path === "color.bg" ||
    path.startsWith("color.text.") ||
    path === "color.text"
  );
}

function isNeutralTokenPath(path: string): boolean {
  if (
    isSurfaceBgOrTextPath(path) ||
    path.startsWith("color.border.") ||
    path === "color.border" ||
    path.startsWith("color.divider.") ||
    path === "color.divider"
  ) {
    return true;
  }
  if (path.startsWith("color.accent.")) {
    return false;
  }
  const parts = path.split(".");
  const first = parts[0];
  if (first !== undefined && NEUTRAL_RAMPS.has(first.toLowerCase())) {
    return true;
  }
  if (first === "color") {
    for (let i = 1; i < parts.length; i++) {
      const seg = parts[i];
      if (seg !== undefined && NEUTRAL_RAMPS.has(seg.toLowerCase())) {
        return true;
      }
    }
  }
  return false;
}

function isPureBlackOrWhite(val: string | number | undefined): boolean {
  if (typeof val !== "string") return false;
  if (PURE_BLACK_WHITE_VALUES.has(val.trim().toLowerCase())) return true;
  const parsed = parseCssColor(val);
  if (!parsed || parsed.alpha < 1 || parsed.oklch.C > 0.0005) return false;
  return parsed.oklch.L <= 0.0005 || parsed.oklch.L >= 0.9995;
}

function checkNeutralTintValue(
  path: string,
  modeLabel: "light" | "dark",
  rawValue: string | number | undefined,
  minC: number,
  maxC: number,
  neutralHueDeg: number | undefined,
  severity: IssueSeverity,
  issues: Issue[]
): void {
  if (typeof rawValue !== "string") return;
  const parsed = parseCssColor(rawValue);
  if (!parsed || parsed.alpha === 0) return;

  const { C, h } = parsed.oklch;
  // Tokens with C > 0.05 are chromatic accents/status colors, not neutrals.
  if (C > 0.05) return;

  const chromaOutOfRange = C < minC || C > maxC;
  const hueOutOfRange =
    neutralHueDeg !== undefined &&
    C >= 0.004 &&
    hueDifference(h, neutralHueDeg) > 15;

  if (!chromaOutOfRange && !hueOutOfRange) return;

  const modePrefix = modeLabel === "dark" ? "Dark mode " : "";
  const reasons: string[] = [];
  if (chromaOutOfRange) {
    if (C < 0.002) {
      reasons.push(
        `chroma ${C.toFixed(4)} (untinted) is outside neutralChroma [${minC}, ${maxC}]`
      );
    } else {
      reasons.push(
        `chroma ${C.toFixed(4)} is outside neutralChroma [${minC}, ${maxC}]`
      );
    }
  }
  if (hueOutOfRange && neutralHueDeg !== undefined) {
    const diff = hueDifference(h, neutralHueDeg);
    reasons.push(
      `hue ${h.toFixed(1)}deg differs by ${diff.toFixed(1)}deg from neutralHueDeg ${neutralHueDeg}deg (max 15deg)`
    );
  }

  issues.push({
    rule: "guardrail-neutral-tint",
    severity,
    path,
    message: `${modePrefix}Guardrail neutral-tint: token "${path}" (${rawValue}) ${reasons.join(" and ")}.`,
    fix:
      neutralHueDeg !== undefined
        ? `Adjust "${path}" to OKLCH chroma in [${minC}, ${maxC}] within 15deg of hue ${neutralHueDeg}deg.`
        : `Adjust "${path}" to OKLCH chroma in [${minC}, ${maxC}].`,
  });
}

export function validateGuardrails(
  guardrails: GuardrailsFile,
  tokens: TokensFile | FlattenedToken[],
  components: ComponentsFile,
  screens?: GuardrailScreen[]
): ValidationResult {
  const flattened: FlattenedToken[] = Array.isArray(tokens)
    ? tokens
    : flattenTokens(tokens);

  const tokenMap = new Map<string, FlattenedToken>();
  for (const t of flattened) {
    tokenMap.set(t.path, t);
  }

  const issues: Issue[] = [];

  // 1. guardrail-fonts
  if (guardrails.fonts) {
    const severity = guardrails.fonts.severity ?? "error";
    const familyTokens = flattened.filter(
      (t) => t.path.startsWith("font.family.") || t.path === "font.family"
    );

    const distinctFamilies = new Map<string, string>();
    for (const t of familyTokens) {
      const raw =
        t.resolvedValue !== undefined
          ? String(t.resolvedValue)
          : String(t.token.$value ?? "");
      if (!raw.trim()) continue;
      const primary = extractPrimaryFamily(raw);
      if (primary) {
        const lower = primary.toLowerCase();
        if (!distinctFamilies.has(lower)) {
          distinctFamilies.set(lower, primary);
        }
      }
    }

    if (
      guardrails.fonts.maxFamilies !== undefined &&
      distinctFamilies.size > guardrails.fonts.maxFamilies
    ) {
      const familyList = Array.from(distinctFamilies.values()).join(", ");
      issues.push({
        rule: "guardrail-fonts",
        severity,
        path: "font.family",
        message: `Guardrail fonts (maxFamilies): found ${distinctFamilies.size} distinct font families (${familyList}), exceeding maximum of ${guardrails.fonts.maxFamilies}.`,
        fix: `Reduce distinct font families to at most ${guardrails.fonts.maxFamilies}.`,
      });
    }

    if (guardrails.fonts.allowedFamilies !== undefined) {
      const allowedSet = new Set(
        guardrails.fonts.allowedFamilies.map((f) =>
          f.trim().replace(/^['"]+|['"]+$/g, "").toLowerCase()
        )
      );

      for (const t of familyTokens) {
        const raw =
          t.resolvedValue !== undefined
            ? String(t.resolvedValue)
            : String(t.token.$value ?? "");
        if (!raw.trim()) continue;
        const primary = extractPrimaryFamily(raw);
        if (primary && !allowedSet.has(primary.toLowerCase())) {
          issues.push({
            rule: "guardrail-fonts",
            severity,
            path: t.path,
            message: `Guardrail fonts (allowedFamilies): font family "${primary}" in "${t.path}" is not in allowedFamilies (${guardrails.fonts.allowedFamilies.join(", ")}).`,
            fix: `Use one of the allowed font families: ${guardrails.fonts.allowedFamilies.join(", ")}.`,
          });
        }
      }
    }
  }

  // 2. guardrail-radius
  if (guardrails.radius) {
    const severity = guardrails.radius.severity ?? "error";
    const radiusTokens = flattened.filter(
      (t) => t.path.startsWith("radius.") || t.path === "radius"
    );

    for (const t of radiusTokens) {
      const raw = t.resolvedValue ?? t.token.$value;
      const valStr = String(raw ?? "").trim().toLowerCase();
      const isPill =
        valStr === "full" ||
        valStr === "9999" ||
        valStr === "9999px" ||
        raw === 9999;
      const px = parsePx(raw);

      // Ignore values of 9999 or more, treated as full/pill
      if (isPill || (px !== null && px >= 9999)) {
        continue;
      }

      if (px !== null) {
        if (
          guardrails.radius.maxPx !== undefined &&
          px > guardrails.radius.maxPx
        ) {
          issues.push({
            rule: "guardrail-radius",
            severity,
            path: t.path,
            message: `Guardrail radius (maxPx): token "${t.path}" (${raw}) exceeds maxPx of ${guardrails.radius.maxPx}px.`,
            fix: `Reduce radius to at most ${guardrails.radius.maxPx}px.`,
          });
        } else if (
          guardrails.radius.allowedPx !== undefined &&
          !guardrails.radius.allowedPx.includes(px)
        ) {
          issues.push({
            rule: "guardrail-radius",
            severity,
            path: t.path,
            message: `Guardrail radius (allowedPx): token "${t.path}" (${raw}) is not in allowedPx (${guardrails.radius.allowedPx.map((p) => `${p}px`).join(", ")}).`,
            fix: `Use one of the allowed radius values: ${guardrails.radius.allowedPx.map((p) => `${p}px`).join(", ")}.`,
          });
        }
      }
    }
  }

  // 3. guardrail-accents
  if (guardrails.color && guardrails.color.maxAccents !== undefined) {
    const severity = guardrails.color.severity ?? "error";
    const count = countAccentTokens(flattened);
    if (count > guardrails.color.maxAccents) {
      issues.push({
        rule: "guardrail-accents",
        severity,
        path: "color.accent",
        message: `Guardrail accents (maxAccents): found ${count} accent colors directly under color.accent, exceeding maximum of ${guardrails.color.maxAccents}.`,
        fix: `Reduce accent colors to at most ${guardrails.color.maxAccents}.`,
      });
    }
  }

  // 3b. guardrail-neutral-tint
  if (guardrails.color?.neutralChroma !== undefined) {
    const severity = guardrails.color.severity ?? "error";
    const minC = Math.min(
      guardrails.color.neutralChroma[0],
      guardrails.color.neutralChroma[1]
    );
    const maxC = Math.max(
      guardrails.color.neutralChroma[0],
      guardrails.color.neutralChroma[1]
    );
    const neutralHueDeg = guardrails.color.neutralHueDeg;

    for (const t of flattened) {
      if (!isNeutralTokenPath(t.path)) continue;
      const lightVal = t.resolvedValue ?? t.token.$value;
      checkNeutralTintValue(
        t.path,
        "light",
        lightVal,
        minC,
        maxC,
        neutralHueDeg,
        severity,
        issues
      );
      const darkVal = resolveDarkMode(t.token, tokenMap);
      if (darkVal !== undefined) {
        checkNeutralTintValue(
          t.path,
          "dark",
          darkVal,
          minC,
          maxC,
          neutralHueDeg,
          severity,
          issues
        );
      }
    }
  }

  // 3c. guardrail-pure-black-white
  if (guardrails.color?.forbidPureBlackWhite === true) {
    const severity = guardrails.color.severity ?? "error";
    for (const t of flattened) {
      if (!isSurfaceBgOrTextPath(t.path)) continue;
      const lightVal = t.resolvedValue ?? t.token.$value;
      if (isPureBlackOrWhite(lightVal)) {
        issues.push({
          rule: "guardrail-pure-black-white",
          severity,
          path: t.path,
          message: `Guardrail pure-black-white: token "${t.path}" uses raw black or white (${String(lightVal)}) instead of a tinted neutral.`,
          fix: `Replace ${String(lightVal)} in "${t.path}" with a slightly tinted off-black or off-white.`,
        });
      }
      const darkVal = resolveDarkMode(t.token, tokenMap);
      if (isPureBlackOrWhite(darkVal)) {
        issues.push({
          rule: "guardrail-pure-black-white",
          severity,
          path: t.path,
          message: `Dark mode Guardrail pure-black-white: token "${t.path}" uses raw black or white (${String(darkVal)}) instead of a tinted neutral.`,
          fix: `Replace ${String(darkVal)} in "${t.path}" dark mode with a slightly tinted off-black or off-white.`,
        });
      }
    }
  }

  // 4. guardrail-forbid
  if (guardrails.forbid && Array.isArray(guardrails.forbid)) {
    for (const entry of guardrails.forbid) {
      const patternStr = entry.pattern || BUILTIN_FORBID_PATTERNS[entry.id];
      if (!patternStr) {
        issues.push({
          rule: "guardrail-invalid",
          severity: "warning",
          path: `forbid.${entry.id}`,
          message: `Guardrail forbid: forbid entry "${entry.id}" has no pattern and is not a builtin forbid id.`,
          fix: `Provide a regex pattern or use a builtin forbid id (${Object.keys(BUILTIN_FORBID_PATTERNS).join(", ")}).`,
        });
        continue;
      }

      const regex = createRegex(patternStr);
      if (!regex) {
        issues.push({
          rule: "guardrail-invalid",
          severity: "warning",
          path: `forbid.${entry.id}`,
          message: `Guardrail forbid: forbid entry "${entry.id}" has invalid regex pattern "${patternStr}".`,
          fix: `Provide a valid JavaScript regex pattern.`,
        });
        continue;
      }

      const severity = entry.severity ?? "error";

      // Match against component html
      for (const comp of components.components) {
        const html = comp.html ?? "";
        const match = html.match(regex);
        if (match) {
          const offending = match[0] ?? entry.id;
          issues.push({
            rule: "guardrail-forbid",
            severity,
            path: `components.${comp.id}.html`,
            message: `Guardrail forbid (${entry.id}): component "${comp.id}" contains forbidden pattern "${offending}". ${entry.description}`,
            fix: `Remove "${offending}" from component "${comp.id}".`,
          });
        }
      }

      // Match against screen html
      if (screens && Array.isArray(screens)) {
        for (const screen of screens) {
          const html = screen.html ?? "";
          const match = html.match(regex);
          if (match) {
            const offending = match[0] ?? entry.id;
            issues.push({
              rule: "guardrail-forbid",
              severity,
              path: `screens.${screen.id}.html`,
              message: `Guardrail forbid (${entry.id}): screen "${screen.id}" contains forbidden pattern "${offending}". ${entry.description}`,
              fix: `Remove "${offending}" from screen "${screen.id}".`,
            });
          }
        }
      }
    }
  }

  const ok = issues.every((i) => i.severity !== "error");
  return { ok, issues };
}
