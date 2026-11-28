import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { LANDING_PLANS } from "./landing.js";
import { LANDING_PARTS } from "./landing-parts.js";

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

function tableOptionIds(fromLines: string[]): string[] {
  const ids: string[] = [];
  let inTable = false;
  for (const line of fromLines) {
    const text = line.trim();
    if (text.startsWith("|")) {
      inTable = true;
      const cells = text.split("|").slice(1, -1).map((cell) => cell.trim());
      const first = cells[0] ?? "";
      if (!first.startsWith("`")) continue;
      ids.push(first.replaceAll("`", ""));
    } else if (inTable) {
      break;
    } else if (text.startsWith("## ") || text.startsWith("### ")) {
      break;
    }
  }
  return ids;
}

function heroOptionIds(kind: string): string[] {
  const kindIndex = lines.findIndex((line) => line.trim() === `## ${kind}`);
  expect(kindIndex, `heading ## ${kind}`).toBeGreaterThanOrEqual(0);
  const nextKindIndex = lines.findIndex(
    (line, idx) => idx > kindIndex && line.trim().startsWith("## ")
  );
  const kindLines = lines.slice(
    kindIndex,
    nextKindIndex === -1 ? undefined : nextKindIndex
  );
  const heroHeadingIndex = kindLines.findIndex(
    (line) => line.trim() === "### Hero options"
  );
  expect(
    heroHeadingIndex,
    `heading ### Hero options under ## ${kind}`
  ).toBeGreaterThanOrEqual(0);
  return tableOptionIds(kindLines.slice(heroHeadingIndex + 1));
}

function dealtPartOptionIds(part: string): string[] {
  const dealtIndex = lines.findIndex(
    (line) => line.trim() === "## Dealt parts"
  );
  expect(dealtIndex, "heading ## Dealt parts").toBeGreaterThanOrEqual(0);
  const nextSectionIndex = lines.findIndex(
    (line, idx) => idx > dealtIndex && line.trim().startsWith("## ")
  );
  const dealtLines = lines.slice(
    dealtIndex,
    nextSectionIndex === -1 ? undefined : nextSectionIndex
  );
  const partHeadingIndex = dealtLines.findIndex(
    (line) => line.trim() === `### ${part}`
  );
  expect(
    partHeadingIndex,
    `heading ### ${part} inside ## Dealt parts`
  ).toBeGreaterThanOrEqual(0);
  return tableOptionIds(dealtLines.slice(partHeadingIndex + 1));
}

describe("landing.md", () => {
  for (const [kind, plan] of Object.entries(LANDING_PLANS)) {
    it(`lists the ${kind} plan in code order`, () => {
      expect(tableRows(kind)).toEqual(
        plan.map((section) => ({ id: section.id, required: section.required }))
      );
    });
  }

  for (const [kind, options] of Object.entries(LANDING_PARTS.hero)) {
    it(`lists the ${kind} hero options in code order`, () => {
      expect(heroOptionIds(kind)).toEqual(options.map((option) => option.id));
    });
  }

  const SHARED_PARTS = ["nav", "footer", "close", "rhythm", "button"] as const;
  for (const part of SHARED_PARTS) {
    it(`lists the ${part} options in code order`, () => {
      expect(dealtPartOptionIds(part)).toEqual(
        LANDING_PARTS[part].map((option) => option.id)
      );
    });
  }
});
