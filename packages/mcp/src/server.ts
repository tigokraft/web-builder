import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type {
  ComponentsFile,
  CopyIssue,
  Critique,
  GuardrailsFile,
  Inspiration,
  Issue,
  LayoutMetrics,
  ProjectFile,
  Review,
  ReviewGate,
  Stage,
  TokensFile,
} from "@design-agent/rules";
import {
  ComponentSchema,
  CritiqueSchema,
  GuardrailsFileSchema,
  InspirationKindSchema,
  PlatformSchema,
  ReviewGateSchema,
  StageSchema,
  lintCopy,
  validateComponents,
  validateGuardrails,
  validateTokens,
} from "@design-agent/rules";
import { type ExportFormat, exportTokens } from "./export.js";
import type { ReviewService } from "./reviews.js";
import { type DesignStore, ScreenSchema } from "./storage.js";
import {
  captureUrl,
  type CaptureOptions,
  type CaptureResult,
} from "./capture/index.js";
import { versionHash } from "./render/hash.js";
import { readRenderIndex, renderTarget } from "./render/render.js";
import { guardrailsHash, stableStringify } from "./guardrails-hash.js";
import { diffTokens, formatTokenDiff } from "./token-diff.js";
import { findUnansweredComments } from "./unanswered.js";
export { guardrailsHash } from "./guardrails-hash.js";


