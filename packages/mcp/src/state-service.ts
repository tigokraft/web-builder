import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import {
  ProposalSchema,
  StateFileSchema,
  approveNodes,
  buildDesignGraph,
  descendants,
  lockNodes,
  lockedImpact,
  markInReview,
  nodesForGate,
  reconcileState,
  unlockNodes,
  type Component,
  type DesignGraph,
  type DesignNodeKind,
  type DesignNodeState,
  type DesignScreenSnapshot,
  type DesignSnapshot,
  type Hypothesis,
  type NodeLock,
  type Proposal,
  type ReconcileResult,
  type ReviewGate,
  type StateFile,
  type TokensFile,
} from "@design-agent/rules";
import type { HistoryStore } from "./history.js";
import type { DesignStore } from "./storage.js";

export interface ExpandedNodeIds {
  ids: string[];
  unknown: string[];
}

export interface ImpactResult {
  changed: string[];
  lockedImpact: string[];
  proposedGraph: DesignGraph;
}

export interface LockResult {
  ids: string[];
  checkpointId: string;
}

export interface DesignNodeInfo {
  id: string;
  kind: DesignNodeKind;
  state: DesignNodeState;
  lock?: NodeLock;
  upstream: string[];
}

export interface ProposalHypothesisInput {
  statement: string;
  predicts: string;
  evidence: string[];
  targets: string[];
}

