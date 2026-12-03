import * as fs from "node:fs";
import * as fsPromises from "node:fs/promises";
import * as http from "node:http";
import * as path from "node:path";
import { z } from "zod";
import type {
  ArtDirectionFile,
  CommentsFile,
  FontsFile,
  GuardrailsFile,
  Issue,
  LandingDeal,
  Proposal,
  Review,
} from "@design-agent/rules";
import {
  CommentAuthorSchema,
  CommentTargetSchema,
  CommentTriageSchema,
  iconEntryKey,
  iconLicensePolicy,
  logoRef,
  ReviewDecisionSchema,
  validateGuardrails,
} from "@design-agent/rules";
import { tokensToCss } from "./css.js";
import { buildFontFaceCss, servedFontUrl } from "./fonts/css.js";
import { ingestUpload, MAX_UPLOAD_BYTES, readUploads } from "./fonts/upload.js";
import { ingestIconUpload, listIconUploads, sourcesDir } from "./icons/upload.js";
import { fontsHash, guardrailsHash } from "./guardrails-hash.js";
import { versionHash } from "./render/hash.js";
import { readRenderIndex } from "./render/render.js";
import type { ReviewService } from "./reviews.js";
import { HistoryStore } from "./history.js";
import { DesignStateService, type DesignNodeInfo } from "./state-service.js";
import type { DesignStore } from "./storage.js";
import {
  captureUrl,
  type CaptureOptions,
  type CaptureResult,
} from "./capture/index.js";
import {
  addImageInspiration,
  removeInspiration,
  setInspirationRegions,
  startUrlInspiration,
  updateInspirationNotes,
} from "./inspiration.js";

export interface HttpServerOptions {
  store: DesignStore;
  reviews: ReviewService;
  port: number;
  staticDir: string;
  captureFn?: (options: CaptureOptions) => Promise<CaptureResult>;
}

export interface HttpServerInstance {
  url: string;
  port: number;
  close: () => Promise<void>;
}

/** Icons shown per uploaded set on the Icons board. */
const UPLOAD_SAMPLES = 24;
/** 64 MB of files, base64 encoded in JSON. */
const MAX_ICON_UPLOAD_BODY = 90 * 1024 * 1024;

const PostCommentSchema = z.object({
  target: CommentTargetSchema,
  body: z.string().min(1),
  parentId: z.string().optional(),
  author: CommentAuthorSchema.optional(),
});

const PatchCommentSchema = z.object({
  resolved: z.boolean().optional(),
  body: z.string().optional(),
  triage: CommentTriageSchema.nullable().optional(),
});

const LockNodesSchema = z.object({
  ids: z.array(z.string()).min(1),
  reason: z.string().min(1),
});

const UnlockNodesSchema = z.object({
  ids: z.array(z.string()).min(1),
});

const SubmitReviewSchema = z.object({
  decision: ReviewDecisionSchema,
});

const PostInspirationImageSchema = z.object({
  fileName: z.string(),
  dataBase64: z.string(),
  notes: z.string().optional(),
});

const PostInspirationUrlSchema = z.object({
  url: z.string().regex(/^https?:\/\//, "URL must start with http:// or https://"),
  notes: z.string().optional(),
});

const PutInspirationRegionsSchema = z.object({
  regions: z.array(z.unknown()),
});

const PatchInspirationSchema = z.object({
  notes: z.string(),
});

export type GuardrailsStatus =
  | "none"
  | "unreviewed"
  | "approved"
  | "changed"
  | "changes-requested";

export function computeGuardrailsStatus(
  guardrails: GuardrailsFile | null,
  comments: CommentsFile,
  deal?: LandingDeal | null,
  artDirection?: ArtDirectionFile | null
): GuardrailsStatus {
  if (!guardrails) {
    return "none";
  }

  let latestReview: Review | undefined;
  for (let i = comments.reviews.length - 1; i >= 0; i--) {
    const r = comments.reviews[i];
    if (r && r.gate === "guardrails" && r.status === "submitted") {
      latestReview = r;
      break;
    }
  }

  if (!latestReview) {
    return "unreviewed";
  }

  if (latestReview.decision !== "approved") {
    return "changes-requested";
  }

  const currentHash = guardrailsHash(guardrails, deal, artDirection);
  if (latestReview.subjectHash === currentHash) {
    return "approved";
  }

  return "changed";
}

export type FontsStatus = GuardrailsStatus;

export function computeFontsStatus(
  fonts: FontsFile | null,
  comments: CommentsFile
): FontsStatus {
  if (!fonts) {
    return "none";
  }

  let latestReview: Review | undefined;
  for (let i = comments.reviews.length - 1; i >= 0; i--) {
    const r = comments.reviews[i];
    if (r && r.gate === "fonts" && r.status === "submitted") {
      latestReview = r;
      break;
    }
  }

  if (!latestReview) {
    return "unreviewed";
  }

  if (latestReview.decision !== "approved") {
    return "changes-requested";
  }

  return latestReview.subjectHash === fontsHash(fonts) ? "approved" : "changed";
}

function getMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
    case ".htm":
      return "text/html; charset=utf-8";
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".json":
      return "application/json; charset=utf-8";
    case ".woff2":
      return "font/woff2";
    case ".txt":
      return "text/plain; charset=utf-8";
    default:
      return "application/octet-stream";
  }
}