export interface ServerContext {
  store: DesignStore;
  reviews: ReviewService;
  getCanvasUrl: () => Promise<string>;
  capture?: (options: CaptureOptions) => Promise<CaptureResult>;
  captureWaitMs?: number;
  renderTarget?: typeof renderTarget;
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

export function extractVisibleText(html: string): string {
  return html
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function componentCopyErrors(componentsFile: ComponentsFile): CopyIssue[] {
  return componentsFile.components.flatMap((c) => {
    const text = extractVisibleText(c.html);
    if (!text) return [];
    const res = lintCopy(text, { context: "ui", label: c.id });
    return res.issues.filter((i) => i.severity === "error");
  });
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
  tokens: 2,
  kit: 3,
  screens: 4,
  build: 5,
};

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
}: ServerContext): McpServer {
  const server = new McpServer({
    name: "design-agent",
    version: "0.1.0",
  });

  server.registerTool(
    "project_set",
    {
      title: "Configure Project",
      description:
        'Configure project name and platforms. Call during the brief stage.\nExample: {"name": "App", "platforms": ["web"]}',
      inputSchema: {
        name: z.string().describe("Project name"),
        platforms: z
          .array(PlatformSchema)
          .min(1)
          .describe("Target platforms (web, ios, android, desktop)"),
        stage: StageSchema.optional().describe("Workflow stage"),
      },
    },
    async (args) => {
      try {
        const existing = await store.readProject();
        const stage = existing ? existing.stage : (args.stage ?? "brief");
        const inspiration = existing?.inspiration ?? [];
        const project: ProjectFile = {
          name: args.name,
          platforms: args.platforms,
          stage,
          inspiration,
        };
        await store.writeProject(project);
        return formatResult(
          `Project "${project.name}" configured in stage "${project.stage}".`,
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
          "Inspiration source kind: pinterest, url, image, arena, dribbble"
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
        if (!source) {
          return formatError("Failed to add inspiration: source is required.");
        }
        if (args.kind === "image" && args.imageBase64) {
          const fileName = args.fileName || `inspiration-${id}.png`;
          const buffer = Buffer.from(args.imageBase64, "base64");
          source = await store.saveInspirationFile(fileName, buffer);
        }

        const initialTraits = args.traits;

        if (args.kind === "url" && args.capture) {
          const item: Inspiration = {
            id,
            kind: "url",
            source,
            traits: initialTraits,
            status: "pending",
            ...(args.notes !== undefined ? { notes: args.notes } : {}),
          };
          await store.addInspiration(item);

          const proj = await store.readProject();
          if (proj && proj.stage === "brief") {
            await advanceStage(store, "inspiration");
          }

          const platforms = proj?.platforms ?? ["web"];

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
                `Inspiration capture is still running for "${id}". Call inspiration_get with id "${id}" to check status.`,
                {
                  id,
                  status: "pending",
                  source,
                  instruction: `Call inspiration_get with id "${id}" to check status.`,
                }
              );
            }

            const { updated, result } = raceResult.val;
            return formatResult(
              `Inspiration captured for "${id}". Real computed styles extracted. Confirm with user which traits to keep.`,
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
        'Get inspiration item and capture details by ID.\nExample: {"id": "insp-1"}',
      inputSchema: {
        id: z.string().describe("Inspiration item ID"),
      },
    },
    async (args) => {
      try {
        const project = await store.readProject();
        const item = project?.inspiration.find((i) => i.id === args.id);
        if (!item) {
          return formatError(`Inspiration item "${args.id}" not found.`);
        }

        if (item.status === "pending") {
          return formatResult(
            `Inspiration capture for "${args.id}" is still pending.`,
            {
              item,
              status: "pending",
            }
          );
        }

        const captureData = await store.readCapture(args.id);
        return formatResult(
          `Inspiration item "${args.id}" retrieved.`,
          {
            item,
            capture: captureData,
          }
        );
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
        'Write guardrails configuration. Return validation issues against current tokens and components. Must be approved at the guardrails review gate before tokens can be set.\nExample: {"guardrails": {"version": 1}}',
      inputSchema: {
        guardrails: GuardrailsFileSchema.describe(
          "Guardrails configuration"
        ),
      },
    },
    async (args) => {
      try {
        await store.writeGuardrails(args.guardrails);
        const tokens = await store.readTokens();
        const components = await store.readComponents();
        const screens = await store.readScreens();
        const validation = validateGuardrails(
          args.guardrails,
          tokens ?? {},
          components,
          screens
        );
        const summary = `Guardrails saved (${validation.issues.length} issue${validation.issues.length === 1 ? "" : "s"}). Note: the guardrails review gate must be (re)approved before tokens can be set. Call await_review with gate "guardrails".`;
        return formatResult(summary, {
          ok: validation.ok,
          issues: validation.issues,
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
    "tokens_set",
    {
      title: "Set Design Tokens",
      description:
        'Deep-merge DTCG design tokens into the existing token file (the default). Pass replace: true to overwrite the whole file; tokens not in the call are then removed. The result lists token groups added, changed and removed, and the total token count. The merge parameter is deprecated and ignored. Call during the tokens stage.\nExample: {"tokens": {"color": {"primary": {"$value": "#000000", "$type": "color"}}}}',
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

        const currentGuardrailsHash = guardrailsHash(guardrails);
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
        await store.writeTokens(finalTokens);
        const proj = await store.readProject();
        if (proj && (proj.stage === "brief" || proj.stage === "inspiration")) {
          await advanceStage(store, "tokens");
        }
        const project = await store.readProject();
        const platforms = project?.platforms ?? ["web"];
        const validation = validateTokens(finalTokens, platforms);
        const errors = validation.issues.filter(
          (i) => i.severity === "error"
        ).length;
        const warnings = validation.issues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `${formatTokenDiff(diff, replace)}\nValidation: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return formatResult(summary, {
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
        const componentsFile = await store.readComponents();
        const tokens = (await store.readTokens()) ?? {};
        const compValidation = validateComponents(componentsFile, tokens);
        const compIssues = compValidation.issues.filter(
          (i) =>
            i.path.startsWith(`${args.component.id}.`) ||
            i.path === args.component.id
        );
        const visibleText = extractVisibleText(args.component.html);
        const copyResult = visibleText
          ? lintCopy(visibleText, { context: "ui", label: args.component.id })
          : { ok: true, issues: [] };
        const allIssues = [...compIssues, ...copyResult.issues];
        const errors = allIssues.filter((i) => i.severity === "error").length;
        const warnings = allIssues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `Component "${args.component.id}" upserted: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return formatResult(summary, {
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
        await store.removeComponent(args.id);
        return formatResult(`Component "${args.id}" removed.`, {
          id: args.id,
          removed: true,
        });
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
        await store.upsertScreen(args.screen);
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
        const visibleText = extractVisibleText(args.screen.html);
        const copyResult = visibleText
          ? lintCopy(visibleText, { context: "ui", label: args.screen.id })
          : { ok: true, issues: [] };
        const errors = copyResult.issues.filter(
          (i) => i.severity === "error"
        ).length;
        const warnings = copyResult.issues.filter(
          (i) => i.severity === "warning"
        ).length;
        const summary = `Screen "${args.screen.id}" upserted: ${errors} error${errors === 1 ? "" : "s"}, ${warnings} warning${warnings === 1 ? "" : "s"}.`;
        return formatResult(summary, {
          ok: copyResult.ok,
          screen: args.screen,
          issues: copyResult.issues,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return formatError(`Failed to upsert screen: ${message}`);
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
        const storeValidation = await store.validate();
        const componentsFile = await store.readComponents();
        const screens = await store.readScreens();

        const componentCopy = componentsFile.components.map((c) => {
          const text = extractVisibleText(c.html);
          const result = text
            ? lintCopy(text, { context: "ui", label: c.id })
            : { ok: true, issues: [] };
          return { id: c.id, ok: result.ok, issues: result.issues };
        });

        const screenCopy = screens.map((s) => {
          const text = extractVisibleText(s.html);
          const result = text
            ? lintCopy(text, { context: "ui", label: s.id })
            : { ok: true, issues: [] };
          return { id: s.id, ok: result.ok, issues: result.issues };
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
        'Request and await human review at a design gate (guardrails, tokens, kit, screens). Call at the end of guardrails, tokens, kit, or screens stage.\nExample: {"gate": "guardrails"}',
      inputSchema: {
        gate: ReviewGateSchema.describe(
          "Review gate: guardrails, tokens, kit, or screens"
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
          subjectHash = guardrailsHash(guardrails);
        }

        const validation = await store.validate();
        const tokenErrors = validation.tokens.issues.filter(
          (i) => i.severity === "error"
        );
        const compErrors = validation.components.issues.filter(
          (i) => i.severity === "error"
        );

        if (args.gate === "tokens" && tokenErrors.length > 0) {
          return formatError(
            `Cannot open review gate "tokens": tokens validation has ${tokenErrors.length} error(s). Fix them first.`,
            tokenErrors,
            "Fix validation errors before requesting review; the gate cannot open with errors."
          );
        }

        if (args.gate === "kit") {
          const componentsFile = await store.readComponents();
          const compCopyErrors = componentCopyErrors(componentsFile);

          const guardrails = await store.readGuardrails();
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
          const componentsFile = await store.readComponents();
          const screens = await store.readScreens();

          const compCopyErrors = componentCopyErrors(componentsFile);

          const screenCopyErrors = screens.flatMap((s) => {
            const text = extractVisibleText(s.html);
            if (!text) return [];
            const res = lintCopy(text, { context: "ui", label: s.id });
            return res.issues.filter((i) => i.severity === "error");
          });

          const guardrails = await store.readGuardrails();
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
          });
        }

        const review = result.review;
        const comments = result.comments;
        const isChanges = review.decision === "changes";

        const summary = isChanges
          ? `Review submitted: changes requested. Address each comment, reply with reply_comment, then call await_review again.`
          : `Review submitted: ${review.decision ?? "approved"} for gate "${args.gate}".`;

        return formatResult(summary, {
          status: "submitted",
          gate: args.gate,
          decision: review.decision,
          review,
          comments,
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
        const summary = `Feedback retrieved: ${feedback.unsent.length} unsent comment${feedback.unsent.length === 1 ? "" : "s"}, ${feedback.open.length} open comment${feedback.open.length === 1 ? "" : "s"}.`;
        return formatResult(summary, feedback);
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

  return server;
}
