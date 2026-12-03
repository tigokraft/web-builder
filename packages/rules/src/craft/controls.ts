import type { Issue, IssueSeverity } from "../schema.js";
import {
  MAX_CRAFT_ISSUES_PER_RULE,
  metricsFor,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
  type CraftFont,
} from "./types.js";

const MEDIA_TAGS = new Set(["img", "video", "picture", "canvas"]);
const MAX_LABEL_LEN = 40;

interface RuleEntry {
  severity: IssueSeverity;
  body: string;
  fix: string;
}

interface CornerSpec {
  name: string;
  cssProp: string;
  radiusIndex: 0 | 2;
  gx: number;
  gy: number;
}

function isPill(box: CraftBox): boolean {
  if (box.height <= 0 || box.width <= 1.2 * box.height) {
    return false;
  }
  const minRadius = Math.min(
    box.radius[0],
    box.radius[1],
    box.radius[2],
    box.radius[3]
  );
  return minRadius >= box.height / 2 - 1;
}

function isTrimmed(font: CraftFont): boolean {
  const value = font.textBoxTrim.trim().toLowerCase();
  if (value === "" || value === "none") {
    return false;
  }
  return (
    value.includes("both") ||
    (value.includes("start") && value.includes("end"))
  );
}

function hasText(box: CraftBox): boolean {
  return box.text.trim().length > 0;
}

function labelFor(box: CraftBox): string {
  const normalized = box.text.trim().replace(/\s+/g, " ");
  if (normalized.length > 0) {
    const sample =
      normalized.length <= MAX_LABEL_LEN
        ? normalized
        : `${normalized.slice(0, MAX_LABEL_LEN - 1)}…`;
    return `"${sample}"`;
  }
  const tag = box.tag.trim();
  return tag.length > 0 ? `<${tag}>` : "<element>";
}

function fmtPx(value: number): string {
  return `${Number(value.toFixed(2))}px`;
}

function fmtRatio(value: number): string {
  return Number.isFinite(value) ? value.toFixed(2) : "∞";
}

function ceilPx(value: number): number {
  return Math.ceil(Number(value.toFixed(6)));
}

function nearestSurfaceAncestor(
  box: CraftBox,
  byId: ReadonlyMap<number, CraftBox>
): CraftBox | null {
  const visited = new Set<number>([box.id]);
  let parentId = box.parent;
  while (parentId !== null && !visited.has(parentId)) {
    visited.add(parentId);
    const ancestor = byId.get(parentId);
    if (!ancestor) {
      return null;
    }
    if (ancestor.isSurface) {
      return ancestor;
    }
    parentId = ancestor.parent;
  }
  return null;
}

function cornerSpecsFor(box: CraftBox, ancestor: CraftBox): [CornerSpec, CornerSpec] {
  return [
    {
      name: "Top-left",
      cssProp: "border-top-left-radius",
      radiusIndex: 0,
      gx: box.x - ancestor.x - ancestor.border[3],
      gy: box.y - ancestor.y - ancestor.border[0],
    },
    {
      name: "Bottom-right",
      cssProp: "border-bottom-right-radius",
      radiusIndex: 2,
      gx: ancestor.x + ancestor.width - ancestor.border[1] - box.x - box.width,
      gy: ancestor.y + ancestor.height - ancestor.border[2] - box.y - box.height,
    },
  ];
}

function pushCappedIssues(
  out: Issue[],
  rule: string,
  entries: readonly RuleEntry[],
  ctx: CraftContext
): void {
  if (entries.length === 0) {
    return;
  }
  const capped = entries.slice(0, MAX_CRAFT_ISSUES_PER_RULE);
  const extra = entries.length - capped.length;
  const whereSuffix = ctx.where.length > 0 ? ` ${ctx.where}` : "";

  for (const [index, entry] of capped.entries()) {
    const moreSuffix =
      index === capped.length - 1 && extra > 0 ? ` (and ${extra} more)` : "";
    out.push({
      rule,
      severity: entry.severity,
      path: ctx.path,
      message: `${entry.body}${moreSuffix}${whereSuffix}`,
      fix: entry.fix,
    });
  }
}

function collectControlPaddingIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (
      !box.isControl ||
      box.font === null ||
      box.lineCount > 1 ||
      !hasText(box) ||
      isPill(box)
    ) {
      continue;
    }

    const px = (box.padding[3] + box.padding[1]) / 2;
    const py = (box.padding[0] + box.padding[2]) / 2;
    if (px + py <= 0) {
      continue;
    }

    const trimmed = isTrimmed(box.font);
    const { capHeightRatio } = metricsFor(ctx, box.font.family);
    const dv = trimmed
      ? 0
      : Math.max(0, (box.font.lineHeight - box.font.size * capHeightRatio) / 2);
    const opticalPy = py + dv;
    const rOpt = opticalPy > 0 ? px / opticalPy : Number.POSITIVE_INFINITY;
    const label = labelFor(box);

    if (rOpt < 1.0) {
      const targetPx = ceilPx(
        Math.max(1.15 * opticalPy, !trimmed && py > 0 ? 1.35 * py : 0)
      );
      entries.push({
        severity: "error",
        body: `Control ${label} has optical padding ratio ${fmtRatio(rOpt)} (< 1.00; ${fmtPx(px)} horizontal vs ${fmtPx(opticalPy)} optical vertical)`,
        fix: `Set padding-inline to at least ${targetPx}px (or add text-box: trim-both cap alphabetic and keep padding-inline >= padding-block).`,
      });
      continue;
    }

    if (!trimmed && py > 0 && px / py < 1.35) {
      const targetPx = ceilPx(1.35 * py);
      entries.push({
        severity: "error",
        body: `Control ${label} has CSS padding ratio ${fmtRatio(px / py)} (< 1.35 without text-box-trim; ${fmtPx(px)} / ${fmtPx(py)})`,
        fix: `Increase padding-inline to at least ${targetPx}px, reduce padding-block, or add text-box: trim-both cap alphabetic.`,
      });
      continue;
    }

    if (rOpt > 1.85) {
      const maxPx = Math.max(1, Math.floor(1.65 * opticalPy));
      entries.push({
        severity: "warning",
        body: `Control ${label} has wide optical padding ratio ${fmtRatio(rOpt)} (> 1.85; ${fmtPx(px)} horizontal vs ${fmtPx(opticalPy)} optical vertical)`,
        fix: `Reduce padding-inline to around ${maxPx}px or increase padding-block so optical ratio stays within 1.15-1.65.`,
      });
    }
  }

  return entries;
}

function collectPillPaddingIssues(boxes: readonly CraftBox[]): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (!box.isControl || !isPill(box) || box.lineCount > 1) {
      continue;
    }

    const left = box.padding[3];
    const right = box.padding[1];
    const textPadding =
      box.icon !== null ? Math.max(left, right) : Math.min(left, right);
    const errorFloor = 0.38 * box.height;
    const warnFloor = 0.45 * box.height;
    const targetPx = ceilPx(warnFloor);
    const label = labelFor(box);

    if (textPadding < errorFloor) {
      entries.push({
        severity: "error",
        body: `Pill control ${label} has ${fmtPx(textPadding)} horizontal text-side padding (< 0.38 x ${fmtPx(box.height)} = ${fmtPx(errorFloor)})`,
        fix: `Increase padding-inline on the text side to at least ${targetPx}px (0.45 x height).`,
      });
    } else if (textPadding < warnFloor) {
      entries.push({
        severity: "warning",
        body: `Pill control ${label} has ${fmtPx(textPadding)} horizontal text-side padding (< 0.45 x ${fmtPx(box.height)} = ${fmtPx(warnFloor)})`,
        fix: `Increase padding-inline on the text side to at least ${targetPx}px (0.45 x height).`,
      });
    }
  }

  return entries;
}

function collectPillMultilineIssues(boxes: readonly CraftBox[]): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (!hasText(box) || !isPill(box)) {
      continue;
    }
    if (box.lineCount <= 1 && box.height <= 56) {
      continue;
    }

    const label = labelFor(box);
    const reason =
      box.lineCount > 1 && box.height > 56
        ? `${box.lineCount} lines and ${fmtPx(box.height)} height`
        : box.lineCount > 1
          ? `${box.lineCount} lines`
          : `${fmtPx(box.height)} height (> 56px)`;

    entries.push({
      severity: "error",
      body: `Pill ${label} uses capsule border-radius on multi-line or tall content (${reason})`,
      fix: "Replace capsule border-radius with a rectangular radius (8px-16px) or keep text on 1 line at <= 56px height.",
    });
  }

  return entries;
}

