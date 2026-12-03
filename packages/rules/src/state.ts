import { z } from "zod";
import {
  flattenTokens,
  type Component,
  type ReviewGate,
  type Token,
  type TokensFile,
} from "./schema.js";

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => (item === undefined ? "null" : stableStringify(item))).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined) {
      parts.push(`${JSON.stringify(key)}:${stableStringify(val)}`);
    }
  }
  return `{${parts.join(",")}}`;
}

export const DesignNodeKindSchema = z.enum([
  "direction",
  "fonts",
  "token-group",
  "component",
  "screen",
  "section",
]);
export type DesignNodeKind = z.infer<typeof DesignNodeKindSchema>;

export const DesignNodeStateSchema = z.enum([
  "draft",
  "in_review",
  "approved",
  "approved_locked",
  "stale_upstream_changed",
]);
export type DesignNodeState = z.infer<typeof DesignNodeStateSchema>;

export const NodeLockSchema = z.object({
  at: z.string(),
  reason: z.string().min(1),
  by: z.enum(["user", "agent"]),
});
export type NodeLock = z.infer<typeof NodeLockSchema>;

export const StateNodeSchema = z.object({
  kind: DesignNodeKindSchema,
  hash: z.string(),
  /** Records upstream effective hashes at last sync. */
  upstream: z.record(z.string(), z.string()),
  state: DesignNodeStateSchema,
  lock: NodeLockSchema.optional(),
  updatedAt: z.string(),
});
export type StateNode = z.infer<typeof StateNodeSchema>;

export const HypothesisSchema = z.object({
  statement: z.string().min(1),
  predicts: z.string().min(1),
  evidence: z.array(z.string()).min(1),
  targets: z.array(z.string()).min(1),
  blastRadius: z.array(z.string()).default([]),
  lockedImpact: z.array(z.string()).default([]),
});
export type Hypothesis = z.infer<typeof HypothesisSchema>;

export const ProposalConfirmationSchema = z.object({
  quote: z.string().min(1),
  at: z.string(),
});
export type ProposalConfirmation = z.infer<typeof ProposalConfirmationSchema>;

export const ProposalSchema = z.object({
  id: z.string(),
  createdAt: z.string(),
  feedback: z.string().min(1),
  commentIds: z.array(z.string()).default([]),
  hypotheses: z.array(HypothesisSchema).min(2).max(3),
  status: z.enum(["pending", "applied", "dismissed"]),
  chosen: z.number().int().min(0).optional(),
  confirmation: ProposalConfirmationSchema.optional(),
  appliedAt: z.string().optional(),
});
export type Proposal = z.infer<typeof ProposalSchema>;

export const StateFileSchema = z.object({
  version: z.literal(1).default(1),
  nodes: z.record(z.string(), StateNodeSchema).default({}),
  proposals: z.array(ProposalSchema).default([]),
});
export type StateFile = z.infer<typeof StateFileSchema>;

export interface GraphNode {
  id: string;
  kind: DesignNodeKind;
  hash: string;
  effectiveHash: string;
  upstream: string[];
}

export interface DesignGraph {
  nodes: Record<string, GraphNode>;
}

export interface DesignScreenSnapshot {
  id: string;
  html: string;
  components: string[];
}

export interface DesignSnapshot {
  direction: unknown | null;
  fonts: unknown | null;
  tokens: TokensFile | null;
  components: Component[];
  screens: DesignScreenSnapshot[];
}

export interface ExtractedSection {
  id: string;
  html: string;
}

interface SectionSpan {
  id: string;
  start: number;
  end: number;
  html: string;
}

interface ParsedTag {
  tagName: string;
  endIndex: number;
  sectionId: string | null;
}

// Matches quoted data-section attribute values in the same style as sectionIds in landing.ts.
const DATA_SECTION_ATTR_NAME = "data-section";

