import * as crypto from "node:crypto";
import type { ComponentsFile, TokensFile } from "@design-agent/rules";
import type { Screen } from "../storage.js";

export type RenderTargetKind = "kit" | "component" | "screen";

function stableStringify(value: unknown): string {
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

export function versionHash(
  kind: RenderTargetKind,
  id: string | undefined,
  tokens: TokensFile | null,
  components: ComponentsFile,
  screens: Screen[]
): string {
  let payload: unknown;

  if (kind === "kit") {
    const sortedComponents = [...components.components]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((c) => ({
        id: c.id,
        html: c.html,
        states: c.states,
        tokens: c.tokens,
      }));
    payload = {
      kind: "kit",
      tokens,
      components: sortedComponents,
    };
  } else if (kind === "component") {
    if (!id) {
      throw new Error("Component id is required for versionHash");
    }
    const comp = components.components.find((c) => c.id === id);
    if (!comp) {
      throw new Error(`Component "${id}" does not exist`);
    }
    payload = {
      kind: "component",
      tokens,
      component: comp,
    };
  } else if (kind === "screen") {
    if (!id) {
      throw new Error("Screen id is required for versionHash");
    }
    const screen = screens.find((s) => s.id === id);
    if (!screen) {
      throw new Error(`Screen "${id}" does not exist`);
    }
    const compMap = new Map(components.components.map((c) => [c.id, c]));
    const listedComponentIds = Array.from(new Set(screen.components)).sort();
    const listedComponents = listedComponentIds.map((cid) => ({
      id: cid,
      html: compMap.get(cid)?.html ?? "",
    }));
    payload = {
      kind: "screen",
      tokens,
      html: screen.html,
      components: listedComponents,
    };
  } else {
    throw new Error(`Unknown render target kind: "${String(kind)}"`);
  }

  const json = stableStringify(payload);
  return crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
}