function collectIconPaddingIssues(boxes: readonly CraftBox[]): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (!box.isControl || box.icon === null || !hasText(box)) {
      continue;
    }

    const icon = box.icon;
    const pIcon = icon.side === "leading" ? box.padding[3] : box.padding[1];
    const pText = icon.side === "leading" ? box.padding[1] : box.padding[3];
    const iconCss =
      icon.side === "leading" ? "padding-inline-start" : "padding-inline-end";
    const textCss =
      icon.side === "leading" ? "padding-inline-end" : "padding-inline-start";
    const label = labelFor(box);

    if (pIcon > pText + 0.5) {
      entries.push({
        severity: "error",
        body: `Control ${label} has wider ${icon.side} icon-side padding (${fmtPx(pIcon)}) than text-side padding (${fmtPx(pText)})`,
        fix: `Reduce ${iconCss} to at most ${fmtPx(pText)} (or 2-4px below ${textCss}).`,
      });
      continue;
    }

    if (box.iconGap !== null && pIcon > 0 && box.iconGap > pIcon + 0.5) {
      entries.push({
        severity: "error",
        body: `Control ${label} has icon-to-label gap (${fmtPx(box.iconGap)}) wider than ${icon.side} icon-side padding (${fmtPx(pIcon)})`,
        fix: `Reduce gap between icon and label to <= ${fmtPx(pIcon)} or increase ${iconCss}.`,
      });
      continue;
    }

    if (
      Math.abs(pIcon - pText) <= 0.5 &&
      pText >= 16 &&
      icon.insetRatio !== null &&
      icon.insetRatio >= 0.12
    ) {
      const trimLow = Math.max(0, Math.round(pText - 4));
      const trimHigh = Math.max(0, Math.round(pText - 2));
      entries.push({
        severity: "warning",
        body: `Control ${label} uses equal ${icon.side} icon and text padding (${fmtPx(pIcon)} / ${fmtPx(pText)}) with ${Math.round(icon.insetRatio * 100)}% icon inset`,
        fix: `Trim the icon side (${iconCss}) by 2 to 4px (to ${trimLow}px-${trimHigh}px) for optical balance.`,
      });
    }
  }

  return entries;
}

function collectConcentricRadiusIssues(
  boxes: readonly CraftBox[],
  byId: ReadonlyMap<number, CraftBox>
): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (isPill(box)) {
      continue;
    }
    const ancestor = nearestSurfaceAncestor(box, byId);
    if (!ancestor || isPill(ancestor)) {
      continue;
    }

    const label = labelFor(box);
    let best: { diff: number; entry: RuleEntry } | null = null;

    for (const corner of cornerSpecsFor(box, ancestor)) {
      const rB = box.radius[corner.radiusIndex];
      const rA = ancestor.radius[corner.radiusIndex];
      if (rB <= 0 || rB >= 9999 || rA <= 0 || rA >= 9999) {
        continue;
      }
      if (
        corner.gx < 0 ||
        corner.gx > 24 ||
        corner.gy < 0 ||
        corner.gy > 24
      ) {
        continue;
      }

      const gap = Math.min(corner.gx, corner.gy);
      const target = Math.max(0, rA - gap);
      const diff = Math.abs(rB - target);
      if (rA > gap && diff > 2) {
        if (!best || diff > best.diff) {
          best = {
            diff,
            entry: {
              severity: "error",
              body: `${corner.name} radius on ${label} is ${fmtPx(rB)}, expected concentric ${fmtPx(target)} (outer radius ${fmtPx(rA)}, gap ${fmtPx(gap)})`,
              fix: `Set ${corner.cssProp} (or border-radius) to ${fmtPx(target)}.`,
            },
          };
        }
      }
    }

    if (best) {
      entries.push(best.entry);
    }
  }

  return entries;
}

