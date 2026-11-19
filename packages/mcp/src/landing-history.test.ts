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

  it("defaultLandingHistoryPath honors XDG_CACHE_HOME only when it is an absolute path", () => {
    const originalXdg = process.env["XDG_CACHE_HOME"];
    try {
      process.env["XDG_CACHE_HOME"] = "/custom/cache";
      expect(defaultLandingHistoryPath()).toBe(
        path.join("/custom/cache", "design-agent", "landing-history.json")
      );

      process.env["XDG_CACHE_HOME"] = "relative/cache";
      expect(defaultLandingHistoryPath()).toBe(
        path.join(os.homedir(), ".cache", "design-agent", "landing-history.json")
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

  it("upsert rethrows non-missing read errors such as when the history path is a directory", async () => {
    const dirPath = path.join(tempDir, "history-directory");
    await fsPromises.mkdir(dirPath);

    expect(await readLandingHistory(dirPath)).toEqual([]);
    await expect(upsertLandingHistory(dirPath, sampleEntry)).rejects.toThrow();
  });

  it("removes stale locks older than 10 seconds", async () => {
    const filePath = path.join(tempDir, "stale-lock-history.json");
    const lockPath = `${filePath}.lock`;
    await fsPromises.writeFile(lockPath, "old-lock", "utf-8");
    const pastTime = (Date.now() - 15_000) / 1000;
    await fsPromises.utimes(lockPath, pastTime, pastTime);

    const result = await upsertLandingHistory(filePath, sampleEntry);
    expect(result).toHaveLength(1);
    expect(result[0]?.project).toBe(sampleEntry.project);

    await expect(fsPromises.stat(lockPath)).rejects.toThrow();
  });

  it("two concurrent upserts for different projects are both kept", async () => {
    const filePath = path.join(tempDir, "concurrent-history.json");
    const entryA: LandingHistoryEntry = {
      ...sampleEntry,
      project: "/path/to/project-concurrent-a",
      dealtAt: "2026-11-19T10:00:00.000Z",
    };
    const entryB: LandingHistoryEntry = {
      ...sampleEntry,
      project: "/path/to/project-concurrent-b",
      dealtAt: "2026-11-19T10:05:00.000Z",
    };

    await Promise.all([
      upsertLandingHistory(filePath, entryA),
      upsertLandingHistory(filePath, entryB),
    ]);

    const entries = await readLandingHistory(filePath);
    expect(entries).toHaveLength(2);
    expect(entries.map((e) => e.project).sort()).toEqual([
      "/path/to/project-concurrent-a",
      "/path/to/project-concurrent-b",
    ]);
  });

  it("caps history at the 200 most recent entries by dealtAt", async () => {
    const filePath = path.join(tempDir, "capped-history.json");
    const baseTime = new Date("2026-01-01T00:00:00.000Z").getTime();
    const initialEntries: LandingHistoryEntry[] = Array.from(
      { length: 200 },
      (_, i) => ({
        project: `/path/to/project-${i}`,
        kind: "software" as const,
        parts: sampleEntry.parts,
        dealtAt: new Date(baseTime + i * 1000).toISOString(),
      })
    );

    await fsPromises.writeFile(
      filePath,
      JSON.stringify({ entries: initialEntries }),
      "utf-8"
    );

    const newEntry: LandingHistoryEntry = {
      project: "/path/to/project-new",
      kind: "software",
      parts: sampleEntry.parts,
      dealtAt: new Date(baseTime + 201 * 1000).toISOString(),
    };

    const updated = await upsertLandingHistory(filePath, newEntry);
    expect(updated).toHaveLength(200);
    expect(updated.some((e) => e.project === "/path/to/project-0")).toBe(false);
    expect(updated.some((e) => e.project === "/path/to/project-new")).toBe(true);
    expect(updated[0]?.project).toBe("/path/to/project-new");
  });
});
