import type { Issue, IssueSeverity } from "../schema.js";
import {
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
} from "./types.js";

const VIEWPORT_FULL_WIDTH_RATIO = 0.9;
const GRID_STEP_PX = 2;
const GRID_TOLERANCE_PX = 0.25;
const MIN_NARROW_INSET_PX = 12;
const MAX_SAMPLE_LENGTH = 40;

const EXEMPT_NESTED_CARD_TAGS = new Set(["pre", "code", "iframe", "figure"]);

interface PendingIssue {
  severity: IssueSeverity;
  coreMessage: string;
  fix: string;
}

function round2(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function fmtPx(value: number): string {
  return `${round2(value)}px`;
}

function fmtRatio(value: number): string {
  return String(round2(value));
}

function labelOf(box: CraftBox): string {
  const sample = box.text.trim().replace(/\s+/g, " ");
  if (sample.length === 0) {
    return box.tag || "box";
  }
  const clipped =
    sample.length <= MAX_SAMPLE_LENGTH
      ? sample
      : `${sample.slice(0, MAX_SAMPLE_LENGTH - 1)}…`;
  return `"${clipped}"`;
}

function minPad(box: CraftBox): number {
  return Math.min(...box.padding);
}

function gapOf(box: CraftBox): number | null {
  if (box.childCount >= 2 && box.childSpacing !== null) {
    return box.childSpacing;
  }
  const cssGap = Math.max(box.rowGap, box.columnGap);
  return cssGap > 0 ? cssGap : null;
}

function surfaceParent(
  box: CraftBox,
  byId: ReadonlyMap<number, CraftBox>
): CraftBox | null {
  const visited = new Set<number>([box.id]);
  let currId = box.parent;
  while (currId !== null) {
    if (visited.has(currId)) {
      return null;
    }
    visited.add(currId);
    const parent = byId.get(currId);
    if (!parent) {
      return null;
    }
    if (parent.isSurface) {
      return parent;
    }
    currId = parent.parent;
  }
  return null;
}

function isCard(box: CraftBox, viewportWidth: number): boolean {
  if (!box.isSurface || box.isControl || box.isCheckbox) {
    return false;
  }
  if (box.width >= VIEWPORT_FULL_WIDTH_RATIO * viewportWidth) {
    return false;
  }
  const hasBorder = box.border.some((width) => width >= 1);
  const hasRadius = box.radius.some((radius) => radius > 0);
  return hasBorder || box.shadow !== null || hasRadius;
}

function countCardAncestors(
  box: CraftBox,
  byId: ReadonlyMap<number, CraftBox>,
  viewportWidth: number
): number {
  const visited = new Set<number>([box.id]);
  let count = 0;
  let currId = box.parent;
  while (currId !== null) {
    if (visited.has(currId)) {
      break;
    }
    visited.add(currId);
    const parent = byId.get(currId);
    if (!parent) {
      break;
    }
    if (isCard(parent, viewportWidth)) {
      count += 1;
    }
    currId = parent.parent;
  }
  return count;
}

function median(values: readonly number[]): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const upper = sorted[mid];
  if (upper === undefined) {
    return 0;
  }
  if (sorted.length % 2 === 1) {
    return upper;
  }
  const lower = sorted[mid - 1];
  return lower === undefined ? upper : (lower + upper) / 2;
}

function isOffGrid(value: number): boolean {
  if (value <= 0) {
    return false;
  }
  const nearest = Math.round(value / GRID_STEP_PX) * GRID_STEP_PX;
  return Math.abs(value - nearest) > GRID_TOLERANCE_PX;
}

function capRuleIssues(
  rule: string,
  items: readonly PendingIssue[],
  ctx: CraftContext
): Issue[] {
  if (items.length === 0) {
    return [];
  }
  const errors = items.filter((item) => item.severity === "error");
  const warnings = items.filter((item) => item.severity === "warning");
  const ordered = [...errors, ...warnings];
  const kept = ordered.slice(0, MAX_CRAFT_ISSUES_PER_RULE);
  const extra = ordered.length - kept.length;
  const wherePart =
    ctx.where.length > 0
      ? ctx.where.startsWith(" ")
        ? ctx.where
        : ` ${ctx.where}`
      : "";

  return kept.map((item, idx) => {
    const morePart =
      extra > 0 && idx === kept.length - 1 ? ` (and ${extra} more)` : "";
    return {
      rule,
      severity: item.severity,
      path: ctx.path,
      message: `${item.coreMessage}${morePart}${wherePart}`,
      fix: item.fix,
    };
  });
}

interface NestedSurfacePair {
  parent: CraftBox;
  child: CraftBox;
}

