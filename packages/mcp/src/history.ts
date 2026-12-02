import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { z } from "zod";
import { stableStringify } from "./guardrails-hash.js";
import { diffTokens, type TokenDiff } from "./token-diff.js";

export type CheckpointReason =
  | "manual"
  | "auto-before-patch"
  | "auto-before-rollback"
  | "auto-before-lock";

export const CheckpointReasonSchema = z.enum([
  "manual",
  "auto-before-patch",
  "auto-before-rollback",
  "auto-before-lock",
]);

export const CheckpointManifestSchema = z.object({
  version: z.literal(1),
  id: z.string(),
  label: z.string(),
  reason: CheckpointReasonSchema,
  createdAt: z.string(),
  parent: z.string().nullable(),
  files: z.record(z.string(), z.string()),
  references: z.array(z.string()),
});

export interface CheckpointManifest {
  version: 1;
  id: string;
  label: string;
  reason: CheckpointReason;
  createdAt: string;
  parent: string | null;
  files: Record<string, string>;
  references: string[];
}

export interface CheckpointOptions {
  label: string;
  reason: CheckpointReason;
}

export interface CheckpointResult {
  manifest: CheckpointManifest;
  unchanged: boolean;
}

export interface RestorePlan {
  write: string[];
  remove: string[];
  unchanged: string[];
}

export interface RestoreOptions {
  exclude?: readonly string[];
}

export interface CheckpointDiff {
  added: string[];
  removed: string[];
  changed: string[];
  tokens: TokenDiff | null;
}

