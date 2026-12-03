import type { Issue, IssueSeverity } from "../schema.js";

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A visible `input`, `select` or `textarea` without a visible, associated label. */
export interface UsabilityField {
  /** Input type, or the tag for `select` and `textarea`. */
  kind: string;
  /** Placeholder, else name or id, first 40 chars. */
  text: string;
  hasPlaceholder: boolean;
  /** `aria-label`, `title`, or an associated label or `aria-labelledby` target, visible or not. */
  hasAccessibleName: boolean;
  /** A short visible text sits right before the field without being associated to it. */
  hasNearbyText: boolean;
  /** `type="search"` or inside `role="search"`. */
  isSearch: boolean;
}

/** A checked checkbox or switch at render time. */
export interface UsabilityCheckedBox {
  /** Label text, first 120 chars. */
  label: string;
}

/** A link inside running text with no underline or other non-color cue. */
export interface UsabilityProseLink {
  text: string;
  /** WCAG contrast ratio between the link color and the surrounding text color. */
  contrastWithText: number;
}

export interface UsabilityModal extends Rect {
  text: string;
}

/** A heading with content stacked directly above and below it. */
export interface UsabilityHeading {
  text: string;
  level: number;
  spaceAbove: number;
  spaceBelow: number;
}

export type UsabilityLabelKind =
  | "button"
  | "link"
  | "label"
  | "heading"
  | "tab"
  | "header-cell";

/** Short UI text whose letter case is checked. */
export interface UsabilityLabel {
  kind: UsabilityLabelKind;
  /** Rendered text after `text-transform`, at most 120 chars. */
  text: string;
  size: number;
  letterSpacingEm: number;
}

/** A button or link-styled action with a short label. */
export interface UsabilityAction extends Rect {
  text: string;
  /** IDs of the three nearest ancestors, nearest first. */
  groups: number[];
  /** Computed background color. */
  fill: string;
  /** Computed text color. */
  color: string;
}

/** A table body cell that contains a digit. */
export interface UsabilityNumericCell {
  table: number;
  column: number;
  text: string;
  /** Where the text sits in the cell box; `fill` when it spans the whole width. */
  align: "left" | "right" | "center" | "fill";
}

export interface UsabilityColumnTotal {
  table: number;
  column: number;
  /** Header text, first 40 chars. */
  header: string;
  /** Body cells in the column. */
  cells: number;
}

/** An interactive target under 24 × 24 px that no WCAG 2.5.8 exception covers. */
export interface UsabilitySmallTarget {
  text: string;
  width: number;
  height: number;
}

export interface UsabilityFindings {
  viewport: { width: number; height: number };
  fields: UsabilityField[];
  checkedBoxes: UsabilityCheckedBox[];
  proseLinks: UsabilityProseLink[];
  modals: UsabilityModal[];
  headings: UsabilityHeading[];
  labels: UsabilityLabel[];
  actions: UsabilityAction[];
  numericCells: UsabilityNumericCell[];
  columns: UsabilityColumnTotal[];
  smallTargets: UsabilitySmallTarget[];
  /** `src` of images that finished loading with no pixels. */
  brokenImages: string[];
  /** Uncaught exceptions, console errors and failed requests, filled in by the renderer. */
  runtimeErrors: string[];
  /** Elements under the root, outside SVG. */
  elementCount: number;
  /** Elements with a non-empty `style` attribute. */
  inlineStyleCount: number;
  /** Elements with `position: absolute` or `fixed`. */
  absoluteCount: number;
}

export const EMPTY_USABILITY_FINDINGS: UsabilityFindings = {
  viewport: { width: 0, height: 0 },
  fields: [],
  checkedBoxes: [],
  proseLinks: [],
  modals: [],
  headings: [],
  labels: [],
  actions: [],
  numericCells: [],
  columns: [],
  smallTargets: [],
  brokenImages: [],
  runtimeErrors: [],
  elementCount: 0,
  inlineStyleCount: 0,
  absoluteCount: 0,
};

export interface UsabilityContext {
  path: string;
  where: string;
  isScreen: boolean;
}

export const MAX_USABILITY_ISSUES_PER_RULE = 5;
const SAMPLE_MAX_CHARS = 40;

export interface UsabilityOffender {
  severity: IssueSeverity;
  message: string;
  fix: string;
}

export function quote(raw: string): string {
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length <= SAMPLE_MAX_CHARS) {
    return `"${normalized}"`;
  }
  return `"${normalized.slice(0, SAMPLE_MAX_CHARS - 1)}…"`;
}

/** Pushes up to `MAX_USABILITY_ISSUES_PER_RULE` issues, errors first; the last notes how many were cut. */
export function emitUsability(
  rule: string,
  offenders: readonly UsabilityOffender[],
  ctx: UsabilityContext,
  out: Issue[]
): void {
  if (offenders.length === 0) {
    return;
  }
  const ordered = [...offenders].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1
  );
  const visible = ordered.slice(0, MAX_USABILITY_ISSUES_PER_RULE);
  const extra = ordered.length - visible.length;
  const where = ctx.where.trim().length === 0 ? "" : ` ${ctx.where.trim()}`;
  visible.forEach((item, i) => {
    const more =
      i === visible.length - 1 && extra > 0 ? ` (and ${extra} more)` : "";
    out.push({
      rule,
      severity: item.severity,
      path: ctx.path,
      message: `${item.message}${more}${where}.`,
      fix: item.fix,
    });
  });
}
