import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CheckpointManifestSchema, HistoryStore } from "./history.js";

async function writeFileEnsuringDir(
  root: string,
  relPath: string,
  content: string | Uint8Array
): Promise<void> {
  const fullPath = path.join(root, ...relPath.split("/"));
  await fsPromises.mkdir(path.dirname(fullPath), { recursive: true });
  await fsPromises.writeFile(fullPath, content);
}

function sha256(content: string | Uint8Array): string {
  return crypto.createHash("sha256").update(content).digest("hex");
}

describe("HistoryStore", () => {
  let tempDir: string;
  let designDir: string;
  let store: HistoryStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-history-test-")
    );
    designDir = path.join(tempDir, "design");
    store = new HistoryStore(designDir);
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("returns empty results when designDir is missing", async () => {
    expect(await store.trackedFiles()).toEqual([]);
    expect(await store.referencedFiles()).toEqual([]);
    expect(await store.list()).toEqual([]);
    expect(await store.latest()).toBeNull();
    expect(await store.readFiles("current")).toEqual({});
  });

  it("checkpoint writes objects and a manifest", async () => {
    const projectJson = JSON.stringify({ name: "Demo", stage: "tokens" }, null, 2);
    const tokensJson = JSON.stringify(
      { color: { text: { primary: { $value: "#111111" } } } },
      null,
      2
    );
    await writeFileEnsuringDir(designDir, "project.json", projectJson);
    await writeFileEnsuringDir(designDir, "tokens.json", tokensJson);

    const res = await store.checkpoint({
      label: "Initial tokens",
      reason: "manual",
    });

    expect(res.unchanged).toBe(false);
    expect(CheckpointManifestSchema.parse(res.manifest)).toEqual(res.manifest);
    expect(res.manifest.version).toBe(1);
    expect(res.manifest.label).toBe("Initial tokens");
    expect(res.manifest.reason).toBe("manual");
    expect(res.manifest.parent).toBeNull();
    expect(res.manifest.id).toMatch(/^\d{8}T\d{9}Z-[0-9a-f]{8}$/);

    const projectHash = sha256(projectJson);
    const tokensHash = sha256(tokensJson);
    expect(res.manifest.files).toEqual({
      "project.json": projectHash,
      "tokens.json": tokensHash,
    });

    const projectObj = await fsPromises.readFile(
      path.join(designDir, ".history", "objects", projectHash.slice(0, 2), `${projectHash}.json`),
      "utf-8"
    );
    expect(projectObj).toBe(projectJson);

    const manifestRaw = await fsPromises.readFile(
      path.join(designDir, ".history", "checkpoints", `${res.manifest.id}.json`),
      "utf-8"
    );
    expect(JSON.parse(manifestRaw)).toEqual(res.manifest);
    expect(await store.list()).toEqual([res.manifest]);
    expect(await store.latest()).toEqual(res.manifest);
    expect(await store.read(res.manifest.id)).toEqual(res.manifest);
  });

  it("identical second checkpoint returns unchanged true and creates no new manifest", async () => {
    await writeFileEnsuringDir(designDir, "project.json", '{"name":"Demo"}');

    const first = await store.checkpoint({ label: "First", reason: "manual" });
    const second = await store.checkpoint({
      label: "Duplicate",
      reason: "auto-before-patch",
    });

    expect(second.unchanged).toBe(true);
    expect(second.manifest).toEqual(first.manifest);

    const checkpoints = await fsPromises.readdir(
      path.join(designDir, ".history", "checkpoints")
    );
    expect(checkpoints).toEqual([`${first.manifest.id}.json`]);
    expect(await store.list()).toEqual([first.manifest]);
  });

  it("changing tokens.json creates a new checkpoint whose parent is the first and whose unchanged files reuse the same object hashes", async () => {
    const projectContent = '{"name":"Demo"}';
    const tokensV1 = '{"color":{"text":{"primary":{"$value":"#111111"}}}}';
    const tokensV2 = '{"color":{"text":{"primary":{"$value":"#222222"}}}}';

    await writeFileEnsuringDir(designDir, "project.json", projectContent);
    await writeFileEnsuringDir(designDir, "tokens.json", tokensV1);
    const c1 = await store.checkpoint({ label: "v1", reason: "manual" });

    await writeFileEnsuringDir(designDir, "tokens.json", tokensV2);
    const c2 = await store.checkpoint({
      label: "v2",
      reason: "auto-before-patch",
    });

    expect(c2.unchanged).toBe(false);
    expect(c2.manifest.parent).toBe(c1.manifest.id);
    expect(c2.manifest.files["project.json"]).toBe(c1.manifest.files["project.json"]);
    expect(c2.manifest.files["tokens.json"]).not.toBe(c1.manifest.files["tokens.json"]);

    const list = await store.list();
    expect(list).toEqual([c1.manifest, c2.manifest]);
    expect(await store.latest()).toEqual(c2.manifest);
  });

  it("tracks screens/home.json while skipping renders/x.json, inspiration/a.json, .history content, node_modules and .tmp. files", async () => {
    await writeFileEnsuringDir(designDir, "screens/home.json", '{"id":"home"}');
    await writeFileEnsuringDir(designDir, "renders/x.json", '{"renders":[]}');
    await writeFileEnsuringDir(designDir, "inspiration/a.json", '{"id":"a"}');
    await writeFileEnsuringDir(designDir, "node_modules/pkg/index.json", "{}");
    await writeFileEnsuringDir(designDir, ".tmp.draft.json", "{}");
    await writeFileEnsuringDir(designDir, "screens/.tmp.pending.json", "{}");

    // Seed .history so we verify its contents are never tracked.
    await store.checkpoint({ label: "Seed", reason: "manual" });

    expect(await store.trackedFiles()).toEqual(["screens/home.json"]);
  });

  it("puts a font file under fonts/ in references only", async () => {
    await writeFileEnsuringDir(designDir, "project.json", '{"name":"Demo"}');
    await writeFileEnsuringDir(
      designDir,
      "fonts/inter.woff2",
      new Uint8Array([1, 2, 3, 4])
    );
    await writeFileEnsuringDir(
      designDir,
      "renders/home.png",
      new Uint8Array([5, 6, 7, 8])
    );
    await writeFileEnsuringDir(
      designDir,
      "inspiration/mood.png",
      new Uint8Array([9, 10])
    );
    await writeFileEnsuringDir(
      designDir,
      "fonts/.tmp.partial.woff2",
      new Uint8Array([0])
    );

    const refs = await store.referencedFiles();
    expect(refs).toEqual([
      "fonts/inter.woff2",
      "inspiration/mood.png",
      "renders/home.png",
    ]);

    const res = await store.checkpoint({ label: "With font", reason: "manual" });
    expect(res.manifest.references).toEqual([
      "fonts/inter.woff2",
      "inspiration/mood.png",
      "renders/home.png",
    ]);
    expect(Object.keys(res.manifest.files)).toEqual(["project.json"]);
  });

  it("planRestore matches what restore does, restores changed and deleted files, removes extra screens, and leaves pngs untouched", async () => {
    const projectV1 = '{"name":"Demo"}';
    const tokensV1 = '{"color":{"bg":{"$value":"#ffffff"}}}';
    const homeV1 = '{"id":"home","name":"Home"}';
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

    await writeFileEnsuringDir(designDir, "project.json", projectV1);
    await writeFileEnsuringDir(designDir, "tokens.json", tokensV1);
    await writeFileEnsuringDir(designDir, "screens/home.json", homeV1);
    await writeFileEnsuringDir(designDir, "renders/home.png", pngBytes);

    const c1 = await store.checkpoint({ label: "Baseline", reason: "manual" });

    // Mutate workspace: change tokens.json, delete screens/home.json, add screens/extra.json.
    await writeFileEnsuringDir(
      designDir,
      "tokens.json",
      '{"color":{"bg":{"$value":"#000000"}}}'
    );
    await fsPromises.rm(path.join(designDir, "screens", "home.json"));
    await writeFileEnsuringDir(designDir, "screens/extra.json", '{"id":"extra"}');

    const planned = await store.planRestore(c1.manifest.id);
    expect(planned).toEqual({
      write: ["screens/home.json", "tokens.json"],
      remove: ["screens/extra.json"],
      unchanged: ["project.json"],
    });

    const applied = await store.restore(c1.manifest.id);
    expect(applied).toEqual(planned);

    expect(
      await fsPromises.readFile(path.join(designDir, "tokens.json"), "utf-8")
    ).toBe(tokensV1);
    expect(
      await fsPromises.readFile(path.join(designDir, "screens", "home.json"), "utf-8")
    ).toBe(homeV1);
    await expect(
      fsPromises.access(path.join(designDir, "screens", "extra.json"))
    ).rejects.toThrow();

    expect(
      await fsPromises.readFile(path.join(designDir, "renders", "home.png"))
    ).toEqual(Buffer.from(pngBytes));

    const afterPlan = await store.planRestore(c1.manifest.id);
    expect(afterPlan).toEqual({
      write: [],
      remove: [],
      unchanged: ["project.json", "screens/home.json", "tokens.json"],
    });
  });

  it("planRestore and restore skip excluded paths and list them in unchanged", async () => {
    const tokensV1 = '{"color":{"bg":{"$value":"#ffffff"}}}';
    const notesV1 = '{"note":"v1"}';
    const notesV2 = '{"note":"v2"}';
    const stateContent = '{"version":1,"nodes":{},"proposals":[]}';

    await writeFileEnsuringDir(designDir, "tokens.json", tokensV1);
    await writeFileEnsuringDir(designDir, "notes.json", notesV1);
    const c1 = await store.checkpoint({ label: "v1", reason: "manual" });

    // Mutate tracked files and add state.json after the checkpoint.
    await writeFileEnsuringDir(
      designDir,
      "tokens.json",
      '{"color":{"bg":{"$value":"#000000"}}}'
    );
    await writeFileEnsuringDir(designDir, "notes.json", notesV2);
    await writeFileEnsuringDir(designDir, "state.json", stateContent);

    const options = { exclude: ["state.json", "notes.json"] };
    const planned = await store.planRestore(c1.manifest.id, options);
    expect(planned).toEqual({
      write: ["tokens.json"],
      remove: [],
      unchanged: ["notes.json", "state.json"],
    });

    const applied = await store.restore(c1.manifest.id, options);
    expect(applied).toEqual(planned);

    expect(
      await fsPromises.readFile(path.join(designDir, "tokens.json"), "utf-8")
    ).toBe(tokensV1);
    expect(
      await fsPromises.readFile(path.join(designDir, "notes.json"), "utf-8")
    ).toBe(notesV2);
    expect(
      await fsPromises.readFile(path.join(designDir, "state.json"), "utf-8")
    ).toBe(stateContent);
  });

  it("diffs two checkpoints and against current including tokens diff, and returns null tokens on parse failure", async () => {
    const tokensV1 = JSON.stringify({
      color: { text: { primary: { $value: "#111111" } } },
      space: { "1": { $value: "4px" } },
    });
    const tokensV2 = JSON.stringify({
      color: {
        text: { primary: { $value: "#222222" } },
        bg: { primary: { $value: "#ffffff" } },
      },
    });

    await writeFileEnsuringDir(designDir, "project.json", '{"name":"Demo"}');
    await writeFileEnsuringDir(designDir, "tokens.json", tokensV1);
    await writeFileEnsuringDir(designDir, "screens/old.json", '{"id":"old"}');
    const c1 = await store.checkpoint({ label: "c1", reason: "manual" });

    await writeFileEnsuringDir(designDir, "tokens.json", tokensV2);
    await fsPromises.rm(path.join(designDir, "screens", "old.json"));
    await writeFileEnsuringDir(designDir, "screens/new.json", '{"id":"new"}');

    const diffCurrent = await store.diff(c1.manifest.id, "current");
    expect(diffCurrent.added).toEqual(["screens/new.json"]);
    expect(diffCurrent.removed).toEqual(["screens/old.json"]);
    expect(diffCurrent.changed).toEqual(["tokens.json"]);
    expect(diffCurrent.tokens).toEqual({
      added: [{ group: "color.bg", paths: ["color.bg.primary"] }],
      changed: [{ group: "color.text", paths: ["color.text.primary"] }],
      removed: [{ group: "space.1", paths: ["space.1"] }],
      totalTokens: 2,
    });

    const c2 = await store.checkpoint({ label: "c2", reason: "manual" });
    const diffCheckpoints = await store.diff(c1.manifest.id, c2.manifest.id);
    expect(diffCheckpoints).toEqual(diffCurrent);

    expect(await store.readFiles(c1.manifest.id)).toEqual({
      "project.json": '{"name":"Demo"}',
      "screens/old.json": '{"id":"old"}',
      "tokens.json": tokensV1,
    });
    expect(await store.readFiles("current")).toEqual({
      "project.json": '{"name":"Demo"}',
      "screens/new.json": '{"id":"new"}',
      "tokens.json": tokensV2,
    });

    await writeFileEnsuringDir(designDir, "tokens.json", "{not valid json");
    const brokenDiff = await store.diff(c1.manifest.id, "current");
    expect(brokenDiff.changed).toEqual(["tokens.json"]);
    expect(brokenDiff.tokens).toBeNull();
  });

  it("throws on invalid and unknown checkpoint ids", async () => {
    for (const badId of ["", ".", "..", "../evil", "a/b", "bad id", "a\\b"]) {
      await expect(store.read(badId)).rejects.toThrow(/Invalid checkpoint id/);
      await expect(store.readFiles(badId)).rejects.toThrow(/Invalid checkpoint id/);
      await expect(store.planRestore(badId)).rejects.toThrow(/Invalid checkpoint id/);
      await expect(store.restore(badId)).rejects.toThrow(/Invalid checkpoint id/);
      await expect(store.diff(badId, "current")).rejects.toThrow(/Invalid checkpoint id/);
    }

    const missingId = "20260101T000000000Z-deadbeef";
    await expect(store.read(missingId)).rejects.toThrow(
      new RegExp(`Checkpoint not found.*${missingId}`)
    );
    await expect(store.readFiles(missingId)).rejects.toThrow(
      new RegExp(`Checkpoint not found.*${missingId}`)
    );
    await expect(store.planRestore(missingId)).rejects.toThrow(
      new RegExp(`Checkpoint not found.*${missingId}`)
    );
    await expect(store.restore(missingId)).rejects.toThrow(
      new RegExp(`Checkpoint not found.*${missingId}`)
    );
    await expect(store.diff("current", missingId)).rejects.toThrow(
      new RegExp(`Checkpoint not found.*${missingId}`)
    );
  });
});