export interface AddProposalInput {
  feedback: string;
  commentIds?: string[];
  hypotheses: ProposalHypothesisInput[];
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJsonOrUndefined(raw: string | undefined): unknown {
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

function parseJsonOrNull(raw: string | undefined): unknown | null {
  const parsed = parseJsonOrUndefined(raw);
  return parsed === undefined ? null : parsed;
}

function isDirectScreenPath(relPath: string): boolean {
  if (!relPath.startsWith("screens/") || !relPath.endsWith(".json")) {
    return false;
  }
  const rest = relPath.slice("screens/".length);
  return rest.length > ".json".length && !rest.includes("/");
}

function serializeState(state: StateFile): string {
  return JSON.stringify(state, null, 2) + "\n";
}

function omitStateJson(files: Record<string, string>): Record<string, string> {
  if (!Object.hasOwn(files, "state.json")) {
    return files;
  }
  const copy = { ...files };
  delete copy["state.json"];
  return copy;
}

export function sha256Hex(text: string): string {
  return crypto.createHash("sha256").update(text, "utf-8").digest("hex");
}

export function snapshotFromFiles(files: Record<string, string>): DesignSnapshot {
  const parsedGuardrails = parseJsonOrUndefined(files["guardrails.json"]);
  const direction =
    parsedGuardrails !== undefined && parsedGuardrails !== null
      ? {
          guardrails: parsedGuardrails,
          artDirection: parseJsonOrNull(files["art-direction.json"]),
          landing: parseJsonOrNull(files["landing.json"]),
        }
      : null;

  const fonts = parseJsonOrNull(files["fonts.json"]);

  const parsedTokens = parseJsonOrUndefined(files["tokens.json"]);
  const tokens: TokensFile | null = isPlainObject(parsedTokens)
    ? (parsedTokens as TokensFile)
    : null;

  const parsedComponents = parseJsonOrUndefined(files["components.json"]);
  const rawComponents =
    isPlainObject(parsedComponents) && Array.isArray(parsedComponents.components)
      ? parsedComponents.components
      : [];
  const components: Component[] = [];
  for (const entry of rawComponents) {
    if (!isPlainObject(entry) || typeof entry.id !== "string") {
      continue;
    }
    const hasStringTokens =
      Array.isArray(entry.tokens) &&
      entry.tokens.every((tokenPath) => typeof tokenPath === "string");
    if (hasStringTokens) {
      components.push(entry as unknown as Component);
    } else {
      const normalizedTokens = Array.isArray(entry.tokens)
        ? entry.tokens.filter((tokenPath): tokenPath is string => typeof tokenPath === "string")
        : [];
      components.push({
        ...entry,
        tokens: normalizedTokens,
      } as unknown as Component);
    }
  }

  const screens: DesignScreenSnapshot[] = [];
  const screenPaths = Object.keys(files).filter(isDirectScreenPath).sort(compareStrings);
  for (const relPath of screenPaths) {
    const parsedScreen = parseJsonOrUndefined(files[relPath]);
    if (
      !isPlainObject(parsedScreen) ||
      typeof parsedScreen.id !== "string" ||
      typeof parsedScreen.html !== "string"
    ) {
      continue;
    }
    const screenComponents = Array.isArray(parsedScreen.components)
      ? parsedScreen.components.filter((id): id is string => typeof id === "string")
      : [];
    screens.push({
      id: parsedScreen.id,
      html: parsedScreen.html,
      components: screenComponents,
    });
  }

  return {
    direction,
    fonts,
    tokens,
    components,
    screens,
  };
}

export class DesignStateService {
  readonly store: DesignStore;
  readonly history: HistoryStore;
  private readonly now: () => string;

  constructor(
    store: DesignStore,
    history: HistoryStore,
    now: () => string = () => new Date().toISOString()
  ) {
    this.store = store;
    this.history = history;
    this.now = now;
  }

  private get statePath(): string {
    return path.join(this.store.designDir, "state.json");
  }

  async readState(): Promise<StateFile | null> {
    let raw: string;
    try {
      raw = await fsPromises.readFile(this.statePath, "utf-8");
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        return null;
      }
      throw err;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(raw) as unknown;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Invalid state.json: ${message}`);
    }

    const result = StateFileSchema.safeParse(parsed);
    if (!result.success) {
      const details = result.error.issues
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join(", ");
      throw new Error(`Invalid state.json: ${details}`);
    }
    return result.data;
  }

  async writeState(state: StateFile): Promise<void> {
    const dir = path.dirname(this.statePath);
    await fsPromises.mkdir(dir, { recursive: true });
    const tempPath = path.join(dir, `.tmp.${crypto.randomUUID()}`);
    try {
      await fsPromises.writeFile(tempPath, serializeState(state), "utf-8");
      await fsPromises.rename(tempPath, this.statePath);
    } catch (err: unknown) {
      await fsPromises.rm(tempPath, { force: true }).catch(() => {});
      throw err;
    }
  }

  async currentFiles(): Promise<Record<string, string>> {
    return this.history.readFiles("current");
  }

  graphFor(files: Record<string, string>): DesignGraph {
    return buildDesignGraph(snapshotFromFiles(files), sha256Hex);
  }

  async sync(): Promise<ReconcileResult> {
    const [prev, files] = await Promise.all([
      this.readState(),
      this.currentFiles(),
    ]);
    const graph = this.graphFor(files);
    const result = reconcileState(prev, graph, this.now());
    const nextSerialized = serializeState(result.state);
    const prevSerialized = prev === null ? null : serializeState(prev);
    if (nextSerialized !== prevSerialized) {
      await this.writeState(result.state);
    }
    return result;
  }

  expandIds(graph: DesignGraph, ids: readonly string[]): ExpandedNodeIds {
    const resolved = new Set<string>();
    const unknown = new Set<string>();
    const graphIds = Object.keys(graph.nodes);

    for (const id of ids) {
      if (!Object.hasOwn(graph.nodes, id)) {
        unknown.add(id);
        continue;
      }
      resolved.add(id);
      if (id.startsWith("screen:")) {
        const screenId = id.slice("screen:".length);
        const sectionPrefix = `section:${screenId}#`;
        for (const nodeId of graphIds) {
          if (nodeId.startsWith(sectionPrefix)) {
            resolved.add(nodeId);
          }
        }
      }
    }

    return {
      ids: [...resolved].sort(compareStrings),
      unknown: [...unknown].sort(compareStrings),
    };
  }

  private computeImpact(
    syncedState: StateFile,
    currentGraph: DesignGraph,
    proposedGraph: DesignGraph
  ): ImpactResult {
    const changed: string[] = [];
    for (const [id, proposedNode] of Object.entries(proposedGraph.nodes)) {
      const currentNode = currentGraph.nodes[id];
      if (!currentNode || currentNode.hash !== proposedNode.hash) {
        changed.push(id);
      }
    }
    for (const id of Object.keys(currentGraph.nodes)) {
      if (!Object.hasOwn(proposedGraph.nodes, id)) {
        changed.push(id);
      }
    }

    const lockedImpact: string[] = [];
    for (const [id, stateNode] of Object.entries(syncedState.nodes)) {
      if (stateNode.state !== "approved_locked") {
        continue;
      }
      const currentNode = currentGraph.nodes[id];
      const proposedNode = proposedGraph.nodes[id];
      if (
        !proposedNode ||
        !currentNode ||
        currentNode.hash !== proposedNode.hash ||
        currentNode.effectiveHash !== proposedNode.effectiveHash
      ) {
        lockedImpact.push(id);
      }
    }

    changed.sort(compareStrings);
    lockedImpact.sort(compareStrings);
    return { changed, lockedImpact, proposedGraph };
  }

