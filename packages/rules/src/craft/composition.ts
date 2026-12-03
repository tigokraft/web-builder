import type { ResolvedArtDirection } from "../art-direction.js";
import type { Issue, IssueSeverity } from "../schema.js";
import { MAX_CRAFT_ISSUES_PER_RULE } from "./types.js";

/** Row-major 3x3 attentional dominance weights for VME balance (CMP-01). */
export const NINE_GRID_WEIGHTS = [
  0.08, 0.14, 0.07, 0.13, 0.23, 0.12, 0.06, 0.08, 0.06,
] as const;

const DEFAULT_RAIL_TOLERANCE_PX = 2;
const ORPHAN_MIN_DISTANCE_PX = 3;
const ORPHAN_MAX_DISTANCE_PX = 12;
const ORPHAN_MIN_RAIL_BLOCKS = 3;
const MAX_VERTICAL_RAIL_RATIO = 0.65;
const MAX_CLASSICAL_CM = 0.5;
const MIN_GRID_SNAP_SHARE = 0.85;
const MIN_BLOCKS_FOR_RAIL_RULES = 6;
const MAX_CHUNKS_PER_FOLD = 5;
const MIN_ELEMENTS_FOR_FOCAL = 4;
const MIN_ELEMENTS_FOR_BALANCE = 3;
const MIN_SECTIONS_FOR_DENSITY_CV = 3;
const MAX_DASHBOARD_DENSITY_CV = 0.35;

export interface CompositionElement {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Absolute APCA contrast against its background (0 to 108). */
  lc: number;
  /** OKLCH chroma. */
  chroma: number;
  /** Font size divided by body size, or 1 for non-text. */
  fontScale: number;
  isText: boolean;
  /** Ink area over box area (0 to 1). */
  sparsity: number;
}

export interface CompositionBlock {
  id: string;
  section: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  /** Value from `data-art-exception`, or `null` when absent. */
  exception: string | null;
}