async function readJsonBody(
  req: http.IncomingMessage,
  maxBytes = 1024 * 1024
): Promise<unknown> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > maxBytes) {
      const err = new Error("Payload too large");
      Object.assign(err, { code: "BAD_REQUEST" });
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf-8");
  try {
    return JSON.parse(raw);
  } catch {
    const err = new Error("Invalid JSON");
    Object.assign(err, { code: "BAD_REQUEST" });
    throw err;
  }
}

function errorProp(err: Error, key: string): unknown {
  return Object.getOwnPropertyDescriptor(err, key)?.value;
}

function sendError(res: http.ServerResponse, err: unknown) {
  let status = 500;
  let message = "Internal Server Error";
  let extra: Record<string, unknown> = {};

  if (err instanceof z.ZodError) {
    status = 400;
    message = err.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join(", ");
  } else if (err instanceof Error) {
    message = err.message;
    const code = errorProp(err, "code");
    if (code === "NOT_FOUND") {
      status = 404;
    } else if (code === "CONFLICT") {
      status = 409;
    } else if (code === "COPY_LINT") {
      status = 422;
      extra = { issues: errorProp(err, "issues") };
    } else if (code === "BAD_REQUEST") {
      status = 400;
    }
  }

  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: message, ...extra }));
}

async function listenWithRetry(
  server: http.Server,
  initialPort: number,
  host: string
): Promise<number> {
  let currentPort = initialPort;
  const maxAttempts = 10;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const onError = (err: unknown) => {
          server.removeListener("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.removeListener("error", onError);
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(currentPort, host);
      });

      const addr = server.address();
      if (addr && typeof addr === "object") {
        return addr.port;
      }
      return currentPort;
    } catch (err: unknown) {
      const isAddrInUse =
        err instanceof Error && "code" in err && (err as { code: string }).code === "EADDRINUSE";
      if (isAddrInUse && attempt < maxAttempts - 1 && initialPort !== 0) {
        currentPort++;
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Could not bind to any port after ${maxAttempts} attempts`);
}

export async function startHttpServer(
  options: HttpServerOptions
): Promise<HttpServerInstance> {
  const { store, reviews, port, staticDir, captureFn = captureUrl } = options;
  const history = new HistoryStore(store.designDir);
  const designStateService = new DesignStateService(store, history);
  const sseClients = new Set<(kind: string) => void>();
  const sseResponses = new Set<http.ServerResponse>();

  const broadcast = (kind: string) => {
    for (const client of sseClients) {
      client(kind);
    }
  };

  const stopStoreWatch = store.watch((kind) => {
    broadcast(kind);
  });

  const onReviewChange = (kind: string) => {
    broadcast(kind);
  };
  reviews.events.on("change", onReviewChange);

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? "GET";
    const parsedUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;

    try {
      // 1. GET /api/state
      if (method === "GET" && pathname === "/api/state") {
        const [
          project,
          tokens,
          componentsFile,
          screens,
          comments,
          validation,
          pendingReview,
          guardrails,
          effectiveGuardrails,
          artDirection,
          fonts,
          critiquesFile,
          renderIndex,
          landing,
          decisionsFile,
          branchList,
        ] = await Promise.all([
          store.readProject(),
          store.readTokens(),
          store.readComponents(),
          store.readScreens(),
          store.readComments(),
          store.validate(),
          reviews.pendingReview(),
          store.readGuardrails(),
          store.readEffectiveGuardrails(),
          store.readArtDirection(),
          store.readFonts(),
          store.readCritiques(),
          readRenderIndex(store),
          store.readLanding(),
          store.readDecisions(),
          store.readBranches(),
        ]);

        const cssVars = [
          fonts ? buildFontFaceCss(fonts, servedFontUrl) : "",
          tokens ? tokensToCss(tokens) : "",
        ]
          .filter((part) => part !== "")
          .join("\n");

        const guardrailsIssues: Issue[] = effectiveGuardrails
          ? validateGuardrails(effectiveGuardrails, tokens ?? {}, componentsFile, screens)
              .issues
          : [];

        const guardrailsStatus = computeGuardrailsStatus(
          guardrails,
          comments,
          landing,
          artDirection
        );

        const fontsStatus = computeFontsStatus(fonts, comments);
        const fontUploads = (await readUploads(store)).uploads;

        const critiques = critiquesFile.critiques;

        const iconsFile = await store.readIcons();
        const iconSvgs: Record<string, string> = {};
        for (const entry of iconsFile?.icons ?? []) {
          try {
            iconSvgs[iconEntryKey(entry)] = await fsPromises.readFile(path.join(store.root, entry.file), "utf-8");
          } catch {
            // a missing file shows as missing on the board
          }
        }
        const icons = iconsFile ? { file: iconsFile, svgs: iconSvgs } : null;
        const iconLicenseRequest = await store.readIconLicenseRequest();
        const logosFile = await store.readLogos();
        const logoSvgs: Record<string, string> = {};
        for (const entry of logosFile?.logos ?? []) {
          try {
            logoSvgs[logoRef(entry)] = await fsPromises.readFile(path.join(store.root, entry.file), "utf-8");
          } catch {
            // a missing file shows as missing on the board
          }
        }
        const logos = logosFile ? { file: logosFile, svgs: logoSvgs } : null;
        const iconUploads = [];
        for (const upload of await listIconUploads(store)) {
          const style = upload.styles[0]?.id ?? "default";
          const samples: Array<{ name: string; svg: string }> = [];
          for (const icon of upload.icons.filter((i) => i.styles.includes(style)).slice(0, UPLOAD_SAMPLES)) {
            const svg = await fsPromises
              .readFile(path.join(sourcesDir(store), upload.id, style, `${icon.name}.svg`), "utf-8")
              .catch(() => "");
            if (svg) samples.push({ name: icon.name, svg });
          }
          iconUploads.push({
            id: upload.id,
            name: upload.name,
            grid: upload.grid,
            icons: upload.icons.length,
            styles: upload.styles,
            license: upload.license,
            licenseStatus: iconLicensePolicy(upload.license.id).status,
            skipped: upload.skipped,
            via: upload.via,
            uploadedAt: upload.uploadedAt,
            samples,
          });
        }

        const renders = renderIndex.entries.map((entry) => {
          if (entry.file) {
            const fileName = path.basename(entry.file.replace(/\\/g, "/"));
            return {
              ...entry,
              url: `/renders/${fileName}`,
            };
          }
          return entry;
        });

        const kitHash =
          !tokens || componentsFile.components.length === 0
            ? null
            : versionHash("kit", undefined, tokens, componentsFile, screens);

        const screensHashes: Record<string, string> = {};
        for (const screen of screens) {
          screensHashes[screen.id] = versionHash(
            "screen",
            screen.id,
            tokens,
            componentsFile,
            screens
          );
        }

        const currentHashes = {
          kit: kitHash,
          screens: screensHashes,
        };

        let designState: {
          nodes: DesignNodeInfo[];
          pendingProposals: Proposal[];
        } = { nodes: [], pendingProposals: [] };
        try {
          const nodes = await designStateService.nodes();
          const stateFile = await designStateService.readState();
          designState = {
            nodes,
            pendingProposals:
              stateFile?.proposals.filter((p) => p.status === "pending") ?? [],
          };
        } catch {
          designState = { nodes: [], pendingProposals: [] };
        }

        const branches = branchList.map((branch) => ({
          id: branch.meta.id,
          label: branch.meta.label,
          rationale: branch.meta.rationale,
          probability: branch.meta.probability,
          createdAt: branch.meta.createdAt,
          base: branch.meta.base,
          artDirection: branch.artDirection,
          cssVars: tokensToCss(branch.tokens),
        }));

        const state = {
          project,
          tokens,
          cssVars,
          components: componentsFile.components,
          screens,
          comments,
          validation,
          pendingReview,
          guardrails,
          effectiveGuardrails,
          artDirection,
          landing,
          guardrailsIssues,
          guardrailsStatus,
          fonts,
          fontsStatus,
          fontUploads,
          icons,
          iconLicenseRequest,
          iconUploads,
          logos,
          critiques,
          renders,
          currentHashes,
          designState,
          decisions: decisionsFile.decisions,
          branches,
        };
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(state));
        return;
      }

      // 2. GET /api/events
      if (method === "GET" && pathname === "/api/events") {
        res.writeHead(200, {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
          Connection: "keep-alive",
        });

        const sendEvent = (kind: string) => {
          res.write(`event: change\ndata: ${JSON.stringify(kind)}\n\n`);
        };

        sseClients.add(sendEvent);
        sseResponses.add(res);
        res.flushHeaders();

        const pingInterval = setInterval(() => {
          res.write(": ping\n\n");
        }, 25000);

        req.on("close", () => {
          clearInterval(pingInterval);
          sseClients.delete(sendEvent);
          sseResponses.delete(res);
        });
        return;
      }

      // 3. POST /api/comments
      if (method === "POST" && pathname === "/api/comments") {
        const body = await readJsonBody(req);
        const parsed = PostCommentSchema.parse(body);
        const comment = await reviews.addComment(parsed);
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(comment));
        return;
      }

      // 4. PATCH /api/comments/:id
      if (method === "PATCH" && pathname.startsWith("/api/comments/")) {
        const id = pathname.slice("/api/comments/".length);
        const body = await readJsonBody(req);
        const parsed = PatchCommentSchema.parse(body);
        const comment = await reviews.updateComment(id, parsed);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(comment));
        return;
      }

      // 5. DELETE /api/comments/:id
      if (method === "DELETE" && pathname.startsWith("/api/comments/")) {
        const id = pathname.slice("/api/comments/".length);
        await reviews.deleteComment(id);
        res.writeHead(204);
        res.end();
        return;
      }

      // 6. POST /api/reviews/:id/submit
      const submitMatch = pathname.match(/^\/api\/reviews\/([^/]+)\/submit$/);
      if (method === "POST" && submitMatch) {
        const reviewId = submitMatch[1] ?? "";
        const body = await readJsonBody(req);
        const parsed = SubmitReviewSchema.parse(body);
        const review = await reviews.submitReview(reviewId, parsed.decision);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(review));
        return;
      }

      // POST /api/state/lock
      if (method === "POST" && pathname === "/api/state/lock") {
        const body = await readJsonBody(req);
        const parsed = LockNodesSchema.parse(body);
        try {
          const result = await designStateService.lock(
            parsed.ids,
            parsed.reason,
            "user"
          );
          broadcast("state");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(result));
        } catch (err: unknown) {
          if (err instanceof Error && err.message.startsWith("Unknown node id")) {
            Object.assign(err, { code: "BAD_REQUEST" });
          }
          throw err;
        }
        return;
      }

      // POST /api/state/unlock
      if (method === "POST" && pathname === "/api/state/unlock") {
        const body = await readJsonBody(req);
        const parsed = UnlockNodesSchema.parse(body);
        try {
          const result = await designStateService.unlock(parsed.ids);
          broadcast("state");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(result));
        } catch (err: unknown) {
          if (err instanceof Error && err.message.startsWith("Unknown node id")) {
            Object.assign(err, { code: "BAD_REQUEST" });
          }
          throw err;
        }
        return;
      }

      // POST /api/inspiration/images
      if (method === "POST" && pathname === "/api/inspiration/images") {
        const body = await readJsonBody(req, 20 * 1024 * 1024);
        const parsed = PostInspirationImageSchema.parse(body);
        const buffer = Buffer.from(parsed.dataBase64, "base64");
        const bytes = new Uint8Array(
          buffer.buffer,
          buffer.byteOffset,
          buffer.byteLength
        );
        const result = await addImageInspiration(store, {
          fileName: parsed.fileName,
          bytes,
          notes: parsed.notes,
        });
        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify(result));
        return;
      }

      // POST /api/inspiration/urls
      if (method === "POST" && pathname === "/api/inspiration/urls") {
        const body = await readJsonBody(req);
        const parsed = PostInspirationUrlSchema.parse(body);
        const project = await store.readProject();
        const platforms = project?.platforms ?? ["web"];
        const { item } = await startUrlInspiration(store, {
          url: parsed.url,
          notes: parsed.notes,
          platforms,
          captureFn,
        });
        res.writeHead(202, { "Content-Type": "application/json" });
        res.end(JSON.stringify(item));
        return;
      }

      // PUT /api/inspiration/:id/regions
      const regionsMatch = pathname.match(
        /^\/api\/inspiration\/([^/]+)\/regions$/
      );
      if (method === "PUT" && regionsMatch) {
        const id = regionsMatch[1] ?? "";
        const body = await readJsonBody(req);
        const parsed = PutInspirationRegionsSchema.parse(body);
        const item = await setInspirationRegions(store, id, parsed.regions);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify(item));
        return;
      }

      // GET, PATCH, DELETE /api/inspiration/:id
      const inspApiMatch = pathname.match(/^\/api\/inspiration\/([^/]+)$/);
      if (inspApiMatch) {
        const id = inspApiMatch[1] ?? "";
        if (method === "GET") {
          const capture = await store.readCapture(id);
          if (!capture) {
            res.writeHead(404, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Capture not found" }));
            return;
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(capture));
          return;
        }

        if (method === "PATCH") {
          const body = await readJsonBody(req);
          const parsed = PatchInspirationSchema.parse(body);
          const item = await updateInspirationNotes(store, id, parsed.notes);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(item));
          return;
        }

        if (method === "DELETE") {
          await removeInspiration(store, id);
          res.writeHead(204);
          res.end();
          return;
        }
      }

      // 7. GET /inspiration/:name
      if (method === "GET" && pathname.startsWith("/inspiration/")) {
        const inspDir = path.resolve(store.designDir, "inspiration");
        const rel = pathname.slice("/inspiration/".length);
        const target = path.resolve(inspDir, rel);
        const isInside =
          target.startsWith(inspDir + path.sep) || target === inspDir;

        if (!isInside) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Forbidden" }));
          return;
        }

        try {
          const stat = await fsPromises.stat(target);
          if (stat.isFile()) {
            const mime = getMimeType(target);
            res.writeHead(200, { "Content-Type": mime });
            const stream = fs.createReadStream(target);
            stream.pipe(res);
            return;
          }
        } catch {
          // File not found
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Inspiration file not found" }));
        return;
      }

      // POST /api/fonts/uploads?name=<file name>: a font file dropped on the
      // specimen board, sent as the raw request body.
      if (method === "POST" && pathname === "/api/fonts/uploads") {
        const name = parsedUrl.searchParams.get("name")?.trim() || "font";
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += buf.length;
          if (size > MAX_UPLOAD_BYTES) {
            res.writeHead(413, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "Font file is larger than 20 MB" }));
            return;
          }
          chunks.push(buf);
        }
        try {
          const { record } = await ingestUpload(
            store,
            [{ name, bytes: Buffer.concat(chunks) }],
            { via: "canvas" }
          );
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: record.id,
              family: record.family,
              license: record.license.id,
              warnings: record.license.warnings,
            })
          );
        } catch (err: unknown) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
        return;
      }

      // POST /api/icons/uploads: SVG files, folders or zips dropped on the Icons
      // board, sent as JSON {name?, files: [{path, data (base64)}]}.
      if (method === "POST" && pathname === "/api/icons/uploads") {
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += buf.length;
          if (size > MAX_ICON_UPLOAD_BODY) {
            res.writeHead(413, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "The icons are larger than 64 MB" }));
            return;
          }
          chunks.push(buf);
        }
        try {
          const body = JSON.parse(Buffer.concat(chunks).toString("utf-8")) as { name?: unknown; files?: unknown };
          if (!Array.isArray(body.files) || body.files.length === 0) throw new Error("no files given");
          const inputs = body.files.map((f: unknown) => {
            const file = f as { path?: unknown; data?: unknown };
            if (typeof file.path !== "string" || typeof file.data !== "string") throw new Error("each file needs path and data");
            return { path: file.path.replace(/\\/g, "/").replace(/^\/+/, ""), bytes: new Uint8Array(Buffer.from(file.data, "base64")) };
          });
          const name = typeof body.name === "string" && body.name.trim() ? body.name.trim() : undefined;
          const { upload, added, skipped } = await ingestIconUpload(store, inputs, { via: "canvas", ...(name ? { name } : {}) });
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: upload.id,
              name: upload.name,
              added,
              icons: upload.icons.length,
              license: upload.license.id,
              licenseStatus: iconLicensePolicy(upload.license.id).status,
              skipped,
            })
          );
        } catch (err: unknown) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
        }
        return;
      }

      // GET /fonts/*: downloaded font files, licenses and fonts.css
      if (method === "GET" && pathname.startsWith("/fonts/")) {
        const fontsDir = path.resolve(store.designDir, "fonts");
        let rel = pathname.slice("/fonts/".length);
        try {
          rel = decodeURIComponent(rel);
        } catch {
          // ignore malformed URI
        }
        const target = path.resolve(fontsDir, rel);
        if (!target.startsWith(fontsDir + path.sep)) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Forbidden" }));
          return;
        }

        try {
          const stat = await fsPromises.stat(target);
          if (stat.isFile()) {
            // Sandboxed preview iframes have an opaque origin, so the font
            // request is cross-origin and needs CORS.
            res.writeHead(200, {
              "Content-Type": getMimeType(target),
              "Access-Control-Allow-Origin": "*",
            });
            fs.createReadStream(target).pipe(res);
            return;
          }
        } catch {
          // File not found
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Font file not found" }));
        return;
      }

      // GET /renders/:name
      if (method === "GET" && pathname.startsWith("/renders/")) {
        const rendersDir = path.resolve(store.designDir, "renders");
        let rel = pathname.slice("/renders/".length);
        try {
          rel = decodeURIComponent(rel);
        } catch {
          // ignore malformed URI
        }
        const target = path.resolve(rendersDir, rel);
        const isInside =
          target.startsWith(rendersDir + path.sep) || target === rendersDir;

        if (!isInside) {
          res.writeHead(403, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Forbidden" }));
          return;
        }

        try {
          const stat = await fsPromises.stat(target);
          if (stat.isFile()) {
            const mime = getMimeType(target);
            res.writeHead(200, { "Content-Type": mime });
            const stream = fs.createReadStream(target);
            stream.pipe(res);
            return;
          }
        } catch {
          // File not found
        }

        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Render file not found" }));
        return;
      }

      // 8. Static file fallback
      if (method === "GET") {
        const resolvedStaticDir = path.resolve(staticDir);
        let reqPath = pathname;
        if (reqPath.endsWith("/")) {
          reqPath += "index.html";
        }

        const targetPath = path.resolve(resolvedStaticDir, "." + reqPath);
        const isInside =
          targetPath.startsWith(resolvedStaticDir + path.sep) ||
          targetPath === resolvedStaticDir;

        let fileFound = false;
        if (isInside) {
          try {
            const stat = await fsPromises.stat(targetPath);
            if (stat.isFile()) {
              fileFound = true;
            }
          } catch {
            // File not found
          }
        }

        if (fileFound) {
          const mime = getMimeType(targetPath);
          res.writeHead(200, { "Content-Type": mime });
          const stream = fs.createReadStream(targetPath);
          stream.pipe(res);
          return;
        }

        // Traversal attempt or missing file: fall back to index.html
        const indexPath = path.join(resolvedStaticDir, "index.html");
        try {
          const indexStat = await fsPromises.stat(indexPath);
          if (indexStat.isFile()) {
            res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
            const stream = fs.createReadStream(indexPath);
            stream.pipe(res);
            return;
          }
        } catch {
          // No index.html
        }

        const fallbackHtml = `<!doctype html>
<html>
  <head><title>Canvas Not Built</title></head>
  <body>
    <p>The canvas is not built. Run <code>pnpm --filter @design-agent/canvas build</code>.</p>
  </body>
</html>\n`;
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end(fallbackHtml);
        return;
      }

      res.writeHead(405, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "Method Not Allowed" }));
    } catch (err: unknown) {
      sendError(res, err);
    }
  });

  const boundPort = await listenWithRetry(server, port, "127.0.0.1");
  const url = `http://127.0.0.1:${boundPort}`;

  const close = async (): Promise<void> => {
    stopStoreWatch();
    reviews.events.removeListener("change", onReviewChange);
    sseClients.clear();
    for (const sse of sseResponses) {
      sse.end();
    }
    sseResponses.clear();

    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
      server.closeAllConnections();
    });
  };

  return {
    url,
    port: boundPort,
    close,
  };
}