function parseTag(html: string, start: number): ParsedTag | null {
  if (html[start] !== "<") return null;
  const nameMatch = html.slice(start).match(/^<([a-zA-Z][a-zA-Z0-9:-]*)/);
  if (!nameMatch || !nameMatch[1]) return null;

  const tagName = nameMatch[1].toLowerCase();
  let pos = start + nameMatch[0].length;
  const len = html.length;
  let sectionId: string | null = null;

  while (pos < len) {
    while (pos < len && /\s/.test(html[pos]!)) pos++;
    if (pos >= len) break;

    const ch = html[pos]!;
    if (ch === ">") {
      pos++;
      break;
    }
    if (ch === "<") {
      break;
    }
    if (ch === "/") {
      if (html[pos + 1] === ">") {
        pos += 2;
        break;
      }
      pos++;
      continue;
    }

    const attrStart = pos;
    while (pos < len && !/[\s=/><]/.test(html[pos]!)) {
      pos++;
    }
    const attrName = html.slice(attrStart, pos).toLowerCase();
    if (attrName.length === 0) {
      pos++;
      continue;
    }

    while (pos < len && /\s/.test(html[pos]!)) pos++;
    if (pos < len && html[pos] === "=") {
      pos++;
      while (pos < len && /\s/.test(html[pos]!)) pos++;
      if (pos < len) {
        const quote = html[pos]!;
        if (quote === '"' || quote === "'") {
          pos++;
          const valStart = pos;
          while (pos < len && html[pos] !== quote) {
            pos++;
          }
          const rawVal = html.slice(valStart, pos);
          if (pos < len && html[pos] === quote) {
            pos++;
          }
          if (attrName === DATA_SECTION_ATTR_NAME && sectionId === null) {
            const trimmed = rawVal.trim();
            if (trimmed.length > 0) {
              sectionId = trimmed;
            }
          }
        } else if (quote !== ">" && quote !== "<") {
          while (pos < len && !/[\s><]/.test(html[pos]!)) {
            pos++;
          }
        }
      }
    }
  }

  return { tagName, endIndex: pos, sectionId };
}

function skipNonElementMarkup(html: string, pos: number): number | null {
  if (html.startsWith("<!--", pos)) {
    const end = html.indexOf("-->", pos + 4);
    return end === -1 ? html.length : end + 3;
  }
  if (html.startsWith("<![CDATA[", pos)) {
    const end = html.indexOf("]]>", pos + 9);
    return end === -1 ? html.length : end + 3;
  }
  if (html.startsWith("<!", pos) || html.startsWith("<?", pos)) {
    const end = html.indexOf(">", pos + 2);
    return end === -1 ? html.length : end + 1;
  }
  return null;
}

function skipRawTextElement(html: string, tagName: string, afterStartTag: number): number {
  const closeRegex = new RegExp(`</\\s*${tagName}\\s*>`, "i");
  const match = html.slice(afterStartTag).match(closeRegex);
  if (match && match.index !== undefined) {
    return afterStartTag + match.index + match[0].length;
  }
  return html.length;
}

function findMatchingEndIndex(
  html: string,
  targetTag: string,
  afterStartTag: number
): number {
  let depth = 1;
  let pos = afterStartTag;
  const len = html.length;

  while (pos < len) {
    const nextLt = html.indexOf("<", pos);
    if (nextLt === -1) {
      return len;
    }

    const skipped = skipNonElementMarkup(html, nextLt);
    if (skipped !== null) {
      pos = skipped;
      continue;
    }

    if (html.startsWith("</", nextLt)) {
      const endMatch = html.slice(nextLt).match(/^<\/([a-zA-Z][a-zA-Z0-9:-]*)\s*>/);
      if (endMatch && endMatch[1]) {
        if (endMatch[1].toLowerCase() === targetTag) {
          depth--;
          if (depth === 0) {
            return nextLt + endMatch[0].length;
          }
        }
        pos = nextLt + endMatch[0].length;
        continue;
      }
      pos = nextLt + 2;
      continue;
    }

    const startTag = parseTag(html, nextLt);
    if (startTag) {
      if (
        (startTag.tagName === "script" || startTag.tagName === "style") &&
        targetTag !== startTag.tagName
      ) {
        pos = skipRawTextElement(html, startTag.tagName, startTag.endIndex);
        continue;
      }
      if (startTag.tagName === targetTag) {
        depth++;
      }
      pos = startTag.endIndex;
      continue;
    }

    pos = nextLt + 1;
  }

  return len;
}