export interface CompositionCta {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CompositionBorder {
  containerId: string;
  orientation: "h" | "v";
  /** Position in px (y for horizontal, x for vertical). */
  position: number;
  start: number;
  end: number;
  width: number;
}

export interface CompositionSection {
  id: string;
  top: number;
  height: number;
  /** Ink coverage ratio (0 to 1). */
  inkCoverage: number;
}

export interface CompositionFindings {
  viewport: { width: number; height: number };
  documentHeight: number;
  elements: CompositionElement[];
  blocks: CompositionBlock[];
  ctas: CompositionCta[];
  borders: CompositionBorder[];
  sections: CompositionSection[];
}

export const EMPTY_COMPOSITION_FINDINGS: CompositionFindings = {
  viewport: { width: 0, height: 0 },
  documentHeight: 0,
  elements: [],
  blocks: [],
  ctas: [],
  borders: [],
  sections: [],
};

export type CompositionProfile = "marketing" | "dashboard" | "mobile";

export interface CompositionContext {
  path: string;
  where: string;
  isScreen: boolean;
  profile?: CompositionProfile;
  resolved?: ResolvedArtDirection;
}

export interface VmeBalanceResult {
  bm: number;
  score: number;
  centroid: { x: number; y: number };
  totalWeight: number;
}

export interface AlignmentRail {
  position: number;
  blockIds: string[];
}

export interface OrphanEdge {
  blockId: string;
  x: number;
  neighbourPosition: number;
  distance: number;
}

export interface AlignmentRailsResult {
  vertical: AlignmentRail[];
  horizontal: AlignmentRail[];
  cm: number;
  orphans: OrphanEdge[];
}

export interface FocalDominanceResult {
  ratio: number;
  topId: string | null;
}

interface CandidateIssue {
  severity: IssueSeverity;
  body: string;
  fix: string;
}

function fmtNum(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function fmtPx(value: number): string {
  return `${fmtNum(value)}px`;
}

function hasException(block: CompositionBlock): boolean {
  return block.exception !== null && block.exception.trim().length > 0;
}

function emitRule(
  rule: string,
  candidates: readonly CandidateIssue[],
  ctx: CompositionContext,
  out: Issue[]
): void {
  if (candidates.length === 0) {
    return;
  }

  const ordered = [...candidates].sort((a, b) =>
    a.severity === b.severity ? 0 : a.severity === "error" ? -1 : 1
  );
  const visible = ordered.slice(0, MAX_CRAFT_ISSUES_PER_RULE);
  const extra = ordered.length - visible.length;
  const whereSuffix =
    ctx.where.length === 0
      ? ""
      : /^\s/.test(ctx.where)
        ? ctx.where
        : ` ${ctx.where}`;

  for (let i = 0; i < visible.length; i++) {
    const item = visible[i];
    if (item === undefined) {
      continue;
    }
    const moreSuffix =
      i === visible.length - 1 && extra > 0 ? ` (and ${extra} more)` : "";
    out.push({
      rule,
      severity: item.severity,
      path: ctx.path,
      message: `${item.body}${moreSuffix}${whereSuffix}`,
      fix: item.fix,
    });
  }
}

function computeVmeBalance(
  elements: readonly CompositionElement[],
  viewport: { width: number; height: number }
): { result: VmeBalanceResult; weightedCount: number } {
  const vw = viewport.width;
  const vh = viewport.height;
  const centerX = vw > 0 ? vw / 2 : 0;
  const centerY = vh > 0 ? vh / 2 : 0;

  if (vw <= 0 || vh <= 0 || elements.length === 0) {
    return {
      result: {
        bm: 1,
        score: 1,
        centroid: { x: centerX, y: centerY },
        totalWeight: 0,
      },
      weightedCount: 0,
    };
  }

  let totalWeight = 0;
  let sumSX = 0;
  let sumSY = 0;
  let weightedCount = 0;

  for (const el of elements) {
    if (el.width <= 0 || el.height <= 0) {
      continue;
    }
    const left = Math.max(0, el.x);
    const right = Math.min(vw, el.x + el.width);
    const top = Math.max(0, el.y);
    const bottom = Math.min(vh, el.y + el.height);

    if (right <= left || bottom <= top) {
      continue;
    }

    let cellAreaSum = 0;
    for (let row = 0; row < 3; row++) {
      const rowY0 = (row * vh) / 3;
      const rowY1 = ((row + 1) * vh) / 3;
      const oy = Math.max(0, Math.min(bottom, rowY1) - Math.max(top, rowY0));
      if (oy <= 0) {
        continue;
      }
      for (let col = 0; col < 3; col++) {
        const colX0 = (col * vw) / 3;
        const colX1 = ((col + 1) * vw) / 3;
        const ox = Math.max(0, Math.min(right, colX1) - Math.max(left, colX0));
        if (ox <= 0) {
          continue;
        }
        const cellWeight = NINE_GRID_WEIGHTS[row * 3 + col] ?? 0;
        cellAreaSum += ox * oy * cellWeight;
      }
    }

    if (cellAreaSum <= 0) {
      continue;
    }

    const lcNorm = Math.min(1, Math.max(0, Math.abs(el.lc)) / 100);
    const sparsityNorm = Math.min(1, Math.max(0, el.sparsity));
    const s =
      cellAreaSum * (0.25 + 0.75 * lcNorm) * (0.5 + 0.5 * sparsityNorm);
    if (s <= 0) {
      continue;
    }

    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    totalWeight += s;
    sumSX += s * cx;
    sumSY += s * cy;
    weightedCount += 1;
  }

  if (totalWeight <= 0) {
    return {
      result: {
        bm: 1,
        score: 1,
        centroid: { x: centerX, y: centerY },
        totalWeight: 0,
      },
      weightedCount: 0,
    };
  }

  const centroid = { x: sumSX / totalWeight, y: sumSY / totalWeight };
  const dCentroid = Math.hypot(centroid.x - centerX, centroid.y - centerY);
  const dMax = Math.hypot(centerX, centerY);
  const bm = dMax > 0 ? 1 - dCentroid / dMax : 1;
  const score = Math.exp(5 * (bm - 1));

  return {
    result: { bm, score, centroid, totalWeight },
    weightedCount,
  };
}

/**
 * Computes Visual Moment Equilibrium (VME) optical balance on fold 0 elements.
 */
export function vmeBalance(
  elements: readonly CompositionElement[],
  viewport: { width: number; height: number }
): VmeBalanceResult {
  return computeVmeBalance(elements, viewport).result;
}

function clusterCoordinates(
  entries: ReadonlyArray<{ id: string; value: number }>,
  tolerance: number
): AlignmentRail[] {
  if (entries.length === 0) {
    return [];
  }

  const sorted = [...entries].sort(
    (a, b) => a.value - b.value || a.id.localeCompare(b.id)
  );
  const clusters: Array<{
    sum: number;
    count: number;
    mean: number;
    blockIds: string[];
  }> = [];

  for (const entry of sorted) {
    const current = clusters[clusters.length - 1];
    if (current !== undefined && Math.abs(entry.value - current.mean) <= tolerance) {
      current.sum += entry.value;
      current.count += 1;
      current.mean = current.sum / current.count;
      current.blockIds.push(entry.id);
    } else {
      clusters.push({
        sum: entry.value,
        count: 1,
        mean: entry.value,
        blockIds: [entry.id],
      });
    }
  }

  return clusters.map((c) => ({
    position: c.mean,
    blockIds: c.blockIds,
  }));
}

/**
 * Clusters block left/top edges into vertical/horizontal rails and detects orphan near-miss edges.
 */
export function alignmentRails(
  blocks: readonly CompositionBlock[],
  tolerance: number = DEFAULT_RAIL_TOLERANCE_PX
): AlignmentRailsResult {
  const n = blocks.length;
  if (n === 0) {
    return { vertical: [], horizontal: [], cm: 0, orphans: [] };
  }

  const vertical = clusterCoordinates(
    blocks.map((b) => ({ id: b.id, value: b.x })),
    tolerance
  );
  const horizontal = clusterCoordinates(
    blocks.map((b) => ({ id: b.id, value: b.y })),
    tolerance
  );
  const cm = (vertical.length + horizontal.length) / (2 * n);

  const blockXById = new Map<string, number>();
  for (const b of blocks) {
    blockXById.set(b.id, b.x);
  }

  const majorRails = vertical.filter(
    (rail) => rail.blockIds.length >= ORPHAN_MIN_RAIL_BLOCKS
  );
  const orphans: OrphanEdge[] = [];

  if (majorRails.length > 0) {
    for (const rail of vertical) {
      if (rail.blockIds.length !== 1) {
        continue;
      }
      const blockId = rail.blockIds[0];
      if (blockId === undefined) {
        continue;
      }
      const x = blockXById.get(blockId) ?? rail.position;

      let bestNeighbour: number | null = null;
      let bestDistance = Infinity;

      for (const major of majorRails) {
        const dist = Math.abs(x - major.position);
        if (
          dist >= ORPHAN_MIN_DISTANCE_PX &&
          dist <= ORPHAN_MAX_DISTANCE_PX &&
          dist < bestDistance
        ) {
          bestDistance = dist;
          bestNeighbour = major.position;
        }
      }

      if (bestNeighbour !== null) {
        orphans.push({
          blockId,
          x,
          neighbourPosition: bestNeighbour,
          distance: bestDistance,
        });
      }
    }
  }

  return { vertical, horizontal, cm, orphans };
}

/**
 * Returns the 0-based viewport fold index containing vertical coordinate `y`.
 */
export function foldOf(y: number, viewportHeight: number): number {
  if (!Number.isFinite(viewportHeight) || viewportHeight <= 0) {
    return 0;
  }
  return Math.floor(y / viewportHeight);
}

/**
 * Population coefficient of variation (sigma / mu) of section ink coverage.
 */
export function densityCv(sections: readonly CompositionSection[]): number {
  if (sections.length < 2) {
    return 0;
  }
  let sum = 0;
  for (const section of sections) {
    sum += section.inkCoverage;
  }
  const mean = sum / sections.length;
  if (mean <= 0) {
    return 0;
  }
  let sqDiffSum = 0;
  for (const section of sections) {
    const diff = section.inkCoverage - mean;
    sqDiffSum += diff * diff;
  }
  const stdDev = Math.sqrt(sqDiffSum / sections.length);
  return stdDev / mean;
}

/**
 * Computes focal-point salience dominance ratio (`max / median`) for elements in a fold.
 */
export function focalDominance(
  elements: readonly CompositionElement[]
): FocalDominanceResult {
  if (elements.length === 0) {
    return { ratio: 0, topId: null };
  }

  const scores: Array<{ id: string; score: number }> = [];
  let topId: string | null = null;
  let topScore = -Infinity;

  for (const el of elements) {
    const area = Math.max(0, el.width) * Math.max(0, el.height);
    const lcFactor = Math.max(0, Math.abs(el.lc)) / 100;
    const chromaFactor = 1 + 2 * Math.max(0, el.chroma);
    const fontScale = Math.max(0, el.fontScale);
    const importance = Math.sqrt(area) * lcFactor * chromaFactor * fontScale;
    scores.push({ id: el.id, score: importance });
    if (importance > topScore) {
      topScore = importance;
      topId = el.id;
    }
  }

  if (scores.length < MIN_ELEMENTS_FOR_FOCAL) {
    return { ratio: 0, topId };
  }

  const sorted = scores.map((s) => s.score).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? (sorted[mid] ?? 0)
      : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;

  if (median <= 0) {
    return { ratio: 0, topId };
  }

  return { ratio: topScore / median, topId };
}

function collectBalanceIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  if (!ctx.isScreen) {
    return;
  }
  if (findings.viewport.width <= 0 || findings.viewport.height <= 0) {
    return;
  }

  const { result, weightedCount } = computeVmeBalance(
    findings.elements,
    findings.viewport
  );
  if (weightedCount < MIN_ELEMENTS_FOR_BALANCE) {
    return;
  }

  const range = ctx.resolved?.spatial?.vmeBalanceRange;
  const centroidDesc = `centroid (${fmtPx(result.centroid.x)}, ${fmtPx(result.centroid.y)})`;

  if (range !== undefined) {
    const [lo, hi] = range;
    if (result.score < lo) {
      emitRule(
        "cmp-balance",
        [
          {
            severity: "error",
            body: `VME balance score ${fmtNum(result.score)} at ${centroidDesc} is below minimum ${fmtNum(lo)}`,
            fix: "Rebalance visual weight across the viewport toward the optical center.",
          },
        ],
        ctx,
        out
      );
    } else if (result.score > hi) {
      emitRule(
        "cmp-balance",
        [
          {
            severity: "warning",
            body: `VME balance score ${fmtNum(result.score)} at ${centroidDesc} exceeds maximum ${fmtNum(hi)}`,
            fix: "Shift focal weight onto an asymmetric axis to avoid over-centered symmetry.",
          },
        ],
        ctx,
        out
      );
    }
    return;
  }

  const strategy = ctx.resolved?.spatial?.balanceStrategy;
  const isAsymmetric =
    strategy === "asymmetric_strong_axis" ||
    strategy === "dynamic_moment_equilibrium";
  const threshold = isAsymmetric ? 0.45 : 0.72;

  if (result.score < threshold) {
    emitRule(
      "cmp-balance",
      [
        {
          severity: "warning",
          body: `VME balance score ${fmtNum(result.score)} at ${centroidDesc} is below ${fmtNum(threshold)}`,
          fix: "Counterbalance heavy corner weight with opposing visual mass or whitespace.",
        },
      ],
      ctx,
      out
    );
  }
}

function collectRailIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  const rails = alignmentRails(findings.blocks);
  const blockById = new Map<string, CompositionBlock>();
  for (const block of findings.blocks) {
    blockById.set(block.id, block);
  }