function collectNestedSurfacePairs(
  boxes: readonly CraftBox[],
  byId: ReadonlyMap<number, CraftBox>
): NestedSurfacePair[] {
  const pairs: NestedSurfacePair[] = [];
  for (const child of boxes) {
    if (!child.isSurface || child.isControl || child.isCheckbox) {
      continue;
    }
    const parent = surfaceParent(child, byId);
    if (parent) {
      pairs.push({ parent, child });
    }
  }
  return pairs;
}

function checkNestedPadding(
  pairs: readonly NestedSurfacePair[],
  ctx: CraftContext
): Issue[] {
  const pending: PendingIssue[] = [];

  for (const { parent, child } of pairs) {
    const parentPad = minPad(parent);
    const childPad = minPad(child);
    if (parentPad <= 0 || childPad <= 0) {
      continue;
    }

    const ratio = childPad / parentPad;
    const childLabel = labelOf(child);
    const parentLabel = labelOf(parent);
    const targetPad = fmtPx(Math.floor(parentPad * 0.75));

    if (childPad > parentPad) {
      pending.push({
        severity: "error",
        coreMessage: `Nested surface ${childLabel} min padding (${fmtPx(childPad)}) exceeds parent ${parentLabel} (${fmtPx(parentPad)})`,
        fix: `Reduce padding on ${childLabel} to <= ${targetPad} (<= 0.75x parent) or increase padding on ${parentLabel}.`,
      });
    } else if (ratio > 0.75) {
      pending.push({
        severity: "warning",
        coreMessage: `Nested surface ${childLabel} min padding (${fmtPx(childPad)}) is ${fmtRatio(ratio)}x parent ${parentLabel} (${fmtPx(parentPad)}), above 0.75x`,
        fix: `Step down padding on ${childLabel} to <= ${targetPad} or remove the nested surface fill/border.`,
      });
    }
  }

  return capRuleIssues("spa-nested-padding", pending, ctx);
}

function checkNestedGap(
  pairs: readonly NestedSurfacePair[],
  ctx: CraftContext
): Issue[] {
  const pending: PendingIssue[] = [];

  for (const { parent, child } of pairs) {
    const parentGap = gapOf(parent);
    const childGap = gapOf(child);
    if (parentGap === null || childGap === null || parentGap <= 0) {
      continue;
    }

    if (childGap > parentGap) {
      const childLabel = labelOf(child);
      const parentLabel = labelOf(parent);
      pending.push({
        severity: "error",
        coreMessage: `Nested surface ${childLabel} gap (${fmtPx(childGap)}) exceeds parent ${parentLabel} gap (${fmtPx(parentGap)})`,
        fix: `Reduce gap on ${childLabel} below ${fmtPx(parentGap)} or increase gap on ${parentLabel}.`,
      });
    }
  }

  return capRuleIssues("spa-nested-gap", pending, ctx);
}

function checkCardDepth(
  boxes: readonly CraftBox[],
  byId: ReadonlyMap<number, CraftBox>,
  viewportWidth: number,
  ctx: CraftContext
): Issue[] {
  const pending: PendingIssue[] = [];

  for (const box of boxes) {
    if (!isCard(box, viewportWidth)) {
      continue;
    }
    const ancestors = countCardAncestors(box, byId, viewportWidth);
    if (ancestors === 0) {
      continue;
    }

    const label = labelOf(box);
    if (ancestors >= 2) {
      pending.push({
        severity: "error",
        coreMessage: `Card ${label} is nested inside ${ancestors} card ancestors`,
        fix: `Remove border, box-shadow, and background fill on intermediate containers around ${label} to flatten card nesting.`,
      });
    } else if (!EXEMPT_NESTED_CARD_TAGS.has(box.tag.toLowerCase())) {
      pending.push({
        severity: "warning",
        coreMessage: `Card ${label} is nested inside another card`,
        fix: `Replace the inner card border/fill/shadow on ${label} with padding, whitespace, or a 1px divider.`,
      });
    }
  }

  return capRuleIssues("spa-card-depth", pending, ctx);
}

