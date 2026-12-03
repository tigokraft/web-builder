import type {
  CanvasSelection,
  CanvasState,
  CanvasView,
  Comment,
  CommentTriage,
  DecisionRecord,
  DesignNode,
} from "./types";

export const TRIAGE_ORDER = ["do", "try", "consider"] as const;

export type BadgeTone = "neutral" | "accent" | "warning" | "positive";

export interface NodeBadge {
  label: string;
  tone: BadgeTone;
  title: string;
}

export interface TriageGroup<T extends Pick<Comment, "triage"> = Comment> {
  triage: CommentTriage | null;
  label: string;
  comments: T[];
}

export interface NodeNavigationTarget {
  view: CanvasView;
  selection: CanvasSelection;
}

/** Maps a canvas view and frame id to its design-state node id, or null if unmapped. */
export function nodeIdFor(
  view: CanvasView | string,
  frameId: string
): string | null {
  if (!frameId) return null;
  if (view === "kit") return `component:${frameId}`;
  if (view === "screens") return `screen:${frameId}`;
  return null;
}

/** Looks up a design node by id from the current canvas state. */
export function nodeFor(
  state: CanvasState | null | undefined,
  id: string | null | undefined
): DesignNode | null {
  if (!state?.designState?.nodes || !id) return null;
  return state.designState.nodes.find((n) => n.id === id) ?? null;
}

/** Returns the display label, visual tone, and explanatory tooltip for a design node. */
export function badgeFor(
  node: Pick<DesignNode, "state" | "lock">
): NodeBadge {
  switch (node.state) {
    case "approved_locked": {
      const reason = node.lock?.reason?.trim();
      return {
        label: "Locked",
        tone: "accent",
        title: reason ? reason : "Protected anchor",
      };
    }
    case "approved":
      return {
        label: "Approved",
        tone: "positive",
        title: "Approved",
      };
    case "in_review":
      return {
        label: "In review",
        tone: "neutral",
        title: "Waiting for review",
      };
    case "stale_upstream_changed":
      return {
        label: "Stale",
        tone: "warning",
        title: "Something upstream changed after this was approved or edited",
      };
    case "draft":
    default:
      return {
        label: "Draft",
        tone: "neutral",
        title: "Draft",
      };
  }
}

/** Returns all section design nodes belonging to the given screen id. */
export function sectionNodesOf(
  state: CanvasState | null | undefined,
  screenId: string
): DesignNode[] {
  if (!state?.designState?.nodes || !screenId) return [];
  const prefix = `section:${screenId}#`;
  return state.designState.nodes.filter(
    (n) => n.kind === "section" && n.id.startsWith(prefix)
  );
}

/** Display label for a comment triage bucket. */
export function triageLabel(triage: CommentTriage | null | undefined): string {
  switch (triage) {
    case "do":
      return "DO";
    case "try":
      return "TRY";
    case "consider":
      return "CONSIDER";
    default:
      return "Untriaged";
  }
}

/** Critical Response Process description for a triage level. */
export function triageDescription(triage: CommentTriage): string {
  switch (triage) {
    case "do":
      return "DO: must change";
    case "try":
      return "TRY: worth an experiment";
    case "consider":
      return "CONSIDER: optional thought";
  }
}

/** Groups comments in DO, TRY, CONSIDER, then Untriaged order, omitting empty groups. */
export function groupByTriage<T extends Pick<Comment, "triage">>(
  comments: readonly T[]
): TriageGroup<T>[] {
  const buckets = new Map<CommentTriage | null, T[]>([
    ["do", []],
    ["try", []],
    ["consider", []],
    [null, []],
  ]);

  for (const comment of comments) {
    const key: CommentTriage | null = comment.triage ?? null;
    const list = buckets.get(key) ?? buckets.get(null)!;
    list.push(comment);
  }

  const order: Array<CommentTriage | null> = [...TRIAGE_ORDER, null];
  const groups: TriageGroup<T>[] = [];
  for (const key of order) {
    const list = buckets.get(key);
    if (list && list.length > 0) {
      groups.push({
        triage: key,
        label: triageLabel(key),
        comments: list,
      });
    }
  }
  return groups;
}

/** Resolves a component or screen design node id to its canvas view and selection. */
export function nodeTargetFor(nodeId: string): NodeNavigationTarget | null {
  if (nodeId.startsWith("component:")) {
    const id = nodeId.slice("component:".length);
    return id ? { view: "kit", selection: { kind: "component", id } } : null;
  }
  if (nodeId.startsWith("screen:")) {
    const id = nodeId.slice("screen:".length);
    return id ? { view: "screens", selection: { kind: "screen", id } } : null;
  }
  return null;
}

/** Returns decisions ordered newest first by createdAt. */
export function sortDecisionsNewestFirst(
  decisions: readonly DecisionRecord[]
): DecisionRecord[] {
  return [...decisions].reverse().sort((a, b) => {
    const timeA = Date.parse(a.createdAt);
    const timeB = Date.parse(b.createdAt);
    if (!Number.isNaN(timeA) && !Number.isNaN(timeB) && timeA !== timeB) {
      return timeB - timeA;
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt > b.createdAt ? -1 : 1;
    }
    return 0;
  });
}
