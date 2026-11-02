import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { FontsFile, TokensFile } from "@design-agent/rules";
import { extractPrimaryFamily, flattenTokens } from "@design-agent/rules";
import { buildFontFaceCss } from "./css.js";

/** Not decodable, so a face whose file is missing ends in the error state. */
const MISSING_FONT_URI = "data:font/woff2;base64,";

/**
 * @font-face rules with every file inlined as a data: URI, so documents loaded
 * through page.setContent need no server. A missing file maps to an
 * undecodable URI; the render then reports font-not-loaded.
 */
export async function buildEmbeddedFontCss(
  root: string,
  fonts: FontsFile | null
): Promise<string> {
  if (!fonts) return "";
  const { heading, body, mono } = fonts.selection;
  const uris = new Map<string, string>();
  for (const pick of [heading, body, ...(mono ? [mono] : [])]) {
    for (const file of pick.files) {
      if (uris.has(file.path)) continue;
      try {
        const bytes = await fsPromises.readFile(path.resolve(root, file.path));
        uris.set(file.path, `data:font/woff2;base64,${bytes.toString("base64")}`);
      } catch {
        uris.set(file.path, MISSING_FONT_URI);
      }
    }
  }
  return buildFontFaceCss(fonts, (p) => uris.get(p) ?? MISSING_FONT_URI);
}

function normalize(name: string): string {
  return name.trim().replace(/^['"]+|['"]+$/g, "").toLowerCase();
}

/** Approved families that a font.family token uses as its primary family. */
export function approvedFamiliesInTokens(
  tokens: TokensFile | null,
  fonts: FontsFile | null
): string[] {
  if (!tokens || !fonts) return [];
  const { heading, body, mono } = fonts.selection;
  const approved = new Map<string, string>();
  for (const pick of [heading, body, ...(mono ? [mono] : [])]) {
    approved.set(normalize(pick.family), pick.family);
  }
  const used = new Set<string>();
  for (const t of flattenTokens(tokens)) {
    if (!(t.path.startsWith("font.family.") || t.path === "font.family")) {
      continue;
    }
    const raw =
      t.resolvedValue !== undefined
        ? String(t.resolvedValue)
        : String(t.token.$value ?? "");
    const family = approved.get(normalize(extractPrimaryFamily(raw)));
    if (family) used.add(family);
  }
  return [...used];
}

export interface FontLoadFailure {
  family: string;
  reason: string;
}

/**
 * In-page: loads every face of each family, then checks the family. Serialized
 * into the page by page.evaluate, so it must not reference outer scope.
 */
export async function checkFontsLoaded(
  families: string[]
): Promise<FontLoadFailure[]> {
  const failures: FontLoadFailure[] = [];
  const unquote = (name: string): string => name.replace(/^['"]+|['"]+$/g, "");
  for (const family of families) {
    const faces: FontFace[] = [];
    document.fonts.forEach((f) => {
      if (unquote(f.family) === family) faces.push(f);
    });
    if (faces.length === 0) {
      failures.push({ family, reason: "no @font-face rule for it" });
      continue;
    }
    await Promise.allSettled(faces.map((f) => f.load()));
    const broken = faces.filter((f) => f.status !== "loaded");
    if (broken.length > 0) {
      failures.push({
        family,
        reason: `${broken.length} of ${faces.length} font file${faces.length === 1 ? "" : "s"} failed to load`,
      });
    } else if (!document.fonts.check(`16px "${family}"`)) {
      failures.push({ family, reason: "document.fonts.check failed" });
    }
  }
  return failures;
}