function checkContainment(
  boxes: readonly CraftBox[],
  viewportWidth: number,
  ctx: CraftContext
): Issue[] {
  const pending: PendingIssue[] = [];

  for (const box of boxes) {
    if (
      !box.isSurface ||
      box.isControl ||
      box.isCheckbox ||
      box.width >= VIEWPORT_FULL_WIDTH_RATIO * viewportWidth ||
      box.childCount < 2 ||
      box.childSpacing === null ||
      box.childSpacing <= 0
    ) {
      continue;
    }

    const pad = minPad(box);
    const gap = box.childSpacing;
    const ratio = pad / gap;
    const label = labelOf(box);

    if (ratio < 0.85) {
      pending.push({
        severity: "error",
        coreMessage: `Surface ${label} containment ratio is ${fmtRatio(ratio)} (min padding ${fmtPx(pad)} / gap ${fmtPx(gap)}), below 0.85`,
        fix: `Increase padding on ${label} to at least ${fmtPx(gap)} or reduce gap below ${fmtPx(pad)}.`,
      });
    } else if (ratio < 1.0) {
      pending.push({
        severity: "warning",
        coreMessage: `Surface ${label} containment ratio is ${fmtRatio(ratio)} (min padding ${fmtPx(pad)} / gap ${fmtPx(gap)}), below 1.0`,
        fix: `Raise padding on ${label} to at least ${fmtPx(gap)} or tighten gap to <= ${fmtPx(pad)}.`,
      });
    }
  }

  return capRuleIssues("spa-containment", pending, ctx);
}

function checkGrouping(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const childrenByParent = new Map<number, CraftBox[]>();
  for (const box of boxes) {
    if (box.parent === null) {
      continue;
    }
    const list = childrenByParent.get(box.parent);
    if (list) {
      list.push(box);
    } else {
      childrenByParent.set(box.parent, [box]);
    }
  }

  const pending: PendingIssue[] = [];

  for (const group of boxes) {
    if (
      group.isSurface ||
      group.childCount < 2 ||
      group.childSpacing === null ||
      group.childSpacing <= 0
    ) {
      continue;
    }

    const children = childrenByParent.get(group.id) ?? [];
    const childGaps: number[] = [];
    for (const child of children) {
      if (
        !child.isSurface &&
        !child.isControl &&
        !child.isCheckbox &&
        child.childCount >= 2 &&
        child.childSpacing !== null &&
        child.childSpacing > 0 &&
        child.flexDirection === group.flexDirection &&
        child.display === group.display
      ) {
        childGaps.push(child.childSpacing);
      }
    }

    if (childGaps.length < 2) {
      continue;
    }

    const intra = median(childGaps);
    if (intra <= 0) {
      continue;
    }

    const inter = group.childSpacing;
    const ratio = inter / intra;
    const label = labelOf(group);

    if (ratio < 1.5) {
      pending.push({
        severity: "error",
        coreMessage: `In ${label} (${fmtPx(inter)} inter vs ${fmtPx(intra)} intra, ratio ${fmtRatio(ratio)}), spacing between groups must clearly exceed spacing inside them`,
        fix: `Increase gap on ${label} to at least ${fmtPx(intra * 2)} or tighten child group gap.`,
      });
    } else if (ratio < 2.0) {
      pending.push({
        severity: "warning",
        coreMessage: `In ${label} (${fmtPx(inter)} inter vs ${fmtPx(intra)} intra, ratio ${fmtRatio(ratio)}), spacing between groups must clearly exceed spacing inside them`,
        fix: `Increase gap on ${label} to at least ${fmtPx(intra * 2)} (>= 2x intra-group gap) or reduce child group gap.`,
      });
    }
  }

  return capRuleIssues("spa-grouping", pending, ctx);
}

function checkOffGrid(boxes: readonly CraftBox[], ctx: CraftContext): Issue[] {
  const offending = new Set<number>();

  for (const box of boxes) {
    for (const pad of box.padding) {
      if (isOffGrid(pad)) {
        offending.add(round2(pad));
      }
    }
    if (isOffGrid(box.rowGap)) {
      offending.add(round2(box.rowGap));
    }
    if (isOffGrid(box.columnGap)) {
      offending.add(round2(box.columnGap));
    }
    const gap = gapOf(box);
    if (gap !== null && isOffGrid(gap)) {
      offending.add(round2(gap));
    }
  }

  if (offending.size === 0) {
    return [];
  }

  const values = [...offending].sort((a, b) => a - b);
  const snapped = values.map((v) => fmtPx(Math.round(v / GRID_STEP_PX) * GRID_STEP_PX));

  return capRuleIssues(
    "spa-off-grid",
    [
      {
        severity: "warning",
        coreMessage: `Off-grid spacing values (${values.map(fmtPx).join(", ")}) are not multiples of 2px`,
        fix: `Snap padding and gap values to 2px multiples (e.g. ${snapped.join(", ")}).`,
      },
    ],
    ctx
  );
}

function renderViewportWidth(render: {
  viewportWidth: number;
  findings: CraftFindings;
}): number {
  return render.viewportWidth > 0
    ? render.viewportWidth
    : render.findings.viewport.width;
}

