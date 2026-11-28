import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANDING_PLANS } from "./landing.js";

const doc = readFileSync(
  fileURLToPath(new URL("../../../skill/references/landing.md", import.meta.url)),
  "utf8"
);
const lines = doc.split("\n");

function tableRows(kind: string): { id: string; required: boolean }[] {
  const start = lines.findIndex((line) => line.trim() === `## ${kind}`);
  expect(start, `heading ## ${kind}`).toBeGreaterThanOrEqual(0);
  const rows: { id: string; required: boolean }[] = [];
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (text.startsWith("|")) {
      inTable = true;
      const cells = text.split("|").slice(1, -1).map((cell) => cell.trim());
      const first = cells[0] ?? "";
      if (!first.startsWith("`")) continue;
      rows.push({ id: first.replaceAll("`", ""), required: cells[1] === "yes" });
    } else if (inTable) {
      break;
    } else if (text.startsWith("## ")) {
      break;
    }
  }
  return rows;
}

describe("landing.md", () => {
  for (const [kind, plan] of Object.entries(LANDING_PLANS)) {
    it(`lists the ${kind} plan in code order`, () => {
      expect(tableRows(kind)).toEqual(
        plan.map((section) => ({ id: section.id, required: section.required }))
      );
    });
  }
});
