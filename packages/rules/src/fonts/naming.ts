/** Lowercase ascii slug for folder names and ids. */
export function familySlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/** PostScript-safe family name: printable ascii without spaces or delimiters. */
export function postScriptFamily(name: string): string {
  return name.replace(/[^\x21-\x7e]|[[\](){}<>/%]/g, "");
}

function words(name: string): string[] {
  return name
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0);
}

export interface FamilyNameContext {
  originalFamily: string;
  /** Reserved Font Names of the original. */
  rfn: string[];
}

/**
 * Problems with a new family name for a modified font: an OFL Reserved Font
 * Name may not appear as a word, and by policy no word of the original family
 * name may either, so the new name cannot imply the original.
 */
export function checkCustomFamilyName(name: string, ctx: FamilyNameContext): string[] {
  const problems: string[] = [];
  const trimmed = name.trim();
  if (trimmed.length === 0) return ["The family name is empty."];
  if (trimmed !== name) problems.push("The family name has leading or trailing spaces.");
  if (!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(trimmed)) {
    problems.push("Use ascii letters, digits, spaces and hyphens only, starting with a letter or digit.");
  }
  if (trimmed.length > 31) problems.push("Keep the family name to 31 characters or fewer.");
  if (postScriptFamily(trimmed).length === 0) problems.push("The family name has no PostScript-safe characters.");

  const newWords = new Set(words(trimmed));
  const joined = trimmed.toLowerCase().replace(/[^a-z0-9]/g, "");
  for (const rfn of ctx.rfn) {
    const rfnWords = words(rfn);
    const hits = rfnWords.filter((w) => newWords.has(w));
    const rfnJoined = rfn.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (hits.length > 0 || (rfnJoined.length > 0 && joined.includes(rfnJoined))) {
      problems.push(`"${trimmed}" uses the Reserved Font Name "${rfn}".`);
    }
  }
  const originalHits = words(ctx.originalFamily).filter((w) => newWords.has(w));
  const originalJoined = ctx.originalFamily.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (originalHits.length > 0 || (originalJoined.length > 0 && joined.includes(originalJoined))) {
    problems.push(
      `"${trimmed}" reuses ${originalHits.length > 0 ? `"${originalHits.join('", "')}" from ` : ""}the original family name "${ctx.originalFamily}"; pick a name that does not imply the original.`
    );
  }
  return problems;
}

/** Words of names (family, RFN) that a renamed font must not carry. */
export function forbiddenNameWords(ctx: FamilyNameContext): string[] {
  return [...new Set([...words(ctx.originalFamily), ...ctx.rfn.flatMap(words)])];
}