function scanSectionSpans(html: string): SectionSpan[] {
  const spans: SectionSpan[] = [];
  let pos = 0;
  const len = html.length;

  while (pos < len) {
    const nextLt = html.indexOf("<", pos);
    if (nextLt === -1) break;

    const skipped = skipNonElementMarkup(html, nextLt);
    if (skipped !== null) {
      pos = skipped;
      continue;
    }

    if (html.startsWith("</", nextLt)) {
      const endGt = html.indexOf(">", nextLt + 2);
      pos = endGt === -1 ? len : endGt + 1;
      continue;
    }

    const startTag = parseTag(html, nextLt);
    if (!startTag) {
      pos = nextLt + 1;
      continue;
    }

    if (startTag.sectionId !== null) {
      const end = findMatchingEndIndex(html, startTag.tagName, startTag.endIndex);
      spans.push({
        id: startTag.sectionId,
        start: nextLt,
        end,
        html: html.slice(nextLt, end),
      });
      pos = end;
      continue;
    }

    if (startTag.tagName === "script" || startTag.tagName === "style") {
      pos = skipRawTextElement(html, startTag.tagName, startTag.endIndex);
      continue;
    }

    pos = startTag.endIndex;
  }

  return spans;
}

export function extractSections(html: string): ExtractedSection[] {
  return scanSectionSpans(html).map(({ id, html: sectionHtml }) => ({
    id,
    html: sectionHtml,
  }));
}

export function stripSections(html: string): string {
  const spans = scanSectionSpans(html);
  if (spans.length === 0) return html;

  let result = "";
  let cursor = 0;
  for (const span of spans) {
    result += html.slice(cursor, span.start);
    cursor = span.end;
  }
  result += html.slice(cursor);
  return result;
}

export function tokenGroupOf(path: string): string {
  return path.split(".").slice(0, 2).join(".");
}

export function cssVarRefs(
  html: string,
  varToPath: ReadonlyMap<string, string>
): string[] {
  const paths = new Set<string>();
  const varRegex = /(?<![\w-])var\(\s*(--[^\s,)]+)/g;
  for (const match of html.matchAll(varRegex)) {
    const varName = match[1];
    if (!varName) continue;
    const tokenPath = varToPath.get(varName);
    if (tokenPath !== undefined) {
      paths.add(tokenPath);
    }
  }
  return [...paths].sort();
}

function dedupeSorted(ids: Iterable<string>): string[] {
  return [...new Set(ids)].sort();
}

function tokenVarName(path: string): string {
  return `--${path.replace(/\./g, "-")}`;
}

function collectHtmlUpstreams(
  html: string,
  componentIds: readonly string[],
  varToPath: ReadonlyMap<string, string>,
  nodes: Record<string, GraphNode>
): string[] {
  const upstream: string[] = [];
  for (const compId of componentIds) {
    const nodeId = `component:${compId}`;
    if (nodes[nodeId]) {
      upstream.push(nodeId);
    }
  }
  for (const tokenPath of cssVarRefs(html, varToPath)) {
    const groupId = `tokens:${tokenGroupOf(tokenPath)}`;
    if (nodes[groupId]) {
      upstream.push(groupId);
    }
  }
  return dedupeSorted(upstream);
}

