import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { LandingHistoryEntry } from "@design-agent/rules";
import {
  defaultLandingHistoryPath,
  readLandingHistory,
  upsertLandingHistory,
} from "./landing-history.js";

describe("landing-history", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-history-test-")
    );
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  const sampleEntry: LandingHistoryEntry = {
    project: "/path/to/project-a",
    kind: "software",
    parts: {
      hero: "ui-full",
      nav: "bar-left",
      footer: "columns",
      close: "action-band",
      rhythm: "alternating",
      button: "solid-pill",
    },
    dealtAt: "2026-11-19T10:00:00.000Z",
  };

  it("defaultLandingHistoryPath honors XDG_CACHE_HOME or falls back to home .cache", () => {
    const originalXdg = process.env["XDG_CACHE_HOME"];
    try {
      process.env["XDG_CACHE_HOME"] = "/custom/cache";
      expect(defaultLandingHistoryPath()).toBe(
        path.join("/custom/cache", "design-agent", "landing-history.json")
      );

      delete process.env["XDG_CACHE_HOME"];
      expect(defaultLandingHistoryPath()).toBe(
        path.join(os.homedir(), ".cache", "design-agent", "landing-history.json")
      );
    } finally {
      if (originalXdg !== undefined) {
        process.env["XDG_CACHE_HOME"] = originalXdg;
      } else {
        delete process.env["XDG_CACHE_HOME"];
      }
    }
  });

  it("missing file gives empty", async () => {
    const missingPath = path.join(tempDir, "nonexistent", "landing-history.json");
    const entries = await readLandingHistory(missingPath);
    expect(entries).toEqual([]);
  });

  it("corrupt file gives empty", async () => {
    const filePath = path.join(tempDir, "corrupt.json");
    await fsPromises.writeFile(filePath, "{ not valid json @@@", "utf-8");
    const entries = await readLandingHistory(filePath);
    expect(entries).toEqual([]);

    await fsPromises.writeFile(
      filePath,
      JSON.stringify({ entries: "not an array" }),
      "utf-8"
    );
    expect(await readLandingHistory(filePath)).toEqual([]);

    await fsPromises.writeFile(filePath, "", "utf-8");
    expect(await readLandingHistory(filePath)).toEqual([]);
  });

  it("upsert replaces the same project and keeps others", async () => {
    const filePath = path.join(tempDir, "history.json");

    const entryA: LandingHistoryEntry = {
      ...sampleEntry,
      project: "/path/to/project-a",
    };
    const entryB: LandingHistoryEntry = {
      ...sampleEntry,
      project: "/path/to/project-b",
      parts: { ...sampleEntry.parts, hero: "split-ui" },
    };

    await upsertLandingHistory(filePath, entryA);
    await upsertLandingHistory(filePath, entryB);

    let entries = await readLandingHistory(filePath);
    expect(entries).toHaveLength(2);
    expect(
      entries.find((e) => e.project === "/path/to/project-a")?.parts.hero
    ).toBe("ui-full");
    expect(
      entries.find((e) => e.project === "/path/to/project-b")?.parts.hero
    ).toBe("split-ui");

    const entryAUpdated: LandingHistoryEntry = {
      ...entryA,
      parts: { ...entryA.parts, hero: "ui-detail" },
      dealtAt: "2026-11-19T11:00:00.000Z",
    };
    await upsertLandingHistory(filePath, entryAUpdated);

    entries = await readLandingHistory(filePath);
    expect(entries).toHaveLength(2);
    expect(
      entries.find((e) => e.project === "/path/to/project-a")?.parts.hero
    ).toBe("ui-detail");
    expect(
      entries.find((e) => e.project === "/path/to/project-a")?.dealtAt
    ).toBe("2026-11-19T11:00:00.000Z");
    expect(
      entries.find((e) => e.project === "/path/to/project-b")?.parts.hero
    ).toBe("split-ui");
  });

  it("creates directories", async () => {
    const nestedPath = path.join(
      tempDir,
      "deep",
      "nested",
      "dir",
      "landing-history.json"
    );
    await upsertLandingHistory(nestedPath, sampleEntry);

    const entries = await readLandingHistory(nestedPath);
    expect(entries).toEqual([sampleEntry]);
  });
});
