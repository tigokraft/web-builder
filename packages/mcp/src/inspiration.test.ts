import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { InspirationRegion, ProjectFile } from "@design-agent/rules";
import { encodePng } from "./image/index.js";
import {
  addImageInspiration,
  removeInspiration,
  setInspirationRegions,
  updateInspirationNotes,
} from "./inspiration.js";
import { DesignStore } from "./storage.js";

function makePng(width = 8, height = 8): Uint8Array {
  const data = new Uint8Array(width * height * 4);
  for (let i = 0; i < data.length; i += 4) {
    data[i] = 255;
    data[i + 1] = 64;
    data[i + 2] = 32;
    data[i + 3] = 255;
  }
  const buf = encodePng({ width, height, data });
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

describe("inspiration", () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-inspiration-test-")
    );
    store = new DesignStore(tempDir);
    const initialProject: ProjectFile = {
      name: "Inspiration Test Project",
      platforms: ["web"],
      stage: "brief",
      inspiration: [],
    };
    await store.writeProject(initialProject);
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("image add stores a file, palette and status captured and moves stage brief to inspiration", async () => {
    const pngBytes = makePng(16, 16);
    const result = await addImageInspiration(store, {
      fileName: "test.png",
      bytes: pngBytes,
      notes: "Board inspiration image",
    });

    expect(result.item.kind).toBe("image");
    expect(result.item.status).toBe("captured");
    expect(result.item.notes).toBe("Board inspiration image");
    expect(result.item.traits).toEqual([]);
    expect(result.item.palette).toBeDefined();
    expect(result.item.palette?.length).toBeGreaterThan(0);
    expect(result.suggestedColors.surface).toBeDefined();

    const diskPath = path.join(tempDir, result.item.source);
    const diskStat = await fsPromises.stat(diskPath);
    expect(diskStat.isFile()).toBe(true);

    const project = await store.readProject();
    expect(project?.stage).toBe("inspiration");
    expect(project?.inspiration).toHaveLength(1);
    expect(project?.inspiration[0]?.id).toBe(result.item.id);
  });

  it("non-PNG bytes reject with BAD_REQUEST", async () => {
    const invalidBytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
    try {
      await addImageInspiration(store, {
        fileName: "fake.png",
        bytes: invalidBytes,
      });
      expect.fail("Expected addImageInspiration to reject with BAD_REQUEST");
    } catch (err: unknown) {
      expect(
        typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code: unknown }).code === "BAD_REQUEST"
      ).toBe(true);
    }
  });

  it("regions on an image item save", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
    });

    const regions: InspirationRegion[] = [
      {
        id: "hero-box",
        image: item.source,
        tag: "hero",
        note: "Hero banner area",
        x: 0,
        y: 0,
        width: 0.8,
        height: 0.4,
      },
    ];

    const updated = await setInspirationRegions(store, item.id, regions);
    expect(updated.regions).toEqual(regions);

    const project = await store.readProject();
    expect(project?.inspiration[0]?.regions).toEqual(regions);
  });

  it("a region whose image is not the item source rejects", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
    });

    const regions: InspirationRegion[] = [
      {
        id: "box-wrong-image",
        image: "design/inspiration/other-image.png",
        tag: "nav",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
    ];

    try {
      await setInspirationRegions(store, item.id, regions);
      expect.fail("Expected setInspirationRegions to reject");
    } catch (err: unknown) {
      expect(
        typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code: unknown }).code === "BAD_REQUEST"
      ).toBe(true);
    }
  });

  it("duplicate region ids reject", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
    });

    const regions: InspirationRegion[] = [
      {
        id: "duplicate-id",
        image: item.source,
        tag: "card",
        x: 0,
        y: 0,
        width: 0.3,
        height: 0.3,
      },
      {
        id: "duplicate-id",
        image: item.source,
        tag: "button",
        x: 0.4,
        y: 0.4,
        width: 0.3,
        height: 0.3,
      },
    ];

    try {
      await setInspirationRegions(store, item.id, regions);
      expect.fail("Expected setInspirationRegions to reject duplicate id");
    } catch (err: unknown) {
      expect(
        typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code: unknown }).code === "BAD_REQUEST"
      ).toBe(true);
    }
  });

  it("an empty array clears regions", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
    });

    await setInspirationRegions(store, item.id, [
      {
        id: "hero-box",
        image: item.source,
        tag: "hero",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
    ]);

    const cleared = await setInspirationRegions(store, item.id, []);
    expect(cleared.regions).toEqual([]);

    const project = await store.readProject();
    expect(project?.inspiration[0]?.regions).toEqual([]);
  });

  it("removal drops the item", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
    });

    const diskPath = path.join(tempDir, item.source);
    expect((await fsPromises.stat(diskPath)).isFile()).toBe(true);

    await removeInspiration(store, item.id);

    const project = await store.readProject();
    expect(project?.inspiration).toHaveLength(0);

    const fileStillExists = await fsPromises
      .stat(diskPath)
      .then(() => true)
      .catch(() => false);
    expect(fileStillExists).toBe(true);
  });

  it("notes update", async () => {
    const pngBytes = makePng();
    const { item } = await addImageInspiration(store, {
      bytes: pngBytes,
      notes: "Original note",
    });

    const updated = await updateInspirationNotes(
      store,
      item.id,
      "Revised note"
    );
    expect(updated.notes).toBe("Revised note");

    const project = await store.readProject();
    expect(project?.inspiration[0]?.notes).toBe("Revised note");
  });
});