  const orphanCandidates: CandidateIssue[] = [];
  for (const orphan of rails.orphans) {
    const block = blockById.get(orphan.blockId);
    if (block !== undefined && hasException(block)) {
      continue;
    }
    orphanCandidates.push({
      severity: "error",
      body: `Block "${orphan.blockId}" at x=${fmtPx(orphan.x)} misses the ${fmtPx(orphan.neighbourPosition)} rail by ${fmtPx(orphan.distance)}`,
      fix: `Align block "${orphan.blockId}" to x=${fmtPx(orphan.neighbourPosition)} or annotate with data-art-exception.`,
    });
  }
  emitRule("cmp-orphan-edge", orphanCandidates, ctx, out);

  const n = findings.blocks.length;
  if (n >= MIN_BLOCKS_FOR_RAIL_RULES) {
    const isClassicalSwiss = ctx.resolved?.meta.posture === "classical_swiss";
    const railSeverity: IssueSeverity = isClassicalSwiss ? "error" : "warning";
    const railCandidates: CandidateIssue[] = [];
    const verticalRatio = rails.vertical.length / n;

    if (verticalRatio > MAX_VERTICAL_RAIL_RATIO) {
      railCandidates.push({
        severity: railSeverity,
        body: `Vertical alignment ratio ${fmtNum(verticalRatio)} (${rails.vertical.length} rails across ${n} blocks) exceeds ${fmtNum(MAX_VERTICAL_RAIL_RATIO)}`,
        fix: "Align block left edges to shared grid columns to reduce vertical rail count.",
      });
    }

    if (isClassicalSwiss && rails.cm > MAX_CLASSICAL_CM) {
      railCandidates.push({
        severity: "error",
        body: `Layout complexity CM=${fmtNum(rails.cm)} (${rails.vertical.length} vertical + ${rails.horizontal.length} horizontal rails across ${n} blocks) exceeds ${fmtNum(MAX_CLASSICAL_CM)} for classical_swiss`,
        fix: "Consolidate vertical and horizontal block edges onto fewer modular grid rails.",
      });
    }

    emitRule("cmp-rails", railCandidates, ctx, out);
  }

