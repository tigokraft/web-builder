import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type { UploadsFile } from "@design-agent/rules";
import { UploadsFileSchema } from "@design-agent/rules";
import type { DesignStore } from "../storage.js";

export function uploadsPath(store: DesignStore): string {
  return path.join(store.designDir, "fonts", "uploads.json");
}

export async function readUploads(store: DesignStore): Promise<UploadsFile> {
  try {
    const raw = await fsPromises.readFile(uploadsPath(store), "utf-8");
    return UploadsFileSchema.parse(JSON.parse(raw));
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, uploads: [] };
    throw err;
  }
}

export async function writeUploads(store: DesignStore, file: UploadsFile): Promise<void> {
  const validated = UploadsFileSchema.parse(file);
  validated.uploads.sort((a, b) => a.id.localeCompare(b.id));
  await fsPromises.mkdir(path.dirname(uploadsPath(store)), { recursive: true });
  await fsPromises.writeFile(uploadsPath(store), JSON.stringify(validated, null, 2) + "\n", "utf-8");
}