  async impactOf(overrides: Record<string, string | null>): Promise<ImpactResult> {
    const synced = await this.sync();
    const current = omitStateJson(await this.currentFiles());
    const proposed: Record<string, string> = { ...current };
    for (const [relPath, content] of Object.entries(overrides)) {
      if (relPath === "state.json") {
        continue;
      }
      if (content === null) {
        delete proposed[relPath];
      } else {
        proposed[relPath] = content;
      }
    }
    return this.computeImpact(
      synced.state,
      this.graphFor(current),
      this.graphFor(proposed)
    );
  }

  lockedRefusal(impact: Pick<ImpactResult, "lockedImpact">): string | null {
    if (impact.lockedImpact.length === 0) {
      return null;
    }
    return `Refused: this change touches locked nodes: ${impact.lockedImpact.join(", ")}. Ask the user before proceeding, then use patch_scoped with unlockApproved true or scope_lock action unlock.`;
  }

  async impactOfFilesSnapshot(files: Record<string, string>): Promise<ImpactResult> {
    const synced = await this.sync();
    const current = omitStateJson(await this.currentFiles());
    const proposed = omitStateJson(files);
    return this.computeImpact(
      synced.state,
      this.graphFor(current),
      this.graphFor(proposed)
    );
  }

  async markGateInReview(gate: ReviewGate): Promise<string[]> {
    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());
    const ids = nodesForGate(graph, gate);
    const nextState = markInReview(synced.state, ids, this.now());
    await this.writeState(nextState);
    return ids;
  }

  async approveGate(gate: ReviewGate): Promise<string[]> {
    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());
    const ids = nodesForGate(graph, gate);
    const nextState = approveNodes(synced.state, graph, ids, this.now());
    await this.writeState(nextState);
    return ids;
  }

  async lock(
    ids: readonly string[],
    reason: string,
    by: NodeLock["by"]
  ): Promise<LockResult> {
    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());
    const expanded = this.expandIds(graph, ids);
    if (expanded.unknown.length > 0) {
      throw new Error(`Unknown node id(s): ${expanded.unknown.join(", ")}`);
    }
    const checkpoint = await this.history.checkpoint({
      reason: "auto-before-lock",
      label: `lock: ${expanded.ids.join(", ")}`,
    });
    const nextState = lockNodes(
      synced.state,
      graph,
      expanded.ids,
      reason,
      by,
      this.now()
    );
    await this.writeState(nextState);
    return {
      ids: expanded.ids,
      checkpointId: checkpoint.manifest.id,
    };
  }

  async unlock(ids: readonly string[]): Promise<LockResult> {
    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());
    const expanded = this.expandIds(graph, ids);
    if (expanded.unknown.length > 0) {
      throw new Error(`Unknown node id(s): ${expanded.unknown.join(", ")}`);
    }
    const checkpoint = await this.history.checkpoint({
      reason: "auto-before-lock",
      label: `unlock: ${expanded.ids.join(", ")}`,
    });
    const nextState = unlockNodes(synced.state, expanded.ids, this.now());
    await this.writeState(nextState);
    return {
      ids: expanded.ids,
      checkpointId: checkpoint.manifest.id,
    };
  }

  async nodes(): Promise<DesignNodeInfo[]> {
    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());
    const result: DesignNodeInfo[] = [];

    for (const id of Object.keys(synced.state.nodes).sort(compareStrings)) {
      const stateNode = synced.state.nodes[id];
      if (!stateNode) continue;
      const graphNode = graph.nodes[id];
      const upstream = graphNode
        ? [...graphNode.upstream]
        : Object.keys(stateNode.upstream).sort(compareStrings);
      result.push({
        id,
        kind: stateNode.kind,
        state: stateNode.state,
        ...(stateNode.lock ? { lock: { ...stateNode.lock } } : {}),
        upstream,
      });
    }

    return result;
  }

  async addProposal(input: AddProposalInput): Promise<Proposal> {
    if (input.feedback.trim().length === 0) {
      throw new Error("Proposal feedback must not be empty.");
    }
    if (input.hypotheses.length < 2 || input.hypotheses.length > 3) {
      throw new Error("Proposal must contain 2 or 3 hypotheses.");
    }

    const seenStatements = new Set<string>();
    const seenTargets = new Set<string>();
    for (const hyp of input.hypotheses) {
      const normalizedStatement = hyp.statement.trim().toLowerCase();
      if (!normalizedStatement) {
        throw new Error("Hypothesis statement must not be empty.");
      }
      if (seenStatements.has(normalizedStatement)) {
        throw new Error("The hypotheses must be distinct: duplicate statement.");
      }
      seenStatements.add(normalizedStatement);

      if (hyp.targets.length === 0) {
        throw new Error("Hypothesis targets must not be empty.");
      }
      const sortedTargets = [...new Set(hyp.targets)].sort(compareStrings);
      const targetKey = JSON.stringify(sortedTargets);
      if (seenTargets.has(targetKey)) {
        throw new Error("The hypotheses must be distinct: duplicate target set.");
      }
      seenTargets.add(targetKey);
    }

    const synced = await this.sync();
    const graph = this.graphFor(await this.currentFiles());

    const builtHypotheses: Hypothesis[] = [];
    for (const hyp of input.hypotheses) {
      const expanded = this.expandIds(graph, hyp.targets);
      if (expanded.unknown.length > 0) {
        throw new Error(`Unknown node id(s): ${expanded.unknown.join(", ")}`);
      }
      const desc = descendants(graph, expanded.ids);
      const blastRadius = [...new Set([...expanded.ids, ...desc])].sort(
        compareStrings
      );
      const locked = lockedImpact(synced.state, graph, expanded.ids);
      builtHypotheses.push({
        statement: hyp.statement,
        predicts: hyp.predicts,
        evidence: [...hyp.evidence],
        targets: [...hyp.targets],
        blastRadius,
        lockedImpact: locked,
      });
    }

    const createdAt = this.now();
    const stamp = createdAt.replace(/[-:.]/g, "");
    const hex = crypto.randomBytes(3).toString("hex");
    const proposal = ProposalSchema.parse({
      id: `prop-${stamp}-${hex}`,
      createdAt,
      feedback: input.feedback,
      commentIds: [...(input.commentIds ?? [])],
      hypotheses: builtHypotheses,
      status: "pending",
    });

    const nextState: StateFile = {
      ...synced.state,
      proposals: [...synced.state.proposals, proposal],
    };
    await this.writeState(nextState);
    return proposal;
  }

  async getProposal(id: string): Promise<Proposal | null> {
    const state = await this.readState();
    if (!state) return null;
    return state.proposals.find((p) => p.id === id) ?? null;
  }

  async markProposalApplied(
    id: string,
    chosen: number,
    quote: string
  ): Promise<Proposal> {
    const state = await this.readState();
    if (!state) {
      throw new Error(`Proposal not found: ${id}`);
    }
    const index = state.proposals.findIndex((p) => p.id === id);
    const existing = index >= 0 ? state.proposals[index] : undefined;
    if (!existing) {
      throw new Error(`Proposal not found: ${id}`);
    }
    if (existing.status !== "pending") {
      throw new Error(`Proposal "${id}" is already ${existing.status}.`);
    }
    if (
      !Number.isInteger(chosen) ||
      chosen < 0 ||
      chosen >= existing.hypotheses.length
    ) {
      throw new Error(
        `Invalid hypothesis index ${chosen} for proposal "${id}".`
      );
    }
    if (quote.trim().length === 0) {
      throw new Error("Confirmation quote must not be empty.");
    }
    const at = this.now();
    const updated: Proposal = ProposalSchema.parse({
      ...existing,
      status: "applied",
      chosen,
      confirmation: {
        quote,
        at,
      },
      appliedAt: at,
    });
    const nextProposals = [...state.proposals];
    nextProposals[index] = updated;
    await this.writeState({
      ...state,
      proposals: nextProposals,
    });
    return updated;
  }

  async dismissProposal(id: string): Promise<Proposal> {
    const state = await this.readState();
    if (!state) {
      throw new Error(`Proposal not found: ${id}`);
    }
    const index = state.proposals.findIndex((p) => p.id === id);
    const existing = index >= 0 ? state.proposals[index] : undefined;
    if (!existing) {
      throw new Error(`Proposal not found: ${id}`);
    }
    if (existing.status !== "pending") {
      throw new Error(`Proposal "${id}" is already ${existing.status}.`);
    }
    const updated: Proposal = ProposalSchema.parse({
      ...existing,
      status: "dismissed",
    });
    const nextProposals = [...state.proposals];
    nextProposals[index] = updated;
    await this.writeState({
      ...state,
      proposals: nextProposals,
    });
    return updated;
  }
}