function computeEffectiveHash(
  ownHash: string,
  upstream: readonly string[],
  nodes: Record<string, GraphNode>,
  hash: (text: string) => string
): string {
  const sortedUp = [...upstream].sort();
  const pairs: Array<[string, string]> = [];
  for (const upId of sortedUp) {
    const upNode = nodes[upId];
    if (upNode) {
      pairs.push([upId, upNode.effectiveHash]);
    }
  }
  return hash(stableStringify([ownHash, pairs]));
}

export function buildDesignGraph(
  snapshot: DesignSnapshot,
  hash: (text: string) => string
): DesignGraph {
  const nodes: Record<string, GraphNode> = {};

  const hasDirection =
    snapshot.direction !== null && snapshot.direction !== undefined;
  if (hasDirection) {
    const ownHash = hash(stableStringify(snapshot.direction));
    nodes["direction"] = {
      id: "direction",
      kind: "direction",
      hash: ownHash,
      effectiveHash: computeEffectiveHash(ownHash, [], nodes, hash),
      upstream: [],
    };
  }

  const hasFonts = snapshot.fonts !== null && snapshot.fonts !== undefined;
  if (hasFonts) {
    const ownHash = hash(stableStringify(snapshot.fonts));
    const upstream = hasDirection ? ["direction"] : [];
    nodes["fonts"] = {
      id: "fonts",
      kind: "fonts",
      hash: ownHash,
      effectiveHash: computeEffectiveHash(ownHash, upstream, nodes, hash),
      upstream,
    };
  }

  const varToPath = new Map<string, string>();
  if (snapshot.tokens !== null && snapshot.tokens !== undefined) {
    const flattened = flattenTokens(snapshot.tokens);
    const groups = new Map<string, Array<[string, Token]>>();

    for (const item of flattened) {
      varToPath.set(tokenVarName(item.path), item.path);
      const group = tokenGroupOf(item.path);
      const list = groups.get(group);
      if (list) {
        list.push([item.path, item.token]);
      } else {
        groups.set(group, [[item.path, item.token]]);
      }
    }

    for (const [group, entries] of groups) {
      const sortedPairs = [...entries].sort(([a], [b]) =>
        a < b ? -1 : a > b ? 1 : 0
      );
      const upstream: string[] = [];
      if (hasDirection) upstream.push("direction");
      if (
        hasFonts &&
        (group.startsWith("font") || group.startsWith("typography"))
      ) {
        upstream.push("fonts");
      }
      const dedupedUpstream = dedupeSorted(upstream);
      const id = `tokens:${group}`;
      const ownHash = hash(stableStringify(sortedPairs));
      nodes[id] = {
        id,
        kind: "token-group",
        hash: ownHash,
        effectiveHash: computeEffectiveHash(ownHash, dedupedUpstream, nodes, hash),
        upstream: dedupedUpstream,
      };
    }
  }

  for (const comp of snapshot.components) {
    const id = `component:${comp.id}`;
    const upstream: string[] = [];
    for (const tokenPath of comp.tokens) {
      const groupId = `tokens:${tokenGroupOf(tokenPath)}`;
      if (nodes[groupId]) {
        upstream.push(groupId);
      }
    }
    const dedupedUpstream = dedupeSorted(upstream);
    const ownHash = hash(stableStringify(comp));
    nodes[id] = {
      id,
      kind: "component",
      hash: ownHash,
      effectiveHash: computeEffectiveHash(ownHash, dedupedUpstream, nodes, hash),
      upstream: dedupedUpstream,
    };
  }

  for (const screen of snapshot.screens) {
    const sections = extractSections(screen.html);
    if (sections.length === 0) {
      const id = `screen:${screen.id}`;
      const ownHash = hash(screen.html);
      const upstream = collectHtmlUpstreams(
        screen.html,
        screen.components,
        varToPath,
        nodes
      );
      nodes[id] = {
        id,
        kind: "screen",
        hash: ownHash,
        effectiveHash: computeEffectiveHash(ownHash, upstream, nodes, hash),
        upstream,
      };
      continue;
    }

    const sectionCounts = new Map<string, number>();
    for (const sec of sections) {
      const count = (sectionCounts.get(sec.id) ?? 0) + 1;
      sectionCounts.set(sec.id, count);
      let suffixId = count === 1 ? sec.id : `${sec.id}-${count}`;
      let nodeId = `section:${screen.id}#${suffixId}`;
      let extra = count;
      while (nodes[nodeId]) {
        extra++;
        suffixId = `${sec.id}-${extra}`;
        nodeId = `section:${screen.id}#${suffixId}`;
      }
      const ownHash = hash(sec.html);
      const upstream = collectHtmlUpstreams(
        sec.html,
        screen.components,
        varToPath,
        nodes
      );
      nodes[nodeId] = {
        id: nodeId,
        kind: "section",
        hash: ownHash,
        effectiveHash: computeEffectiveHash(ownHash, upstream, nodes, hash),
        upstream,
      };
    }

    const stripped = stripSections(screen.html);
    const screenNodeId = `screen:${screen.id}`;
    const screenOwnHash = hash(stripped);
    const screenUpstream = collectHtmlUpstreams(
      stripped,
      screen.components,
      varToPath,
      nodes
    );
    nodes[screenNodeId] = {
      id: screenNodeId,
      kind: "screen",
      hash: screenOwnHash,
      effectiveHash: computeEffectiveHash(
        screenOwnHash,
        screenUpstream,
        nodes,
        hash
      ),
      upstream: screenUpstream,
    };
  }

  return { nodes };
}