const VALID_CHECKPOINT_ID = /^[A-Za-z0-9._-]+$/;
const TRACKED_SKIP_DIRS = new Set([".history", "renders", "inspiration", "node_modules"]);
const REFERENCED_SKIP_DIRS = new Set([".history", "node_modules"]);

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function sha256Hex(data: Uint8Array | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

function assertValidCheckpointId(id: string): void {
  if (!VALID_CHECKPOINT_ID.test(id) || id === "." || id === "..") {
    throw new Error(`Invalid checkpoint id: ${id}`);
  }
}

async function writeAtomic(filePath: string, data: string | Uint8Array): Promise<void> {
  const dir = path.dirname(filePath);
  await fsPromises.mkdir(dir, { recursive: true });
  const tempPath = path.join(dir, `.tmp.${crypto.randomUUID()}`);
  try {
    await fsPromises.writeFile(tempPath, data);
    await fsPromises.rename(tempPath, filePath);
  } catch (err: unknown) {
    await fsPromises.rm(tempPath, { force: true }).catch(() => {});
    throw err;
  }
}

async function writeAtomicJson(filePath: string, data: unknown): Promise<void> {
  await writeAtomic(filePath, JSON.stringify(data, null, 2) + "\n");
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

async function readDirEntries(dir: string) {
  try {
    return await fsPromises.readdir(dir, { withFileTypes: true });
  } catch (err: unknown) {
    if (isNodeError(err) && err.code === "ENOENT") {
      return null;
    }
    throw err;
  }
}

function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export class HistoryStore {
  readonly designDir: string;

  constructor(designDir: string) {
    this.designDir = path.resolve(designDir);
  }

  private get historyDir(): string {
    return path.join(this.designDir, ".history");
  }

  private get objectsDir(): string {
    return path.join(this.historyDir, "objects");
  }

  private get checkpointsDir(): string {
    return path.join(this.historyDir, "checkpoints");
  }

  private objectPath(hash: string): string {
    return path.join(this.objectsDir, hash.slice(0, 2), `${hash}.json`);
  }

  private resolveSafeDesignPath(relPath: string): string {
    if (!relPath || path.isAbsolute(relPath) || relPath.includes("\\")) {
      throw new Error(`Invalid design path: ${relPath}`);
    }
    const resolved = path.resolve(this.designDir, relPath);
    const relative = path.relative(this.designDir, resolved);
    if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
      throw new Error(`Path escapes designDir: ${relPath}`);
    }
    const firstSegment = relative.split(path.sep)[0];
    if (firstSegment === ".history") {
      throw new Error(`Refusing to touch .history path: ${relPath}`);
    }
    return resolved;
  }

  private async walkDesignDir(
    skipDirs: ReadonlySet<string>,
    includeJson: boolean
  ): Promise<string[]> {
    const results: string[] = [];

    const walk = async (dir: string, relPrefix: string): Promise<void> => {
      const entries = await readDirEntries(dir);
      if (!entries) return;

      for (const entry of entries) {
        if (entry.isDirectory()) {
          if (skipDirs.has(entry.name)) continue;
          const nextRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
          await walk(path.join(dir, entry.name), nextRel);
        } else if (entry.isFile()) {
          if (entry.name.startsWith(".tmp.")) continue;
          const isJson = entry.name.endsWith(".json");
          if (isJson !== includeJson) continue;
          results.push(relPrefix ? `${relPrefix}/${entry.name}` : entry.name);
        }
      }
    };

    await walk(this.designDir, "");
    results.sort(compareStrings);
    return results;
  }

  async trackedFiles(): Promise<string[]> {
    return this.walkDesignDir(TRACKED_SKIP_DIRS, true);
  }

  async referencedFiles(): Promise<string[]> {
    return this.walkDesignDir(REFERENCED_SKIP_DIRS, false);
  }

  async checkpoint(options: CheckpointOptions): Promise<CheckpointResult> {
    const tracked = await this.trackedFiles();
    const files: Record<string, string> = {};
    const buffers = new Map<string, Buffer>();

    for (const relPath of tracked) {
      const fullPath = this.resolveSafeDesignPath(relPath);
      const data = await fsPromises.readFile(fullPath);
      const hash = sha256Hex(data);
      files[relPath] = hash;
      if (!buffers.has(hash)) {
        buffers.set(hash, data);
      }
    }

    const latestManifest = await this.latest();
    if (
      latestManifest &&
      stableStringify(latestManifest.files) === stableStringify(files)
    ) {
      return { manifest: latestManifest, unchanged: true };
    }

    for (const [hash, data] of buffers) {
      const objPath = this.objectPath(hash);
      let exists = true;
      try {
        await fsPromises.access(objPath);
      } catch (err: unknown) {
        if (isNodeError(err) && err.code === "ENOENT") {
          exists = false;
        } else {
          throw err;
        }
      }
      if (!exists) {
        await writeAtomic(objPath, data);
      }
    }

    const references = await this.referencedFiles();
    const createdAt = new Date().toISOString();
    const stamp = createdAt.replace(/[-:.]/g, "");
    const filesHash = sha256Hex(stableStringify(files)).slice(0, 8);
    const id = `${stamp}-${filesHash}`;

    const manifest: CheckpointManifest = CheckpointManifestSchema.parse({
      version: 1,
      id,
      label: options.label,
      reason: options.reason,
      createdAt,
      parent: latestManifest ? latestManifest.id : null,
      files,
      references,
    });

    await writeAtomicJson(path.join(this.checkpointsDir, `${id}.json`), manifest);
    return { manifest, unchanged: false };
  }

  async list(): Promise<CheckpointManifest[]> {
    const entries = await readDirEntries(this.checkpointsDir);
    if (!entries) return [];

    const manifests: CheckpointManifest[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith(".tmp.") || !entry.name.endsWith(".json")) {
        continue;
      }
      const content = await fsPromises.readFile(
        path.join(this.checkpointsDir, entry.name),
        "utf-8"
      );
      manifests.push(CheckpointManifestSchema.parse(JSON.parse(content)));
    }

    manifests.sort((a, b) => {
      const ta = Date.parse(a.createdAt);
      const tb = Date.parse(b.createdAt);
      if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) {
        return ta - tb;
      }
      const byCreated = compareStrings(a.createdAt, b.createdAt);
      if (byCreated !== 0) return byCreated;
      return compareStrings(a.id, b.id);
    });
    return manifests;
  }

  async latest(): Promise<CheckpointManifest | null> {
    const manifests = await this.list();
    return manifests.at(-1) ?? null;
  }

  async read(id: string): Promise<CheckpointManifest> {
    assertValidCheckpointId(id);
    const manifestPath = path.join(this.checkpointsDir, `${id}.json`);
    try {
      const content = await fsPromises.readFile(manifestPath, "utf-8");
      return CheckpointManifestSchema.parse(JSON.parse(content));
    } catch (err: unknown) {
      if (isNodeError(err) && err.code === "ENOENT") {
        throw new Error(`Checkpoint not found: ${id}`);
      }
      throw err;
    }
  }

  async readFiles(id: string): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    if (id === "current") {
      const tracked = await this.trackedFiles();
      for (const relPath of tracked) {
        const content = await fsPromises.readFile(
          this.resolveSafeDesignPath(relPath),
          "utf-8"
        );
        result[relPath] = content;
      }
      return result;
    }

    const manifest = await this.read(id);
    for (const [relPath, hash] of Object.entries(manifest.files)) {
      const content = await fsPromises.readFile(this.objectPath(hash), "utf-8");
      result[relPath] = content;
    }
    return result;
  }

  async planRestore(id: string, options?: RestoreOptions): Promise<RestorePlan> {
    const manifest = await this.read(id);
    return this.buildRestorePlan(manifest, options);
  }

  private async buildRestorePlan(
    manifest: CheckpointManifest,
    options?: RestoreOptions
  ): Promise<RestorePlan> {
    const excluded = new Set(options?.exclude ?? []);
    const write: string[] = [];
    const unchanged: string[] = [];
    const remove: string[] = [];

    for (const [relPath, expectedHash] of Object.entries(manifest.files)) {
      if (excluded.has(relPath)) {
        unchanged.push(relPath);
        continue;
      }
      const targetPath = this.resolveSafeDesignPath(relPath);
      try {
        const liveBytes = await fsPromises.readFile(targetPath);
        if (sha256Hex(liveBytes) === expectedHash) {
          unchanged.push(relPath);
        } else {
          write.push(relPath);
        }
      } catch (err: unknown) {
        if (isNodeError(err) && err.code === "ENOENT") {
          write.push(relPath);
        } else {
          throw err;
        }
      }
    }

    const liveTracked = await this.trackedFiles();
    for (const relPath of liveTracked) {
      if (!Object.hasOwn(manifest.files, relPath)) {
        if (excluded.has(relPath)) {
          unchanged.push(relPath);
        } else {
          remove.push(relPath);
        }
      }
    }

    write.sort(compareStrings);
    remove.sort(compareStrings);
    unchanged.sort(compareStrings);
    return { write, remove, unchanged };
  }

  async restore(id: string, options?: RestoreOptions): Promise<RestorePlan> {
    const manifest = await this.read(id);
    const plan = await this.buildRestorePlan(manifest, options);

    // Preload all objects and validate all target paths before mutating the workspace.
    const writes: Array<{ targetPath: string; bytes: Buffer }> = [];
    for (const relPath of plan.write) {
      if (!relPath.endsWith(".json")) {
        throw new Error(`Refusing to restore non-JSON path: ${relPath}`);
      }
      const targetPath = this.resolveSafeDesignPath(relPath);
      const hash = manifest.files[relPath];
      if (!hash) {
        throw new Error(`Missing hash for ${relPath} in checkpoint ${id}`);
      }
      const bytes = await fsPromises.readFile(this.objectPath(hash));
      writes.push({ targetPath, bytes });
    }

    const removals: string[] = [];
    for (const relPath of plan.remove) {
      if (!relPath.endsWith(".json")) continue;
      removals.push(this.resolveSafeDesignPath(relPath));
    }

    for (const item of writes) {
      await writeAtomic(item.targetPath, item.bytes);
    }
    for (const targetPath of removals) {
      await fsPromises.rm(targetPath, { force: true });
    }

    return plan;
  }

  private async loadSnapshot(target: string): Promise<{
    hashes: Record<string, string>;
    readText: (relPath: string) => Promise<string>;
  }> {
    if (target === "current") {
      const tracked = await this.trackedFiles();
      const hashes: Record<string, string> = {};
      const contents: Record<string, string> = {};
      for (const relPath of tracked) {
        const bytes = await fsPromises.readFile(this.resolveSafeDesignPath(relPath));
        hashes[relPath] = sha256Hex(bytes);
        contents[relPath] = bytes.toString("utf-8");
      }
      return {
        hashes,
        readText: async (relPath: string) => contents[relPath] ?? "",
      };
    }

    const manifest = await this.read(target);
    return {
      hashes: manifest.files,
      readText: async (relPath: string) => {
        const hash = manifest.files[relPath];
        if (!hash) {
          throw new Error(`Missing ${relPath} in checkpoint ${target}`);
        }
        return fsPromises.readFile(this.objectPath(hash), "utf-8");
      },
    };
  }

  async diff(from: string, to: string): Promise<CheckpointDiff> {
    const [fromSnap, toSnap] = await Promise.all([
      this.loadSnapshot(from),
      this.loadSnapshot(to),
    ]);

    const added: string[] = [];
    const removed: string[] = [];
    const changed: string[] = [];

    for (const [relPath, toHash] of Object.entries(toSnap.hashes)) {
      const fromHash = fromSnap.hashes[relPath];
      if (fromHash === undefined) {
        added.push(relPath);
      } else if (fromHash !== toHash) {
        changed.push(relPath);
      }
    }

    for (const relPath of Object.keys(fromSnap.hashes)) {
      if (!Object.hasOwn(toSnap.hashes, relPath)) {
        removed.push(relPath);
      }
    }

    added.sort(compareStrings);
    removed.sort(compareStrings);
    changed.sort(compareStrings);

    let tokens: TokenDiff | null = null;
    if (changed.includes("tokens.json")) {
      try {
        const [beforeRaw, afterRaw] = await Promise.all([
          fromSnap.readText("tokens.json"),
          toSnap.readText("tokens.json"),
        ]);
        const beforeObj = parseJsonObject(beforeRaw);
        const afterObj = parseJsonObject(afterRaw);
        if (beforeObj && afterObj) {
          tokens = diffTokens(
            beforeObj as Parameters<typeof diffTokens>[0],
            afterObj as Parameters<typeof diffTokens>[1]
          );
        }
      } catch {
        tokens = null;
      }
    }

    return { added, removed, changed, tokens };
  }
}
