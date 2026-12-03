import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DesignStore } from "../storage.js";
import { CRAFTED_FIXTURES, FLAWED_FIXTURES } from "./craft-fixtures.js";
import { renderTarget } from "./render.js";

const realChromium = { retry: 2, timeout: 60_000 };
const CRAFT_RULE_PREFIXES = ["spa-", "typ-", "srf-"] as const;

function isCraftError(issue: { rule: string; severity: string }): boolean {
  return (
    issue.severity === "error" &&
    CRAFT_RULE_PREFIXES.some((prefix) => issue.rule.startsWith(prefix))
  );
}

describe("renderTarget craft calibration (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-craft-cal-")
    );
    store = new DesignStore(tempDir);
    await store.writeProject({
      name: "Craft Calibration",
      platforms: ["web"],
      stage: "screens",
      inspiration: [],
    });
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it.each(CRAFTED_FIXTURES)(
    "crafted $id ($posture) yields zero spa-/typ-/srf- errors",
    async ({ id, html }) => {
      await store.upsertScreen({
        id,
        name: id,
        html,
        components: [],
      });

      const result = await renderTarget(store, {
        target: { kind: "screen", id },
        viewports: ["desktop", "mobile"],
        theme: "light",
      });

      const craftErrors = result.issues.filter(isCraftError);
      expect(
        craftErrors,
        craftErrors.length > 0
          ? `Unexpected craft errors on ${id}:\n${JSON.stringify(craftErrors, null, 2)}`
          : undefined
      ).toEqual([]);
    }
  );

  it.each(FLAWED_FIXTURES)(
    "flawed $id ($posture) reports $expectRule error",
    async ({ id, expectRule, html }) => {
      await store.upsertScreen({
        id,
        name: id,
        html,
        components: [],
      });

      const result = await renderTarget(store, {
        target: { kind: "screen", id },
        viewports: ["desktop", "mobile"],
        theme: "light",
      });

      const matching = result.issues.filter(
        (i) => i.rule === expectRule && i.severity === "error"
      );
      expect(
        matching.length,
        `Expected error ${expectRule} on ${id}, got:\n${JSON.stringify(result.issues, null, 2)}`
      ).toBeGreaterThanOrEqual(1);
    }
  );
});
