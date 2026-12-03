import { withOklchColors } from "./color-output.js";
import * as crypto from "node:crypto";
import { readFileSync } from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  ArtDirectionFile,
  ComponentsFile,
  CatalogFile,
  CopyIssue,
  Critique,
  DecisionRecord,
  FontClass,
  FontPick,
  FontRecord,
  FontVoice,
  FontsFile,
  GuardrailsFile,
  Inspiration,
  Issue,
  LandingDeal,
  LandingPartName,
  LayoutMetrics,
  ProjectFile,
  Proposal,
  Review,
  ReviewGate,
  Stage,
  StateFile,
  TokensFile,
  TraitSet,
} from "@design-agent/rules";
import {
  allowedLandingOptions,
  CURVE_SOURCES,
  describeEasing,
  ICON_ANIMATION_PATTERNS,
  WordmarkInputSchema,
  iconAnimation,
  IconShapeSchema,
  motionFromWords,
  REFERENCE_CURVES,
  REFERENCE_DURATIONS,
  referenceCurveCss,
  ArtDirectionFileSchema,
  ComponentSchema,
  BriefSchema,
  CritiqueSchema,
  CustomSetSpecSchema,
  CustomizeOperationsSchema,
  dealLanding,
  DecisionRecordSchema,
  diversityGate,
  bodyTextWeight,
  FontClassSchema,
  FontRoleSchema,
  FontVoiceSchema,
  GuardrailsFileSchema,
  InspirationKindSchema,
  LANDING_PART_NAMES,
  mergeBranchTraits,
  partOptions,
  PlatformSchema,
  resolveArtDirection,
  ReviewGateSchema,
  StageSchema,
  TokensFileSchema,
  TRAIT_SETS,
  getFontCatalog,
  rankPairs,
  scorePair,
  validateComponents,
  validateFontsApproved,
  validateGuardrails,
  validateTokens,
  uploadPairingFont,
  uploadUseBlocker,
} from "@design-agent/rules";
import type { PairingBrief, PairingFont, UploadRecord } from "@design-agent/rules";
import { type ExportFormat, exportTokens } from "./export.js";
import type { ReviewService } from "./reviews.js";
import { BranchMetaSchema, type DesignBranch, type DesignStore, ScreenSchema } from "./storage.js";
import {
  componentCopyIssues,
  loadCopyCheckContext,
  screenCopyIssues,
  type CopyCheckContext,
} from "./copy-check.js";
import {
  captureUrl,
  type CaptureOptions,
  type CaptureResult,
} from "./capture/index.js";
import { versionHash } from "./render/hash.js";
import { readRenderIndex, renderTarget } from "./render/render.js";
import { buildFontFaceCss, relativeFontUrl } from "./fonts/css.js";
import { downloadFontFamily, type DownloadFonts } from "./fonts/download.js";
import { fetchFontSources, type FetchFontSources } from "./fonts/source.js";
import { customizeFonts, uploadFonts, type FontToolDeps, type ToolOutcome } from "./fonts/tools.js";
import { createWordmark } from "./fonts/wordmark.js";
import { readUploads } from "./fonts/upload.js";
import { createIconSource, type LoadIconSet } from "./icons/source.js";
import { createLogoSource, type LoadLogoSet } from "./logos/source.js";
import { addLogos, searchLogos } from "./logos/tools.js";
import { addIcons, createIcon, listIconLibraries, searchIcons, setIcons, uploadIcons, type IconToolDeps } from "./icons/tools.js";
import { fontsHash, guardrailsHash, iconLicenseHash, stableStringify } from "./guardrails-hash.js";
import { diffTokens, formatTokenDiff } from "./token-diff.js";
import { findUnansweredComments } from "./unanswered.js";
import {
  addImageInspiration,
  isPng,
  startUrlInspiration,
} from "./inspiration.js";
import { cropPng, suggestColors } from "./image/index.js";
import {
  defaultLandingHistoryPath,
  readLandingHistory,
  upsertLandingHistory,
} from "./landing-history.js";
import { HistoryStore } from "./history.js";
import { DesignStateService } from "./state-service.js";
export { fontsHash, guardrailsHash } from "./guardrails-hash.js";


export interface ServerContext {
  store: DesignStore;
  reviews: ReviewService;
  getCanvasUrl: () => Promise<string>;
  capture?: (options: CaptureOptions) => Promise<CaptureResult>;
  captureWaitMs?: number;
  renderTarget?: typeof renderTarget;
  fontCatalog?: CatalogFile;
  downloadFonts?: DownloadFonts;
  fetchFontSources?: FetchFontSources;
  loadIconSet?: LoadIconSet;
  loadLogoSet?: LoadLogoSet;
  landingHistoryPath?: string;
  landingRng?: () => number;
}

export function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