function collectCornerClipIssues(
  boxes: readonly CraftBox[],
  byId: ReadonlyMap<number, CraftBox>
): RuleEntry[] {
  const entries: RuleEntry[] = [];

  for (const box of boxes) {
    if (!box.isSurface && !MEDIA_TAGS.has(box.tag.toLowerCase())) {
      continue;
    }
    const ancestor = nearestSurfaceAncestor(box, byId);
    if (!ancestor || ancestor.clipsOverflow) {
      continue;
    }

    const label = labelFor(box);
    const ancestorLabel = labelFor(ancestor);
    let best: { severityRank: number; ratio: number; entry: RuleEntry } | null =
      null;

    for (const corner of cornerSpecsFor(box, ancestor)) {
      const r = ancestor.radius[corner.radiusIndex];
      const rB = box.radius[corner.radiusIndex];
      if (r <= 0 || rB >= 0.5) {
        continue;
      }
      if (
        corner.gx < 0 ||
        corner.gx >= r ||
        corner.gy < 0 ||
        corner.gy >= r
      ) {
        continue;
      }

      const p = Math.min(corner.gx, corner.gy);
      const errorFloor = 0.293 * r;
      const warnFloor = 0.45 * r;
      const minInset = ceilPx(warnFloor);
      const ratio = p / r;

      if (p < errorFloor) {
        const candidate = {
          severityRank: 2,
          ratio,
          entry: {
            severity: "error" as const,
            body: `${corner.name} corner of ${label} sits ${fmtPx(p)} inside ${ancestorLabel} (radius ${fmtPx(r)}), encroaching on the corner arc (< ${fmtPx(errorFloor)})`,
            fix: `Increase padding/inset on ${ancestorLabel} to at least ${minInset}px or add overflow: hidden on the container.`,
          },
        };
        if (
          !best ||
          candidate.severityRank > best.severityRank ||
          (candidate.severityRank === best.severityRank &&
            candidate.ratio < best.ratio)
        ) {
          best = candidate;
        }
      } else if (p < warnFloor) {
        const candidate = {
          severityRank: 1,
          ratio,
          entry: {
            severity: "warning" as const,
            body: `${corner.name} corner of ${label} sits ${fmtPx(p)} inside ${ancestorLabel} (radius ${fmtPx(r)}), below optical clearance (< ${fmtPx(warnFloor)})`,
            fix: `Increase padding/inset on ${ancestorLabel} to at least ${minInset}px or add overflow: hidden on the container.`,
          },
        };
        if (
          !best ||
          candidate.severityRank > best.severityRank ||
          (candidate.severityRank === best.severityRank &&
            candidate.ratio < best.ratio)
        ) {
          best = candidate;
        }
      }
    }

    if (best) {
      entries.push(best.entry);
    }
  }

  return entries;
}

/**
 * Evaluates SPA-03 through SPA-06 control padding, pill end-caps, icon-label
 * asymmetry, concentric radius nesting, and corner-arc clearance rules.
 */
export function controlIssues(
  findings: CraftFindings,
  ctx: CraftContext
): Issue[] {
  const issues: Issue[] = [];
  const byId = new Map<number, CraftBox>();
  for (const box of findings.boxes) {
    byId.set(box.id, box);
  }

  pushCappedIssues(
    issues,
    "spa-control-padding",
    collectControlPaddingIssues(findings.boxes, ctx),
    ctx
  );
  pushCappedIssues(
    issues,
    "spa-pill-padding",
    collectPillPaddingIssues(findings.boxes),
    ctx
  );
  pushCappedIssues(
    issues,
    "spa-pill-multiline",
    collectPillMultilineIssues(findings.boxes),
    ctx
  );
  pushCappedIssues(
    issues,
    "spa-icon-padding",
    collectIconPaddingIssues(findings.boxes),
    ctx
  );
  pushCappedIssues(
    issues,
    "spa-concentric-radius",
    collectConcentricRadiusIssues(findings.boxes, byId),
    ctx
  );
  pushCappedIssues(
    issues,
    "spa-corner-clip",
    collectCornerClipIssues(findings.boxes, byId),
    ctx
  );

  return issues;
}
