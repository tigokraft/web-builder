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

export function defaultLandingHistoryPath(): string {
  const base = process.env["XDG_CACHE_HOME"] || path.join(os.homedir(), ".cache");
  return path.join(base, "design-agent", "landing-history.json");
}

export async function readLandingHistory(
  filePath: string
): Promise<LandingHistoryEntry[]> {
  try {
    const content = await fsPromises.readFile(filePath, "utf-8");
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

export async function upsertLandingHistory(
  filePath: string,
  entry: LandingHistoryEntry
): Promise<LandingHistoryEntry[]> {
  const validatedEntry = LandingHistoryEntrySchema.parse(entry);
  const current = await readLandingHistory(filePath);
  const index = current.findIndex((e) => e.project === validatedEntry.project);
  const updated = [...current];
  if (index >= 0) {
    updated[index] = validatedEntry;
  } else {
    updated.push(validatedEntry);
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
}
