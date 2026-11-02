import * as crypto from "node:crypto";
import type {
  Inspiration,
  InspirationRegion,
  Platform,
  ProjectFile,
} from "@design-agent/rules";
import { InspirationRegionSchema } from "@design-agent/rules";
import type { CaptureOptions, CaptureResult } from "./capture/index.js";
import { captureUrl } from "./capture/index.js";
import {
  decodePng,
  downscaleIfLarger,
  extractPalette,
  suggestColors,
  type SuggestedColors,
} from "./image/index.js";
import type { DesignStore } from "./storage.js";

export function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

export interface AddImageInspirationInput {
  fileName?: string;
  bytes: Uint8Array;
  notes?: string;
}

export interface AddImageInspirationResult {
  item: Inspiration;
  suggestedColors: SuggestedColors;
}

export async function addImageInspiration(
  store: DesignStore,
  input: AddImageInspirationInput
): Promise<AddImageInspirationResult> {
  const decoded = decodePng(input.bytes);
  const downscaled = downscaleIfLarger(decoded, 512);
  const palette = extractPalette(downscaled);
  const suggested = suggestColors(palette);

  const id = crypto.randomUUID();
  const savedPath = await store.saveInspirationFile(`board-${id}.png`, input.bytes);

  const item: Inspiration = {
    id,
    kind: "image",
    source: savedPath,
    traits: [],
    palette,
    status: "captured",
    capturedAt: new Date().toISOString(),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  };

  await store.addInspiration(item);

  const project = await store.readProject();
  if (project && project.stage === "brief") {
    project.stage = "inspiration";
    await store.writeProject(project);
  }

  return {
    item,
    suggestedColors: suggested,
  };
}

export type CaptureFn = (options: CaptureOptions) => Promise<CaptureResult>;

export interface StartUrlInspirationInput {
  url: string;
  notes?: string;
  traits?: string[];
  platforms?: Platform[];
  captureFn?: CaptureFn;
}

export interface StartUrlInspirationResult {
  item: Inspiration;
  backgroundPromise: Promise<{ updated: Inspiration; result: CaptureResult }>;
}

export async function startUrlInspiration(
  store: DesignStore,
  input: StartUrlInspirationInput,
  platformsArg?: Platform[],
  captureFnArg?: CaptureFn
): Promise<StartUrlInspirationResult> {
  const id = crypto.randomUUID();
  const source = input.url;
  const initialTraits = input.traits ?? [];

  const item: Inspiration = {
    id,
    kind: "url",
    source,
    traits: initialTraits,
    status: "pending",
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  };

  await store.addInspiration(item);

  const proj = await store.readProject();
  if (proj && proj.stage === "brief") {
    proj.stage = "inspiration";
    await store.writeProject(proj);
  }

  const platforms =
    platformsArg ?? input.platforms ?? proj?.platforms ?? ["web"];
  const capture = captureFnArg ?? input.captureFn ?? captureUrl;

  const capturePromise = capture({
    id,
    url: source,
    store,
    platforms,
  });

  const backgroundPromise = capturePromise
    .then(async (result) => {
      const combinedTraits = Array.from(
        new Set([...result.traits, ...initialTraits])
      );
      const patch = {
        status: "captured" as const,
        screenshots: result.screenshots,
        capture: `design/inspiration/${id}.json`,
        capturedAt: new Date().toISOString(),
        traits: combinedTraits,
      };
      const updated = await store.updateInspiration(id, patch);
      return { updated, result };
    })
    .catch(async (err: unknown) => {
      let message = err instanceof Error ? err.message : String(err);
      const isCaptureUnavailable =
        (typeof err === "object" &&
          err !== null &&
          "code" in err &&
          (err as { code: unknown }).code === "CAPTURE_UNAVAILABLE") ||
        message.includes("CAPTURE_UNAVAILABLE");
      if (isCaptureUnavailable) {
        const installHint =
          "Install Google Chrome, or run: npx playwright install chromium.";
        if (!message.includes("npx playwright install chromium")) {
          message = `${message}. ${installHint}`;
        }
      }
      try {
        await store.updateInspiration(id, {
          status: "failed",
          error: message,
        });
      } catch {
        // Ignore store update failure
      }
      throw new Error(message);
    });

  return {
    item,
    backgroundPromise,
  };
}

export async function setInspirationRegions(
  store: DesignStore,
  id: string,
  regions: unknown
): Promise<Inspiration> {
  const project = await store.readProject();
  if (!project) {
    const err = new Error("Project does not exist");
    Object.assign(err, { code: "NOT_FOUND" });
    throw err;
  }

  const item = project.inspiration.find((i) => i.id === id);
  if (!item) {
    const err = new Error(`Inspiration item "${id}" not found`);
    Object.assign(err, { code: "NOT_FOUND" });
    throw err;
  }

  if (!Array.isArray(regions)) {
    const err = new Error("Regions must be an array");
    Object.assign(err, { code: "BAD_REQUEST" });
    throw err;
  }

  const parsedRegions: InspirationRegion[] = [];
  const seenIds = new Set<string>();

  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    const parseResult = InspirationRegionSchema.safeParse(r);
    if (!parseResult.success) {
      const details = parseResult.error.issues
        .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
        .join(", ");
      const err = new Error(`Invalid region at index ${i}: ${details}`);
      Object.assign(err, { code: "BAD_REQUEST" });
      throw err;
    }
    const region = parseResult.data;

    if (seenIds.has(region.id)) {
      const err = new Error(`Duplicate region id "${region.id}"`);
      Object.assign(err, { code: "BAD_REQUEST" });
      throw err;
    }
    seenIds.add(region.id);

    if (item.kind === "image") {
      if (region.image !== item.source) {
        const err = new Error(
          `Region image "${region.image}" must match item source "${item.source}"`
        );
        Object.assign(err, { code: "BAD_REQUEST" });
        throw err;
      }
    } else {
      const screenshotPaths = (item.screenshots ?? []).map((s) => s.path);
      if (!screenshotPaths.includes(region.image)) {
        const err = new Error(
          `Region image "${region.image}" does not match any screenshot path of item "${id}"`
        );
        Object.assign(err, { code: "BAD_REQUEST" });
        throw err;
      }
    }

    parsedRegions.push(region);
  }

  return store.updateInspiration(id, { regions: parsedRegions });
}

export async function updateInspirationNotes(
  store: DesignStore,
  id: string,
  notes: string
): Promise<Inspiration> {
  return store.updateInspiration(id, { notes });
}

export async function removeInspiration(
  store: DesignStore,
  id: string
): Promise<ProjectFile> {
  return store.removeInspiration(id);
}