function currentUpstreamHashes(
  graph: DesignGraph,
  node: GraphNode
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const upId of node.upstream) {
    const upNode = graph.nodes[upId];
    if (upNode) {
      result[upId] = upNode.effectiveHash;
    }
  }
  return result;
}

function hasUpstreamChanged(
  recorded: Record<string, string>,
  current: Record<string, string>
): boolean {
  const currentKeys = Object.keys(current);
  const recordedKeys = Object.keys(recorded);
  if (currentKeys.length !== recordedKeys.length) {
    return true;
  }
  for (const key of currentKeys) {
    if (recorded[key] !== current[key]) {
      return true;
    }
  }
  return false;
}

function cloneStateNode(node: StateNode): StateNode {
  return {
    kind: node.kind,
    hash: node.hash,
    upstream: { ...node.upstream },
    state: node.state,
    ...(node.lock ? { lock: { ...node.lock } } : {}),
    updatedAt: node.updatedAt,
  };
}

function cloneProposal(proposal: Proposal): Proposal {
  return {
    ...proposal,
    commentIds: [...proposal.commentIds],
    hypotheses: proposal.hypotheses.map((h) => ({
      ...h,
      evidence: [...h.evidence],
      targets: [...h.targets],
      blastRadius: [...h.blastRadius],
      lockedImpact: [...h.lockedImpact],
    })),
    ...(proposal.confirmation
      ? { confirmation: { ...proposal.confirmation } }
      : {}),
  };
}

function cloneNodesRecord(
  nodes: Record<string, StateNode>
): Record<string, StateNode> {
  const copy: Record<string, StateNode> = {};
  for (const [id, node] of Object.entries(nodes)) {
    copy[id] = cloneStateNode(node);
  }
  return copy;
}

export interface ReconcileResult {
  state: StateFile;
  added: string[];
  changed: string[];
  stale: string[];
  removed: string[];
  lockedChanged: string[];
  lockedStale: string[];
}

