import type { Issue, IssueSeverity } from "../schema.js";
import {
  castLayers,
  hasDistinctRing,
  hasHairlineBorder,
  SINGLE_SHADOW_MAX_BLUR,
} from "./shadow.js";
import {
  MAX_CRAFT_ISSUES_PER_RULE,
  type CraftBox,
  type CraftContext,
  type CraftFindings,
} from "./types.js";

const MAX_SAMPLE_LENGTH = 40;
const PILL_RADIUS_SENTINEL = 9999;

interface CandidateIssue {
  severity: IssueSeverity;
  body: string;
  fix: string;
}

function hasFillStep(b: CraftBox): boolean {
  return b.fillL !== null && Math.abs(b.fillL - b.parentFillL) >= 0.03;
}

function hasBorder(b: CraftBox): boolean {
  return (
    b.border[0] >= 1 ||
    b.border[1] >= 1 ||
    b.border[2] >= 1 ||
    b.border[3] >= 1
  );
}

/** A border or ring that reads as its own depth cue; hairlines only define the edge. */
function hasDistinctBorder(b: CraftBox): boolean {
  return (hasBorder(b) && !hasHairlineBorder(b)) || hasDistinctRing(b.shadow);
}

function hasShadow(b: CraftBox): boolean {
  return b.shadow !== null && b.shadow.blur >= 4;
}

function isResting(b: CraftBox): boolean {
  return !b.isControl && !b.isCheckbox;
}

function minSideOf(b: CraftBox): number {
  return Math.min(b.width, b.height);
}

function minRadiusOf(b: CraftBox): number {
  return Math.min(b.radius[0], b.radius[1], b.radius[2], b.radius[3]);
}

function maxRadiusOf(b: CraftBox): number {
  let max = 0;
  for (const r of b.radius) {
    if (r < PILL_RADIUS_SENTINEL && r > max) {
      max = r;
    }
  }
  return max;
}

function formatPx(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${rounded}px`;
}

function normalizeSample(raw: string): string {
  const normalized = raw.trim().replace(/\s+/g, " ");
  if (normalized.length <= MAX_SAMPLE_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, MAX_SAMPLE_LENGTH - 1)}…`;
}

function elementLabel(b: CraftBox): string {
  const sample = normalizeSample(b.text);
  if (sample.length > 0) {
    return `"${sample}"`;
  }
  const tag = b.tag.trim();
  return tag.length > 0 ? `<${tag}>` : "<element>";
}

function emitCapped(
  rule: string,
  candidates: CandidateIssue[],
  ctx: CraftContext
): Issue[] {
  if (candidates.length === 0) {
    return [];
  }

  const whereSuffix = ctx.where ? ` ${ctx.where}` : "";
  const limit = Math.min(candidates.length, MAX_CRAFT_ISSUES_PER_RULE);
  const extra = candidates.length - limit;
  const issues: Issue[] = [];

  for (let i = 0; i < limit; i++) {
    const candidate = candidates[i];
    if (!candidate) {
      continue;
    }
    const moreSuffix =
      i === limit - 1 && extra > 0 ? ` (and ${extra} more)` : "";
    issues.push({
      rule,
      severity: candidate.severity,
      path: ctx.path,
      message: `${candidate.body}${moreSuffix}${whereSuffix}`,
      fix: candidate.fix,
    });
  }

  return issues;
}

function sortErrorsFirst(candidates: CandidateIssue[]): void {
  candidates.sort((a, b) => {
    if (a.severity === b.severity) {
      return 0;
    }
    return a.severity === "error" ? -1 : 1;
  });
}

function collectDepthStackIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const candidates: CandidateIssue[] = [];

  for (const b of boxes) {
    if (!isResting(b)) {
      continue;
    }
    const fill = hasFillStep(b);
    const border = hasDistinctBorder(b);
    const shadow = hasShadow(b);

    if (fill && border && shadow && b.fillL !== null && b.shadow !== null) {
      const deltaL = Math.abs(b.fillL - b.parentFillL);
      candidates.push({
        severity: "error",
        body: `Surface ${elementLabel(b)} stacks fill step (ΔL=${deltaL.toFixed(2)}), border, and ${formatPx(b.shadow.blur)} shadow`,
        fix: "Keep one depth cue: remove the border (a 1px hairline at alpha <= 0.2 is fine), set box-shadow: none, or match background to the parent surface.",
      });
    } else if (
      !fill &&
      border &&
      shadow &&
      b.parentFillL > 0.5 &&
      b.shadow !== null
    ) {
      candidates.push({
        severity: "warning",
        body: `Surface ${elementLabel(b)} stacks border and ${formatPx(b.shadow.blur)} shadow on a light background (L=${b.parentFillL.toFixed(2)})`,
        fix: "Keep one depth cue: remove the border, fade it to a 1px hairline (alpha <= 0.2), or set box-shadow: none.",
      });
    }
  }

  sortErrorsFirst(candidates);
  return emitCapped("srf-depth-stack", candidates, ctx);
}

const LAYERED_SHADOW_EXAMPLE =
  "0 1px 2px oklch(0.2 0.02 260 / 0.06), 0 4px 8px oklch(0.2 0.02 260 / 0.06), 0 12px 24px oklch(0.2 0.02 260 / 0.08)";

function collectSingleShadowIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const candidates: CandidateIssue[] = [];

  for (const b of boxes) {
    if (!isResting(b) || b.parentFillL <= 0.25) {
      continue;
    }
    const cast = castLayers(b.shadow);
    const only = cast[0];
    if (cast.length !== 1 || !only || only.blur < SINGLE_SHADOW_MAX_BLUR) {
      continue;
    }
    candidates.push({
      severity: "warning",
      body: `Surface ${elementLabel(b)} casts one ${formatPx(only.blur)} blur shadow with no contact layer`,
      fix: `Build the shadow from 2–4 layers that grow in offset and blur, each alpha <= 0.18, for example box-shadow: ${LAYERED_SHADOW_EXAMPLE}.`,
    });
  }

  return emitCapped("srf-shadow-single", candidates, ctx);
}

function collectZIndexIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const candidates: CandidateIssue[] = [];

  for (const b of boxes) {
    if (b.zIndex === null) {
      continue;
    }
    const z = b.zIndex;
    if (Math.abs(z) > 100 || (z > 10 && z % 10 !== 0)) {
      candidates.push({
        severity: "warning",
        body: `Element ${elementLabel(b)} uses arbitrary z-index ${z}`,
        fix: `Replace z-index: ${z} with a semantic layer scale token (base, dropdown, sticky, overlay, toast, tooltip).`,
      });
    }
  }

  return emitCapped("srf-z-index", candidates, ctx);
}

function collectClippedOverlayIssues(
  clippedOverlays: ReadonlyArray<{ text: string }>,
  ctx: CraftContext
): Issue[] {
  const candidates: CandidateIssue[] = [];

  for (const overlay of clippedOverlays) {
    const sample = normalizeSample(overlay.text);
    const label = sample.length > 0 ? `"${sample}"` : "overlay";
    candidates.push({
      severity: "error",
      body: `Clipped overlay ${label} is cut off by an overflow-clipping ancestor`,
      fix: "Move the overlay out of the overflow: hidden/clip ancestor or render it in a portal.",
    });
  }

  return emitCapped("srf-clipped-overlay", candidates, ctx);
}

function collectCheckboxRadiusIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const candidates: CandidateIssue[] = [];

  for (const b of boxes) {
    if (!b.isCheckbox) {
      continue;
    }
    const minSide = minSideOf(b);
    if (minSide <= 0) {
      continue;
    }
    const minRadius = minRadiusOf(b);
    const ratio = minRadius / minSide;

    if (minRadius >= 0.45 * minSide) {
      candidates.push({
        severity: "error",
        body: `Checkbox ${elementLabel(b)} has border-radius ${formatPx(minRadius)} on a ${formatPx(minSide)} box (ratio ${ratio.toFixed(2)}, reads as a radio button)`,
        fix: `Set border-radius to at most ${formatPx(0.3 * minSide)} (<= 0.30x min side) so the checkbox does not read as a radio button.`,
      });
    } else if (minRadius > 0.3 * minSide) {
      candidates.push({
        severity: "warning",
        body: `Checkbox ${elementLabel(b)} has border-radius ${formatPx(minRadius)} on a ${formatPx(minSide)} box (ratio ${ratio.toFixed(2)} > 0.30)`,
        fix: `Reduce border-radius to at most ${formatPx(0.3 * minSide)} (<= 0.30x min side) for clear checkbox affordance.`,
      });
    }
  }

  sortErrorsFirst(candidates);
  return emitCapped("srf-checkbox-radius", candidates, ctx);
}

function collectCardShapeIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const pillCandidates: CandidateIssue[] = [];
  const radiusCandidates: CandidateIssue[] = [];
  const matchedPillBoxes = new Set<CraftBox>();

  for (const b of boxes) {
    if (!b.isSurface) {
      continue;
    }
    const minRadius = minRadiusOf(b);
    if (
      b.height > 80 &&
      Math.abs(b.width - b.height) > 4 &&
      minRadius >= b.height / 2
    ) {
      matchedPillBoxes.add(b);
      pillCandidates.push({
        severity: "error",
        body: `Surface ${elementLabel(b)} (${formatPx(b.width)}x${formatPx(b.height)}) uses pill rounding (radius ${formatPx(minRadius)})`,
        fix: "Set border-radius to a card radius (<= 32px and <= 0.25x min side) instead of pill rounding.",
      });
    }
  }

  for (const b of boxes) {
    if (!b.isSurface || matchedPillBoxes.has(b)) {
      continue;
    }
    const minSide = minSideOf(b);
    if (minSide < 80) {
      continue;
    }
    const maxRadius = maxRadiusOf(b);
    const ratio = maxRadius / minSide;
    if (ratio > 0.25 || maxRadius > 32) {
      const targetMax = Math.min(32, 0.25 * minSide);
      radiusCandidates.push({
        severity: "warning",
        body: `Surface ${elementLabel(b)} has border-radius ${formatPx(maxRadius)} on a ${formatPx(minSide)} min side (ratio ${ratio.toFixed(2)})`,
        fix: `Reduce border-radius to at most ${formatPx(targetMax)} (<= 0.25x min side and <= 32px).`,
      });
    }
  }

  return [
    ...emitCapped("srf-card-pill", pillCandidates, ctx),
    ...emitCapped("srf-card-radius", radiusCandidates, ctx),
  ];
}

function controlTopLeftKind(
  b: CraftBox
): { kind: "pill" } | { kind: "px"; value: number } {
  const r0 = b.radius[0];
  if (r0 >= PILL_RADIUS_SENTINEL || (b.height > 0 && r0 >= b.height / 2)) {
    return { kind: "pill" };
  }
  return { kind: "px", value: r0 };
}

function collectRadiusMixIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const byParent = new Map<number | null, CraftBox[]>();

  for (const b of boxes) {
    if (!b.isControl) {
      continue;
    }
    const list = byParent.get(b.parent);
    if (list) {
      list.push(b);
    } else {
      byParent.set(b.parent, [b]);
    }
  }

  const candidates: CandidateIssue[] = [];

  for (const controls of byParent.values()) {
    if (controls.length < 2) {
      continue;
    }

    let hasPill = false;
    let minPx = Infinity;
    let maxPx = -Infinity;
    const radiusLabels: string[] = [];

    for (const c of controls) {
      const normalized = controlTopLeftKind(c);
      if (normalized.kind === "pill") {
        hasPill = true;
        if (!radiusLabels.includes("pill")) {
          radiusLabels.push("pill");
        }
      } else {
        if (normalized.value < minPx) {
          minPx = normalized.value;
        }
        if (normalized.value > maxPx) {
          maxPx = normalized.value;
        }
        const pxLabel = formatPx(normalized.value);
        if (!radiusLabels.includes(pxLabel)) {
          radiusLabels.push(pxLabel);
        }
      }
    }

    const hasNumeric = minPx !== Infinity;
    const mixedPillAndRect = hasPill && hasNumeric;
    const mixedPx = hasNumeric && maxPx - minPx > 0.5;

    if (!mixedPillAndRect && !mixedPx) {
      continue;
    }

    const sampleLabels = controls.slice(0, 3).map(elementLabel);
    candidates.push({
      severity: "warning",
      body: `Sibling controls ${sampleLabels.join(", ")} mix border-radius values (${radiusLabels.join(", ")})`,
      fix: "Standardize border-radius across sibling controls sharing the same parent container.",
    });
  }

  return emitCapped("srf-radius-mix", candidates, ctx);
}

