import type { BranchSummary, CanvasState } from "./types";

export interface BranchColumn {
  id: string;
  isCurrent: boolean;
  label: string;
  rationale: string;
  probability: number | null;
  createdAt: string | null;
  cssVars: string;
}

function compareCreatedAt(a: BranchSummary, b: BranchSummary): number {
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  if (a.id !== b.id) {
    return a.id < b.id ? -1 : 1;
  }
  return 0;
}

/** Formats a branch probability (0..1) as a rounded percentage string. */
export function formatProbability(
  probability: number | null | undefined
): string {
  if (
    probability === null ||
    probability === undefined ||
    !Number.isFinite(probability)
  ) {
    return "";
  }
  const clamped = Math.min(1, Math.max(0, probability));
  return `${Math.round(clamped * 100)}%`;
}

/** Builds the ordered columns for BranchCompare: Current first, then branches by createdAt. */
export function columnsFor(
  state: CanvasState | null | undefined
): BranchColumn[] {
  if (!state) return [];

  const current: BranchColumn = {
    id: "current",
    isCurrent: true,
    label: "Current",
    rationale: "",
    probability: null,
    createdAt: null,
    cssVars: state.cssVars,
  };

  const sortedBranches = [...(state.branches ?? [])].sort(compareCreatedAt);
  const branchColumns: BranchColumn[] = sortedBranches.map((branch) => ({
    id: branch.id,
    isCurrent: false,
    label: branch.label,
    rationale: branch.rationale,
    probability: branch.probability,
    createdAt: branch.createdAt,
    cssVars: branch.cssVars,
  }));

  return [current, ...branchColumns];
}