export function reconcileState(
  prev: StateFile | null,
  graph: DesignGraph,
  now: string
): ReconcileResult {
  const nextNodes: Record<string, StateNode> = {};
  const added: string[] = [];
  const changed: string[] = [];
  const stale: string[] = [];
  const removed: string[] = [];
  const lockedChanged: string[] = [];
  const lockedStale: string[] = [];

  for (const [id, graphNode] of Object.entries(graph.nodes)) {
    const prevNode = prev?.nodes[id];
    const currUp = currentUpstreamHashes(graph, graphNode);

    if (!prevNode) {
      nextNodes[id] = {
        kind: graphNode.kind,
        hash: graphNode.hash,
        upstream: currUp,
        state: "draft",
        updatedAt: now,
      };
      added.push(id);
      continue;
    }

    if (prevNode.hash !== graphNode.hash) {
      if (prevNode.state === "approved_locked") {
        nextNodes[id] = {
          kind: graphNode.kind,
          hash: graphNode.hash,
          upstream: currUp,
          state: "approved_locked",
          ...(prevNode.lock ? { lock: { ...prevNode.lock } } : {}),
          updatedAt: now,
        };
        lockedChanged.push(id);
      } else {
        nextNodes[id] = {
          kind: graphNode.kind,
          hash: graphNode.hash,
          upstream: currUp,
          state: "draft",
          updatedAt: now,
        };
        changed.push(id);
      }
      continue;
    }

    if (hasUpstreamChanged(prevNode.upstream, currUp)) {
      if (prevNode.state === "approved_locked") {
        nextNodes[id] = cloneStateNode(prevNode);
        lockedStale.push(id);
      } else if (prevNode.state === "stale_upstream_changed") {
        nextNodes[id] = cloneStateNode(prevNode);
      } else {
        nextNodes[id] = {
          kind: prevNode.kind,
          hash: prevNode.hash,
          upstream: { ...prevNode.upstream },
          state: "stale_upstream_changed",
          ...(prevNode.lock ? { lock: { ...prevNode.lock } } : {}),
          updatedAt: now,
        };
        stale.push(id);
      }
      continue;
    }

    nextNodes[id] = cloneStateNode(prevNode);
  }

  if (prev) {
    for (const id of Object.keys(prev.nodes)) {
      if (!graph.nodes[id]) {
        removed.push(id);
      }
    }
  }

  return {
    state: {
      version: 1,
      nodes: nextNodes,
      proposals: prev ? prev.proposals.map(cloneProposal) : [],
    },
    added: added.sort(),
    changed: changed.sort(),
    stale: stale.sort(),
    removed: removed.sort(),
    lockedChanged: lockedChanged.sort(),
    lockedStale: lockedStale.sort(),
  };
}

export function descendants(graph: DesignGraph, ids: string[]): string[] {
  const downstream = new Map<string, string[]>();
  for (const [nodeId, node] of Object.entries(graph.nodes)) {
    for (const upId of node.upstream) {
      const list = downstream.get(upId);
      if (list) {
        list.push(nodeId);
      } else {
        downstream.set(upId, [nodeId]);
      }
    }
  }

  const seeds = new Set(ids);
  const visited = new Set<string>();
  const queue = [...ids];
  let head = 0;

  while (head < queue.length) {
    const current = queue[head++]!;
    const children = downstream.get(current);
    if (!children) continue;
    for (const child of children) {
      if (!visited.has(child)) {
        visited.add(child);
        queue.push(child);
      }
    }
  }

  return [...visited].filter((id) => !seeds.has(id)).sort();
}