function isFloatingSurface(b: CraftBox): boolean {
  return b.isSurface && (hasBorder(b) || hasShadow(b));
}

function runWidthSpanOk(run: readonly CraftBox[], nextWidth: number): boolean {
  let minW = nextWidth;
  let maxW = nextWidth;
  for (const item of run) {
    if (item.width < minW) minW = item.width;
    if (item.width > maxW) maxW = item.width;
  }
  return maxW - minW <= 4;
}

function collectFloatingRowsIssues(
  boxes: readonly CraftBox[],
  ctx: CraftContext
): Issue[] {
  const byParent = new Map<number | null, CraftBox[]>();

  for (const b of boxes) {
    const list = byParent.get(b.parent);
    if (list) {
      list.push(b);
    } else {
      byParent.set(b.parent, [b]);
    }
  }

  const candidates: CandidateIssue[] = [];

  const pushRun = (run: readonly CraftBox[]): void => {
    if (run.length < 4) {
      return;
    }
    const sampleLabels = run.slice(0, 3).map(elementLabel);
    candidates.push({
      severity: "warning",
      body: `${run.length} consecutive sibling surfaces (${sampleLabels.join(", ")}) render as separate floating rows`,
      fix: "Group into one panel with divided rows (use border-bottom dividers instead of per-row border or box-shadow).",
    });
  };

  for (const siblings of byParent.values()) {
    if (siblings.length < 4) {
      continue;
    }

    const ordered = [...siblings].sort(
      (a, b) => a.y - b.y || a.x - b.x || a.id - b.id
    );

    let run: CraftBox[] = [];

    for (const box of ordered) {
      if (!isFloatingSurface(box)) {
        pushRun(run);
        run = [];
        continue;
      }

      const prev = run[run.length - 1];
      if (!prev) {
        run = [box];
        continue;
      }

      if (box.y <= prev.y) {
        pushRun(run);
        run = [box];
        continue;
      }

      if (runWidthSpanOk(run, box.width)) {
        run.push(box);
        continue;
      }

      if (run.length >= 4) {
        pushRun(run);
        run = [box];
        continue;
      }

      while (run.length > 0 && !runWidthSpanOk(run, box.width)) {
        run.shift();
      }
      run.push(box);
    }

    pushRun(run);
  }

  return emitCapped("srf-floating-rows", candidates, ctx);
}

/**
 * Evaluates SRF-01 and SRF-02 surface, elevation, z-index, and shape craft rules.
 */
export function surfaceIssues(
  findings: CraftFindings,
  ctx: CraftContext
): Issue[] {
  return [
    ...collectDepthStackIssues(findings.boxes, ctx),
    ...collectSingleShadowIssues(findings.boxes, ctx),
    ...collectZIndexIssues(findings.boxes, ctx),
    ...collectClippedOverlayIssues(findings.clippedOverlays, ctx),
    ...collectCheckboxRadiusIssues(findings.boxes, ctx),
    ...collectCardShapeIssues(findings.boxes, ctx),
    ...collectRadiusMixIssues(findings.boxes, ctx),
    ...collectFloatingRowsIssues(findings.boxes, ctx),
  ];
}