function renderInset(render: {
  viewportWidth: number;
  findings: CraftFindings;
}): number | null {
  const vw = renderViewportWidth(render);
  let minX: number | null = null;
  for (const text of render.findings.texts) {
    if (text.width < VIEWPORT_FULL_WIDTH_RATIO * vw) {
      if (minX === null || text.x < minX) {
        minX = text.x;
      }
    }
  }
  return minX;
}

function renderCardPad(render: {
  viewportWidth: number;
  findings: CraftFindings;
}): number | null {
  const vw = renderViewportWidth(render);
  const pads: number[] = [];
  for (const box of render.findings.boxes) {
    if (isCard(box, vw)) {
      pads.push(minPad(box));
    }
  }
  if (pads.length === 0) {
    return null;
  }
  return median(pads);
}

/**
 * Evaluates SPA-01 and SPA-02 spatial, nesting, containment, grouping, and grid checks
 * on a single rendered viewport's craft findings.
 */
export function spacingIssues(
  findings: CraftFindings,
  ctx: CraftContext
): Issue[] {
  const byId = new Map<number, CraftBox>();
  for (const box of findings.boxes) {
    byId.set(box.id, box);
  }

  const vw = findings.viewport.width;
  const pairs = collectNestedSurfacePairs(findings.boxes, byId);

  return [
    ...checkNestedPadding(pairs, ctx),
    ...checkNestedGap(pairs, ctx),
    ...checkCardDepth(findings.boxes, byId, vw, ctx),
    ...checkContainment(findings.boxes, vw, ctx),
    ...checkGrouping(findings.boxes, ctx),
    ...checkOffGrid(findings.boxes, ctx),
  ];
}

/**
 * Evaluates SPA-07 breakpoint-proportional inset and card padding scaling across
 * multiple viewport renders of a screen.
 */
export function insetScalingIssues(
  renders: ReadonlyArray<{ viewportWidth: number; findings: CraftFindings }>,
  ctx: CraftContext
): Issue[] {
  if (!ctx.isScreen || renders.length < 2) {
    return [];
  }

  const sorted = [...renders].sort((a, b) => a.viewportWidth - b.viewportWidth);
  const narrowest = sorted[0];
  const widest = sorted[sorted.length - 1];
  if (!narrowest || !widest) {
    return [];
  }

  const pending: PendingIssue[] = [];

  const narrowInset = renderInset(narrowest);
  if (narrowInset !== null && narrowInset < MIN_NARROW_INSET_PX) {
    pending.push({
      severity: "error",
      coreMessage: `Viewport horizontal inset at ${narrowest.viewportWidth}px is ${fmtPx(narrowInset)}, below ${MIN_NARROW_INSET_PX}px`,
      fix: `Increase page margin or outer container padding at ${narrowest.viewportWidth}px to at least 16px.`,
    });
  }

  let widestSeen: { width: number; inset: number } | null = null;
  for (const render of sorted) {
    const inset = renderInset(render);
    if (inset === null) {
      continue;
    }
    if (
      widestSeen !== null &&
      render.viewportWidth > widestSeen.width &&
      inset < widestSeen.inset
    ) {
      pending.push({
        severity: "error",
        coreMessage: `Viewport inset shrinks from ${fmtPx(widestSeen.inset)} at ${widestSeen.width}px to ${fmtPx(inset)} at ${render.viewportWidth}px`,
        fix: `Raise page margin or outer container padding at ${render.viewportWidth}px to at least ${fmtPx(widestSeen.inset)}.`,
      });
    }
    if (widestSeen === null || inset >= widestSeen.inset) {
      widestSeen = { width: render.viewportWidth, inset };
    }
  }

  const narrowPad = renderCardPad(narrowest);
  const widePad = renderCardPad(widest);
  if (narrowPad !== null && widePad !== null) {
    if (widePad < narrowPad) {
      pending.push({
        severity: "error",
        coreMessage: `Median card padding shrinks from ${fmtPx(narrowPad)} at ${narrowest.viewportWidth}px to ${fmtPx(widePad)} at ${widest.viewportWidth}px`,
        fix: `Increase card padding at ${widest.viewportWidth}px above ${fmtPx(narrowPad)} to scale up across breakpoints.`,
      });
    } else if (widePad === narrowPad && narrowPad > 0) {
      pending.push({
        severity: "warning",
        coreMessage: `Median card padding stays equal at ${fmtPx(widePad)} between ${narrowest.viewportWidth}px and ${widest.viewportWidth}px`,
        fix: `Increase card padding at ${widest.viewportWidth}px (target 1.25x-2x of ${fmtPx(narrowPad)}) for wider viewports.`,
      });
    }
  }

  return capRuleIssues("spa-inset-scaling", pending, ctx);
}