export function approveNodes(
  state: StateFile,
  graph: DesignGraph,
  ids: string[],
  now: string
): StateFile {
  const nextNodes = cloneNodesRecord(state.nodes);

  for (const id of ids) {
    const graphNode = graph.nodes[id];
    if (!graphNode) continue;

    const prevNode = nextNodes[id];
    const currUp = currentUpstreamHashes(graph, graphNode);

    if (prevNode?.state === "approved_locked") {
      const needsResync =
        prevNode.hash !== graphNode.hash ||
        hasUpstreamChanged(prevNode.upstream, currUp);
      if (needsResync) {
        nextNodes[id] = {
          kind: graphNode.kind,
          hash: graphNode.hash,
          upstream: currUp,
          state: "approved_locked",
          ...(prevNode.lock ? { lock: { ...prevNode.lock } } : {}),
          updatedAt: now,
        };
      }
    } else {
      nextNodes[id] = {
        kind: graphNode.kind,
        hash: graphNode.hash,
        upstream: currUp,
        state: "approved",
        updatedAt: now,
      };
    }
  }

  return {
    version: 1,
    nodes: nextNodes,
    proposals: state.proposals.map(cloneProposal),
  };
}

export function markInReview(
  state: StateFile,
  ids: string[],
  now: string
): StateFile {
  const nextNodes = cloneNodesRecord(state.nodes);

  for (const id of ids) {
    const node = nextNodes[id];
    if (!node) continue;
    if (node.state === "draft" || node.state === "stale_upstream_changed") {
      nextNodes[id] = {
        ...node,
        state: "in_review",
        updatedAt: now,
      };
    }
  }

  return {
    version: 1,
    nodes: nextNodes,
    proposals: state.proposals.map(cloneProposal),
  };
}

export function lockNodes(
  state: StateFile,
  graph: DesignGraph,
  ids: string[],
  reason: string,
  by: NodeLock["by"],
  now: string
): StateFile {
  const unknown = ids.filter((id) => !graph.nodes[id]);
  if (unknown.length > 0) {
    throw new Error(`Unknown node id(s): ${unknown.join(", ")}`);
  }

  const nextNodes = cloneNodesRecord(state.nodes);
  for (const id of ids) {
    const graphNode = graph.nodes[id]!;
    nextNodes[id] = {
      kind: graphNode.kind,
      hash: graphNode.hash,
      upstream: currentUpstreamHashes(graph, graphNode),
      state: "approved_locked",
      lock: {
        at: now,
        reason,
        by,
      },
      updatedAt: now,
    };
  }

  return {
    version: 1,
    nodes: nextNodes,
    proposals: state.proposals.map(cloneProposal),
  };
}

export function unlockNodes(
  state: StateFile,
  ids: string[],
  now: string
): StateFile {
  const unknown = ids.filter((id) => !state.nodes[id]);
  if (unknown.length > 0) {
    throw new Error(`Unknown node id(s): ${unknown.join(", ")}`);
  }

  const nextNodes = cloneNodesRecord(state.nodes);
  for (const id of ids) {
    const node = nextNodes[id]!;
    if (node.state === "approved_locked") {
      nextNodes[id] = {
        kind: node.kind,
        hash: node.hash,
        upstream: { ...node.upstream },
        state: "approved",
        updatedAt: now,
      };
    }
  }

  return {
    version: 1,
    nodes: nextNodes,
    proposals: state.proposals.map(cloneProposal),
  };
}

export function lockedImpact(
  state: StateFile,
  graph: DesignGraph,
  ids: string[]
): string[] {
  const impactSet = new Set<string>([...ids, ...descendants(graph, ids)]);
  return [...impactSet]
    .filter((id) => state.nodes[id]?.state === "approved_locked")
    .sort();
}

export const GATE_NODE_KINDS: Record<ReviewGate, readonly DesignNodeKind[]> = {
  guardrails: ["direction"],
  fonts: ["fonts"],
  tokens: ["token-group"],
  kit: ["component"],
  screens: ["screen", "section"],
  "icon-license": [],
};

export function nodesForGate(graph: DesignGraph, gate: ReviewGate): string[] {
  const kinds = new Set<DesignNodeKind>(GATE_NODE_KINDS[gate]);
  if (kinds.size === 0) return [];
  return Object.values(graph.nodes)
    .filter((node) => kinds.has(node.kind))
    .map((node) => node.id)
    .sort();
}
