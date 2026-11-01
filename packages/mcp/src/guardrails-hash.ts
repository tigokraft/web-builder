import * as crypto from "node:crypto";
import type { GuardrailsFile } from "@design-agent/rules";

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

export function guardrailsHash(guardrails: GuardrailsFile): string {
  const json = stableStringify(guardrails);
  return crypto.createHash("sha256").update(json).digest("hex").slice(0, 16);
}