export function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...target };
  for (const [key, value] of Object.entries(source)) {
    const existingVal = result[key];
    if (isRecord(existingVal) && isRecord(value)) {
      result[key] = deepMerge(existingVal, value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function componentCopyErrors(
  componentsFile: ComponentsFile,
  ctx: CopyCheckContext
): CopyIssue[] {
  return componentsFile.components.flatMap((c) =>
    componentCopyIssues(c, ctx).filter((i) => i.severity === "error")
  );
}

function isTokenGuardrailIssue(issue: Issue): boolean {
  return (
    issue.rule === "guardrail-radius" ||
    issue.rule === "guardrail-accents" ||
    issue.rule === "guardrail-fonts" ||
    issue.path.startsWith("color.") ||
    issue.path.startsWith("radius.") ||
    issue.path.startsWith("font.")
  );
}

function findLatestSubmittedReview(
  reviews: Review[],
  gate: ReviewGate
): Review | undefined {
  for (let i = reviews.length - 1; i >= 0; i--) {
    const r = reviews[i];
    if (r && r.gate === gate && r.status === "submitted") {
      return r;
    }
  }
  return undefined;
}



function lockedRefusalError(refusal: string, lockedIds: readonly string[]) {
  const dotIdx = refusal.indexOf(". ");
  const hint = dotIdx !== -1 ? refusal.slice(dotIdx + 2) : refusal;
  const issues = lockedIds.map((id) => ({
    rule: "locked-node",
    severity: "error" as const,
    path: `state.nodes.${id}`,
    message: `Node "${id}" is locked.`,
  }));
  return formatError(refusal, issues, hint);
}

function makeDdrId(nowIso: string): string {
  const stamp = nowIso.replace(/[-:.]/g, "");
  const hex = crypto.randomBytes(3).toString("hex");
  return `ddr-${stamp}-${hex}`;
}

function validateDecisionRecord(
  input: unknown
):
  | { ok: true; record: DecisionRecord }
  | { ok: false; response: ReturnType<typeof formatError> } {
  const parsed = DecisionRecordSchema.safeParse(input);
  if (parsed.success) {
    return { ok: true, record: parsed.data };
  }
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join(", ");
  const issues = parsed.error.issues.map((issue) => ({
    rule: "invalid-ddr",
    severity: "error" as const,
    path: issue.path.join(".") || "(root)",
    message: issue.message,
  }));
  return {
    ok: false,
    response: formatError(`Invalid decision record: ${details}`, issues),
  };
}

interface PreWriteState {
  changed: string[];
  prevState: StateFile | null;
}

type LockCheckResult =
  | { blocked: true; response: ReturnType<typeof formatError> }
  | { blocked: false; preWrite: PreWriteState };

async function checkLocksBeforeWrite(
  designState: DesignStateService,
  overrides: Record<string, string | null>
): Promise<LockCheckResult> {
  try {
    const impact = await designState.impactOf(overrides);
    const refusal = designState.lockedRefusal(impact);
    if (refusal) {
      return {
        blocked: true,
        response: lockedRefusalError(refusal, impact.lockedImpact),
      };
    }
    const prevState = await designState.readState();
    return {
      blocked: false,
      preWrite: { changed: impact.changed, prevState },
    };
  } catch {
    return {
      blocked: false,
      preWrite: { changed: [], prevState: null },
    };
  }
}

async function finalizeWriteWithState(
  designState: DesignStateService,
  preWrite: PreWriteState,
  summary: string,
  data: Record<string, unknown>
) {
  try {
    const synced = await designState.sync();
    const changedApproved = preWrite.changed.filter(
      (id) => preWrite.prevState?.nodes[id]?.state === "approved"
    );
    const lines = [summary];
    if (synced.stale.length > 0) {
      lines.push(`Now stale (upstream changed): ${synced.stale.join(", ")}`);
    }
    if (changedApproved.length > 0) {
      lines.push(
        `Changed approved nodes: ${changedApproved.join(", ")}. If this answers client feedback on approved work, use feedback_propose then patch_scoped.`
      );
    }
    return formatResult(lines.join("\n"), {
      ...data,
      state: {
        stale: synced.stale,
        lockedStale: synced.lockedStale,
        changedApproved,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    return formatResult(summary, {
      ...data,
      stateError: message,
    });
  }
}

function formatResult(summary: string, data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: `${summary}\n\n${JSON.stringify(data, null, 2)}`,
      },
    ],
  };
}

function formatError(
  message: string,
  issues: unknown[] = [],
  instruction?: string
) {
  const payload: Record<string, unknown> = { message, issues };
  if (instruction) {
    payload["instruction"] = instruction;
  }
  return {
    content: [
      {
        type: "text" as const,
        text: `${message}\n\n${JSON.stringify(payload, null, 2)}`,
      },
    ],
    isError: true as const,
  };
}

function isCopyLintError(
  err: unknown
): err is { code: "COPY_LINT"; issues?: unknown[] } {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === "COPY_LINT"
  );
}

type CompactLayoutMetrics = {
  whitespaceRatio: number;
  textInkRatio?: number;
  mediaRatio?: number;
  distinctFontSizes: number;
  alignmentEdges: number;
  distinctColors: number;
};

function roundMetric(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function compactMetrics(
  metrics: LayoutMetrics | null | undefined
): CompactLayoutMetrics | null {
  if (!metrics) return null;
  const compact: CompactLayoutMetrics = {
    whitespaceRatio: roundMetric(metrics.whitespaceRatio),
    distinctFontSizes: roundMetric(metrics.distinctFontSizes),
    alignmentEdges: roundMetric(metrics.alignmentEdges),
    distinctColors: roundMetric(metrics.distinctColors),
  };
  if (typeof metrics.textInkRatio === "number") {
    compact.textInkRatio = roundMetric(metrics.textInkRatio);
  }
  if (typeof metrics.mediaRatio === "number") {
    compact.mediaRatio = roundMetric(metrics.mediaRatio);
  }
  return compact;
}

const STAGE_ORDER: Record<Stage, number> = {
  brief: 0,
  inspiration: 1,
  fonts: 2,
  tokens: 3,
  kit: 4,
  screens: 5,
  build: 6,
};

const DEFAULT_FONT_SUBSETS = ["latin", "latin-ext"];

const SERIF_CLASSES: readonly FontClass[] = [
  "transitional-serif",
  "old-style-serif",
  "didone",
  "slab-serif",
  "glyphic",
];

function fallbackStack(fontClass: FontClass): string {
  if (SERIF_CLASSES.includes(fontClass)) return "ui-serif, Georgia, serif";
  if (fontClass === "mono") {
    return "ui-monospace, SFMono-Regular, Menlo, monospace";
  }
  return "ui-sans-serif, system-ui, sans-serif";
}

function resolveFont(
  families: FontRecord[],
  idOrFamily: string
): FontRecord | undefined {
  const needle = idOrFamily.trim().toLowerCase();
  return families.find(
    (f) => f.id.toLowerCase() === needle || f.family.toLowerCase() === needle
  );
}

/** A font chosen for a role: a catalog record or a described upload. */
interface Candidate {
  id: string;
  family: string;
  roles: FontRecord["roles"];
  pairing: PairingFont;
  record?: FontRecord;
  upload?: UploadRecord;
}

function findUpload(uploads: UploadRecord[], idOrFamily: string): UploadRecord | undefined {
  const needle = idOrFamily.trim().toLowerCase();
  return uploads.find(
    (u) => u.id.toLowerCase() === needle || u.family.toLowerCase() === needle
  );
}

function stringList(val: unknown): unknown {
  if (typeof val === "string") {
    return val
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean);
  }
  return val;
}

function normalizeFamily(name: string): string {
  return name.trim().replace(/^['"]+|['"]+$/g, "").toLowerCase();
}

async function advanceStage(
  store: DesignStore,
  targetStage: Stage
): Promise<void> {
  const project = await store.readProject();
  if (!project) return;
  const currentOrder = STAGE_ORDER[project.stage] ?? 0;
  const targetOrder = STAGE_ORDER[targetStage] ?? 0;
  if (targetOrder > currentOrder) {
    project.stage = targetStage;
    await store.writeProject(project);
  }
}

export function createServer({
  store,
  reviews,
  getCanvasUrl,
  capture = captureUrl,
  captureWaitMs = 45000,
  renderTarget: runRender = renderTarget,
  fontCatalog,
  downloadFonts = downloadFontFamily,
  fetchFontSources: fetchSources = fetchFontSources,
  loadIconSet = createIconSource(),
  loadLogoSet = createLogoSource(),
  landingHistoryPath = defaultLandingHistoryPath(),
  landingRng = Math.random,
}: ServerContext): McpServer {
  const catalogFamilies = (): FontRecord[] =>
    (fontCatalog ?? getFontCatalog()).families;
  const history = new HistoryStore(store.designDir);
  const designState = new DesignStateService(store, history);
  const server = new McpServer({
    name: "design-agent",
    version: packageVersion(),
  });

  server.registerTool(
    "project_set",
    {
      title: "Configure Project",
      description:
        'Configure project name, platforms and brief. Call during the brief stage.\nExample: {"name": "App", "platforms": ["web"], "brief": {"kind": "place", "trade": "cafe", "audience": "neighbourhood regulars", "facts": ["Open 8-16 Tue-Sun", "Since 2019"], "people": ["Ana Silva"]}}',
      inputSchema: {
        name: z.string().describe("Project name"),
        platforms: z
          .array(PlatformSchema)
          .min(1)
          .describe("Target platforms (web, ios, android, desktop)"),
        stage: StageSchema.optional().describe("Workflow stage"),
        brief: BriefSchema.optional().describe(
          "What the business is, for the landing section plan and the copy checks. kind is software, product, service, place or game. facts are figures, prices, hours, counts, years and names the copy may state, each as written. people are names the copy may use. A passed brief replaces the stored one; omitted keeps the existing one."
        ),
      },
    },
    async (args) => {
      try {
        const existing = await store.readProject();
        const brief = args.brief ?? existing?.brief;
        const stage = existing ? existing.stage : (args.stage ?? "brief");
        const inspiration = existing?.inspiration ?? [];
        const project: ProjectFile = {
          name: args.name,
          platforms: args.platforms,
          stage,
          inspiration,
          ...(brief ? { brief } : {}),
        };
        await store.writeProject(project);
        return formatResult(
          `Project "${project.name}" configured in stage "${project.stage}"${brief ? ` (brief: ${brief.kind})` : ""}.`,
          project
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to configure project: ${message}`);
      }
    }
  );

  server.registerTool(
    "inspiration_add",
    {
      title: "Add Inspiration",
      description:
        'Add design inspiration source with concrete traits. For URLs, the server reads real computed CSS to extract traits and suggest tokens; confirm with the user which traits to keep. Call during the inspiration stage.\nExample: {"kind": "url", "source": "https://example.com"}',
      inputSchema: {
        kind: InspirationKindSchema.describe(
          "Inspiration source kind: url (captured), image, or pinterest, arena, dribbble (link and traits only)"
        ),
        source: z.string().optional().describe("Source URL or file path"),
        url: z.string().optional(),
        notes: z.string().optional().describe("Optional notes"),
        traits: z
          .array(z.string())
          .default([])
          .describe(
            "Concrete traits such as 6px radii or one warm accent (not adjectives)"
          ),
        imageBase64: z
          .string()
          .optional()
          .describe("Base64-encoded image content for kind image"),
        fileName: z
          .string()
          .optional()
          .describe("File name when saving imageBase64"),
        capture: z
          .boolean()
          .default(true)
          .describe(
            "Whether to run automated URL capture for kind url (default true)"
          ),
      },
    },
    async (args) => {
      try {
        const id = crypto.randomUUID();
        let source = args.source ?? args.url;

        if (args.kind === "image" && args.imageBase64) {
          const buffer = Buffer.from(args.imageBase64, "base64");
          const bytes = new Uint8Array(
            buffer.buffer,
            buffer.byteOffset,
            buffer.byteLength
          );
          if (isPng(bytes)) {
            const addResult = await addImageInspiration(store, {
              fileName: args.fileName,
              bytes,
              notes: args.notes,
            });
            return formatResult(
              `Inspiration added: "${addResult.item.id}" (${addResult.item.kind}).`,
              {
                item: addResult.item,
                suggestedColors: addResult.suggestedColors,
              }
            );
          }
          const fileName = args.fileName || `inspiration-${id}.png`;
          source = await store.saveInspirationFile(fileName, buffer);
        }

        if (!source) {
          return formatError("Failed to add inspiration: source is required.");
        }

        const initialTraits = args.traits;

        if (args.kind === "url" && args.capture) {
          const proj = await store.readProject();
          const platforms = proj?.platforms ?? ["web"];

          const { item, backgroundPromise } = await startUrlInspiration(store, {
            url: source,
            notes: args.notes,
            traits: initialTraits,
            platforms,
            captureFn: capture,
          });

          let timeoutHandle: NodeJS.Timeout | null = null;
          const timeoutPromise = new Promise<{ timeout: true }>((resolve) => {
            timeoutHandle = setTimeout(
              () => resolve({ timeout: true }),
              captureWaitMs
            );
          });

          try {
            const raceResult = await Promise.race([
              backgroundPromise.then((val) => ({
                timeout: false as const,
                val,
              })),
              timeoutPromise,
            ]);

            if (raceResult.timeout) {
              return formatResult(
                `Inspiration capture is still running for "${item.id}". Call inspiration_get with id "${item.id}" to check status.`,
                {
                  id: item.id,
                  status: "pending",
                  source,
                  instruction: `Call inspiration_get with id "${item.id}" to check status.`,
                }
              );
            }

            const { updated, result } = raceResult.val;
            return formatResult(
              `Inspiration captured for "${item.id}". Real computed styles extracted. Confirm with user which traits to keep.`,
              {
                item: updated,
                measured: result.measured,
                traits: updated.traits,
                suggested: result.suggested,
              }
            );
          } catch (err: unknown) {
            let message = err instanceof Error ? err.message : String(err);
            const isCaptureUnavailable =
              (typeof err === "object" &&
                err !== null &&
                "code" in err &&
                (err as { code: unknown }).code ===
                  "CAPTURE_UNAVAILABLE") ||
              message.includes("CAPTURE_UNAVAILABLE");
            if (isCaptureUnavailable) {
              const installHint =
                "Install Google Chrome, or run: npx playwright install chromium.";
              if (!message.includes("npx playwright install chromium")) {
                message = `${message}. ${installHint}`;
              }
            }
            return formatError(`Capture failed: ${message}`);
          } finally {
            if (timeoutHandle) {
              clearTimeout(timeoutHandle);
            }
          }
        }

        const item: Inspiration = {
          id,
          kind: args.kind,
          source,
          traits: initialTraits,
          ...(args.notes !== undefined ? { notes: args.notes } : {}),
        };
        await store.addInspiration(item);
        const proj = await store.readProject();
        if (proj && proj.stage === "brief") {
          await advanceStage(store, "inspiration");
        }
        return formatResult(
          `Inspiration added: "${item.id}" (${item.kind}).`,
          item
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to add inspiration: ${message}`);
      }
    }
  );

  server.registerTool(
    "inspiration_get",
    {
      title: "Get Inspiration",
      description:
        'Get inspiration item with capture details and region crops by ID. Call with no arguments to list every board item and region.\nExample: {"id": "insp-1"}',
      inputSchema: {
        id: z
          .string()
          .optional()
          .describe("Inspiration item ID. Omit to list all items."),
        maxImages: z
          .number()
          .int()
          .min(0)
          .max(20)
          .default(8)
          .describe(
            "Maximum number of region images to return when querying by id (default 8, max 20)"
          ),
      },
    },
    async (args) => {
      try {
        const project = await store.readProject();

        if (!args.id) {
          const items = project?.inspiration ?? [];
          let totalRegions = 0;
          const compactItems = items.map((item) => {
            const regions = (item.regions ?? []).map((r) => {
              totalRegions++;
              return {
                id: r.id,
                tag: r.tag,
                ...(r.note !== undefined ? { note: r.note } : {}),
                image: r.image,
              };
            });
            const suggested =
              item.palette && item.palette.length > 0
                ? suggestColors(item.palette)
                : undefined;

            return {
              id: item.id,
              kind: item.kind,
              source: item.source,
              ...(item.status !== undefined ? { status: item.status } : {}),
              ...(item.notes !== undefined ? { notes: item.notes } : {}),
              traits: item.traits,
              ...(item.palette !== undefined ? { palette: item.palette } : {}),
              ...(suggested !== undefined ? { suggestedColors: suggested } : {}),
              regions,
            };
          });

          const itemCount = compactItems.length;
          const summary = `${itemCount} item${itemCount === 1 ? "" : "s"}, ${totalRegions} region${totalRegions === 1 ? "" : "s"}. Call inspiration_get with an id to see region crops.`;
          return formatResult(summary, {
            items: withOklchColors(compactItems),
          });
        }

        const item = project?.inspiration.find((i) => i.id === args.id);
        if (!item) {
          return formatError(`Inspiration item "${args.id}" not found.`);
        }

        if (item.status === "pending") {
          return formatResult(
            `Inspiration capture for "${args.id}" is still pending.`,
            {
              item: withOklchColors(item),
              status: "pending",
            }
          );
        }

        const captureData = await store.readCapture(args.id);

        if (!item.regions || item.regions.length === 0) {
          return formatResult(
            `Inspiration item "${args.id}" retrieved.`,
            {
              item: withOklchColors(item),
              capture: withOklchColors(captureData),
            }
          );
        }

        const maxImages = Math.min(20, Math.max(0, args.maxImages ?? 8));
        const inspDir = path.resolve(store.root, "design", "inspiration");
        const imageItems: Array<{
          type: "image";
          data: string;
          mimeType: "image/png";
        }> = [];
        const missingRegionIds = new Set<string>();

        for (const region of item.regions) {
          const resolvedPath = path.resolve(store.root, region.image);
          const rel = path.relative(inspDir, resolvedPath);
          const isOutside = !rel || rel.startsWith("..") || path.isAbsolute(rel);

          if (isOutside) {
            missingRegionIds.add(region.id);
            continue;
          }

          let fileBytes: Buffer;
          try {
            fileBytes = await fsPromises.readFile(resolvedPath);
          } catch {
            missingRegionIds.add(region.id);
            continue;
          }

          if (imageItems.length < maxImages) {
            try {
              const cropped = cropPng(fileBytes, {
                x: region.x,
                y: region.y,
                width: region.width,
                height: region.height,
              });
              imageItems.push({
                type: "image",
                data: cropped.toString("base64"),
                mimeType: "image/png",
              });
            } catch {
              missingRegionIds.add(region.id);
            }
          }
        }

        const regionLines = item.regions.map((r, idx) => {
          const isMissing = missingRegionIds.has(r.id);
          const notePart = r.note ? `: ${r.note}` : "";
          return isMissing
            ? `Region ${idx + 1} (${r.tag}${notePart}) - image missing`
            : `Region ${idx + 1} (${r.tag}${notePart})`;
        });

        const summary = `Inspiration item "${args.id}" retrieved (${item.regions.length} region${item.regions.length === 1 ? "" : "s"}).\n${regionLines.join("\n")}`;

        const regionsPayload = item.regions.map((r) => {
          const isMissing = missingRegionIds.has(r.id);
          return {
            id: r.id,
            tag: r.tag,
            ...(r.note !== undefined ? { note: r.note } : {}),
            image: isMissing ? "image missing" : r.image,
            status: isMissing ? "image missing" : "ok",
          };
        });

        return {
          content: [
            {
              type: "text" as const,
              text: `${summary}\n\n${JSON.stringify(
                {
                  item: withOklchColors(item),
                  capture: withOklchColors(captureData),
                  regions: regionsPayload,
                },
                null,
                2
              )}`,
            },
            ...imageItems,
          ],
        };
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to get inspiration: ${message}`);
      }
    }
  );

  server.registerTool(
    "guardrails_set",
    {
      title: "Set Guardrails",
      description:
        'Write guardrails configuration. Return validation issues against current tokens and components. Must be approved at the guardrails review gate before tokens can be set.\nExample: {"guardrails": {"version": 1}, "artDirection": {"version": 1, "meta": {"posture": "editorial_print"}}}',
      inputSchema: {
        guardrails: GuardrailsFileSchema.describe(
          "Guardrails configuration"
        ),
        artDirection: ArtDirectionFileSchema.optional().describe(
          "Art direction programme for design/art-direction.json: posture plus optional overrides. A passed value replaces the stored one; omitted keeps it."
        ),
      },
    },
    async (args) => {
      try {
        await store.writeGuardrails(args.guardrails);
        if (args.artDirection !== undefined) {
          await store.writeArtDirection(args.artDirection);
        }
        const artDirection = await store.readArtDirection();
        const effectiveGuardrails =
          (await store.readEffectiveGuardrails()) ?? args.guardrails;
        const tokens = await store.readTokens();
        const components = await store.readComponents();
        const screens = await store.readScreens();
        const validation = validateGuardrails(
          effectiveGuardrails,
          tokens ?? {},
          components,
          screens
        );
        const summary = `Guardrails saved (${validation.issues.length} issue${validation.issues.length === 1 ? "" : "s"}). Note: the guardrails review gate must be (re)approved before tokens can be set. Call await_review with gate "guardrails".`;
        return formatResult(summary, {
          ok: validation.ok,
          issues: validation.issues,
          ...(artDirection
            ? { resolvedArtDirection: resolveArtDirection(artDirection) }
            : {}),
          note: 'The guardrails review gate must be (re)approved before tokens can be set. Call await_review with gate "guardrails".',
          instruction: 'Call await_review with gate "guardrails".',
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to set guardrails: ${message}`);
      }
    }
  );

  server.registerTool(
    "landing_deal",
    {
      title: "Deal Landing Parts",
      description:
        'Deal one option per landing part (hero, nav, footer, close, rhythm, button) for the brief\'s kind, avoiding options dealt to recent projects of the same kind. Call at the guardrails stage after project_set has a brief. Pass veto with part and reason to deal a part again when an inspiration trait or guardrail rules its option out.\nExample: {}\nExample: {"veto": [{"part": "button", "reason": "Guardrail requires an outline button"}]}',
      inputSchema: {
        veto: z
          .array(
            z.object({
              part: z
                .enum(LANDING_PART_NAMES)
                .describe("Landing part to veto and re-deal"),
              reason: z
                .string()
                .min(1)
                .describe("Reason the dealt option is ruled out"),
            })
          )
          .optional()
          .describe(
            "Optional vetoes to re-deal specific parts ruled out by inspiration traits or guardrails"
          ),
      },
    },
    async (args) => {
      try {
        const project = await store.readProject();
        const kind = project?.brief?.kind;
        if (!kind) {
          return formatError(
            "No brief kind configured. Call project_set with brief.kind before calling landing_deal."
          );
        }

        const current = await store.readLanding();
        const history = await readLandingHistory(landingHistoryPath);
        let projectPath: string;
        try {
          projectPath = await fsPromises.realpath(store.designDir);
        } catch {
          projectPath = path.resolve(store.designDir);
        }
        const now = new Date().toISOString();
        const artDirection = await store.readArtDirection();
        const allowed = artDirection
          ? allowedLandingOptions(artDirection, kind)
          : undefined;

        let deal: LandingDeal;
        try {
          deal = dealLanding({
            kind,
            history,
            project: projectPath,
            current: current ?? undefined,
            veto: args.veto,
            ...(allowed ? { allowed } : {}),
            rng: landingRng,
            now,
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          return formatError(message);
        }

        await store.writeLanding(deal);
        let historyError: string | null = null;
        try {
          await upsertLandingHistory(landingHistoryPath, {
            project: projectPath,
            kind: deal.kind,
            parts: deal.parts,
            dealtAt: deal.dealtAt,
          });
        } catch (err: unknown) {
          historyError = err instanceof Error ? err.message : String(err);
        }

        const descriptions: Record<LandingPartName, string> = {
          hero:
            partOptions("hero", kind).find((o) => o.id === deal.parts.hero)
              ?.description ?? "",
          nav:
            partOptions("nav", kind).find((o) => o.id === deal.parts.nav)
              ?.description ?? "",
          footer:
            partOptions("footer", kind).find((o) => o.id === deal.parts.footer)
              ?.description ?? "",
          close:
            partOptions("close", kind).find((o) => o.id === deal.parts.close)
              ?.description ?? "",
          rhythm:
            partOptions("rhythm", kind).find((o) => o.id === deal.parts.rhythm)
              ?.description ?? "",
          button:
            partOptions("button", kind).find((o) => o.id === deal.parts.button)
              ?.description ?? "",
        };

        const summaryParts = LANDING_PART_NAMES.map(
          (part) => `${part}: ${deal.parts[part]}`
        ).join(", ");
        let summary = `Dealt landing parts: ${summaryParts}.`;
        if (artDirection) {
          summary += ` Options were limited to the ${artDirection.meta.posture} posture.`;
        }
        if (historyError) {
          const errText = historyError.endsWith(".")
            ? historyError
            : `${historyError}.`;
          summary += ` History could not be updated: ${errText}`;
        }

        return formatResult(summary, {
          deal,
          ...deal,
          descriptions,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to deal landing parts: ${message}`);
      }
    }
  );

  server.registerTool(
    "fonts_search",
    {
      title: "Search Fonts",
      description:
        'Search the curated font catalog and described uploads by class, role, voice, subsets, features, or a substring of id, family or notes. Returns a compact list (uploads have source "upload" and their license); uploads still missing class, roles and voice are listed under undescribed. Use fonts_pair to rank pairings. Call during the fonts stage.\nExample: {"class": "humanist-sans", "role": "text", "voice": ["friendly"], "limit": 10}',
      inputSchema: {
        class: FontClassSchema.optional().describe("Font class filter"),
        role: FontRoleSchema.optional().describe(
          "Role filter: text, ui, display, mono, data"
        ),
        voice: z
          .preprocess(stringList, z.array(FontVoiceSchema))
          .optional()
          .describe("Voice tags; a font matches when it has any of them"),
        features: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe(
            "Required OpenType features, e.g. tnum for tabular figures; a font matches when it has all of them"
          ),
        query: z
          .string()
          .optional()
          .describe("Case-insensitive substring of id, family or notes"),
        subsets: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe("Required subsets, e.g. latin-ext, cyrillic"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(200)
          .default(20)
          .describe("Maximum results (default 20)"),
      },
    },
    async (args) => {
      try {
        const query = args.query?.trim().toLowerCase();
        const uploads = (await readUploads(store)).uploads;
        const uploadLicense = new Map(uploads.map((u) => [u.id, u.license.id]));
        const pool: Array<PairingFont & { notes: string }> = [
          ...catalogFamilies(),
          ...uploads.flatMap((u) => {
            const p = uploadPairingFont(u);
            return p ? [{ ...p, notes: u.meta?.notes ?? "" }] : [];
          }),
        ];
        const matches = pool.filter((f) => {
          if (args.class && f.class !== args.class) return false;
          if (args.role && !f.roles.includes(args.role)) return false;
          if (
            args.voice &&
            args.voice.length > 0 &&
            !args.voice.some((v) => f.voice.includes(v))
          ) {
            return false;
          }
          if (
            args.features &&
            !args.features.every((tag) => {
              const lower = tag.trim().toLowerCase();
              return f.features.some((feat) => feat.toLowerCase() === lower);
            })
          ) {
            return false;
          }
          if (args.subsets && !args.subsets.every((s) => f.subsets.includes(s))) {
            return false;
          }
          if (query) {
            const hay = `${f.id} ${f.family} ${f.notes} ${f.features.join(" ")}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        });
        const fonts = matches.slice(0, args.limit).map((f) => ({
          id: f.id,
          family: f.family,
          class: f.class,
          roles: f.roles,
          voice: f.voice,
          weightRange: f.weightRange,
          hasItalic: f.hasItalic,
          xHeightRatio: f.metrics.xHeightRatio,
          axes: f.axes.map((a) => a.tag),
          features: f.features,
          notes: f.notes,
          ...(uploadLicense.has(f.id) ? { source: "upload", license: uploadLicense.get(f.id) } : {}),
        }));
        const undescribed = uploads
          .filter((u) => !u.meta)
          .map((u) => ({ id: u.id, family: u.family, license: u.license.id }));
        return formatResult(
          `Found ${matches.length} font${matches.length === 1 ? "" : "s"}${matches.length > fonts.length ? ` (showing ${fonts.length})` : ""}.${undescribed.length > 0 ? ` ${undescribed.length} upload${undescribed.length === 1 ? " needs" : "s need"} class, roles and voice (fonts_upload with id).` : ""}`,
          { total: matches.length, fonts, ...(undescribed.length > 0 ? { undescribed } : {}) }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to search fonts: ${message}`);
      }
    }
  );

  server.registerTool(
    "fonts_pair",
    {
      title: "Rank Font Pairs",
      description:
        'Rank heading and body font pairings from the catalog and described uploads for a brief. Rejected pairs are omitted. A pair with sizeAdjust needs that size-adjust factor on the body face. Call during the fonts stage.\nExample: {"voice": ["editorial", "calm"], "dataHeavy": false, "limit": 5}',
      inputSchema: {
        voice: z
          .preprocess(stringList, z.array(FontVoiceSchema))
          .optional()
          .describe("Voice tags from the brief"),
        subsets: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe("Required subsets (default latin)"),
        dataHeavy: z
          .boolean()
          .optional()
          .describe("Prefer bodies with tabular figures"),
        headingIds: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe("Restrict heading candidates to these font ids"),
        bodyIds: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe("Restrict body candidates to these font ids"),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .default(5)
          .describe("Maximum pairs (default 5)"),
      },
    },
    async (args) => {
      try {
        const brief: PairingBrief = {
          ...(args.voice ? { voice: args.voice } : {}),
          ...(args.subsets ? { subsets: args.subsets } : {}),
          ...(args.dataHeavy !== undefined ? { dataHeavy: args.dataHeavy } : {}),
        };
        const uploadFonts = (await readUploads(store)).uploads.flatMap((u) => {
          const p = uploadPairingFont(u);
          return p ? [p] : [];
        });
        const pairs = rankPairs([...catalogFamilies(), ...uploadFonts], brief, {
          limit: args.limit,
          ...(args.headingIds ? { headingIds: args.headingIds } : {}),
          ...(args.bodyIds ? { bodyIds: args.bodyIds } : {}),
        }).map((p) => ({
          headingId: p.headingId,
          bodyId: p.bodyId,
          score: p.score,
          verdict: p.verdict,
          reasons: p.reasons,
          ...(p.sizeAdjust !== undefined ? { sizeAdjust: p.sizeAdjust } : {}),
        }));
        return formatResult(
          `Ranked ${pairs.length} pair${pairs.length === 1 ? "" : "s"}.`,
          { pairs }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to rank font pairs: ${message}`);
      }
    }
  );

  server.registerTool(
    "fonts_set",
    {
      title: "Set Fonts",
      description:
        'Choose heading, body and optional mono fonts from the catalog or from described uploads (ids such as upload:acme-sans, or family names), download catalog font files and licenses into design/fonts, and write fonts.json. Requires approved guardrails. Rejected pairs are refused; use fonts_pair first. An upload whose license is not OFL, Apache or UFL needs licenseConfirmed: true after the user confirms they hold a web-font license. Afterwards call await_review with gate "fonts". Tokens can only use the approved families.\nExample: {"heading": "fraunces", "body": "inter", "rationale": "Editorial heading with a neutral UI body."}',
      inputSchema: {
        heading: z.string().min(1).describe("Heading font id or family name"),
        body: z.string().min(1).describe("Body font id or family name"),
        mono: z
          .string()
          .optional()
          .describe("Optional mono font id or family name (role mono)"),
        rationale: z
          .string()
          .refine((v) => v.trim().length > 0, {
            message: "rationale must not be empty",
          })
          .describe("Why this selection fits the brief"),
        voice: z
          .preprocess(stringList, z.array(FontVoiceSchema))
          .optional()
          .describe("Voice tags from the brief, used for scoring"),
        subsets: z
          .preprocess(stringList, z.array(z.string()))
          .optional()
          .describe("Subsets to score and download (default latin, latin-ext)"),
        dataHeavy: z
          .boolean()
          .optional()
          .describe("Data-heavy brief; scoring prefers tabular figures"),
        licenseConfirmed: z
          .boolean()
          .optional()
          .describe("The user confirmed a web-font license for uploaded fonts that are not OFL, Apache or UFL"),
      },
    },
    async (args) => {
      try {
        const guardrails = await store.readGuardrails();
        if (!guardrails) {
          return formatError(
            "Cannot set fonts: no guardrails file exists. Call guardrails_set first.",
            [],
            "Call guardrails_set to define guardrails before setting fonts."
          );
        }
        const commentsFile = await store.readComments();
        const latestGuardrailsReview = findLatestSubmittedReview(
          commentsFile.reviews,
          "guardrails"
        );
        if (
          !latestGuardrailsReview ||
          latestGuardrailsReview.decision !== "approved"
        ) {
          return formatError(
            'Cannot set fonts: guardrails have not been approved. Call await_review with gate "guardrails".',
            [],
            'Call await_review with gate "guardrails".'
          );
        }
        const landing = await store.readLanding();
        const artDirection = await store.readArtDirection();
        if (latestGuardrailsReview.subjectHash !== guardrailsHash(guardrails, landing, artDirection)) {
          return formatError(
            'Cannot set fonts: guardrails changed after approval; call await_review with gate guardrails.',
            [],
            'Call await_review with gate "guardrails".'
          );
        }

        const families = catalogFamilies();
        const uploads = (await readUploads(store)).uploads;
        const resolved: Array<[string, string]> = [
          ["heading", args.heading],
          ["body", args.body],
          ...(args.mono ? [["mono", args.mono] as [string, string]] : []),
        ];
        const records: Record<string, Candidate> = {};
        for (const [slot, query] of resolved) {
          const record = resolveFont(families, query);
          const upload = record ? undefined : findUpload(uploads, query);
          if (!record && !upload) {
            return formatError(
              `Cannot set fonts: ${slot} font "${query}" is not in the catalog or the uploads.`,
              [],
              "Call fonts_search to find a catalog id, upload id or family name."
            );
          }
          if (record) {
            records[slot] = { id: record.id, family: record.family, roles: record.roles, pairing: record, record };
            continue;
          }
          const up = upload as UploadRecord;
          const pairing = uploadPairingFont(up);
          if (!pairing) {
            return formatError(
              `Cannot set fonts: upload "${up.id}" has no class, roles and voice yet.`,
              [],
              `Call fonts_upload with id "${up.id}", class, roles and voice, then call fonts_set again.`
            );
          }
          const blocker = uploadUseBlocker(up, args.licenseConfirmed ?? false);
          if (blocker) {
            return formatError(
              `Cannot set fonts: ${blocker}`,
              [],
              up.license.embeddable
                ? "Ask the user whether they hold a web-font license for it; if yes, call fonts_set again with licenseConfirmed: true."
                : "Choose another font; this one may not be embedded in web pages."
            );
          }
          records[slot] = { id: up.id, family: up.family, roles: pairing.roles, pairing, upload: up };
        }
        const heading = records["heading"] as Candidate;
        const body = records["body"] as Candidate;
        const mono = records["mono"];

        if (mono && !mono.roles.includes("mono")) {
          return formatError(
            `Cannot set fonts: mono font "${mono.id}" does not have the mono role.`,
            [],
            'Call fonts_search with role "mono" to find a mono font.'
          );
        }

        const allowed = guardrails.fonts?.allowedFamilies;
        if (allowed !== undefined) {
          const allowedSet = new Set(allowed.map(normalizeFamily));
          const chosen = [heading, body, ...(mono ? [mono] : [])];
          const outside = [
            ...new Set(
              chosen
                .filter((f) => !allowedSet.has(normalizeFamily(f.family)))
                .map((f) => f.family)
            ),
          ];
          if (outside.length > 0) {
            return formatError(
              `Cannot set fonts: ${outside.join(", ")} ${outside.length === 1 ? "is" : "are"} not in guardrails fonts.allowedFamilies (${allowed.join(", ")}).`,
              [],
              "Either choose allowed families, or update guardrails_set fonts.allowedFamilies and get the guardrails re-approved with await_review gate \"guardrails\"."
            );
          }
        }

        const brief: PairingBrief = {
          ...(args.voice ? { voice: args.voice } : {}),
          ...(args.subsets ? { subsets: args.subsets } : {}),
          ...(args.dataHeavy !== undefined ? { dataHeavy: args.dataHeavy } : {}),
        };
        const pair = scorePair(heading.pairing, body.pairing, brief);
        if (pair.verdict === "reject") {
          return formatError(
            `Cannot set fonts: ${heading.id} + ${body.id} scored ${pair.score} (reject): ${pair.reasons.join("; ")}.`,
            pair.reasons.map((reason) => ({
              rule: "font-pair-rejected",
              severity: "error",
              path: "fonts",
              message: reason,
            })),
            "Call fonts_pair to find ranked pairings, then call fonts_set again."
          );
        }

        const subsets = args.subsets ?? DEFAULT_FONT_SUBSETS;
        const distinct: FontRecord[] = [];
        for (const chosen of [heading, body, ...(mono ? [mono] : [])]) {
          const record = chosen.record;
          if (record && !distinct.some((d) => d.id === record.id)) distinct.push(record);
        }
        const downloaded = new Map<
          string,
          { files: FontPick["files"]; licenseFile: string }
        >();
        for (const record of distinct) {
          try {
            downloaded.set(
              record.id,
              await downloadFonts(
                record,
                path.join(store.designDir, "fonts", record.id),
                { subsets }
              )
            );
          } catch (err: unknown) {
            const message = err instanceof Error ? err.message : String(err);
            return formatError(
              `Cannot set fonts: downloading "${record.id}" failed: ${message}`,
              [],
              "fonts.json was not written. Retry fonts_set."
            );
          }
        }

        const toPick = (chosen: Candidate): FontPick => {
          if (chosen.upload) {
            const up = chosen.upload;
            const confirmed = !up.license.modifiable;
            return {
              id: up.id,
              family: up.family,
              fallback: fallbackStack(up.meta?.class ?? "neo-grotesque"),
              files: up.files.map((f) => ({ path: f.path, style: f.style, weight: f.weight })),
              license: { id: up.license.id, file: up.license.file },
              source: "upload",
              ...(confirmed
                ? {
                    licenseWarning: `License ${up.license.id}: the user confirmed a web-font license; the font must not be modified.`,
                    licenseConfirmed: true,
                  }
                : {}),
            };
          }
          const record = chosen.record as FontRecord;
          const dl = downloaded.get(record.id) as {
            files: FontPick["files"];
            licenseFile: string;
          };
          return {
            id: record.id,
            family: record.family,
            fallback: fallbackStack(record.class),
            files: dl.files,
            license: { id: record.license.id, file: dl.licenseFile },
          };
        };

        const fontsFile: FontsFile = {
          version: 1,
          selection: {
            heading: toPick(heading),
            body: toPick(body),
            ...(mono ? { mono: toPick(mono) } : {}),
          },
          pairing: {
            score: pair.score,
            verdict: pair.verdict,
            reasons: pair.reasons,
            ...(pair.sizeAdjust !== undefined
              ? { sizeAdjust: pair.sizeAdjust }
              : {}),
          },
          rationale: args.rationale.trim(),
          setAt: new Date().toISOString(),
        };
        await store.writeFonts(fontsFile);
        const fontsDir = path.join(store.designDir, "fonts");
        await fsPromises.mkdir(fontsDir, { recursive: true });
        await fsPromises.writeFile(
          path.join(fontsDir, "fonts.css"),
          buildFontFaceCss(fontsFile, relativeFontUrl) + "\n",
          "utf-8"
        );

        const proj = await store.readProject();
        if (proj && (proj.stage === "brief" || proj.stage === "inspiration")) {
          await advanceStage(store, "fonts");
        }

        const fileCount = distinct.reduce(
          (n, r) => n + (downloaded.get(r.id)?.files.length ?? 0),
          0
        );
        const uploadWarnings = [heading, body, ...(mono ? [mono] : [])]
          .map((c) => c.upload)
          .filter((u): u is UploadRecord => u !== undefined && !u.license.modifiable)
          .map((u) => `${u.family}: license ${u.license.id}, used as-is with the user's confirmation.`);
        const warning =
          pair.verdict === "warn"
            ? ` Warning: pairing scored ${pair.score} (warn); review the reasons.`
            : "";
        const summary = `Fonts set: heading ${heading.family}, body ${body.family}${mono ? `, mono ${mono.family}` : ""}. Pairing ${pair.score} (${pair.verdict}); ${fileCount} font file${fileCount === 1 ? "" : "s"} downloaded.${warning} Call await_review with gate "fonts".`;
        return formatResult(summary, {
          heading: { id: heading.id, family: heading.family },
          body: { id: body.id, family: body.family },
          ...(mono ? { mono: { id: mono.id, family: mono.family } } : {}),
          score: pair.score,
          verdict: pair.verdict,
          reasons: pair.reasons,
          ...(pair.sizeAdjust !== undefined
            ? { sizeAdjust: pair.sizeAdjust }
            : {}),
          ...(pair.verdict === "warn" ? { warning: `Pairing scored ${pair.score} (warn).` } : {}),
          files: fileCount,
          ...(uploadWarnings.length > 0 ? { licenseWarnings: [...new Set(uploadWarnings)] } : {}),
          instruction: 'Call await_review with gate "fonts".',
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to set fonts: ${message}`);
      }
    }
  );

  // Font customization and uploads (fonts wave 2).
  const fontToolDeps: FontToolDeps = {
    store,
    catalog: catalogFamilies,
    fetchSources,
  };
  const toolOutcome = (outcome: ToolOutcome) =>
    outcome.ok
      ? formatResult(outcome.summary, outcome.data)
      : formatError(outcome.error, outcome.issues ?? [], outcome.instruction);
  const jsonList = (val: unknown): unknown => {
    if (typeof val !== "string") return val;
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  };

  server.registerTool(
    "fonts_customize",
    {
      title: "Customize Font",
      description:
        'Build a modified copy of the heading, body or mono font: instance pins or narrows variable axes, freeze bakes OpenType features (tnum, ss01, cv05) into the default glyphs, subset keeps named subsets, unicode ranges or text, spacing bakes tracking and per-character sidebearings (thousandths of an em). Operations run in that order whatever order they are given. The result gets the new family name (no word of the original name or its Reserved Font Names), lives in design/fonts/custom/<slug>/ with the license, CHANGES.md and provenance.json, and replaces the font in every role that used it. Only OFL, Apache and UFL fonts. Calling again starts from the original. Re-opens the fonts gate.\nExample: {"role": "body", "family": "Ledger Text", "operations": [{"op": "instance", "axes": {"wght": {"min": 400, "max": 700}, "opsz": 14}}, {"op": "freeze", "features": ["tnum", "ss01"]}, {"op": "subset", "subsets": ["latin", "latin-ext"]}, {"op": "spacing", "tracking": 10}]}',
      inputSchema: {
        role: z.enum(["heading", "body", "mono"]).describe("Which selected font to customize"),
        family: z.string().min(1).describe("New family name for the modified font"),
        operations: z
          .preprocess(jsonList, CustomizeOperationsSchema)
          .describe("instance, freeze, subset and spacing operations, each at most once"),
        copyrightHolder: z
          .string()
          .optional()
          .describe("Name added to the copyright notice for the modifications (default: the project authors)"),
      },
    },
    async (args) => {
      try {
        return toolOutcome(
          await customizeFonts(fontToolDeps, {
            role: args.role,
            family: args.family,
            operations: args.operations,
            ...(args.copyrightHolder ? { copyrightHolder: args.copyrightHolder } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to customize font: ${message}`);
      }
    }
  );

  server.registerTool(
    "wordmark_create",
    {
      title: "Create Wordmark",
      description:
        'Draw the brand name as outlined SVG paths in the selected heading font (or body or mono), shaped with HarfBuzz so kerning, ligatures and the chosen OpenType features apply. axes sets variable axes (a heavier wght and a display opsz suit logos), tracking spaces every letter and kerning adjusts named pairs, both in thousandths of an em. The SVG fills with currentColor, so the mark takes its color from tokens. Only OFL, Apache and UFL fonts; outlines are artwork, so a Reserved Font Name does not restrict the logo. Saves design/brand/wordmark-<name>.svg with a provenance JSON naming the font, license and settings. Warns on caps without tracking (wordmark-caps-tracking), tracking below -60 (wordmark-tracking) and pair adjustments beyond 120 (wordmark-kerning). Refuses characters the font lacks.\nExample: {"text": "Ledger", "axes": {"wght": 680, "opsz": 32}, "tracking": -20, "kerning": {"Le": -10}, "features": ["ss01"]}',
      inputSchema: WordmarkInputSchema.shape,
    },
    async (args) => {
      try {
        return toolOutcome(await createWordmark(store, WordmarkInputSchema.parse(args)));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to create wordmark: ${message}`);
      }
    }
  );

  server.registerTool(
    "fonts_upload",
    {
      title: "Upload Fonts",
      description:
        'Add the user\'s own font files (TTF, OTF or WOFF2) of one family from paths, or describe an upload (including one dropped on the canvas specimen board) with class, roles and voice so fonts_pair and fonts_set can use it. The license is read from the name table: OFL, Apache and UFL fonts can be used and customized; proprietary or unknown fonts are never modified and need licenseConfirmed on fonts_set; fonts whose fsType forbids embedding cannot be used. Files go to design/fonts/uploads/<slug>/.\nExample: {"paths": ["assets/fonts/AcmeSans-Regular.ttf", "assets/fonts/AcmeSans-Italic.ttf"], "class": "humanist-sans", "roles": ["text", "ui"], "voice": ["friendly", "calm"]}',
      inputSchema: {
        paths: z
          .preprocess(stringList, z.array(z.string().min(1)))
          .optional()
          .describe("Font files of one family; relative paths start at the project root"),
        id: z
          .string()
          .optional()
          .describe("Existing upload id (upload:<slug>) or family to describe"),
        class: FontClassSchema.optional().describe("Font class"),
        roles: z
          .preprocess(stringList, z.array(FontRoleSchema))
          .optional()
          .describe("Roles: text, ui, display, mono, data"),
        voice: z
          .preprocess(stringList, z.array(FontVoiceSchema))
          .optional()
          .describe("Voice tags"),
        notes: z.string().optional().describe("Short notes on the face"),
      },
    },
    async (args) => {
      try {
        return toolOutcome(
          await uploadFonts(fontToolDeps, {
            ...(args.paths ? { paths: args.paths } : {}),
            ...(args.id !== undefined ? { id: args.id } : {}),
            ...(args.class ? { class: args.class } : {}),
            ...(args.roles ? { roles: args.roles } : {}),
            ...(args.voice ? { voice: args.voice } : {}),
            ...(args.notes !== undefined ? { notes: args.notes } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to upload fonts: ${message}`);
      }
    }
  );

  // Icons: choose a library, search it, add icons.
  const iconToolDeps: IconToolDeps = {
    store,
    loadSet: loadIconSet,
    fontClasses: async () => {
      const fonts = await store.readFonts();
      if (!fonts) return [];
      const uploads = (await readUploads(store)).uploads;
      const picks = [fonts.selection.heading, fonts.selection.body];
      const classes: FontClass[] = [];
      for (const pick of picks) {
        const id = pick.customized?.from.id ?? pick.id;
        const cls = catalogFamilies().find((f) => f.id === id)?.class ?? uploads.find((u) => u.id === id)?.meta?.class;
        if (cls && !classes.includes(cls)) classes.push(cls);
      }
      return classes;
    },
    bodyWeight: async () => {
      const fonts = await store.readFonts();
      return fonts ? bodyTextWeight(fonts.selection.body.files) : undefined;
    },
  };
  const iconBriefSchema = {
    voice: z
      .preprocess(stringList, z.array(FontVoiceSchema))
      .optional()
      .describe("Voice tags from the brief (same tags as fonts)"),
    corners: z.enum(["rounded", "sharp"]).optional().describe("Corner style; defaults from guardrails radius.maxPx (2px or less is sharp)"),
    radiusPx: z.number().nonnegative().optional().describe("Largest radius in px, when corners is not given"),
    strokeWidth: z.number().positive().max(4).optional().describe("Target line weight in px at 24px"),
    activeState: z.boolean().optional().describe("The product needs filled icons for selected or active states (tab bars, toggles)"),
    duotone: z.boolean().optional().describe("The product wants two-tone icons"),
    framework: z
      .enum(["react", "vue", "svelte", "react-native", "static"])
      .optional()
      .describe("App framework, to prefer libraries with a package for it"),
  };
  type IconBriefArgs = {
    voice?: FontVoice[] | undefined;
    corners?: "rounded" | "sharp" | undefined;
    radiusPx?: number | undefined;
    strokeWidth?: number | undefined;
    activeState?: boolean | undefined;
    duotone?: boolean | undefined;
    framework?: "react" | "vue" | "svelte" | "react-native" | "static" | undefined;
  };
  const iconBrief = (args: IconBriefArgs) => ({
    ...(args.voice ? { voice: args.voice } : {}),
    ...(args.corners ? { corners: args.corners } : {}),
    ...(args.radiusPx !== undefined ? { radiusPx: args.radiusPx } : {}),
    ...(args.strokeWidth !== undefined ? { strokeWidth: args.strokeWidth } : {}),
    ...(args.activeState !== undefined ? { activeState: args.activeState } : {}),
    ...(args.duotone !== undefined ? { duotone: args.duotone } : {}),
    ...(args.framework ? { framework: args.framework } : {}),
  });

  server.registerTool(
    "icons_libraries",
    {
      title: "Rank Icon Libraries",
      description:
        'Rank icon libraries for the brief. Without query: the seven curated libraries (Neat Icons, Lucide, Phosphor, Hugeicons, Iconoir, Tabler Icons, Lineicons). Sets the user uploaded with icons_upload are always scored and come back under "uploads". With query: searches about 280 Iconify sets by id, name, category, author or license, downloads the top matches (up to 5), measures their styles (kind, line weight, corners) and scores them; the rest come back under "more". Each result has the best style, score (0 to 100), verdict (accept at 70 or above, warn at 50 to 69, reject below 50), reasons, styles, license and packages; Iconify results add licenseStatus (allowed, attribution, or approval: the user must approve the license). Corners default from guardrails radius.maxPx and voice is also read from the approved font classes. Call at the icons stage, after the fonts gate.\nExample: {"query": "material", "voice": ["calm", "technical"], "activeState": true, "framework": "react"}',
      inputSchema: {
        ...iconBriefSchema,
        limit: z.number().int().positive().max(7).optional().describe("Number of libraries to return (default 7; at most 5 Iconify sets are measured)"),
        query: z.string().optional().describe("Search Iconify sets, e.g. \"material\", \"fluent\", \"mdi\", \"CC-BY\""),
      },
    },
    async (args) => {
      try {
        return toolOutcome(await listIconLibraries(iconToolDeps, iconBrief(args), args.limit ?? 7, args.query));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to rank icon libraries: ${message}`);
      }
    }
  );

  server.registerTool(
    "icons_upload",
    {
      title: "Upload Icons",
      description:
        'Add the user\'s own SVG icon set from a folder, a .zip or one .svg file (the canvas Icons board takes the same as a drop). Each file is cleaned to a single-colour icon: currentColor, no classes, style blocks or editor metadata, viewBox kept. Files that draw in more than one colour, are not square, are drawn on another grid than the rest, or carry scripts, images, text or gradients are skipped with the reason. Styles come from subfolders, else from name suffixes (home-outline, home-filled), and are measured like Iconify sets. The license is read from a LICENSE file, package.json or SPDX headers; none found is "unknown", which icons_set sends to the user for approval. Files go to design/icons/sources/<id>/; the id is upload-<name>. A second upload with the same id adds and replaces icons unless replace is set. Then choose it with icons_set.\nExample: {"path": "assets/acme-icons.zip", "name": "Acme"}',
      inputSchema: {
        path: z.string().min(1).describe("Folder, .zip or .svg; relative paths start at the project root"),
        name: z.string().optional().describe("Display name of the set; also gives the id (upload-<name>) when id is left out"),
        id: z.string().optional().describe("Set id; upload- is added when missing. Defaults to the folder or zip name"),
        replace: z.boolean().optional().describe("Remove the earlier upload with this id first"),
      },
    },
    async (args) => {
      try {
        return toolOutcome(
          await uploadIcons(iconToolDeps, {
            path: args.path,
            ...(args.name !== undefined ? { name: args.name } : {}),
            ...(args.id !== undefined ? { id: args.id } : {}),
            ...(args.replace ? { replace: true } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to upload icons: ${message}`);
      }
    }
  );

  server.registerTool(
    "icons_search",
    {
      title: "Search Icons",
      description:
        'Search icons by name, tag and category in the chosen library and its secondary sets, or in the libraries passed. Pass several queries to check that a library covers every icon the product needs (3 results each by default). includeSvg returns the markup of each result to study before drawing a custom icon. The first call for a library downloads its pinned npm package (checked against its integrity hash) and caches it. Iconify set ids work the same way. Results carry name, styles, tags and category. In a custom set (library "custom") it lists the icons already drawn and, under toDraw, the queries to draw with icons_create; no coverage is needed.\nExample: {"queries": ["home", "search", "settings", "notification"], "libraries": ["lucide", "phosphor"]}',
      inputSchema: {
        query: z.string().min(1).optional().describe("One search query"),
        queries: z
          .preprocess(stringList, z.array(z.string().min(1)))
          .optional()
          .describe("Several queries, for a coverage check"),
        libraries: z
          .preprocess(stringList, z.array(z.string().min(1)))
          .optional()
          .describe("Library ids to search; default is the chosen library"),
        style: z.string().optional().describe("Only icons that have this style"),
        limit: z.number().int().positive().max(50).optional().describe("Results per query"),
        includeSvg: z
          .boolean()
          .optional()
          .describe("Return each result's normalized SVG (at most 5 per query): reference geometry before drawing a custom icon"),
      },
    },
    async (args) => {
      try {
        const queries = [...(args.query ? [args.query] : []), ...(args.queries ?? [])];
        if (queries.length === 0) {
          return formatError("Failed to search icons: pass query or queries.", [], 'Pass {"query": "home"}.');
        }
        return toolOutcome(
          await searchIcons(iconToolDeps, {
            queries,
            ...(args.libraries ? { libraries: args.libraries } : {}),
            ...(args.style ? { style: args.style } : {}),
            ...(args.limit !== undefined ? { limit: args.limit } : {}),
            ...(args.includeSvg ? { includeSvg: true } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to search icons: ${message}`);
      }
    }
  );

  server.registerTool(
    "icons_set",
    {
      title: "Set Icon Library",
      description:
        'Save the icon choice to design/icons.json: library, style, optional activeStyle (a filled style for selected states), strokeWidth (applied only to styles drawn with real strokes), sizes, and a rationale naming the libraries compared and rejected. Requires the approved fonts gate. A reject score is refused. Changing library or style re-renders added icons that exist in the new style and drops the rest. Writes the library license to design/icons/LICENSE.txt. An Iconify set is pinned to its npm version and integrity in icons.json; a CC BY set also writes design/icons/credits.json; a set whose license is not used without asking (copyleft, share-alike, non-commercial, unknown) is refused until the user approves it at await_review gate "icon-license". library "custom" starts a set drawn entirely with icons_create: pass custom with kind, strokeWidth, corners and caps, or leave them out so corners follow guardrails radius.maxPx and the line follows the body font weight (1.5px at 400, 2px at 500 to 600). secondary lists sets that fill gaps in the library (an icon it lacks); each is accepted only when a style of the same kind measures like the default style: same corners, caps and joins, line within 0.25px, median size within 1.5 units, overlapping density. A refusal names each gap. An adjustable secondary is drawn at the primary line. Its license follows the same policy, and it adds no active style.\nExample: {"library": "phosphor", "style": "regular", "activeStyle": "fill", "sizes": [16, 20, 24], "rationale": "Compared Phosphor, Lucide and Tabler. Lucide rejected: no filled pair for the tab bar. Tabler rejected: 2px line is heavier than the body text.", "voice": ["friendly"], "activeState": true}',
      inputSchema: {
        library: z.string().min(1).describe('Curated id (neat, lucide, phosphor, hugeicons, iconoir, tabler, lineicons), an Iconify set id from icons_libraries with query (mdi, material-symbols, fluent...), an uploaded set (upload-<name>), or "custom" for a set drawn with icons_create'),
        style: z.string().optional().describe("Default style id; omitted picks the best for the brief"),
        activeStyle: z.string().optional().describe("Style for selected or active states"),
        sizes: z
          .preprocess(stringList, z.array(z.coerce.number().int().positive()))
          .optional()
          .describe("Icon sizes in px used by the product (default 16, 20, 24)"),
        rationale: z.string().min(1).describe("What was compared and rejected, and why"),
        custom: CustomSetSpecSchema.partial()
          .optional()
          .describe('library "custom" only: kind (stroke or fill), strokeWidth, corners (rounded or sharp), caps (butt or square, sharp sets). Gaps come from guardrails radius.maxPx and the body font weight'),
        name: z.string().optional().describe('library "custom" only: display name of the set'),
        secondary: z
          .preprocess(
            stringList,
            z.array(z.union([z.string().min(1), z.object({ library: z.string().min(1), style: z.string().optional() })]))
          )
          .optional()
          .describe('Sets used for icons the library lacks, e.g. ["tabler"] or [{"library": "mdi", "style": "outline"}]; each must match the default style'),
        ...iconBriefSchema,
      },
    },
    async (args) => {
      try {
        const commentsFile = await store.readComments();
        const fontsFile = await store.readFonts();
        const latestFontsReview = findLatestSubmittedReview(commentsFile.reviews, "fonts");
        if (!fontsFile || !latestFontsReview || latestFontsReview.decision !== "approved") {
          return formatError(
            'Cannot set icons: fonts have not been approved. Call fonts_set, then await_review with gate "fonts".',
            [],
            'Call fonts_set, then await_review with gate "fonts".'
          );
        }
        if (latestFontsReview.subjectHash !== fontsHash(fontsFile)) {
          return formatError(
            'Cannot set icons: fonts changed after approval; call await_review with gate "fonts".',
            [],
            'Call await_review with gate "fonts".'
          );
        }
        return toolOutcome(
          await setIcons(iconToolDeps, {
            library: args.library,
            ...(args.style ? { style: args.style } : {}),
            ...(args.activeStyle ? { activeStyle: args.activeStyle } : {}),
            ...(args.strokeWidth !== undefined ? { strokeWidth: args.strokeWidth } : {}),
            ...(args.sizes ? { sizes: args.sizes } : {}),
            ...(args.custom ? { custom: args.custom } : {}),
            ...(args.name !== undefined ? { name: args.name } : {}),
            ...(args.secondary ? { secondary: args.secondary } : {}),
            rationale: args.rationale,
            brief: iconBrief(args),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to set icons: ${message}`);
      }
    }
  );

  server.registerTool(
    "icons_add",
    {
      title: "Add Icons",
      description:
        'Add icons from the chosen library by exact name (find names with icons_search). Each icon is written to design/icons/<style>/<name>.svg with currentColor, the chosen stroke width and data-icon="library:name", and added to design/icons/sprite.svg (symbol id icon-<name>, or icon-<name>-<style> for the active style). The result returns the svg markup to inline in component html. Unknown names come back with suggestions. validate reports inline icons that were not added or come from another library. An icon from a secondary set listed in icons_set is named "set:name" (or {name, set}): it is written to design/icons/<set>/<style>/<name>.svg at the line it was matched at, with data-icon="set:name" and sprite id icon-<set>-<name>. A name the library lacks points to secondary sets that have it. A custom set has no library icons: draw them with icons_create.\nExample: {"names": ["house", "magnifying-glass", {"name": "house", "style": "fill", "usage": "active tab"}]}',
      inputSchema: {
        names: z
          .preprocess(
            (v) => {
              if (typeof v !== "string") return v;
              const parsed = jsonList(v);
              return typeof parsed === "string" ? stringList(parsed) : parsed;
            },
            z.array(
              z.union([
                z.string().min(1),
                z.object({
                  name: z.string().min(1),
                  style: z.string().optional(),
                  usage: z.string().optional(),
                  set: z.string().optional(),
                }),
              ])
            )
          )
          .describe('Icon names ("set:name" for a secondary set), or {name, style, usage, set} objects'),
        style: z.string().optional().describe("Style for plain names (default: the chosen style)"),
      },
    },
    async (args) => {
      try {
        const requests = args.names.map((n) =>
          typeof n === "string"
            ? { name: n, ...(args.style ? { style: args.style } : {}) }
            : {
                name: n.name,
                ...(n.style ?? args.style ? { style: n.style ?? args.style } : {}),
                ...(n.usage ? { usage: n.usage } : {}),
                ...(n.set ? { set: n.set } : {}),
              }
        );
        return toolOutcome(await addIcons(iconToolDeps, requests));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to add icons: ${message}`);
      }
    }
  );

  server.registerTool(
    "icons_create",
    {
      title: "Create Custom Icon",
      description:
        'Draw an icon the chosen library does not have, or any icon of a custom set (icons_set library "custom", where queries are not needed and size, weight and detail are checked against curated bands until 8 icons are approved at the kit gate, then against those icons). In a library, only after icons_search found no fit for the concept and at least one synonym or metaphor (pass those terms as queries; a query that names a library icon exactly is refused). The SVG must follow the chosen style: viewBox 0 0 24 24; path, circle, ellipse, rect, line, polyline, polygon and g only; currentColor; stroke styles use fill none with the set\'s stroke-width, caps and joins (round for rounded sets; butt or square caps and miter joins for sharp sets); fill styles use solid currentColor shapes; ink (stroke included) inside 1 to 23, its box centered within 1 and its center of gravity within 2 of (12, 12); largest side within 3 under to 2 over the library median; ink coverage inside the library\'s 5th to 95th percentile; separate shapes at least 0.75 stroke widths (and 1 unit) apart edge to edge; no more segments than 95% of library icons; rect rx 2 to 4 (short side 8 or more) or 0.5 to 1.5 (smaller) in rounded sets and 0 in sharp sets; at most 12 shapes, 3 decimals; no transforms, text, styles or ids. Instead of svg, pass shapes (circle, rect, line, polyline, arc, polygon, chevron, plus, arrow, dot on the 24 grid): the server writes the SVG in the set\'s style, sizes a circle with no r and a rect with keyline square, portrait or landscape to the keylines, runs chevron and arrow arms at 45°, and snaps straight strokes onto whole pixels. Breaking any rule refuses the icon with every issue and its fix. Controls showing a custom icon need visible text (validate rule custom-icon-unlabeled). Saved to design/icons/custom/<style>/<name>.svg with data-icon="custom:<name>" and flagged on the canvas Icons board for review at the kit gate.\nExample: {"name": "invoice-overdue", "description": "Document with folded corner and a clock at the lower right: invoice past due", "queries": ["invoice overdue", "late payment", "bill clock"], "basedOn": "file", "svg": "<svg viewBox=\\"0 0 24 24\\" fill=\\"none\\" stroke=\\"currentColor\\" stroke-width=\\"2\\" stroke-linecap=\\"round\\" stroke-linejoin=\\"round\\"><path d=\\"M7.5 21H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h7l3 3v1.5\\"/><circle cx=\\"16\\" cy=\\"16\\" r=\\"6\\"/><path d=\\"M16 13.5V16l1.5 1.5\\"/></svg>"}',
      inputSchema: {
        name: z.string().min(1).describe("Kebab-case name, not used by the library"),
        svg: z.string().min(1).optional().describe("The SVG drawing on the 24 unit grid; or pass shapes"),
        shapes: z
          .array(IconShapeSchema)
          .min(1)
          .optional()
          .describe("Primitives the server builds into SVG in the set's style, instead of svg"),
        description: z.string().min(1).describe("What the icon depicts and the metaphor"),
        queries: z
          .preprocess(stringList, z.array(z.string().min(1)))
          .optional()
          .describe("Terms searched with icons_search that found no fitting icon (at least 2); not needed in a custom set"),
        style: z.string().optional().describe("The chosen style (default) or the active style"),
        basedOn: z.string().optional().describe("Library icon the drawing extends, if any"),
        usage: z.string().optional().describe("Where the icon is used"),
      },
    },
    async (args) => {
      try {
        return toolOutcome(
          await createIcon(iconToolDeps, {
            name: args.name,
            ...(args.svg !== undefined ? { svg: args.svg } : {}),
            ...(args.shapes !== undefined ? { shapes: args.shapes } : {}),
            description: args.description,
            queries: args.queries ?? [],
            ...(args.style ? { style: args.style } : {}),
            ...(args.basedOn ? { basedOn: args.basedOn } : {}),
            ...(args.usage ? { usage: args.usage } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to create icon: ${message}`);
      }
    }
  );

  // Logos: brand and tool marks, never drawn, never counted as icons.
  const logoToolDeps = { store, loadLogos: loadLogoSet };

  server.registerTool(
    "icons_animate",
    {
      title: "Animate Icon",
      description:
        'CSS for a common icon animation, to paste into the screen or component styles. Patterns: draw (stroke drawing to confirm an action), pop (tactile press feedback), spin (indeterminate loading), pulse (live or loading status), bounce and wiggle (attention cues that settle after 1 to 3 cycles), toggle-rotate (chevron following aria-expanded), swap (crossfade one icon into another, such as copy into check), menu-close (three lines into a close mark). Each animates only transform, opacity or stroke-dashoffset, keeps scale uniform, rotates parts around their own box (transform-box: fill-box), takes timing from the motion library (feedback 150 to 250ms, state changes 200 to 300ms, loops 1 to 2s per cycle) and includes its prefers-reduced-motion block. Returns css, the markup it expects and how it is triggered. Only spin and pulse loop; render_check flags endless loops on other icons (icon-anim-loop).\nExample: {"pattern": "swap", "selector": ".copy-button .icon-swap"}',
      inputSchema: {
        pattern: z.enum(ICON_ANIMATION_PATTERNS).describe("The animation pattern"),
        selector: z.string().min(1).optional().describe("Selector of the icon's <svg> (wrapper for swap); defaults to .icon-<pattern>"),
      },
    },
    async (args) => {
      const anim = iconAnimation({ pattern: args.pattern, ...(args.selector ? { selector: args.selector } : {}) });
      return formatResult(`${anim.pattern}: ${anim.use} ${anim.durationMs}ms, ${anim.iterations === null ? "loops" : `${anim.iterations} cycle${anim.iterations === 1 ? "" : "s"}`}.`, anim);
    }
  );

  server.registerTool(
    "logos_search",
    {
      title: "Search Logos",
      description:
        'Search brand and tool logos by name, title and alias in Simple Icons (simple-icons: one-colour marks with the brand color (in oklch) and guidelines) and SVG Logos by Gil Barbara (logos: full colour; names ending in -icon are the mark alone, others include the wordmark). Both are CC0 npm packages pinned by version and integrity; a few Simple Icons marks carry a license of their own (licenseStatus shows it). Use logos only for integrations, tools and partners the product really works with. Results carry ref ("source:name") to pass to logos_add, title, variant, width, height, color (oklch) and license.\nExample: {"queries": ["stripe", "github", "slack"]}',
      inputSchema: {
        query: z.string().min(1).optional().describe("One brand or tool name"),
        queries: z
          .preprocess(stringList, z.array(z.string().min(1)))
          .optional()
          .describe("Several brand or tool names"),
        sources: z
          .preprocess(stringList, z.array(z.enum(["simple-icons", "logos"])))
          .optional()
          .describe("simple-icons, logos, or both (default)"),
        limit: z.number().int().positive().max(20).optional().describe("Results per query"),
        includeSvg: z.boolean().optional().describe("Return each result's SVG"),
      },
    },
    async (args) => {
      try {
        const queries = [...(args.query ? [args.query] : []), ...(args.queries ?? [])];
        if (queries.length === 0) return formatError("Failed to search logos: pass query or queries.", [], 'Pass {"query": "stripe"}.');
        return toolOutcome(
          await searchLogos(logoToolDeps, {
            queries,
            ...(args.sources ? { sources: args.sources } : {}),
            ...(args.limit !== undefined ? { limit: args.limit } : {}),
            ...(args.includeSvg ? { includeSvg: true } : {}),
          })
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to search logos: ${message}`);
      }
    }
  );

  server.registerTool(
    "logos_add",
    {
      title: "Add Logos",
      description:
        'Add logos by ref from logos_search ("simple-icons:stripe", "logos:github-icon"); a plain name is looked up in simple-icons, then logos. Each is written to design/logos/<source>/<name>.svg, recorded in design/logos.json and design/logos/credits.json (source, version, license, guidelines, trademark note), and returned as svg markup with class="logo", data-logo="source:name", role="img" and aria-label (pass title when the brand spells its name differently). Mono logos take currentColor (set the brand color, in oklch, as color when the brand needs it); colours in the returned svg are written as oklch(); colour logos keep their colours and proportions, 24px high. A logo whose own license is not used without asking goes through await_review gate "icon-license". validate reports logos that were not added, and marketing screens that show logos without a visible trademark line. Never draw a logo or a look-alike with icons_create.\nExample: {"names": ["simple-icons:stripe", {"name": "logos:github-icon", "title": "GitHub", "usage": "integrations grid"}]}',
      inputSchema: {
        names: z
          .preprocess(
            (v) => {
              if (typeof v !== "string") return v;
              const parsed = jsonList(v);
              return typeof parsed === "string" ? stringList(parsed) : parsed;
            },
            z.array(
              z.union([
                z.string().min(1),
                z.object({
                  name: z.string().min(1),
                  source: z.enum(["simple-icons", "logos"]).optional(),
                  title: z.string().optional(),
                  usage: z.string().optional(),
                }),
              ])
            )
          )
          .describe('Logo refs or names, or {name, source, title, usage} objects'),
      },
    },
    async (args) => {
      try {
        const requests = args.names.map((n) =>
          typeof n === "string"
            ? { name: n }
            : {
                name: n.name,
                ...(n.source ? { source: n.source } : {}),
                ...(n.title ? { title: n.title } : {}),
                ...(n.usage ? { usage: n.usage } : {}),
              }
        );
        return toolOutcome(await addLogos(logoToolDeps, requests));
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to add logos: ${message}`);
      }
    }
  );

  server.registerTool(
    "motion_curve",
    {
      title: "Motion Curve",
      description:
        'Turn words into motion, or a curve into words. With words ("snappy dropdown open", "calm drawer close", "playful toggle"): picks a published curve (Material 3, Carbon, Fluent 2, Apple springs) by feel (snappy, smooth, bouncy, emphasized, productive, linear), role (enter, exit, move) and size (small, medium, large), with a duration and motion.* entries ready for tokens_set; enters come with a matching exit at 0.7x. With easing (any cubic-bezier(), linear() or keyword): describes start and end speed, overshoot and anticipation, and names the nearest published curves. With neither: returns the curve and duration library. Call when choosing motion tokens or reading a curve you found.\nExample: {"words": "snappy dropdown open"}',
      inputSchema: {
        words: z.string().optional().describe("Feel, role and element in plain words"),
        easing: z.string().optional().describe("A CSS easing to describe, e.g. cubic-bezier(0.2, 0, 0, 1)"),
        role: z.enum(["enter", "exit", "move"]).optional().describe("Overrides the role read from words"),
        size: z.enum(["small", "medium", "large"]).optional().describe("Overrides the size read from words"),
      },
    },
    async (args) => {
      if (args.words !== undefined && args.words.trim().length > 0) {
        const suggestion = motionFromWords({
          words: args.words,
          ...(args.role ? { role: args.role } : {}),
          ...(args.size ? { size: args.size } : {}),
        });
        return formatResult(
          `${suggestion.feel} ${suggestion.role} (${suggestion.size}): ${suggestion.easing.length > 80 ? suggestion.reference.id : suggestion.easing}, ${suggestion.durationMs}ms, from ${suggestion.reference.id}.`,
          suggestion
        );
      }
      if (args.easing !== undefined && args.easing.trim().length > 0) {
        const description = describeEasing(args.easing);
        if (!description) {
          return formatError(`Cannot read "${args.easing}" as an easing; pass cubic-bezier(), linear() or a keyword.`);
        }
        return formatResult(`${description.words.join(", ")}; closest to ${description.nearest[0]?.id ?? "none"}.`, description);
      }
      return formatResult("Published curves and durations.", {
        curves: REFERENCE_CURVES.map((c) => ({ ...c, css: referenceCurveCss(c) })),
        durations: REFERENCE_DURATIONS,
        sources: CURVE_SOURCES,
      });
    }
  );

  server.registerTool(
    "tokens_set",
    {
      title: "Set Design Tokens",
      description:
        'Deep-merge DTCG design tokens into the existing token file (the default). Write every color, light and dark, as oklch(L C h) or oklch(L C h / a), or as an alias; hex, rgb(), hsl() and named colors fail color-format. Pass replace: true to overwrite the whole file; tokens not in the call are then removed. The result lists token groups added, changed and removed, and the total token count. The merge parameter is deprecated and ignored. Call during the tokens stage.\nExample: {"tokens": {"color": {"primary": {"$value": "oklch(0.21 0.02 260)", "$type": "color"}}}}',
      inputSchema: {
        tokens: z
          .record(z.string(), z.unknown())
          .describe("Design tokens in W3C DTCG tree format"),
        replace: z
          .boolean()
          .optional()
          .describe(
            "Overwrite the whole token file instead of merging. Default false."
          ),
        merge: z
          .boolean()
          .optional()
          .describe("Deprecated and ignored. Merging is the default."),
      },
    },
    async (args) => {
      try {
        const guardrails = await store.readGuardrails();
        if (!guardrails) {
          return formatError(
            'Cannot set tokens: no guardrails file exists. Call guardrails_set first.',
            [],
            'Call guardrails_set to define guardrails before setting tokens.'
          );
        }

        const landing = await store.readLanding();
        const artDirection = await store.readArtDirection();
        const currentGuardrailsHash = guardrailsHash(guardrails, landing, artDirection);
        const commentsFile = await store.readComments();
        const latestGuardrailsReview = findLatestSubmittedReview(
          commentsFile.reviews,
          "guardrails"
        );
        if (!latestGuardrailsReview || latestGuardrailsReview.decision !== "approved") {
          return formatError(
            'Cannot set tokens: guardrails have not been approved. Call await_review with gate "guardrails".',
            [],
            'Call await_review with gate "guardrails".'
          );
        }

        if (latestGuardrailsReview.subjectHash !== currentGuardrailsHash) {
          return formatError(
            'Cannot set tokens: guardrails changed after approval; call await_review with gate guardrails.',
            [],
            'Call await_review with gate "guardrails".'
          );
        }

        const fontsFile = await store.readFonts();
        const latestFontsReview = findLatestSubmittedReview(
          commentsFile.reviews,
          "fonts"
        );
        if (!fontsFile || !latestFontsReview || latestFontsReview.decision !== "approved") {
          return formatError(
            'Cannot set tokens: fonts have not been approved. Call fonts_set, then await_review with gate "fonts".',
            [],
            'Call fonts_set, then await_review with gate "fonts".'
          );
        }
        if (latestFontsReview.subjectHash !== fontsHash(fontsFile)) {
          return formatError(
            'Cannot set tokens: fonts changed after approval; call await_review with gate "fonts".',
            [],
            'Call await_review with gate "fonts".'
          );
        }

        const replace = args.replace === true;
        const existing = await store.readTokens();
        let finalTokens: TokensFile = args.tokens;
        if (!replace && existing) {
          finalTokens = deepMerge(
            existing as Record<string, unknown>,
            args.tokens
          );
        }
        const diff = diffTokens(existing, finalTokens);
        const lockCheck = await checkLocksBeforeWrite(designState, {
          "tokens.json": JSON.stringify(finalTokens, null, 2) + "\n",
        });
        if (lockCheck.blocked) {
          return lockCheck.response;
        }
        await store.writeTokens(finalTokens);
        const proj = await store.readProject();
        if (
          proj &&
          (proj.stage === "brief" ||
            proj.stage === "inspiration" ||
            proj.stage === "fonts")
        ) {
          await advanceStage(store, "tokens");
        }
        const project = await store.readProject();
        const platforms = project?.platforms ?? ["web"];
        const tokenValidation = validateTokens(finalTokens, platforms);
        const fontIssues = validateFontsApproved(finalTokens, fontsFile);
        const effectiveGuardrails = await store.readEffectiveGuardrails();
        let guardrailTokenIssues: Issue[] = [];
        if (effectiveGuardrails) {
          const emptyComponents: ComponentsFile = { components: [] };
          const guardrailRes = validateGuardrails(
            effectiveGuardrails,
            finalTokens,
            emptyComponents
          );
          guardrailTokenIssues = guardrailRes.issues.filter(isTokenGuardrailIssue);
        }
        const allIssues = [
          ...tokenValidation.issues,
          ...fontIssues,
          ...guardrailTokenIssues,
        ];
        const validation = {
          ok: allIssues.every((i) => i.severity !== "error"),
          issues: allIssues,
        };
        const errors = validation.issues.filter(
          (i) => i.severity === "error"
        ).length;
        const warnings = validation.issues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `${formatTokenDiff(diff, replace)}\nValidation: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return await finalizeWriteWithState(designState, lockCheck.preWrite, summary, {
          ...validation,
          mode: replace ? "replace" : "merge",
          changes: {
            added: diff.added,
            changed: diff.changed,
            removed: diff.removed,
          },
          totalTokens: diff.totalTokens,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to set tokens: ${message}`);
      }
    }
  );

  server.registerTool(
    "component_upsert",
    {
      title: "Upsert Component",
      description:
        'Create or update a UI kit component and validate tokens and copy. Call during the kit stage.\nExample: {"component": {"id": "button", "name": "Button", "description": "Primary button", "variants": ["default"], "states": [], "tokens": [], "html": "<button>Click</button>"}}',
      inputSchema: {
        component: ComponentSchema.describe(
          "Component matching ComponentSchema"
        ),
      },
    },
    async (args) => {
      try {
        const existingComponents = await store.readComponents();
        const existingIdx = existingComponents.components.findIndex(
          (c) => c.id === args.component.id
        );
        const nextComponents = [...existingComponents.components];
        if (existingIdx >= 0) {
          nextComponents[existingIdx] = args.component;
        } else {
          nextComponents.push(args.component);
        }
        const nextComponentsFile: ComponentsFile = {
          ...existingComponents,
          components: nextComponents,
        };
        const lockCheck = await checkLocksBeforeWrite(designState, {
          "components.json": JSON.stringify(nextComponentsFile, null, 2) + "\n",
        });
        if (lockCheck.blocked) {
          return lockCheck.response;
        }
        await store.upsertComponent(args.component);
        const proj = await store.readProject();
        if (proj && proj.stage === "tokens") {
          const commentsFile = await store.readComments();
          const latestTokensReview = findLatestSubmittedReview(
            commentsFile.reviews,
            "tokens"
          );
          if (latestTokensReview?.decision === "approved") {
            await advanceStage(store, "kit");
          }
        }
        const copyCtx = await loadCopyCheckContext(store);
        const componentsFile = await store.readComponents();
        const tokens = (await store.readTokens()) ?? {};
        const compValidation = validateComponents(componentsFile, tokens);
        const compIssues = compValidation.issues.filter(
          (i) =>
            i.path.startsWith(`${args.component.id}.`) ||
            i.path === args.component.id
        );
        const copyIssues = componentCopyIssues(args.component, copyCtx);
        const allIssues = [...compIssues, ...copyIssues];
        const errors = allIssues.filter((i) => i.severity === "error").length;
        const warnings = allIssues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `Component "${args.component.id}" upserted: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return await finalizeWriteWithState(designState, lockCheck.preWrite, summary, {
          ok: errors === 0,
          component: args.component,
          issues: allIssues,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to upsert component: ${message}`);
      }
    }
  );

  server.registerTool(
    "component_remove",
    {
      title: "Remove Component",
      description:
        'Remove a component by ID from the UI kit. Call during the kit stage.\nExample: {"id": "button"}',
      inputSchema: {
        id: z.string().describe("Component ID to remove"),
      },
    },
    async (args) => {
      try {
        const existingComponents = await store.readComponents();
        const nextComponentsFile: ComponentsFile = {
          ...existingComponents,
          components: existingComponents.components.filter((c) => c.id !== args.id),
        };
        const lockCheck = await checkLocksBeforeWrite(designState, {
          "components.json": JSON.stringify(nextComponentsFile, null, 2) + "\n",
        });
        if (lockCheck.blocked) {
          return lockCheck.response;
        }
        await store.removeComponent(args.id);
        return await finalizeWriteWithState(
          designState,
          lockCheck.preWrite,
          `Component "${args.id}" removed.`,
          {
            id: args.id,
            removed: true,
          }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to remove component: ${message}`);
      }
    }
  );

  server.registerTool(
    "screen_upsert",
    {
      title: "Upsert Screen",
      description:
        'Create or update a screen and validate referenced components. Call during the screens stage.\nExample: {"screen": {"id": "home", "name": "Home", "html": "<main><h1>Home</h1></main>", "components": []}}',
      inputSchema: {
        screen: ScreenSchema.describe("Screen matching ScreenSchema"),
      },
    },
    async (args) => {
      try {
        const componentsFile = await store.readComponents();
        const knownIds = new Set(componentsFile.components.map((c) => c.id));
        const unknownIds = args.screen.components.filter(
          (id) => !knownIds.has(id)
        );
        if (unknownIds.length > 0) {
          const issues = unknownIds.map((id) => ({
            rule: "unknown-component",
            severity: "error" as const,
            path: `screens.${args.screen.id}.components`,
            message: `Unknown component ID "${id}". Component must exist in components.json.`,
          }));
          return formatError(
            `Screen "${args.screen.id}" references unknown components: ${unknownIds.join(", ")}.`,
            issues
          );
        }
        const validatedScreen = ScreenSchema.parse(args.screen);
        const lockCheck = await checkLocksBeforeWrite(designState, {
          [`screens/${validatedScreen.id}.json`]:
            JSON.stringify(validatedScreen, null, 2) + "\n",
        });
        if (lockCheck.blocked) {
          return lockCheck.response;
        }
        await store.upsertScreen(validatedScreen);
        const proj = await store.readProject();
        if (proj && proj.stage === "kit") {
          const commentsFile = await store.readComments();
          const latestKitReview = findLatestSubmittedReview(
            commentsFile.reviews,
            "kit"
          );
          if (latestKitReview?.decision === "approved") {
            await advanceStage(store, "screens");
          }
        }
        const copyCtx = await loadCopyCheckContext(store);
        const copyIssues = screenCopyIssues(validatedScreen, copyCtx);
        const errors = copyIssues.filter(
          (i) => i.severity === "error"
        ).length;
        const warnings = copyIssues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `Screen "${validatedScreen.id}" upserted: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return await finalizeWriteWithState(designState, lockCheck.preWrite, summary, {
          ok: errors === 0,
          screen: validatedScreen,
          issues: copyIssues,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to upsert screen: ${message}`);
      }
    }
  );

  server.registerTool(
    "screen_remove",
    {
      title: "Remove Screen",
      description:
        'Remove a screen by ID with its critiques. Call during the screens stage. Refused while the screen has unresolved comments in an open screens review.\nExample: {"id": "probe"}',
      inputSchema: {
        id: z.string().describe("Screen ID to remove"),
      },
    },
    async (args) => {
      try {
        const commentsFile = await store.readComments();
        const hasOpenScreensReview = commentsFile.reviews.some(
          (r) => r.gate === "screens" && r.status === "pending"
        );
        if (hasOpenScreensReview) {
          const unresolved = commentsFile.comments.filter(
            (c) =>
              c.target.kind === "screen" &&
              c.target.id === args.id &&
              !c.resolved
          );
          if (unresolved.length > 0) {
            const count = unresolved.length;
            return formatError(
              `Cannot remove screen "${args.id}": ${count} unresolved comment${count === 1 ? "" : "s"} in open screens review. Answer or resolve them first.`,
              [],
              "Answer or resolve them first."
            );
          }
        }

        const lockCheck = await checkLocksBeforeWrite(designState, {
          [`screens/${args.id}.json`]: null,
        });
        if (lockCheck.blocked) {
          return lockCheck.response;
        }

        const removed = await store.removeScreen(args.id);
        if (!removed) {
          return formatError(
            `Cannot remove screen "${args.id}": no screen has that id.`
          );
        }

        return await finalizeWriteWithState(
          designState,
          lockCheck.preWrite,
          `Screen "${args.id}" removed.`,
          {
            id: args.id,
            removed: true,
          }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to remove screen: ${message}`);
      }
    }
  );

  server.registerTool(
    "validate",
    {
      title: "Validate Design System",
      description:
        'Run full validation across tokens, components, and copy. Call during tokens, kit, or screens stage before review.\nExample: {}',
    },
    async () => {
      try {
        const copyCtx = await loadCopyCheckContext(store);
        const storeValidation = await store.validate();
        const componentsFile = await store.readComponents();
        const screens = await store.readScreens();

        const componentCopy = componentsFile.components.map((c) => {
          const issues = componentCopyIssues(c, copyCtx);
          const ok = !issues.some((i) => i.severity === "error");
          return { id: c.id, ok, issues };
        });

        const screenCopy = screens.map((s) => {
          const issues = screenCopyIssues(s, copyCtx);
          const ok = !issues.some((i) => i.severity === "error");
          return { id: s.id, ok, issues };
        });

        const allIssues = [
          ...storeValidation.tokens.issues,
          ...storeValidation.components.issues,
          ...componentCopy.flatMap((c) => c.issues),
          ...screenCopy.flatMap((s) => s.issues),
        ];

        const totalErrors = allIssues.filter(
          (i) => i.severity === "error"
        ).length;
        const totalWarnings = allIssues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `Validation complete: ${totalErrors} error${totalErrors === 1 ? "" : "s"}, ${totalWarnings} warning${totalWarnings === 1 ? "" : "s"}.`;

        return formatResult(summary, {
          ok: totalErrors === 0,
          summary: { errors: totalErrors, warnings: totalWarnings },
          tokens: storeValidation.tokens,
          components: storeValidation.components,
          copy: {
            components: componentCopy,
            screens: screenCopy,
          },
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Validation failed: ${message}`);
      }
    }
  );

  server.registerTool(
    "canvas_open",
    {
      title: "Open Canvas",
      description:
        'Get the canvas URL to share with the user. Call during brief, tokens, kit, or screens stage.\nExample: {}',
    },
    async () => {
      try {
        const url = await getCanvasUrl();
        const summary = `Canvas running at ${url}. Give this URL to the user to review the design on the canvas.`;
        return formatResult(summary, {
          url,
          instruction:
            "Give this URL to the user to review the design on the canvas.",
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to get canvas URL: ${message}`);
      }
    }
  );

  const critiqueShape = CritiqueSchema.omit({ createdAt: true }).shape;

  server.registerTool(
    "critique_submit",
    {
      title: "Submit Critique",
      description:
        'Submit a structured design critique for a kit or screen. Requires a matching render in the render index. At least 10 checklist items required.\nExample: {"target": {"kind": "kit", "id": "kit"}, "hash": "0123456789abcdef", "checklist": [{"id": "check-1", "pass": true, "evidence": "Evidence 1"}, {"id": "check-2", "pass": true, "evidence": "Evidence 2 (at least 10 required)"}], "strengths": ["Clear typography"], "weaknesses": [], "fixes": [], "rationale": [{"decision": "Font", "why": "Clean", "rejected": ["Comic Sans"], "tradeoff": "None"}]}',
      inputSchema: {
        ...critiqueShape,
        hash: critiqueShape.hash.optional(),
        renderHash: z.string().optional(),
        checklist: z.preprocess(
          (val) => {
            if (!Array.isArray(val)) return val;
            return val.map((item) => {
              if (!isRecord(item)) return item;
              if ("pass" in item && item["pass"] !== undefined) {
                const { result: _result, ...rest } = item;
                return rest;
              }
              const result = item["result"];
              if (result === "pass" || result === "fail") {
                const { result: _result, ...rest } = item;
                return { ...rest, pass: result === "pass" };
              }
              return item;
            });
          },
          critiqueShape.checklist
        ),
        rationale: z.preprocess(
          (val) => {
            if (!Array.isArray(val)) return val;
            return val.map((item) => {
              if (!isRecord(item)) return item;
              if (typeof item["decision"] === "string") {
                return item;
              }
              if (typeof item["id"] === "string") {
                const { id, ...rest } = item;
                return { ...rest, decision: id };
              }
              return item;
            });
          },
          critiqueShape.rationale
        ),
      },
    },
    async (args) => {
      try {
        const hash = args.hash ?? args.renderHash;
        if (!hash) {
          return formatError(
            "Cannot submit critique: hash is required.",
            [],
            "Call critique_submit with the version hash from render_check."
          );
        }

        if (args.target.kind === "kit" && args.target.id !== "kit") {
          return formatError(
            `Cannot submit critique: kit critique target must have id "kit", received "${args.target.id}".`,
            [],
            'Call critique_submit with target: { kind: "kit", id: "kit" }.'
          );
        }

        const tokens = await store.readTokens();
        const components = await store.readComponents();
        const screens = await store.readScreens();

        let currentHash: string;
        try {
          currentHash = versionHash(
            args.target.kind,
            args.target.kind === "kit" ? undefined : args.target.id,
            tokens,
            components,
            screens
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          return formatError(
            `Cannot submit critique: ${message}`,
            [],
            args.target.kind === "screen"
              ? `Call screen_upsert to create screen "${args.target.id}" before submitting critique.`
              : undefined
          );
        }

        if (hash !== currentHash) {
          return formatError(
            `Cannot submit critique: critique hash "${hash}" differs from current version hash "${currentHash}" (stale, re-run render_check).`,
            [],
            "Re-run render_check to get the latest render and hash, then re-submit the critique."
          );
        }

        const renderIndex = await readRenderIndex(store);
        const targetId = args.target.kind === "kit" ? "kit" : args.target.id;
        const renderEntry = renderIndex.entries.find(
          (e) =>
            e.kind === args.target.kind &&
            e.id === targetId &&
            e.hash === currentHash
        );

        if (!renderEntry) {
          return formatError(
            `Cannot submit critique: no render found in render index for ${args.target.kind} "${targetId}" with hash "${currentHash}". Re-run render_check first.`,
            [],
            "Call render_check before submitting critique."
          );
        }

        const critique: Critique = {
          target: args.target,
          hash,
          checklist: args.checklist,
          strengths: args.strengths,
          weaknesses: args.weaknesses,
          fixes: args.fixes,
          rationale: args.rationale,
          createdAt: new Date().toISOString(),
        };

        await store.upsertCritique(critique);

        const summary = `Critique submitted for ${critique.target.kind} "${critique.target.id}". Remember to call await_review.`;
        return formatResult(summary, {
          id: critique.target.id,
          target: critique.target,
          hash: critique.hash,
          instruction: `Call await_review with gate "${critique.target.kind === "kit" ? "kit" : "screens"}".`,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to submit critique: ${message}`);
      }
    }
  );

  server.registerTool(
    "await_review",
    {
      title: "Await Review",
      description:
        'Request and await human review at a design gate (guardrails, fonts, tokens, kit, screens, in that order). Call at the end of the guardrails, fonts, tokens, kit, or screens stage. Gate "icon-license" is not a stage: call it when icons_set says an icon set\'s license needs the user\'s approval.\nExample: {"gate": "guardrails"}',
      inputSchema: {
        gate: ReviewGateSchema.describe(
          "Review gate: guardrails, fonts, tokens, kit, screens, or icon-license"
        ),
        timeoutSeconds: z
          .number()
          .min(1)
          .max(55)
          .default(50)
          .describe("Timeout in seconds (max 55, default 50)"),
      },
    },
    async (args) => {
      try {
        let subjectHash: string | undefined;

        if (args.gate === "guardrails") {
          const guardrails = await store.readGuardrails();
          if (!guardrails) {
            return formatError(
              'Cannot open review gate "guardrails": no guardrails file exists. Call guardrails_set first.',
              [],
              "Call guardrails_set first to configure guardrails before requesting review."
            );
          }
          const landing = await store.readLanding();
          const artDirection = await store.readArtDirection();
          subjectHash = guardrailsHash(guardrails, landing, artDirection);
        }

        if (args.gate === "fonts") {
          const fontsFile = await store.readFonts();
          if (!fontsFile) {
            return formatError(
              'Cannot open review gate "fonts": no fonts file exists. Call fonts_set first.',
              [],
              "Call fonts_set first to choose fonts before requesting review."
            );
          }
          const guardrails = await store.readGuardrails();
          const guardrailsReview = findLatestSubmittedReview(
            (await store.readComments()).reviews,
            "guardrails"
          );
          const landing = await store.readLanding();
          const artDirection = await store.readArtDirection();
          if (
            !guardrails ||
            guardrailsReview?.decision !== "approved" ||
            guardrailsReview.subjectHash !== guardrailsHash(guardrails, landing, artDirection)
          ) {
            return formatError(
              'Cannot open review gate "fonts": guardrails are not approved. Call await_review with gate "guardrails".',
              [],
              'Call await_review with gate "guardrails" first.'
            );
          }
          subjectHash = fontsHash(fontsFile);
        }

        if (args.gate === "icon-license") {
          const request = await store.readIconLicenseRequest();
          if (!request) {
            return formatError(
              'Cannot open review gate "icon-license": no license request is pending. Call icons_set with the set; it asks for approval when the license needs it.',
              [],
              "Call icons_set first."
            );
          }
          subjectHash = iconLicenseHash(request);
        }

        const validation = await store.validate();
        const tokenErrors = validation.tokens.issues.filter(
          (i) => i.severity === "error"
        );
        const compErrors = validation.components.issues.filter(
          (i) => i.severity === "error"
        );

        if (args.gate === "tokens") {
          const guardrails = await store.readEffectiveGuardrails();
          let guardrailTokenErrors: Issue[] = [];
          if (guardrails) {
            const tokens = await store.readTokens();
            const emptyComponents: ComponentsFile = { components: [] };
            const guardrailRes = validateGuardrails(
              guardrails,
              tokens ?? {},
              emptyComponents
            );
            guardrailTokenErrors = guardrailRes.issues.filter(
              (i) => i.severity === "error" && isTokenGuardrailIssue(i)
            );
          }

          const combinedErrors = [...tokenErrors, ...guardrailTokenErrors];
          if (combinedErrors.length > 0) {
            return formatError(
              `Cannot open review gate "tokens": validation has ${combinedErrors.length} error(s) across tokens and guardrails. Fix them first.`,
              combinedErrors,
              "Fix validation errors before requesting review; the gate cannot open with errors."
            );
          }
        }

        if (args.gate === "kit") {
          const copyCtx = await loadCopyCheckContext(store);
          const componentsFile = await store.readComponents();
          const compCopyErrors = componentCopyErrors(componentsFile, copyCtx);

          const guardrails = await store.readEffectiveGuardrails();
          let guardrailErrors: Issue[] = [];
          if (guardrails) {
            const tokens = await store.readTokens();
            const screens = await store.readScreens();
            const guardrailRes = validateGuardrails(
              guardrails,
              tokens ?? {},
              componentsFile,
              screens
            );
            guardrailErrors = guardrailRes.issues.filter(
              (i) => i.severity === "error"
            );
          }

          const combinedErrors = [
            ...tokenErrors,
            ...compErrors,
            ...compCopyErrors,
            ...guardrailErrors,
          ];
          if (combinedErrors.length > 0) {
            return formatError(
              `Cannot open review gate "kit": validation has ${combinedErrors.length} error(s) across tokens, components, copy, and guardrails. Fix them first.`,
              combinedErrors,
              "Fix validation errors before requesting review; the gate cannot open with errors."
            );
          }

          const tokens = await store.readTokens();
          const screens = await store.readScreens();
          const currentKitHash = versionHash(
            "kit",
            undefined,
            tokens,
            componentsFile,
            screens
          );

          const critiquesFile = await store.readCritiques();
          const kitCritique = critiquesFile.critiques.find(
            (c) => c.target.kind === "kit" && c.target.id === "kit"
          );
          if (!kitCritique) {
            return formatError(
              'Cannot open review gate "kit": no critique found for kit. Call render_check then critique_submit first.',
              [],
              "Call render_check then critique_submit for target { kind: 'kit', id: 'kit' }."
            );
          }
          if (kitCritique.hash !== currentKitHash) {
            return formatError(
              `Cannot open review gate "kit": kit critique is stale (critique hash "${kitCritique.hash}" !== current hash "${currentKitHash}"). Call render_check then critique_submit.`,
              [],
              "Call render_check then critique_submit with the current kit version hash."
            );
          }

          const renderIndex = await readRenderIndex(store);
          const kitRenderEntries = renderIndex.entries.filter(
            (e) => e.kind === "kit" && e.id === "kit" && e.hash === currentKitHash
          );
          const kitRenderErrors = kitRenderEntries.flatMap((e) =>
            e.issues.filter((i) => i.severity === "error")
          );
          if (kitRenderErrors.length > 0) {
            return formatError(
              `Cannot open review gate "kit": render has ${kitRenderErrors.length} error(s) for the current kit hash. Fix them first.`,
              kitRenderErrors,
              "Fix render errors and re-run render_check and critique_submit before requesting review."
            );
          }
        }

        if (args.gate === "screens") {
          const copyCtx = await loadCopyCheckContext(store);
          const componentsFile = await store.readComponents();
          const screens = await store.readScreens();

          const compCopyErrors = componentCopyErrors(componentsFile, copyCtx);

          const screenCopyErrors = screens.flatMap((s) =>
            screenCopyIssues(s, copyCtx).filter((i) => i.severity === "error")
          );

          const guardrails = await store.readEffectiveGuardrails();
          let guardrailErrors: Issue[] = [];
          if (guardrails) {
            const tokens = await store.readTokens();
            const guardrailRes = validateGuardrails(
              guardrails,
              tokens ?? {},
              componentsFile,
              screens
            );
            guardrailErrors = guardrailRes.issues.filter(
              (i) => i.severity === "error"
            );
          }

          const combinedErrors = [
            ...tokenErrors,
            ...compErrors,
            ...compCopyErrors,
            ...screenCopyErrors,
            ...guardrailErrors,
          ];

          if (combinedErrors.length > 0) {
            return formatError(
              `Cannot open review gate "screens": validation has ${combinedErrors.length} error(s) across tokens, components, copy, and guardrails. Fix them first.`,
              combinedErrors,
              "Fix validation errors before requesting review; the gate cannot open with errors."
            );
          }

          if (screens.length === 0) {
            return formatError(
              'Cannot open review gate "screens": no screens exist. Call screen_upsert first.',
              [],
              "Call screen_upsert first."
            );
          }

          const tokens = await store.readTokens();
          const critiquesFile = await store.readCritiques();

          const missingCritiqueScreenIds: string[] = [];
          const staleCritiqueScreenIds: string[] = [];

          for (const screen of screens) {
            const expectedHash = versionHash(
              "screen",
              screen.id,
              tokens,
              componentsFile,
              screens
            );
            const screenCritique = critiquesFile.critiques.find(
              (c) => c.target.kind === "screen" && c.target.id === screen.id
            );
            if (!screenCritique) {
              missingCritiqueScreenIds.push(screen.id);
            } else if (screenCritique.hash !== expectedHash) {
              staleCritiqueScreenIds.push(screen.id);
            }
          }

          if (
            missingCritiqueScreenIds.length > 0 ||
            staleCritiqueScreenIds.length > 0
          ) {
            const details: string[] = [];
            if (missingCritiqueScreenIds.length > 0) {
              details.push(
                `missing critiques for screens: ${missingCritiqueScreenIds.join(", ")}`
              );
            }
            if (staleCritiqueScreenIds.length > 0) {
              details.push(
                `stale critiques for screens: ${staleCritiqueScreenIds.join(", ")}`
              );
            }
            return formatError(
              `Cannot open review gate "screens": ${details.join("; ")}. Call critique_submit for each screen.`,
              [],
              "Call render_check then critique_submit for each missing or stale screen."
            );
          }

          const renderIndex = await readRenderIndex(store);
          const screenRenderErrors: Issue[] = [];
          for (const screen of screens) {
            const expectedHash = versionHash(
              "screen",
              screen.id,
              tokens,
              componentsFile,
              screens
            );
            const entries = renderIndex.entries.filter(
              (e) =>
                e.kind === "screen" &&
                e.id === screen.id &&
                e.hash === expectedHash
            );
            for (const entry of entries) {
              screenRenderErrors.push(
                ...entry.issues.filter((i) => i.severity === "error")
              );
            }
          }

          if (screenRenderErrors.length > 0) {
            return formatError(
              `Cannot open review gate "screens": render has ${screenRenderErrors.length} error(s) across screens. Fix them first.`,
              screenRenderErrors,
              "Fix render errors and re-run render_check and critique_submit before requesting review."
            );
          }
        }

        const commentsFile = await store.readComments();
        const existingPending = commentsFile.reviews.find(
          (r) => r.gate === args.gate && r.status === "pending"
        );
        const createsNewReview =
          !existingPending ||
          (subjectHash !== undefined && existingPending.subjectHash !== subjectHash);

        if (createsNewReview) {
          const unanswered = findUnansweredComments(commentsFile.comments);
          if (unanswered.length > 0) {
            const commentList = unanswered
              .map(
                (c) =>
                  `- ${c.id} (${c.target.kind}:${c.target.id}): ${c.body.slice(0, 80)}`
              )
              .join("\n");
            const summary = `Cannot open review gate "${args.gate}": ${unanswered.length} unanswered user comment${unanswered.length === 1 ? "" : "s"}:\n${commentList}`;
            return formatError(
              summary,
              unanswered.map((c) => ({
                rule: "unanswered-comment",
                severity: "error",
                path: "comments." + c.id,
                message:
                  c.target.kind +
                  ":" +
                  c.target.id +
                  " " +
                  c.body.slice(0, 80),
              })),
              "Call get_feedback, address each comment, reply with reply_comment using parentId, then call await_review again."
            );
          }
        }

        let stateError: string | undefined;
        if (args.gate !== "icon-license") {
          try {
            await designState.markGateInReview(args.gate);
          } catch (err: unknown) {
            stateError = err instanceof Error ? err.message : String(err);
          }
        }

        const timeoutMs = (args.timeoutSeconds ?? 50) * 1000;
        const result = await reviews.awaitReview(args.gate, timeoutMs, subjectHash);

        if (result.status === "pending") {
          const canvasUrl = await getCanvasUrl();
          const summary = `Review still open at ${canvasUrl}. Call await_review again with the same gate.`;
          return formatResult(summary, {
            status: "pending",
            gate: args.gate,
            reviewId: result.reviewId,
            canvasUrl,
            instruction: `Review still open at ${canvasUrl}. Call await_review again with the same gate.`,
            ...(stateError !== undefined ? { stateError } : {}),
          });
        }

        const review = result.review;
        const comments = result.comments;
        const isChanges = review.decision === "changes";

        let approvedNodes: string[] | undefined;
        if (args.gate !== "icon-license" && review.decision === "approved") {
          try {
            approvedNodes = await designState.approveGate(args.gate);
          } catch (err: unknown) {
            stateError = err instanceof Error ? err.message : String(err);
          }
        }

        const summary = isChanges
          ? `Review submitted: changes requested. Address each comment, reply with reply_comment, then call await_review again.`
          : `Review submitted: ${review.decision ?? "approved"} for gate "${args.gate}".`;

        return formatResult(summary, {
          status: "submitted",
          gate: args.gate,
          decision: review.decision,
          review,
          comments,
          ...(approvedNodes !== undefined ? { approvedNodes } : {}),
          ...(stateError !== undefined ? { stateError } : {}),
          ...(isChanges
            ? {
                instruction:
                  "Address each comment, reply with reply_comment, then call await_review again.",
              }
            : {}),
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Review request failed: ${message}`);
      }
    }
  );

  server.registerTool(
    "get_feedback",
    {
      title: "Get Feedback",
      description:
        'Check for open and unsent review comments. Call between review gates during kit, screens, or build stage.\nExample: {}',
    },
    async () => {
      try {
        const feedback = await reviews.getFeedback();
        const {
          do: doCount,
          try: tryCount,
          consider: considerCount,
          untriaged,
        } = feedback.triageCounts;
        const lines = [
          `Feedback retrieved: ${feedback.unsent.length} unsent comment${feedback.unsent.length === 1 ? "" : "s"}, ${feedback.open.length} open comment${feedback.open.length === 1 ? "" : "s"}.`,
        ];
        if (doCount + tryCount + considerCount > 0) {
          lines.push(
            `Triage: ${doCount} do, ${tryCount} try, ${considerCount} consider, ${untriaged} untriaged.`
          );
        }
        return formatResult(lines.join("\n"), feedback);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to get feedback: ${message}`);
      }
    }
  );

  server.registerTool(
    "reply_comment",
    {
      title: "Reply to Comment",
      description:
        'Reply to a review comment on canvas. Call during kit, screens, or build stage when addressing feedback.\nExample: {"parentId": "comment-1", "body": "Addressed feedback."}',
      inputSchema: {
        parentId: z.string().optional().describe("ID of comment being replied to"),
        commentId: z.string().optional(),
        body: z.string().describe("Reply comment message text"),
      },
    },
    async (args) => {
      try {
        const parentId = args.parentId ?? args.commentId;
        if (!parentId) {
          return formatError("Failed to reply to comment: parentId is required.");
        }
        const comment = await reviews.replyComment(parentId, args.body);
        return formatResult(`Replied to comment "${parentId}".`, {
          comment,
        });
      } catch (err: unknown) {
        if (isCopyLintError(err)) {
          const issues = err.issues ?? [];
          return formatError(
            "Copy lint failed for reply: rewrite the reply to satisfy copy guidelines.",
            issues,
            "Rewrite the reply to satisfy copy guidelines."
          );
        }
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to reply to comment: ${message}`);
      }
    }
  );

  server.registerTool(
    "export",
    {
      title: "Export Design Tokens",
      description:
        'Export tokens to CSS, Tailwind, Swift, or Compose. Call during the build stage.\nExample: {"format": "css"}',
      inputSchema: {
        format: z
          .enum(["css", "tailwind", "swift", "compose"])
          .describe("Target export format"),
        write: z
          .boolean()
          .default(true)
          .describe("Whether to write file to design/exports/FILENAME"),
      },
    },
    async (args) => {
      try {
        const tokens = await store.readTokens();
        if (!tokens) {
          return formatError(
            "Cannot export tokens: tokens.json is missing or empty."
          );
        }
        const exported = exportTokens(tokens, args.format);
        let writtenPath: string | undefined;
        if (args.write) {
          const exportsDir = path.join(store.designDir, "exports");
          await fsPromises.mkdir(exportsDir, { recursive: true });
          const filePath = path.join(exportsDir, exported.filename);
          await fsPromises.writeFile(filePath, exported.content, "utf-8");
          writtenPath = path.relative(store.root, filePath);
        }
        const summary = `Exported tokens to ${exported.filename}${args.write ? ` (saved to ${writtenPath})` : ""}.`;
        return formatResult(summary, {
          filename: exported.filename,
          content: exported.content,
          written: args.write,
          ...(writtenPath ? { path: writtenPath } : {}),
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to export tokens: ${message}`);
      }
    }
  );

  server.registerTool(
    "render_check",
    {
      title: "Render Check",
      description:
        'Renders kit, component or screen documents headlessly, captures screenshots, measures layout metrics, and checks guardrails. Results are compact by default; pass detail: true for full per-entry metrics. Components render in a 360px frame for the mobile viewport. text-overlap, text-clipped and horizontal-overflow are errors. Call before critique_submit and before opening kit or screens gates.\nExample: {"target": {"kind": "kit"}}',
      inputSchema: {
        target: z.preprocess(
          (val) => {
            if (val === "kit") {
              return { kind: "kit" };
            }
            if (typeof val === "string") {
              const colonIndex = val.indexOf(":");
              if (colonIndex !== -1) {
                const kind = val.slice(0, colonIndex);
                const id = val.slice(colonIndex + 1);
                if ((kind === "component" || kind === "screen") && id) {
                  return { kind, id };
                }
              }
            }
            return val;
          },
          z
            .object({
              kind: z
                .enum(["kit", "component", "screen"])
                .describe("Render target kind: kit, component, or screen"),
              id: z
                .string()
                .optional()
                .describe(
                  "Identifier of target component or screen (not needed for kit)"
                ),
            })
            .describe("Target to render")
        ),
        viewports: z
          .array(z.enum(["desktop", "mobile"]))
          .optional()
          .describe(
            'Viewports to render: "desktop", "mobile" (default both for screens, desktop only otherwise)'
          ),
        theme: z
          .enum(["light", "dark", "both"])
          .optional()
          .describe(
            'Theme to render: "light", "dark", or "both" (default light)'
          ),
        maxImages: z
          .number()
          .int()
          .min(0)
          .default(8)
          .describe("Maximum number of image items to return (default 8)"),
        detail: z
          .boolean()
          .optional()
          .describe(
            "true returns every entry with full metrics; default returns a compact summary"
          ),
      },
    },
    async (args) => {
      try {
        const result = await runRender(store, {
          target: args.target,
          viewports: args.viewports,
          theme: args.theme,
        });

        const imageItems = result.pngBuffers
          .slice(0, args.maxImages)
          .map((buf) => ({
            type: "image" as const,
            data: buf.toString("base64"),
            mimeType: "image/png" as const,
          }));

        if (args.detail === true) {
          const textPayload = {
            hash: result.hash,
            entries: result.entries.map((e) => ({
              kind: e.kind,
              id: e.id,
              hash: e.hash,
              viewport: e.viewport,
              theme: e.theme,
              file: e.file,
              metrics: e.metrics,
              issues: e.issues,
            })),
            issues: result.issues,
          };

          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(textPayload, null, 2),
              },
              ...imageItems,
            ],
          };
        }

        const seenIssueKeys = new Set<string>();
        const deduplicatedIssues: Issue[] = [];

        function recordIssue(issue: Issue) {
          const key = `${issue.rule}::${issue.path}::${issue.message}`;
          if (!seenIssueKeys.has(key)) {
            seenIssueKeys.add(key);
            deduplicatedIssues.push(issue);
          }
        }

        for (const issue of result.issues ?? []) {
          recordIssue(issue);
        }
        for (const entry of result.entries ?? []) {
          for (const issue of entry.issues ?? []) {
            recordIssue(issue);
          }
        }

        const counts = {
          renders: result.entries.length,
          errors: deduplicatedIssues.filter((i) => i.severity === "error").length,
          warnings: deduplicatedIssues.filter((i) => i.severity === "warning").length,
        };

        const cappedIssues = deduplicatedIssues.slice(0, 40);
        const moreIssues =
          deduplicatedIssues.length > 40
            ? deduplicatedIssues.length - 40
            : undefined;

        if (args.target.kind === "kit") {
          const compMap = new Map<
            string,
            { id: string; errors: number; warnings: number; files: string[] }
          >();
          for (const entry of result.entries) {
            if (entry.id === "kit" && !entry.file) {
              continue;
            }
            let comp = compMap.get(entry.id);
            if (!comp) {
              comp = {
                id: entry.id,
                errors: 0,
                warnings: 0,
                files: [],
              };
              compMap.set(entry.id, comp);
            }
            comp.errors += (entry.issues ?? []).filter(
              (i) => i.severity === "error"
            ).length;
            comp.warnings += (entry.issues ?? []).filter(
              (i) => i.severity === "warning"
            ).length;
            if (entry.file) {
              comp.files.push(entry.file);
            }
          }

          const compactPayload = {
            hash: result.hash,
            counts,
            issues: cappedIssues,
            ...(moreIssues !== undefined ? { moreIssues } : {}),
            components: Array.from(compMap.values()),
            indexFile: "design/renders/index.json",
            note: "Full metrics are in that file and are returned with detail true.",
          };

          return {
            content: [
              {
                type: "text" as const,
                text: JSON.stringify(compactPayload),
              },
              ...imageItems,
            ],
          };
        }

        const compactEntries = result.entries.map((e) => ({
          id: e.id,
          viewport: e.viewport,
          theme: e.theme,
          file: e.file,
          metrics: compactMetrics(e.metrics),
          errors: (e.issues ?? []).filter((i) => i.severity === "error").length,
          warnings: (e.issues ?? []).filter((i) => i.severity === "warning").length,
        }));

        const compactPayload = {
          hash: result.hash,
          counts,
          issues: cappedIssues,
          ...(moreIssues !== undefined ? { moreIssues } : {}),
          entries: compactEntries,
          indexFile: "design/renders/index.json",
          note: "Full metrics are in that file and are returned with detail true.",
        };

        return {
          content: [
            {
              type: "text" as const,
              text: JSON.stringify(compactPayload),
            },
            ...imageItems,
          ],
        };
      } catch (err: unknown) {
        if (
          err instanceof Error &&
          (("code" in err && (err as { code: unknown }).code === "CAPTURE_UNAVAILABLE") ||
            err.message.includes("CAPTURE_UNAVAILABLE"))
        ) {
          return {
            content: [
              {
                type: "text" as const,
                text: err.message,
              },
            ],
            isError: true as const,
          };
        }
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Render check failed: ${message}`);
      }
    }
  );

  server.registerTool(
    "checkpoint",
    {
      title: "Create Checkpoint",
      description:
        'Snapshot every design JSON file (tokens, components, screens, comments, guardrails, art direction, state) under design/.history. Call before risky changes or when the user wants a restore point.\nExample: {"label": "Before accent color change"}',
      inputSchema: {
        label: z.string().min(1).describe("Label describing this restore point"),
      },
    },
    async (args) => {
      try {
        const { manifest, unchanged } = await history.checkpoint({
          label: args.label,
          reason: "manual",
        });
        const filesCount = Object.keys(manifest.files).length;
        const referencesCount = manifest.references.length;
        const summary = unchanged
          ? `Checkpoint ${manifest.id} already matches the design (no changes).`
          : `Checkpoint ${manifest.id} saved (${filesCount} file${filesCount === 1 ? "" : "s"}).`;
        return formatResult(summary, {
          id: manifest.id,
          files: filesCount,
          references: referencesCount,
          unchanged,
          createdAt: manifest.createdAt,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to create checkpoint: ${message}`);
      }
    }
  );

  server.registerTool(
    "rollback",
    {
      title: "Rollback to Checkpoint",
      description:
        'Restore tracked design files from a checkpoint (never restores state.json). Takes a safety checkpoint first. Refuses if the restore touches locked nodes unless unlockApproved is true; unlockApproved is only passed after the user agreed to unlock the listed nodes.\nExample: {"id": "20260601T120000000Z-abcdef12", "unlockApproved": false}',
      inputSchema: {
        id: z.string().describe("Checkpoint ID to restore"),
        unlockApproved: z
          .boolean()
          .optional()
          .default(false)
          .describe(
            "Only pass true after the user agreed to unlock the listed locked nodes"
          ),
      },
    },
    async (args) => {
      try {
        await history.read(args.id);
        const snapshotFiles = await history.readFiles(args.id);
        const impact = await designState.impactOfFilesSnapshot(snapshotFiles);
        const refusal = designState.lockedRefusal(impact);
        let unlocked: string[] = [];
        if (refusal) {
          if (args.unlockApproved !== true) {
            return lockedRefusalError(refusal, impact.lockedImpact);
          }
          const unlockRes = await designState.unlock(impact.lockedImpact);
          unlocked = unlockRes.ids;
        }

        const safety = await history.checkpoint({
          reason: "auto-before-rollback",
          label: `rollback to ${args.id}`,
        });
        const plan = await history.restore(args.id, { exclude: ["state.json"] });

        let stale: string[] = [];
        let stateError: string | undefined;
        try {
          const synced = await designState.sync();
          stale = synced.stale;
        } catch (err: unknown) {
          stateError = err instanceof Error ? err.message : String(err);
        }

        const lines = [
          `Rolled back to checkpoint ${args.id} (${plan.write.length} written, ${plan.remove.length} removed). Safety checkpoint: ${safety.manifest.id}.`,
        ];
        if (unlocked.length > 0) {
          lines.push(`Unlocked: ${unlocked.join(", ")}.`);
        }
        if (stale.length > 0) {
          lines.push(`Now stale (upstream changed): ${stale.join(", ")}`);
        }

        return formatResult(lines.join("\n"), {
          restoredFrom: args.id,
          safetyCheckpoint: safety.manifest.id,
          written: plan.write,
          removed: plan.remove,
          unlocked,
          stale,
          ...(stateError !== undefined ? { stateError } : {}),
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(message);
      }
    }
  );

  server.registerTool(
    "scope_lock",
    {
      title: "Manage Scope Locks",
      description:
        'Lock approved work the user wants protected (node ids such as component:button, screen:home, section:home#hero, tokens:color.accent; screen:ID includes its sections). Only lock or unlock when the user asks. Locked nodes, and anything upstream of them, refuse edits from tokens_set, component_upsert, component_remove, screen_upsert and screen_remove.\nExample: {"action": "lock", "ids": ["component:button"], "reason": "User approved button"}',
      inputSchema: {
        action: z
          .enum(["lock", "unlock", "list"])
          .describe("Action to perform: lock, unlock, or list"),
        ids: z
          .array(z.string())
          .optional()
          .describe("Node IDs to lock or unlock"),
        reason: z
          .string()
          .optional()
          .describe("Reason for locking (required when action is lock)"),
      },
    },
    async (args) => {
      try {
        if (args.action === "list") {
          const nodes = await designState.nodes();
          const counts: Record<string, number> = {};
          for (const node of nodes) {
            counts[node.state] = (counts[node.state] ?? 0) + 1;
          }
          const parts = Object.entries(counts)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([state, count]) => `${state}: ${count}`);
          const summary =
            nodes.length === 0
              ? "No design nodes found."
              : `${nodes.length} node${nodes.length === 1 ? "" : "s"} (${parts.join(", ")}).`;
          return formatResult(summary, {
            nodes,
            counts,
          });
        }

        if (!args.ids || args.ids.length === 0) {
          return formatError(
            `Cannot ${args.action} nodes: "ids" must be a non-empty array.`,
            [],
            `Provide non-empty "ids" when calling scope_lock with action "${args.action}".`
          );
        }

        if (args.action === "lock") {
          const reason = args.reason?.trim();
          if (!reason) {
            return formatError(
              'Cannot lock nodes: "reason" is required.',
              [],
              'Provide a non-empty "reason" when calling scope_lock with action "lock".'
            );
          }
          const result = await designState.lock(args.ids, reason, "user");
          return formatResult(
            `Locked ${result.ids.length} node${result.ids.length === 1 ? "" : "s"}: ${result.ids.join(", ")} (checkpoint ${result.checkpointId}).`,
            {
              action: "lock",
              ids: result.ids,
              checkpointId: result.checkpointId,
            }
          );
        }

        const result = await designState.unlock(args.ids);
        return formatResult(
          `Unlocked ${result.ids.length} node${result.ids.length === 1 ? "" : "s"}: ${result.ids.join(", ")} (checkpoint ${result.checkpointId}).`,
          {
            action: "unlock",
            ids: result.ids,
            checkpointId: result.checkpointId,
          }
        );
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(message);
      }
    }
  );

  server.registerTool(
    "diff_iterations",
    {
      title: "Diff Design Iterations",
      description:
        'Compare two checkpoints (or a checkpoint against current) across files, token groups, and design graph nodes.\nExample: {"from": "20260601T120000000Z-abcdef12", "to": "current"}',
      inputSchema: {
        from: z.string().describe('Source checkpoint ID (or "current")'),
        to: z
          .string()
          .optional()
          .default("current")
          .describe('Target checkpoint ID or "current" (default "current")'),
      },
    },
    async (args) => {
      try {
        const toId = args.to ?? "current";
        const [fileDiff, fromFiles, toFiles] = await Promise.all([
          history.diff(args.from, toId),
          history.readFiles(args.from),
          history.readFiles(toId),
        ]);
        const fromGraph = designState.graphFor(fromFiles);
        const toGraph = designState.graphFor(toFiles);

        const addedNodes: string[] = [];
        const removedNodes: string[] = [];
        const changedNodes: string[] = [];

        for (const [id, toNode] of Object.entries(toGraph.nodes)) {
          const fromNode = fromGraph.nodes[id];
          if (!fromNode) {
            addedNodes.push(id);
          } else if (fromNode.hash !== toNode.hash) {
            changedNodes.push(id);
          }
        }
        for (const id of Object.keys(fromGraph.nodes)) {
          if (!Object.hasOwn(toGraph.nodes, id)) {
            removedNodes.push(id);
          }
        }

        addedNodes.sort();
        removedNodes.sort();
        changedNodes.sort();

        const fileChangeCount =
          fileDiff.added.length +
          fileDiff.changed.length +
          fileDiff.removed.length;
        const nodeChangeCount =
          addedNodes.length + changedNodes.length + removedNodes.length;
        const summary = `Diff ${args.from} -> ${toId}: ${fileChangeCount} file${fileChangeCount === 1 ? "" : "s"} changed (${fileDiff.added.length} added, ${fileDiff.changed.length} changed, ${fileDiff.removed.length} removed); ${nodeChangeCount} node${nodeChangeCount === 1 ? "" : "s"} changed (${addedNodes.length} added, ${changedNodes.length} changed, ${removedNodes.length} removed).`;

        return formatResult(summary, {
          from: args.from,
          to: toId,
          files: {
            added: fileDiff.added,
            removed: fileDiff.removed,
            changed: fileDiff.changed,
          },
          tokens: fileDiff.tokens,
          nodes: {
            added: addedNodes,
            removed: removedNodes,
            changed: changedNodes,
          },
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(message);
      }
    }
  );

  server.registerTool(
    "feedback_propose",
    {
      title: "Propose Scoped Feedback Hypotheses",
      description:
        'Before changing approved work in response to client feedback, state two or three falsifiable hypotheses about what the client is reacting to, each with predicts (the observable change that would satisfy the feedback), evidence (telemetry: render_check rules or metrics, critique items, comment ids) and target node ids (see scope_lock list). Read-only for design files; stores the pending proposal with computed blast radius and locked nodes in state.json.\nExample: {"feedback": "Primary button feels too quiet", "commentIds": ["c-1"], "hypotheses": [{"statement": "Accent token contrast is too low", "predicts": "Darkening color.accent raises contrast above 4.5:1", "evidence": ["comment:c-1", "render_check:contrast-aa"], "targets": ["tokens:color.accent"]}, {"statement": "Button padding is too tight", "predicts": "Increasing padding makes the CTA visually clearer", "evidence": ["comment:c-1"], "targets": ["component:button"]}]}',
      inputSchema: {
        feedback: z.string().min(1).describe("The client feedback being addressed"),
        commentIds: z
          .array(z.string())
          .optional()
          .describe("Optional comment IDs associated with this feedback"),
        hypotheses: z
          .array(
            z.object({
              statement: z
                .string()
                .min(1)
                .describe("Falsifiable hypothesis about what the client is reacting to"),
              predicts: z
                .string()
                .min(1)
                .describe("The observable change that would satisfy the feedback"),
              evidence: z
                .array(z.string())
                .min(1)
                .describe("Telemetry: render_check rules or metrics, critique items, comment ids"),
              targets: z
                .array(z.string())
                .min(1)
                .describe("Target node IDs (see scope_lock list)"),
            })
          )
          .min(2)
          .max(3)
          .describe("Two or three distinct falsifiable hypotheses"),
      },
    },
    async (args) => {
      try {
        const proposal = await designState.addProposal({
          feedback: args.feedback,
          ...(args.commentIds !== undefined ? { commentIds: args.commentIds } : {}),
          hypotheses: args.hypotheses,
        });
        const instruction =
          "Show each hypothesis with its blast radius and locked nodes to the user, ask which to apply, then call patch_scoped with proposalId, hypothesis (0-based index) and confirmation (the user's words).";
        const lines = [
          `Proposal ${proposal.id} stored (${proposal.hypotheses.length} hypotheses):`,
          ...proposal.hypotheses.map((h, index) => {
            const count = h.blastRadius.length;
            const lockedNote =
              h.lockedImpact.length > 0
                ? `, locked: ${h.lockedImpact.join(", ")}`
                : "";
            return `  [${index}] ${h.statement} (blast radius: ${count} node${count === 1 ? "" : "s"}${lockedNote})`;
          }),
        ];
        return formatResult(lines.join("\n"), {
          proposal,
          instruction,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(message);
      }
    }
  );

  server.registerTool(
    "patch_scoped",
    {
      title: "Apply Scoped Patch",
      description:
        'Apply a scoped change to tokens, components, and/or screens. Patches touching only draft, in_review, or stale nodes may run without a proposal. Patches changing approved or approved_locked nodes require proposalId, hypothesis (0-based index), and confirmation (the user\'s own words) from feedback_propose, with all changed nodes inside that hypothesis\'s blast radius. Locked targets additionally require unlockApproved: true. Takes an auto-before-patch checkpoint before writing.\nExample: {"proposalId": "prop-20260601T120000000Z-a1b2c3", "hypothesis": 0, "confirmation": "Go with the darker accent", "changes": {"tokens": {"color": {"accent": {"500": {"$value": "oklch(0.4882 0.2172 264.38)", "$type": "color"}}}}}}',
      inputSchema: {
        proposalId: z
          .string()
          .optional()
          .describe("Pending proposal ID from feedback_propose (required when touching approved nodes)"),
        hypothesis: z
          .number()
          .int()
          .min(0)
          .optional()
          .describe("0-based index of the chosen hypothesis in the proposal"),
        confirmation: z
          .string()
          .optional()
          .describe("The user's own words confirming the chosen hypothesis"),
        unlockApproved: z
          .boolean()
          .optional()
          .default(false)
          .describe("Only pass true after the user agreed to unlock locked nodes"),
        changes: z
          .object({
            tokens: z
              .record(z.string(), z.unknown())
              .optional()
              .describe("DTCG token record deep-merged into tokens.json"),
            components: z
              .array(ComponentSchema)
              .optional()
              .describe("Components to upsert"),
            removeComponents: z
              .array(z.string())
              .optional()
              .describe("Component IDs to remove"),
            screens: z
              .array(ScreenSchema)
              .optional()
              .describe("Screens to upsert"),
            removeScreens: z
              .array(z.string())
              .optional()
              .describe("Screen IDs to remove"),
          })
          .describe("Scoped changes to apply"),
      },
    },
    async (args) => {
      try {
        const hasTokens =
          args.changes.tokens !== undefined &&
          Object.keys(args.changes.tokens).length > 0;
        const componentsToUpsert = args.changes.components ?? [];
        const componentsToRemove = args.changes.removeComponents ?? [];
        const screensToUpsert = args.changes.screens ?? [];
        const screensToRemove = args.changes.removeScreens ?? [];

        if (
          !hasTokens &&
          componentsToUpsert.length === 0 &&
          componentsToRemove.length === 0 &&
          screensToUpsert.length === 0 &&
          screensToRemove.length === 0
        ) {
          return formatError(
            "Cannot patch: at least one change is required.",
            [],
            "Provide tokens, components, removeComponents, screens, or removeScreens in changes."
          );
        }

        const isValidScreenId = (id: string): boolean =>
          Boolean(id) &&
          id !== "." &&
          !id.includes("/") &&
          !id.includes("\\") &&
          !id.includes("..");

        const overrides: Record<string, string | null> = {};
        let mergedTokens: TokensFile | undefined;
        let tokenGroupsChanged: string[] = [];

        if (hasTokens && args.changes.tokens !== undefined) {
          const existingTokens = await store.readTokens();
          const rawMerged = existingTokens
            ? deepMerge(
                existingTokens as Record<string, unknown>,
                args.changes.tokens
              )
            : args.changes.tokens;
          const parsedTokens = TokensFileSchema.safeParse(rawMerged);
          if (!parsedTokens.success) {
            const details = parsedTokens.error.issues
              .map(
                (issue) =>
                  `${issue.path.join(".") || "(root)"}: ${issue.message}`
              )
              .join(", ");
            return formatError(`Invalid tokens after merge: ${details}`);
          }
          mergedTokens = parsedTokens.data;
          overrides["tokens.json"] = JSON.stringify(mergedTokens, null, 2) + "\n";
          const tokenDiff = diffTokens(existingTokens, mergedTokens);
          tokenGroupsChanged = [
            ...new Set([
              ...tokenDiff.added.map((g) => g.group),
              ...tokenDiff.changed.map((g) => g.group),
              ...tokenDiff.removed.map((g) => g.group),
            ]),
          ].sort();
        }

        const existingComponentsFile = await store.readComponents();
        const existingComponentIds = new Set(
          existingComponentsFile.components.map((c) => c.id)
        );
        let nextComponents = [...existingComponentsFile.components];
        if (componentsToRemove.length > 0) {
          const removeCompSet = new Set(componentsToRemove);
          nextComponents = nextComponents.filter(
            (c) => !removeCompSet.has(c.id)
          );
        }
        for (const comp of componentsToUpsert) {
          const idx = nextComponents.findIndex((c) => c.id === comp.id);
          if (idx >= 0) {
            nextComponents[idx] = comp;
          } else {
            nextComponents.push(comp);
          }
        }
        if (componentsToRemove.length > 0 || componentsToUpsert.length > 0) {
          const nextComponentsFile: ComponentsFile = {
            ...existingComponentsFile,
            components: nextComponents,
          };
          overrides["components.json"] =
            JSON.stringify(nextComponentsFile, null, 2) + "\n";
        }

        for (const screenId of screensToRemove) {
          if (!isValidScreenId(screenId)) {
            return formatError(`Invalid screen ID: "${screenId}"`);
          }
          overrides[`screens/${screenId}.json`] = null;
        }
        for (const screen of screensToUpsert) {
          if (!isValidScreenId(screen.id)) {
            return formatError(`Invalid screen ID: "${screen.id}"`);
          }
          overrides[`screens/${screen.id}.json`] =
            JSON.stringify(screen, null, 2) + "\n";
        }

        const existingScreens = await store.readScreens();
        const removeScreenSet = new Set(screensToRemove);
        const postScreens = new Map(
          existingScreens
            .filter((s) => !removeScreenSet.has(s.id))
            .map((s) => [s.id, s])
        );
        for (const screen of screensToUpsert) {
          postScreens.set(screen.id, screen);
        }
        const postComponentIds = new Set(nextComponents.map((c) => c.id));
        const unknownCompIssues: Array<{
          rule: string;
          severity: "error";
          path: string;
          message: string;
        }> = [];
        const unknownCompMessages: string[] = [];
        for (const screen of postScreens.values()) {
          const unknownIds = screen.components.filter(
            (id) => !postComponentIds.has(id)
          );
          if (unknownIds.length > 0) {
            unknownCompMessages.push(
              `Screen "${screen.id}" references unknown components: ${unknownIds.join(", ")}.`
            );
            for (const id of unknownIds) {
              unknownCompIssues.push({
                rule: "unknown-component",
                severity: "error",
                path: `screens.${screen.id}.components`,
                message: `Unknown component ID "${id}". Component must exist in components.json.`,
              });
            }
          }
        }
        if (unknownCompIssues.length > 0) {
          return formatError(
            unknownCompMessages.join(" "),
            unknownCompIssues
          );
        }

        const impact = await designState.impactOf(overrides);
        const syncedState = await designState.readState();
        const approvedTouched = impact.changed.filter((id) => {
          const nodeState = syncedState?.nodes[id]?.state;
          return nodeState === "approved" || nodeState === "approved_locked";
        });

        let proposal: Proposal | undefined;
        if (args.proposalId !== undefined) {
          const found = await designState.getProposal(args.proposalId);
          if (!found) {
            return formatError(
              `Proposal "${args.proposalId}" not found.`,
              [
                {
                  rule: "invalid-proposal",
                  severity: "error" as const,
                  path: "proposalId",
                  message: `Proposal "${args.proposalId}" not found.`,
                },
              ],
              "Call feedback_propose to create a proposal."
            );
          }
          if (found.status !== "pending") {
            return formatError(
              `Proposal "${args.proposalId}" has status "${found.status}" and cannot be reused.`,
              [
                {
                  rule: "proposal-not-pending",
                  severity: "error" as const,
                  path: "proposalId",
                  message: `Proposal "${args.proposalId}" has status "${found.status}", expected "pending".`,
                },
              ],
              "Call feedback_propose to create a new proposal."
            );
          }
          if (
            args.hypothesis === undefined ||
            args.hypothesis < 0 ||
            args.hypothesis >= found.hypotheses.length
          ) {
            return formatError(
              `Invalid hypothesis index ${String(args.hypothesis)} for proposal "${found.id}" (valid: 0 to ${found.hypotheses.length - 1}).`,
              [
                {
                  rule: "invalid-hypothesis",
                  severity: "error" as const,
                  path: "hypothesis",
                  message: `Hypothesis index must be between 0 and ${found.hypotheses.length - 1}.`,
                },
              ]
            );
          }
          if (!args.confirmation || args.confirmation.trim().length === 0) {
            return formatError(
              `Confirmation is required when applying proposal "${found.id}".`,
              [
                {
                  rule: "missing-confirmation",
                  severity: "error" as const,
                  path: "confirmation",
                  message: "Confirmation quote must be non-empty.",
                },
              ],
              "Show the hypotheses to the user and pass the user's own words as confirmation."
            );
          }
          const chosenHypothesis = found.hypotheses[args.hypothesis];
          if (!chosenHypothesis) {
            return formatError(`Hypothesis ${args.hypothesis} not found.`);
          }
          const allowedSet = new Set(chosenHypothesis.blastRadius);
          const outOfScope = impact.changed.filter((id) => !allowedSet.has(id));
          if (outOfScope.length > 0) {
            return formatError(
              `Refused: patch changes node(s) outside hypothesis ${args.hypothesis} blast radius: ${outOfScope.join(", ")}.`,
              outOfScope.map((id) => ({
                rule: "out-of-scope",
                severity: "error" as const,
                path: `state.nodes.${id}`,
                message: `Node "${id}" is outside hypothesis ${args.hypothesis} blast radius.`,
              })),
              "Call feedback_propose again with wider targets covering these nodes."
            );
          }
          proposal = found;
        } else if (approvedTouched.length > 0) {
          const hint =
            "Call feedback_propose, show the hypotheses to the user, then call patch_scoped with proposalId, hypothesis and confirmation.";
          return formatError(
            `Refused: patch touches approved node(s) without a confirmed proposal: ${approvedTouched.join(", ")}.`,
            approvedTouched.map((id) => ({
              rule: "confirm-before-mutate",
              severity: "error" as const,
              path: `state.nodes.${id}`,
              message: `Node "${id}" is ${syncedState?.nodes[id]?.state ?? "approved"} and requires a confirmed proposal before mutating.`,
            })),
            hint
          );
        }

        const refusal = designState.lockedRefusal(impact);
        let unlocked: string[] = [];
        if (refusal) {
          if (args.unlockApproved !== true) {
            return lockedRefusalError(refusal, impact.lockedImpact);
          }
          const unlockRes = await designState.unlock(impact.lockedImpact);
          unlocked = unlockRes.ids;
        }

        const cp = await history.checkpoint({
          reason: "auto-before-patch",
          label: proposal ? `patch_scoped ${proposal.id}` : "patch_scoped",
        });

        if (mergedTokens !== undefined) {
          await store.writeTokens(mergedTokens);
        }
        const componentsRemoved: string[] = [];
        for (const compId of componentsToRemove) {
          if (existingComponentIds.has(compId)) {
            componentsRemoved.push(compId);
          }
          await store.removeComponent(compId);
        }
        for (const comp of componentsToUpsert) {
          await store.upsertComponent(comp);
        }
        const screensRemoved: string[] = [];
        for (const screenId of screensToRemove) {
          if (await store.removeScreen(screenId)) {
            screensRemoved.push(screenId);
          }
        }
        for (const screen of screensToUpsert) {
          await store.upsertScreen(screen);
        }

        let updatedProposal: Proposal | undefined;
        if (
          proposal &&
          args.hypothesis !== undefined &&
          args.confirmation !== undefined
        ) {
          updatedProposal = await designState.markProposalApplied(
            proposal.id,
            args.hypothesis,
            args.confirmation
          );
        }

        const synced = await designState.sync();
        const validation = await store.validate();
        const validationIssues = [
          ...validation.tokens.issues,
          ...validation.components.issues,
        ];
        const errors = validationIssues.filter(
          (i) => i.severity === "error"
        ).length;
        const warnings = validationIssues.filter(
          (i) => i.severity === "warning"
        ).length;

        const n = impact.changed.length;
        const summaryLines = [
          `Patched ${n} node${n === 1 ? "" : "s"} (checkpoint ${cp.manifest.id}).`,
        ];
        if (synced.stale.length > 0) {
          summaryLines.push(
            `Now stale (upstream changed): ${synced.stale.join(", ")}`
          );
        }

        return formatResult(summaryLines.join("\n"), {
          applied: {
            tokenGroups: tokenGroupsChanged,
            componentsUpserted: componentsToUpsert.map((c) => c.id),
            componentsRemoved,
            screensUpserted: screensToUpsert.map((s) => s.id),
            screensRemoved,
          },
          changed: impact.changed,
          approvedTouched,
          unlocked,
          checkpointId: cp.manifest.id,
          ...(updatedProposal ? { proposal: updatedProposal } : {}),
          state: {
            stale: synced.stale,
            lockedStale: synced.lockedStale,
          },
          validation: {
            ok: errors === 0,
            errors,
            warnings,
          },
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(message);
      }
    }
  );

  server.registerTool(
    "branch_fork",
    {
      title: "Fork Design Branches",
      description:
        'Fork 2 to 3 divergent design branches (full token files plus optional art direction) under design/branches/ID/ for user comparison in the canvas Branches view. Enforces the Vendi diversity gate (0.70 * N) and runs Verbalized Sampling checks and token validation without touching tokens.json.\nExample: {"branches": [{"id": "editorial", "label": "Editorial", "rationale": "Warm serif direction", "probability": 0.6, "tokens": {"color": {"accent": {"$value": "oklch(0.5054 0.1905 27.52)", "$type": "color"}}}}, {"id": "swiss", "label": "Swiss", "rationale": "Crisp high-contrast grid", "probability": 0.2, "tokens": {"color": {"accent": {"$value": "oklch(0.4882 0.2172 264.38)", "$type": "color"}}}}]}',
      inputSchema: {
        branches: z
          .array(
            z.object({
              id: BranchMetaSchema.shape.id.describe(
                "Branch identifier (1-40 lowercase letters, digits, or dashes)"
              ),
              label: BranchMetaSchema.shape.label.describe("Human-readable direction label"),
              rationale: BranchMetaSchema.shape.rationale.describe(
                "Why this direction exists and what aesthetic thesis it tests"
              ),
              probability: BranchMetaSchema.shape.probability.describe(
                "Verbalized Sampling probability (0 to 1) that a typical designer would propose this direction"
              ),
              tokens: TokensFileSchema.describe("Full W3C DTCG token tree for this branch"),
              artDirection: ArtDirectionFileSchema.optional().describe(
                "Optional art direction programme for this branch"
              ),
            })
          )
          .min(2)
          .max(3)
          .describe("Two or three distinct design branches"),
        replace: z
          .boolean()
          .optional()
          .describe("Set true to replace existing branches (default false)"),
      },
    },
    async (args) => {
      try {
        const existingBranches = await store.readBranches();
        if (existingBranches.length > 0 && args.replace !== true) {
          const existingIds = existingBranches.map((b) => b.meta.id).join(", ");
          return formatError(
            `Cannot fork branches: existing branches already exist (${existingIds}). Pass replace: true to overwrite them.`,
            existingBranches.map((b) => ({
              rule: "branches-exist",
              severity: "error" as const,
              path: `branches.${b.meta.id}`,
              message: `Branch "${b.meta.id}" already exists.`,
            })),
            "Pass replace: true or discard existing branches with branch_discard first."
          );
        }

        const seenIds = new Set<string>();
        const duplicateIds = new Set<string>();
        for (const branch of args.branches) {
          if (seenIds.has(branch.id)) {
            duplicateIds.add(branch.id);
          }
          seenIds.add(branch.id);
        }
        if (duplicateIds.size > 0) {
          const dups = [...duplicateIds].join(", ");
          return formatError(
            `Cannot fork branches: duplicate branch id(s): ${dups}.`,
            [...duplicateIds].map((id) => ({
              rule: "duplicate-branch-id",
              severity: "error" as const,
              path: `branches.${id}`,
              message: `Duplicate branch id "${id}".`,
            }))
          );
        }

        const gate = diversityGate(
          args.branches.map((b) => ({ id: b.id, tokens: b.tokens })),
          0.7
        );

        if (!gate.ok) {
          const hint =
            "Push the named traits apart (different accent hue or chroma, type scale, radius or density) and fork again.";
          const similarPairs = gate.pairs.filter((p) => p.kernel > 0.5);
          const issues =
            similarPairs.length > 0
              ? similarPairs.map((p) => ({
                  rule: "branch-diversity",
                  severity: "error" as const,
                  path: `branches.${p.ids.join(",")}`,
                  message: `Pair (${p.ids[0]}, ${p.ids[1]}) has similarity ${p.kernel.toFixed(2)} (> 0.50); closest traits: ${p.closestTraits.join(", ")}.`,
                }))
              : [
                  {
                    rule: "branch-diversity",
                    severity: "error" as const,
                    path: "branches",
                    message: `Vendi diversity score ${gate.score.toFixed(2)} is below threshold ${gate.threshold.toFixed(2)}.`,
                  },
                ];
          return formatError(
            `Refused: branch directions fail diversity gate (score ${gate.score.toFixed(2)} < threshold ${gate.threshold.toFixed(2)}).`,
            issues,
            hint
          );
        }

        const warnings: Array<{
          rule: string;
          severity: "warning";
          path: string;
          message: string;
        }> = [];
        const probSum = args.branches.reduce((sum, b) => sum + b.probability, 0);
        if (probSum > 1.01) {
          warnings.push({
            rule: "branch-probability-sum",
            severity: "warning",
            path: "branches",
            message: `Branch probabilities sum to ${probSum.toFixed(2)} (> 1.01).`,
          });
        }
        if (!args.branches.some((b) => b.probability <= 0.25)) {
          warnings.push({
            rule: "branch-no-tail",
            severity: "warning",
            path: "branches",
            message:
              "No direction has probability at or below 0.25: add a low-probability tail direction.",
          });
        }

        const project = await store.readProject();
        const platforms = project?.platforms ?? ["web"];
        const branchSummaries = args.branches.map((b) => {
          const val = validateTokens(b.tokens, platforms);
          const errors = val.issues.filter((i) => i.severity === "error").length;
          const warnCount = val.issues.filter((i) => i.severity === "warning").length;
          return {
            id: b.id,
            label: b.label,
            probability: b.probability,
            errors,
            warnings: warnCount,
          };
        });

        if (args.replace === true) {
          await store.removeAllBranches();
        }

        const now = new Date().toISOString();
        for (const b of args.branches) {
          const record: DesignBranch = {
            meta: {
              id: b.id,
              label: b.label,
              rationale: b.rationale,
              probability: b.probability,
              createdAt: now,
              base: "current",
            },
            tokens: b.tokens,
            artDirection: b.artDirection ?? null,
          };
          await store.writeBranch(record);
        }

        const pairs = gate.pairs.map((p) => ({
          ids: p.ids,
          distance: p.overall,
          similarity: p.kernel,
          closestTraits: p.closestTraits,
        }));

        const summary = `Forked ${args.branches.length} branches (diversity score ${gate.score.toFixed(2)} vs threshold ${gate.threshold.toFixed(2)}). Open the canvas Branches view and ask the user which traits to take from which branch.`;

        return formatResult(summary, {
          branches: branchSummaries,
          diversity: {
            score: gate.score,
            threshold: gate.threshold,
            pairs,
          },
          warnings,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to fork branches: ${message}`);
      }
    }
  );

  server.registerTool(
    "branch_merge",
    {
      title: "Merge Design Branches",
      description:
        'Pick trait sets (color, typography, spacing_grid, surface_shape, motion) from forked branches or "base", run post-merge recoupling, write tokens.json (and optional art-direction.json), checkpoint, record a Design Decision Record (DDR), remove branches unless keepBranches is true, and sync design state.\nExample: {"picks": {"color": "editorial", "typography": "swiss"}, "ddr": {"title": "Hybrid token merge", "context": "Combined warm palette with crisp type", "decision": "Take color from editorial and typography from swiss", "alternatives": [{"option": "Pure editorial", "whyRejected": "Display scale too large for dense tables"}, {"option": "Pure swiss", "whyRejected": "Cool blue palette felt too clinical"}]}}',
      inputSchema: {
        picks: z
          .object({
            color: z.string().min(1).optional(),
            typography: z.string().min(1).optional(),
            spacing_grid: z.string().min(1).optional(),
            surface_shape: z.string().min(1).optional(),
            motion: z.string().min(1).optional(),
          })
          .describe(
            'Partial map of trait set (color, typography, spacing_grid, surface_shape, motion) to branch id or "base" (at least one required)'
          ),
        artDirectionFrom: z
          .string()
          .min(1)
          .optional()
          .describe("Optional branch ID whose art-direction.json should be applied"),
        ddr: z
          .object({
            title: z.string().describe("Decision title"),
            context: z.string().describe("Decision context"),
            decision: z.string().describe("Chosen decision"),
            alternatives: z
              .array(
                z.object({
                  option: z.string(),
                  whyRejected: z.string(),
                })
              )
              .describe("At least 2 rejected alternatives with reasons"),
            consequences: z
              .array(z.string())
              .optional()
              .describe("Optional consequences"),
          })
          .describe("Design Decision Record capturing rejected alternatives"),
        keepBranches: z
          .boolean()
          .optional()
          .describe("Set true to keep branches on disk after merging (default false)"),
        unlockApproved: z
          .boolean()
          .optional()
          .default(false)
          .describe("Only pass true after the user agreed to unlock locked nodes"),
      },
    },
    async (args) => {
      try {
        const picks: Partial<Record<TraitSet, string>> = {};
        for (const trait of TRAIT_SETS) {
          const val = args.picks[trait];
          if (val !== undefined) {
            picks[trait] = val;
          }
        }
        if (Object.keys(picks).length === 0) {
          return formatError(
            "Cannot merge branches: at least one trait pick is required.",
            [],
            "Provide at least one trait pick in picks (color, typography, spacing_grid, surface_shape, motion)."
          );
        }

        const now = new Date().toISOString();
        const ddrId = makeDdrId(now);
        const draftDdr = validateDecisionRecord({
          id: ddrId,
          title: args.ddr.title,
          context: args.ddr.context,
          decision: args.ddr.decision,
          alternatives: args.ddr.alternatives,
          ...(args.ddr.consequences !== undefined
            ? { consequences: args.ddr.consequences }
            : {}),
          nodes: [],
          commentIds: [],
          status: "accepted",
          createdAt: now,
        });
        if (!draftDdr.ok) {
          return draftDdr.response;
        }

        const allBranches = await store.readBranches();
        const branchMap = new Map<string, DesignBranch>();
        const branchTokensById: Record<string, TokensFile> = {};
        for (const b of allBranches) {
          branchMap.set(b.meta.id, b);
          branchTokensById[b.meta.id] = b.tokens;
        }

        const unknownIds = new Set<string>();
        for (const trait of TRAIT_SETS) {
          const pick = picks[trait];
          if (pick !== undefined && pick !== "base" && !branchMap.has(pick)) {
            unknownIds.add(pick);
          }
        }
        if (
          args.artDirectionFrom !== undefined &&
          !branchMap.has(args.artDirectionFrom)
        ) {
          unknownIds.add(args.artDirectionFrom);
        }
        if (unknownIds.size > 0) {
          const names = [...unknownIds].sort().join(", ");
          return formatError(`Unknown branch id(s): ${names}`);
        }

        const baseTokens = (await store.readTokens()) ?? {};
        const merged = mergeBranchTraits({
          base: baseTokens,
          branches: branchTokensById,
          picks,
        });

        const parsedTokens = TokensFileSchema.safeParse(merged.tokens);
        if (!parsedTokens.success) {
          const details = parsedTokens.error.issues
            .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
            .join(", ");
          return formatError(`Invalid merged tokens: ${details}`);
        }

        const overrides: Record<string, string | null> = {
          "tokens.json": JSON.stringify(parsedTokens.data, null, 2) + "\n",
        };
        let nextArtDirection: ArtDirectionFile | null = null;
        if (args.artDirectionFrom !== undefined) {
          const adBranch = branchMap.get(args.artDirectionFrom);
          if (adBranch?.artDirection) {
            nextArtDirection = adBranch.artDirection;
            overrides["art-direction.json"] =
              JSON.stringify(nextArtDirection, null, 2) + "\n";
          }
        }

        const impact = await designState.impactOf(overrides);
        const finalDdr = validateDecisionRecord({
          id: ddrId,
          title: args.ddr.title,
          context: args.ddr.context,
          decision: args.ddr.decision,
          alternatives: args.ddr.alternatives,
          ...(args.ddr.consequences !== undefined
            ? { consequences: args.ddr.consequences }
            : {}),
          nodes: impact.changed,
          commentIds: [],
          status: "accepted",
          createdAt: now,
        });
        if (!finalDdr.ok) {
          return finalDdr.response;
        }

        const refusal = designState.lockedRefusal(impact);
        let unlocked: string[] = [];
        if (refusal) {
          if (args.unlockApproved !== true) {
            return lockedRefusalError(refusal, impact.lockedImpact);
          }
          const unlockRes = await designState.unlock(impact.lockedImpact);
          unlocked = unlockRes.ids;
        }

        const cp = await history.checkpoint({
          reason: "auto-before-patch",
          label: "branch_merge",
        });

        await store.writeTokens(parsedTokens.data);
        if (nextArtDirection !== null) {
          await store.writeArtDirection(nextArtDirection);
        }
        await store.addDecision(finalDdr.record);
        if (args.keepBranches !== true) {
          await store.removeAllBranches();
        }
        const synced = await designState.sync();

        const pickList = Object.entries(picks)
          .map(([trait, src]) => `${trait}=${src}`)
          .join(", ");
        const adjCount = merged.report.adjustments.length;
        const unresCount = merged.report.unresolved.length;
        const summaryLines = [
          `Merged branch traits (${pickList}); ${adjCount} adjustment${adjCount === 1 ? "" : "s"}, ${unresCount} unresolved. Recorded decision ${finalDdr.record.id} (checkpoint ${cp.manifest.id}).`,
        ];
        if (synced.stale.length > 0) {
          summaryLines.push(
            `Now stale (upstream changed): ${synced.stale.join(", ")}`
          );
        }

        return formatResult(summaryLines.join("\n"), {
          sources: merged.report.sources,
          adjustments: merged.report.adjustments,
          unresolved: merged.report.unresolved,
          decisionId: finalDdr.record.id,
          checkpointId: cp.manifest.id,
          changed: impact.changed,
          unlocked,
          state: {
            stale: synced.stale,
            lockedStale: synced.lockedStale,
          },
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to merge branches: ${message}`);
      }
    }
  );

  server.registerTool(
    "branch_discard",
    {
      title: "Discard Design Branches",
      description:
        'Discard forked branches under design/branches/. Pass ids to remove specific branches, or omit ids to remove all branches. Reports removed and unknown IDs.\nExample: {"ids": ["editorial"]}',
      inputSchema: {
        ids: z
          .array(BranchMetaSchema.shape.id)
          .optional()
          .describe("Branch IDs to remove; omit to remove all branches"),
      },
    },
    async (args) => {
      try {
        if (args.ids === undefined) {
          const existing = await store.readBranches();
          const removed = existing.map((b) => b.meta.id);
          await store.removeAllBranches();
          const summary =
            removed.length === 0
              ? "No branches to discard."
              : `Discarded all ${removed.length} branch${removed.length === 1 ? "" : "es"} (${removed.join(", ")}).`;
          return formatResult(summary, {
            removed,
            unknown: [],
          });
        }

        const uniqueIds = [...new Set(args.ids)];
        const removed: string[] = [];
        const unknown: string[] = [];
        for (const id of uniqueIds) {
          if (await store.removeBranch(id)) {
            removed.push(id);
          } else {
            unknown.push(id);
          }
        }

        const summary = `Discarded ${removed.length} branch${removed.length === 1 ? "" : "es"}${removed.length > 0 ? ` (${removed.join(", ")})` : ""}${unknown.length > 0 ? `; unknown: ${unknown.join(", ")}` : ""}.`;
        return formatResult(summary, {
          removed,
          unknown,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to discard branches: ${message}`);
      }
    }
  );

  server.registerTool(
    "decision_record",
    {
      title: "Record Design Decision",
      description:
        'Record a design decision with at least two rejected alternatives and why each lost; call after choosing between directions, after branch exploration without merge, and when the user settles a debated trade-off.\nExample: {"title": "Primary CTA color", "context": "Need clear contrast on light cards", "decision": "Use deep cobalt oklch(0.4882 0.2172 264.38)", "alternatives": [{"option": "Amber gold", "whyRejected": "Low contrast on white"}, {"option": "Emerald green", "whyRejected": "Reserved for success states"}]}',
      inputSchema: {
        title: z.string().describe("Decision title"),
        context: z.string().describe("Context and constraints behind the decision"),
        decision: z.string().describe("The decision made"),
        alternatives: z
          .array(
            z.object({
              option: z.string(),
              whyRejected: z.string(),
            })
          )
          .describe("At least 2 distinct rejected alternatives with why each lost"),
        consequences: z
          .array(z.string())
          .optional()
          .describe("Optional resulting consequences"),
        nodes: z
          .array(z.string())
          .optional()
          .describe("Optional affected design node IDs"),
        commentIds: z
          .array(z.string())
          .optional()
          .describe("Optional related review comment IDs"),
        supersedes: z
          .string()
          .optional()
          .describe("Optional ID of an earlier decision record superseded by this one"),
      },
    },
    async (args) => {
      try {
        const now = new Date().toISOString();
        const id = makeDdrId(now);
        const validated = validateDecisionRecord({
          id,
          title: args.title,
          context: args.context,
          decision: args.decision,
          alternatives: args.alternatives,
          ...(args.consequences !== undefined
            ? { consequences: args.consequences }
            : {}),
          ...(args.nodes !== undefined ? { nodes: args.nodes } : {}),
          ...(args.commentIds !== undefined
            ? { commentIds: args.commentIds }
            : {}),
          status: "accepted",
          createdAt: now,
        });
        if (!validated.ok) {
          return validated.response;
        }

        if (args.supersedes !== undefined) {
          const existing = await store.readDecisions();
          if (!existing.decisions.some((d) => d.id === args.supersedes)) {
            return formatError(
              `Cannot supersede unknown decision "${args.supersedes}".`,
              [
                {
                  rule: "unknown-decision",
                  severity: "error" as const,
                  path: "supersedes",
                  message: `Decision "${args.supersedes}" not found.`,
                },
              ]
            );
          }
        }

        await store.addDecision(validated.record);
        if (args.supersedes !== undefined) {
          await store.supersedeDecision(args.supersedes, validated.record.id);
        }

        const summary = `Recorded decision ${validated.record.id}: "${validated.record.title}"${args.supersedes ? ` (supersedes ${args.supersedes})` : ""}.`;
        return formatResult(summary, {
          id: validated.record.id,
          decision: validated.record,
          ...(args.supersedes !== undefined
            ? { superseded: args.supersedes }
            : {}),
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to record decision: ${message}`);
      }
    }
  );

  return server;
}

function packageVersion(): string {
  const pkg: unknown = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8")
  );
  if (
    typeof pkg === "object" &&
    pkg !== null &&
    "version" in pkg &&
    typeof pkg.version === "string"
  ) {
    return pkg.version;
  }
  return "0.0.0";
}
