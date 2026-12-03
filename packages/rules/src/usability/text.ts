import type { Issue } from "../schema.js";
import {
  emitUsability,
  quote,
  type UsabilityContext,
  type UsabilityFindings,
  type UsabilityLabel,
  type UsabilityNumericCell,
  type UsabilityOffender,
} from "./types.js";

/** Heading space above / below under this warns; Butterick's optimum is about 2:1. */
export const HEADING_SPACE_MIN_RATIO = 1.5;
/** Uppercase labels longer than this many characters or words read as shouting. */
export const UPPERCASE_MAX_CHARS = 20;
export const UPPERCASE_MAX_WORDS = 3;
/** Share of a column's body cells that must be quantitative before alignment is checked. */
export const NUMERIC_COLUMN_SHARE = 0.6;

const MINOR_WORDS = new Set([
  "a", "an", "the", "and", "but", "or", "nor", "for", "so", "yet", "as",
  "at", "by", "in", "of", "off", "on", "per", "to", "up", "via", "with",
  "from", "into", "onto", "over", "vs", "is", "&",
]);

function letterWords(text: string): string[] {
  return text
    .split(/\s+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}&]+|[^\p{L}\p{N}]+$/gu, ""))
    .filter((w) => /\p{L}/u.test(w));
}

export function isUppercaseText(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return (
    letters.length >= 2 &&
    letters === letters.toUpperCase() &&
    letters !== letters.toLowerCase()
  );
}

/**
 * Title Case: at least 3 words that are not minor words or acronyms, and more
 * than 75% of them start with a capital.
 */
export function isTitleCase(text: string): boolean {
  if (isUppercaseText(text)) {
    return false;
  }
  const candidates = letterWords(text).filter((w) => {
    if (MINOR_WORDS.has(w.toLowerCase())) return false;
    const letters = w.replace(/[^\p{L}]/gu, "");
    const isAcronym = letters.length >= 2 && letters === letters.toUpperCase();
    return !isAcronym;
  });
  if (candidates.length < 3) {
    return false;
  }
  const capitalized = candidates.filter((w) => /^\p{Lu}/u.test(w)).length;
  return capitalized / candidates.length > 0.75;
}

function isTrackedMicroLabel(label: UsabilityLabel): boolean {
  return label.size <= 12 && label.letterSpacingEm >= 0.05;
}

function checkHeadingSpace(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = [];
  for (const h of findings.headings) {
    if (h.spaceAbove < 2 && h.spaceBelow < 2) continue;
    const ratio = h.spaceBelow <= 0 ? Infinity : h.spaceAbove / h.spaceBelow;
    if (ratio >= HEADING_SPACE_MIN_RATIO) continue;
    offenders.push({
      severity: "warning",
      message: `Heading ${quote(h.text)} (h${h.level}) has ${Math.round(h.spaceAbove)}px above and ${Math.round(h.spaceBelow)}px below (ratio ${ratio.toFixed(2)}, target >= ${HEADING_SPACE_MIN_RATIO}), so it does not group with the content it introduces`,
      fix: "Give the heading about twice as much space above as below: raise margin-block-start or the gap before it, or tighten the space under it.",
    });
  }
  emitUsability("typ-heading-space", offenders, ctx, out);
}

function checkLabelCase(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const offenders: UsabilityOffender[] = [];
  const seen = new Set<string>();
  for (const label of findings.labels) {
    const text = label.text.trim().replace(/\s+/g, " ");
    if (text.length === 0 || seen.has(text)) continue;
    if (isUppercaseText(text)) {
      const words = letterWords(text).length;
      if (
        (text.length > UPPERCASE_MAX_CHARS || words > UPPERCASE_MAX_WORDS) &&
        !isTrackedMicroLabel(label)
      ) {
        seen.add(text);
        offenders.push({
          severity: "warning",
          message: `${capitalize(label.kind)} ${quote(text)} is set in capitals over ${text.length} characters, which removes word shapes and slows reading`,
          fix: "Use sentence case; keep uppercase for 1–3 word eyebrows, badges and tracked table headers of 12px or less.",
        });
      }
      continue;
    }
    if (label.kind !== "heading" && isTitleCase(text)) {
      seen.add(text);
      offenders.push({
        severity: "warning",
        message: `${capitalize(label.kind)} ${quote(text)} uses Title Case`,
        fix: "Use sentence case: capitalize the first word and proper nouns only.",
      });
    }
  }
  emitUsability("typ-label-case", offenders, ctx, out);
}

function capitalize(kind: string): string {
  const word = kind === "header-cell" ? "header cell" : kind;
  return word.charAt(0).toUpperCase() + word.slice(1);
}

const QUANTITY_RE =
  /^\(?[+\-−]?\s?\p{Sc}?\s?\d[\d,.\s  ]*\)?(?:\s?[%‰]|\s?[kKmMbB]|\s?\p{Sc})?$/u;

/**
 * Quantities to compare down a column: counts, amounts, percentages. IDs,
 * postal codes, years, versions, phone numbers, dates and times are labels.
 */
export function isQuantity(raw: string): boolean {
  const text = raw.trim();
  if (text.length === 0 || text.length > 24) return false;
  if (!QUANTITY_RE.test(text)) return false;
  if (/^\d{5}(?:-\d{4})?$/.test(text)) return false;
  if (/^(?:19|20)\d{2}$/.test(text)) return false;
  if (/^\d+\.\d+\.\d+/.test(text)) return false;
  const digits = text.replace(/\D/g, "");
  if (/^\+?[\d\s]+$/.test(text) && /\s/.test(text) && digits.length >= 9) {
    return false;
  }
  return true;
}

function checkNumericAlign(
  findings: UsabilityFindings,
  ctx: UsabilityContext,
  out: Issue[]
): void {
  const byColumn = new Map<string, UsabilityNumericCell[]>();
  for (const cell of findings.numericCells) {
    if (!isQuantity(cell.text)) continue;
    const key = `${cell.table}:${cell.column}`;
    const list = byColumn.get(key) ?? [];
    list.push(cell);
    byColumn.set(key, list);
  }
  const offenders: UsabilityOffender[] = [];
  for (const column of findings.columns) {
    const cells = byColumn.get(`${column.table}:${column.column}`) ?? [];
    if (cells.length < 2 || cells.length / column.cells < NUMERIC_COLUMN_SHARE) {
      continue;
    }
    const placed = cells.filter((c) => c.align !== "fill");
    const misaligned = placed.filter((c) => c.align === "left" || c.align === "center");
    if (placed.length === 0 || misaligned.length * 2 < placed.length) continue;
    const first = misaligned[0];
    if (first === undefined) continue;
    const label =
      column.header.trim().length > 0 ? quote(column.header) : `${column.column + 1}`;
    offenders.push({
      severity: "warning",
      message: `Numeric column ${label} is ${first.align}-aligned (${misaligned.length} of ${placed.length} cells), so digits of the same place value do not line up`,
      fix: "Set text-align: right (or end) on the column's header and cells, with font-variant-numeric: tabular-nums and a fixed number of decimals.",
    });
  }
  emitUsability("typ-numeric-align", offenders, ctx, out);
}

export function textIssues(
  findings: UsabilityFindings,
  ctx: UsabilityContext
): Issue[] {
  const out: Issue[] = [];
  checkHeadingSpace(findings, ctx, out);
  checkLabelCase(findings, ctx, out);
  checkNumericAlign(findings, ctx, out);
  return out;
}
