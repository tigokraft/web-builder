import { extractPrimaryFamily } from "../guardrails.js";
import { flattenTokens } from "../schema.js";
import type { Issue, TokensFile } from "../schema.js";
import type { FontsFile } from "./schema.js";

function normalize(name: string): string {
  return name.trim().replace(/^['"]+|['"]+$/g, "").toLowerCase();
}

export function approvedFamilies(fonts: FontsFile): string[] {
  const { heading, body, mono } = fonts.selection;
  return [heading, body, ...(mono ? [mono] : [])].map((p) => p.family);
}

export function validateFontsApproved(
  tokens: TokensFile,
  fonts: FontsFile | null
): Issue[] {
  if (!fonts) return [];
  const approved = new Set(approvedFamilies(fonts).map(normalize));
  const list = approvedFamilies(fonts).join(", ");
  const issues: Issue[] = [];
  for (const t of flattenTokens(tokens)) {
    if (!(t.path.startsWith("font.family.") || t.path === "font.family")) {
      continue;
    }
    const raw =
      t.resolvedValue !== undefined
        ? String(t.resolvedValue)
        : String(t.token.$value ?? "");
    if (!raw.trim()) continue;
    const primary = extractPrimaryFamily(raw);
    if (primary && !approved.has(normalize(primary))) {
      issues.push({
        rule: "font-not-approved",
        severity: "error",
        path: t.path,
        message: `Font family "${primary}" in "${t.path}" is not one of the approved families (${list}).`,
        fix: `Use an approved family (${list}) or call fonts_set to change the selection.`,
      });
    }
  }
  return issues;
}
