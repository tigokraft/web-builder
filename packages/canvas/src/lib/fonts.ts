import { describeOperation } from "@design-agent/rules";
import type { UploadRecord } from "@design-agent/rules";
import { flattenTokens, resolveDarkMode } from "./types";
import type {
  FlattenedToken,
  FontPick,
  FontsFile,
  FontsStatus,
  TokensFile,
} from "./types";

export type FontRole = "heading" | "body" | "mono";

export interface FontTarget {
  id: FontRole;
  label: string;
  pick: FontPick;
}

export interface SpecimenColors {
  bg: string;
  fg: string;
  muted: string;
  border: string;
}

export interface SpecimenPalette {
  light: SpecimenColors;
  dark: SpecimenColors;
}

export const FONTS_STYLESHEET = "/fonts/fonts.css";

export const HEADING_SIZES = [48, 32, 25, 20] as const;
export const HEADING_WEIGHTS = [600, 400] as const;
export const CAPTION_SIZES = [14, 13, 12] as const;

export function fontTargets(fonts: FontsFile | null | undefined): FontTarget[] {
  if (!fonts) return [];
  const list: FontTarget[] = [
    { id: "heading", label: "Heading", pick: fonts.selection.heading },
    { id: "body", label: "Body", pick: fonts.selection.body },
  ];
  if (fonts.selection.mono) {
    list.push({ id: "mono", label: "Mono", pick: fonts.selection.mono });
  }
  return list;
}

export function fontStack(pick: FontPick): string {
  const family = `"${pick.family.replace(/["\\]/g, "")}"`;
  return pick.fallback ? `${family}, ${pick.fallback}` : family;
}

export type FontView = "customized" | "original";

/** Family name the canvas registers for the original of a customized font. */
export function originalFamilyName(pick: FontPick): string | null {
  return pick.customized ? `${pick.customized.from.family} (original)` : null;
}

/** Font stack for a role, showing the original faces when asked and available. */
export function roleStack(pick: FontPick, view: FontView): string {
  const original = originalFamilyName(pick);
  if (view === "original" && original) {
    const family = `"${original.replace(/["\\]/g, "")}"`;
    return pick.fallback ? `${family}, ${pick.fallback}` : family;
  }
  return fontStack(pick);
}

/** Canvas URL of a repo-relative font file (design/fonts/... is served at /fonts/...). */
export function servedFontPath(filePath: string): string {
  const prefix = "design/fonts/";
  const rel = filePath.startsWith(prefix) ? filePath.slice(prefix.length) : filePath;
  return `/fonts/${rel.split("/").map(encodeURIComponent).join("/")}`;
}

/** @font-face rules for the original files of every customized pick. */
export function originalFontFaceCss(fonts: FontsFile | null | undefined): string {
  if (!fonts) return "";
  const seen = new Set<string>();
  const blocks: string[] = [];
  for (const target of fontTargets(fonts)) {
    const pick = target.pick;
    const family = originalFamilyName(pick);
    if (!family || !pick.customized || seen.has(pick.id)) continue;
    seen.add(pick.id);
    for (const file of pick.customized.from.files) {
      blocks.push(
        `@font-face { font-family: "${family.replace(/["\\]/g, "")}"; font-style: ${file.style}; font-weight: ${file.weight}; font-display: swap; src: url("${servedFontPath(file.path)}") format("woff2");${file.unicodeRange ? ` unicode-range: ${file.unicodeRange};` : ""} }`
      );
    }
  }
  return blocks.join("\n");
}

/** One line per customization step, for the badge tooltip and list. */
export function customizationSteps(pick: FontPick): string[] {
  return pick.customized ? pick.customized.operations.map(describeOperation) : [];
}

export type LicenseTone = "open" | "confirm" | "blocked";

export function uploadLicenseTone(upload: UploadRecord): LicenseTone {
  if (!upload.license.embeddable) return "blocked";
  return upload.license.modifiable ? "open" : "confirm";
}

export function uploadLicenseLabel(upload: UploadRecord): string {
  const id = upload.license.id;
  const name = id === "proprietary" ? "Proprietary" : id === "unknown" ? "Unknown license" : id;
  switch (uploadLicenseTone(upload)) {
    case "blocked":
      return `${name}: web embedding not allowed`;
    case "confirm":
      return `${name}: use as-is after the user confirms a web license`;
    default:
      return `${name}: can be used and customized`;
  }
}

/** Font file extensions the drop zone accepts. */
export function isFontFileName(name: string): boolean {
  return /\.(ttf|otf|woff2)$/i.test(name);
}

export function fontsStatusLabel(status: FontsStatus | undefined): string {
  switch (status) {
    case "approved":
      return "Approved";
    case "unreviewed":
      return "Not reviewed yet";
    case "changed":
      return "Changed since approval";
    case "changes-requested":
      return "Changes requested";
    case "none":
    default:
      return "No fonts yet";
  }
}

export function verdictLabel(verdict: string): string {
  return verdict.charAt(0).toUpperCase() + verdict.slice(1);
}

export function formatSizeAdjust(value: number): string {
  return String(Math.round(value * 1000) / 1000);
}

const FALLBACK_PALETTE: SpecimenPalette = {
  light: {
    bg: "#ffffff",
    fg: "#1a1a1a",
    muted: "#5c5c5c",
    border: "#d9d9d9",
  },
  dark: {
    bg: "#16181d",
    fg: "#f0f0f0",
    muted: "#a8a8a8",
    border: "#3a3d45",
  },
};

function firstColor(
  tokens: FlattenedToken[],
  prefix: string
): FlattenedToken | undefined {
  return tokens.find((t) => t.path === prefix || t.path.startsWith(prefix + "."));
}

/**
 * Light and dark specimen colors taken from the project tokens
 * (color.surface / color.bg, color.text, color.text.muted, color.border)
 * with neutral fallbacks for whatever the tokens do not define.
 */
export function specimenPalette(
  tokens: TokensFile | null | undefined
): SpecimenPalette {
  if (!tokens) return FALLBACK_PALETTE;
  const flat = flattenTokens(tokens);
  const map = new Map<string, FlattenedToken>(flat.map((t) => [t.path, t]));

  function pair(
    token: FlattenedToken | undefined,
    light: string,
    dark: string
  ): { light: string; dark: string } {
    if (!token) return { light, dark };
    const lv =
      token.resolvedValue !== undefined ? String(token.resolvedValue) : light;
    const dv = resolveDarkMode(token.token, map);
    return { light: lv, dark: dv !== undefined ? String(dv) : dark };
  }

  const fb = FALLBACK_PALETTE;
  const bg = pair(
    firstColor(flat, "color.surface") ?? firstColor(flat, "color.bg"),
    fb.light.bg,
    fb.dark.bg
  );
  const fg = pair(
    map.get("color.text.default") ??
      map.get("color.text.primary") ??
      firstColor(flat, "color.text"),
    fb.light.fg,
    fb.dark.fg
  );
  const muted = pair(
    map.get("color.text.muted") ?? map.get("color.text.secondary"),
    fb.light.muted,
    fb.dark.muted
  );
  const border = pair(
    firstColor(flat, "color.border"),
    fb.light.border,
    fb.dark.border
  );

  return {
    light: {
      bg: bg.light,
      fg: fg.light,
      muted: muted.light,
      border: border.light,
    },
    dark: {
      bg: bg.dark,
      fg: fg.dark,
      muted: muted.dark,
      border: border.dark,
    },
  };
}