  const eligible = findings.blocks.filter((b) => !hasException(b));
  if (eligible.length >= MIN_BLOCKS_FOR_RAIL_RULES) {
    const eligibleRails = alignmentRails(eligible);
    let snappedCount = 0;
    const offRailIds: string[] = [];

    for (const rail of eligibleRails.vertical) {
      if (rail.blockIds.length >= 2) {
        snappedCount += rail.blockIds.length;
      } else {
        for (const id of rail.blockIds) {
          offRailIds.push(id);
        }
      }
    }

    const share = snappedCount / eligible.length;
    if (share < MIN_GRID_SNAP_SHARE) {
      const sampleIds = offRailIds.slice(0, 3).join(", ");
      const moreIds =
        offRailIds.length > 3 ? ` (+${offRailIds.length - 3} more)` : "";
      emitRule(
        "cmp-grid-snap",
        [
          {
            severity: "warning",
            body: `Grid snap share ${fmtNum(share)} (${snappedCount}/${eligible.length} blocks on shared vertical rails) is below ${fmtNum(MIN_GRID_SNAP_SHARE)}; off-rail: ${sampleIds}${moreIds}`,
            fix: "Snap off-rail blocks onto shared column rails or mark intentional breaks with data-art-exception.",
          },
        ],
        ctx,
        out
      );
    }
  }
}

function collectFoldCountIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  const vh = findings.viewport.height;
  if (vh <= 0) {
    return;
  }

  const ctaLimit = ctx.resolved?.pacing.maxPrimaryCtasPerViewport ?? 1;
  const ctasByFold = new Map<number, CompositionCta[]>();
  for (const cta of findings.ctas) {
    const fold = foldOf(cta.y + cta.height / 2, vh);
    const list = ctasByFold.get(fold);
    if (list !== undefined) {
      list.push(cta);
    } else {
      ctasByFold.set(fold, [cta]);
    }
  }

  const ctaCandidates: CandidateIssue[] = [];
  for (const [fold, ctas] of [...ctasByFold.entries()].sort(
    (a, b) => a[0] - b[0]
  )) {
    if (ctas.length > ctaLimit) {
      ctaCandidates.push({
        severity: "error",
        body: `Fold ${fold} has ${ctas.length} primary CTAs (${ctas.map((c) => c.id).join(", ")}), exceeding limit ${ctaLimit}`,
        fix: `Keep at most ${ctaLimit} high-emphasis filled primary CTA per viewport fold; demote secondary actions.`,
      });
    }
  }
  emitRule("cmp-primary-cta", ctaCandidates, ctx, out);

  const blocksByFold = new Map<number, CompositionBlock[]>();
  for (const block of findings.blocks) {
    const fold = foldOf(block.y + block.height / 2, vh);
    const list = blocksByFold.get(fold);
    if (list !== undefined) {
      list.push(block);
    } else {
      blocksByFold.set(fold, [block]);
    }
  }

  const chunkCandidates: CandidateIssue[] = [];
  for (const [fold, blocks] of [...blocksByFold.entries()].sort(
    (a, b) => a[0] - b[0]
  )) {
    if (blocks.length > MAX_CHUNKS_PER_FOLD) {
      const ids = blocks
        .slice(0, 5)
        .map((b) => b.id)
        .join(", ");
      const extraIds = blocks.length > 5 ? `, +${blocks.length - 5} more` : "";
      chunkCandidates.push({
        severity: "warning",
        body: `Fold ${fold} contains ${blocks.length} blocks (${ids}${extraIds}), exceeding ${MAX_CHUNKS_PER_FOLD} cognitive chunks`,
        fix: "Group related blocks into fewer top-level chunks or distribute content across folds.",
      });
    }
  }
  emitRule("cmp-chunks", chunkCandidates, ctx, out);
}

function collectFocalIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  if (!ctx.isScreen) {
    return;
  }
  const vw = findings.viewport.width;
  const vh = findings.viewport.height;
  if (vw <= 0 || vh <= 0) {
    return;
  }

  const fold0Elements = findings.elements.filter(
    (el) =>
      el.width > 0 &&
      el.height > 0 &&
      foldOf(el.y + el.height / 2, vh) === 0
  );
  if (fold0Elements.length < MIN_ELEMENTS_FOR_FOCAL) {
    return;
  }

  const { ratio, topId } = focalDominance(fold0Elements);
  const hasHeroSection = findings.sections.some(
    (s) => s.id.trim().toLowerCase() === "hero"
  );
  const isMarketingFold =
    ctx.profile === "marketing" ||
    (ctx.profile === undefined && hasHeroSection);
  const minRatio = isMarketingFold ? 2.2 : 1.6;
  const posture = ctx.resolved?.meta.posture;
  const strictErrorPosture =
    posture === "expressive_consumer" || posture === "editorial_print";

  if (strictErrorPosture && ratio < 2.0) {
    emitRule(
      "cmp-focal",
      [
        {
          severity: "error",
          body: `Fold 0 focal dominance ratio ${fmtNum(ratio)} (top element "${topId ?? "unknown"}") is below 2 for ${posture}`,
          fix: "Amplify the primary focal element via scale, contrast, or chroma so it separates clearly from peers.",
        },
      ],
      ctx,
      out
    );
  } else if (ratio < minRatio) {
    emitRule(
      "cmp-focal",
      [
        {
          severity: "warning",
          body: `Fold 0 focal dominance ratio ${fmtNum(ratio)} (top element "${topId ?? "unknown"}") is below ${fmtNum(minRatio)}`,
          fix: "Increase size, APCA contrast, or chromatic emphasis on the primary focal element.",
        },
      ],
      ctx,
      out
    );
  }
}

function collectDoubleBorderIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  const borders = findings.borders;
  if (borders.length < 2) {
    return;
  }

  const candidates: CandidateIssue[] = [];
  for (let i = 0; i < borders.length; i++) {
    const a = borders[i];
    if (a === undefined || a.width <= 0) {
      continue;
    }
    const lenA = a.end - a.start;
    if (lenA <= 0) {
      continue;
    }

    for (let j = i + 1; j < borders.length; j++) {
      const b = borders[j];
      if (b === undefined || b.width <= 0) {
        continue;
      }
      if (a.orientation !== b.orientation || a.containerId === b.containerId) {
        continue;
      }
      const lenB = b.end - b.start;
      if (lenB <= 0) {
        continue;
      }

      const gap = Math.abs(a.position - b.position);
      let severity: IssueSeverity | null = null;
      if (gap >= 1 && gap <= 3) {
        severity = "error";
      } else if (gap === 4) {
        severity = "warning";
      }
      if (severity === null) {
        continue;
      }

      const shorter = Math.min(lenA, lenB);
      const overlap = Math.max(
        0,
        Math.min(a.end, b.end) - Math.max(a.start, b.start)
      );
      if (overlap < 0.5 * shorter) {
        continue;
      }

      const axis = a.orientation === "h" ? "horizontal" : "vertical";
      candidates.push({
        severity,
        body: `Parallel ${axis} borders on "${a.containerId}" and "${b.containerId}" are ${fmtPx(gap)} apart (${fmtPx(overlap)} overlap)`,
        fix: "Collapse touching container borders into one hairline or increase spacing to at least 8px.",
      });
    }
  }

  emitRule("cmp-double-border", candidates, ctx, out);
}

function collectCoverageIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  const vw = findings.viewport.width;
  const vh = findings.viewport.height;
  if (vw <= 0 || vh <= 0 || findings.elements.length === 0) {
    return;
  }

  const foldArea = vw * vh;
  let clippedArea = 0;
  for (const el of findings.elements) {
    if (el.width <= 0 || el.height <= 0) {
      continue;
    }
    const ox = Math.max(0, Math.min(vw, el.x + el.width) - Math.max(0, el.x));
    const oy = Math.max(0, Math.min(vh, el.y + el.height) - Math.max(0, el.y));
    clippedArea += ox * oy;
  }

  const coverage = Math.min(1, clippedArea / foldArea);
  const figureGround = ctx.resolved?.spatial?.figureGround ?? "balanced_50_50";

  let lo = 0.3;
  let hi = 0.65;
  if (figureGround === "ground_dominant_open") {
    lo = 0.2;
    hi = 0.45;
  } else if (figureGround === "figure_dominant_dense") {
    lo = 0.45;
    hi = 0.75;
  }

  if (coverage < lo || coverage > hi) {
    const fix =
      coverage < lo
        ? "Increase focal element footprint or content density in fold 0 to reach the target coverage band."
        : "Open up negative space in fold 0 to bring element coverage within the target band.";
    emitRule(
      "cmp-coverage",
      [
        {
          severity: "warning",
          body: `Fold 0 element coverage ${fmtNum(coverage)} is outside ${figureGround} band [${fmtNum(lo)}, ${fmtNum(hi)}]`,
          fix,
        },
      ],
      ctx,
      out
    );
  }
}

function collectDensityCvIssues(
  findings: CompositionFindings,
  ctx: CompositionContext,
  out: Issue[]
): void {
  if (!ctx.isScreen || findings.sections.length < MIN_SECTIONS_FOR_DENSITY_CV) {
    return;
  }

  const cv = densityCv(findings.sections);
  const densityProfile = ctx.resolved?.pacing?.densityProfile;
  const explicitMinCv = ctx.resolved?.pacing?.densityAlternationMinCv;

  if (densityProfile === "compact_utility" || ctx.profile === "dashboard") {
    if (cv > MAX_DASHBOARD_DENSITY_CV) {
      emitRule(
        "cmp-density-cv",
        [
          {
            severity: "warning",
            body: `Section density CV=${fmtNum(cv)} across ${findings.sections.length} sections exceeds ${fmtNum(MAX_DASHBOARD_DENSITY_CV)}`,
            fix: "Keep dashboard section density uniform across views instead of swinging between sparse and packed panels.",
          },
        ],
        ctx,
        out
      );
    }
    return;
  }

  let minCv = 0.15;
  let severity: IssueSeverity = "warning";
  if (explicitMinCv !== undefined) {
    minCv = explicitMinCv;
    severity = "error";
  } else if (densityProfile === "spacious_editorial") {
    minCv = 0.2;
  } else if (densityProfile === "balanced" || ctx.profile === "marketing") {
    minCv = 0.15;
  }

  if (cv < minCv) {
    emitRule(
      "cmp-density-cv",
      [
        {
          severity,
          body: `Section density CV=${fmtNum(cv)} across ${findings.sections.length} sections is below ${fmtNum(minCv)}`,
          fix: "Alternate dense informational sections with open focal releases to vary vertical pacing.",
        },
      ],
      ctx,
      out
    );
  }
}

/**
 * Evaluates CMP-01, CMP-02, CMP-03, and section density alternation rules.
 */
export function compositionIssues(
  findings: CompositionFindings,
  ctx: CompositionContext
): Issue[] {
  const out: Issue[] = [];
  collectBalanceIssues(findings, ctx, out);
  collectRailIssues(findings, ctx, out);
  collectFoldCountIssues(findings, ctx, out);
  collectFocalIssues(findings, ctx, out);
  collectDoubleBorderIssues(findings, ctx, out);
  collectCoverageIssues(findings, ctx, out);
  collectDensityCvIssues(findings, ctx, out);
  return out;
}
