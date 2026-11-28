import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { z } from "zod";
import {
  LandingHistoryEntrySchema,
  LandingHistoryFileSchema,
  type LandingHistoryEntry,
} from "@design-agent/rules";

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

export function defaultLandingHistoryPath(): string {
  const xdg = process.env["XDG_CACHE_HOME"];
  const base =
    xdg && path.isAbsolute(xdg) ? xdg : path.join(os.homedir(), ".cache");
  return path.join(base, "design-agent", "landing-history.json");
}

async function readHistoryForUpsert(
  filePath: string
): Promise<LandingHistoryEntry[]> {
  let content: string;
  try {
    content = await fsPromises.readFile(filePath, "utf-8");
  } catch (err: unknown) {
    if (isNodeError(err) && err.code === "ENOENT") {
      return [];
    }
    throw err;
  }

  try {
    const json: unknown = JSON.parse(content);
    const fileParsed = LandingHistoryFileSchema.safeParse(json);
    if (fileParsed.success) {
      return fileParsed.data.entries;
    }
    if (Array.isArray(json)) {
      const arrParsed = z.array(LandingHistoryEntrySchema).safeParse(json);
      if (arrParsed.success) {
        return arrParsed.data;
      }
    }
    return [];
  } catch {
    return [];
  }
}

export async function readLandingHistory(
  filePath: string
): Promise<LandingHistoryEntry[]> {
  try {
    return await readHistoryForUpsert(filePath);
  } catch {
    return [];
  }
}

async function acquireLock(filePath: string): Promise<() => Promise<void>> {
  const lockPath = `${filePath}.lock`;
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });

  const start = Date.now();
  const timeoutMs = 3000;
  const retryIntervalMs = 50;
  const staleMs = 10000;

  while (true) {
    try {
      await fsPromises.writeFile(lockPath, String(Date.now()), { flag: "wx" });
      return async () => {
        try {
          await fsPromises.unlink(lockPath);
        } catch {
          // ignore error removing lock
        }
      };
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "EEXIST") {
        try {
          const stat = await fsPromises.stat(lockPath);
          if (Date.now() - stat.mtimeMs > staleMs) {
            try {
              await fsPromises.unlink(lockPath);
            } catch {
              // ignore if already removed
            }
            continue;
          }
        } catch {
          // lock was removed
          continue;
        }

        if (Date.now() - start >= timeoutMs) {
          throw new Error("Landing history is locked");
        }

        await new Promise((resolve) => setTimeout(resolve, retryIntervalMs));
        if (Date.now() - start >= timeoutMs) {
          throw new Error("Landing history is locked");
        }
        continue;
      }
      throw err;
    }
  }
}

export async function upsertLandingHistory(
  filePath: string,
  entry: LandingHistoryEntry
): Promise<LandingHistoryEntry[]> {
  const validatedEntry = LandingHistoryEntrySchema.parse(entry);
  const releaseLock = await acquireLock(filePath);
  try {
    const current = await readHistoryForUpsert(filePath);
    const index = current.findIndex((e) => e.project === validatedEntry.project);
    let updated = [...current];
    if (index >= 0) {
      updated[index] = validatedEntry;
    } else {
      updated.push(validatedEntry);
    }

    updated.sort((a, b) => {
      const timeA = Date.parse(a.dealtAt);
      const timeB = Date.parse(b.dealtAt);
      if (!Number.isNaN(timeA) && !Number.isNaN(timeB)) {
        return timeB - timeA;
      }
      return b.dealtAt.localeCompare(a.dealtAt);
    });

    if (updated.length > 200) {
      updated = updated.slice(0, 200);
    }

    const fileData = { entries: updated };
    LandingHistoryFileSchema.parse(fileData);

    const dir = path.dirname(filePath);
    await fsPromises.mkdir(dir, { recursive: true });
    const content = JSON.stringify(fileData, null, 2) + "\n";
    const tempPath = path.join(dir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(tempPath, content, "utf-8");
    await fsPromises.rename(tempPath, filePath);

    return updated;
  } finally {
    await releaseLock();
  }
}
