import { flattenTokens } from "@design-agent/rules";
import type { TokensFile } from "@design-agent/rules";
import { stableStringify } from "./guardrails-hash.js";

export interface TokenGroupChange {
  group: string;
  paths: string[];
}

export interface TokenDiff {
  added: TokenGroupChange[];
  changed: TokenGroupChange[];
  removed: TokenGroupChange[];
  totalTokens: number;
}

export function tokenGroup(path: string): string {
  return path.split(".").slice(0, 2).join(".");
}

function groupPaths(paths: string[]): TokenGroupChange[] {
  const groups = new Map<string, string[]>();
  for (const p of paths) {
    const key = tokenGroup(p);
    const list = groups.get(key);
    if (list) list.push(p);
    else groups.set(key, [p]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([group, list]) => ({ group, paths: list.sort() }));
}

export function diffTokens(
  before: TokensFile | null | undefined,
  after: TokensFile
): TokenDiff {
  const prev = new Map<string, string>();
  for (const t of before ? flattenTokens(before) : []) {
    prev.set(t.path, stableStringify(t.token));
  }
  const next = new Map<string, string>();
  for (const t of flattenTokens(after)) {
    next.set(t.path, stableStringify(t.token));
  }
  const added: string[] = [];
  const changed: string[] = [];
  const removed: string[] = [];
  for (const [p, v] of next) {
    const old = prev.get(p);
    if (old === undefined) added.push(p);
    else if (old !== v) changed.push(p);
  }
  for (const p of prev.keys()) {
    if (!next.has(p)) removed.push(p);
  }
  return {
    added: groupPaths(added),
    changed: groupPaths(changed),
    removed: groupPaths(removed),
    totalTokens: next.size,
  };
}

function describeGroups(groups: TokenGroupChange[]): string {
  return groups.map((g) => `${g.group} (${g.paths.length})`).join(", ");
}

function countPaths(groups: TokenGroupChange[]): number {
  return groups.reduce((n, g) => n + g.paths.length, 0);
}

export function formatTokenDiff(diff: TokenDiff, replace: boolean): string {
  const lines: string[] = [];
  if (diff.removed.length > 0) {
    lines.push(
      `WARNING: replace removed ${countPaths(diff.removed)} tokens: ${describeGroups(diff.removed)}. Re-add them with tokens_set if this was not intended.`
    );
  }
  const list = (g: TokenGroupChange[]) =>
    g.length > 0 ? describeGroups(g) : "none";
  lines.push(
    `Tokens ${replace ? "replaced" : "merged"}. Added: ${list(diff.added)}. Changed: ${list(diff.changed)}. Removed: ${list(diff.removed)}. Total tokens: ${diff.totalTokens}.`
  );
  return lines.join("\n");
}
