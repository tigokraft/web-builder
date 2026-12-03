import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DecisionRecord, FontsFile, GuardrailsFile, LandingDeal } from "@design-agent/rules";
import type { CaptureOptions } from "./capture/index.js";
import { encodePng } from "./image/index.js";
import { fontsHash, guardrailsHash } from "./guardrails-hash.js";
import type { HttpServerInstance } from "./http.js";
import { startHttpServer } from "./http.js";
import { ReviewService } from "./reviews.js";
import { DesignStore } from "./storage.js";
import { interSubset } from "./fonts/testfont.js";

describe("startHttpServer", () => {
  let tempDir: string;
  let staticDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let server: HttpServerInstance;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "http-server-test-")
    );
    staticDir = path.join(tempDir, "static");
    await fsPromises.mkdir(staticDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(staticDir, "index.html"),
      "<!doctype html><html><body>Canvas Static Index</body></html>"
    );

    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);

    server = await startHttpServer({
      store,
      reviews,
      port: 0,
      staticDir,
    });
  });

  afterEach(async () => {
    await server.close();
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("starts on port 0 and returns state shape on GET /api/state", async () => {
    expect(server.port).toBeGreaterThan(0);
    expect(server.url).toBe(`http://127.0.0.1:${server.port}`);

    const res = await fetch(`${server.url}/api/state`);
    expect(res.status).toBe(200);

    const json = (await res.json()) as Record<string, unknown>;
    expect(json).toHaveProperty("project");
    expect(json).toHaveProperty("tokens");
    expect(json).toHaveProperty("cssVars");
    expect(json).toHaveProperty("components");
    expect(json).toHaveProperty("screens");
    expect(json).toHaveProperty("comments");
    expect(json).toHaveProperty("validation");
    expect(json).toHaveProperty("pendingReview");
    expect(json).toHaveProperty("guardrails");
    expect(json).toHaveProperty("landing");
    expect(json["landing"]).toBeNull();
    expect(json).toHaveProperty("guardrailsIssues");
    expect(json).toHaveProperty("guardrailsStatus");
    expect(json).toHaveProperty("fonts");
    expect(json).toHaveProperty("fontsStatus");
    expect(json).toHaveProperty("critiques");
    expect(json).toHaveProperty("renders");
    expect(json).toHaveProperty("currentHashes");
    expect(json).toHaveProperty("designState");
    expect(json).toHaveProperty("decisions");
    expect(json).toHaveProperty("branches");
  });

  it("state includes landing deal", async () => {
    const deal: LandingDeal = {
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "bar-left",
        footer: "columns",
        close: "action-band",
        rhythm: "alternating",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: "2026-11-19T10:00:00.000Z",
    };
    await store.writeLanding(deal);

    const res = await fetch(`${server.url}/api/state`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { landing: LandingDeal | null };
    expect(json.landing).toEqual(deal);
  });

  it("POST then DELETE a comment", async () => {
    const postRes = await fetch(`${server.url}/api/comments`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        target: { kind: "token", id: "color.text.primary" },
        body: "Check contrast ratio",
      }),
    });

    expect(postRes.status).toBe(201);
    const comment = (await postRes.json()) as { id: string; body: string };
    expect(comment.id).toBeDefined();
    expect(comment.body).toBe("Check contrast ratio");

    // DELETE /api/comments/:id
    const deleteRes = await fetch(`${server.url}/api/comments/${comment.id}`, {
      method: "DELETE",
    });
    expect(deleteRes.status).toBe(204);

    const commentsFile = await store.readComments();
    expect(commentsFile.comments.some((c) => c.id === comment.id)).toBe(false);
  });

  it("submit unknown review gives 404", async () => {
    const res = await fetch(`${server.url}/api/reviews/non-existent-id/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: "approved",
      }),
    });

    expect(res.status).toBe(404);
    const json = (await res.json()) as { error: string };
    expect(typeof json.error).toBe("string");
    expect(json.error).toContain("non-existent-id");
  });

  it("POST images returns 201 and the item shows up in GET /api/state, PUT regions returns 200, bad region returns 400, and DELETE returns 204", async () => {
    await store.writeProject({
      name: "Inspiration HTTP Project",
      platforms: ["web"],
      stage: "brief",
      inspiration: [],
    });

    const pngBuf = encodePng({
      width: 4,
      height: 4,
      data: new Uint8Array(4 * 4 * 4).fill(255),
    });
    const dataBase64 = pngBuf.toString("base64");

    // 1. POST images returns 201 and suggested colors
    const postRes = await fetch(`${server.url}/api/inspiration/images`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        fileName: "board.png",
        dataBase64,
        notes: "Board image inspiration",
      }),
    });
    expect(postRes.status).toBe(201);
    const postJson = (await postRes.json()) as {
      item: { id: string; kind: string; source: string; notes?: string };
      suggestedColors: { surface: string };
    };
    expect(postJson.item.id).toBeDefined();
    expect(postJson.item.kind).toBe("image");
    expect(postJson.suggestedColors.surface).toBeDefined();

    // Verify it shows up in GET /api/state
    const stateRes = await fetch(`${server.url}/api/state`);
    expect(stateRes.status).toBe(200);
    const stateJson = (await stateRes.json()) as {
      project: { inspiration: Array<{ id: string }> };
    };
    expect(
      stateJson.project.inspiration.some((i) => i.id === postJson.item.id)
    ).toBe(true);

    // 2. PUT regions returns 200
    const putRes = await fetch(
      `${server.url}/api/inspiration/${postJson.item.id}/regions`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regions: [
            {
              id: "reg-1",
              image: postJson.item.source,
              tag: "hero",
              note: "Hero banner",
              x: 0,
              y: 0,
              width: 0.5,
              height: 0.5,
            },
          ],
        }),
      }
    );
    expect(putRes.status).toBe(200);
    const putJson = (await putRes.json()) as {
      regions: Array<{ id: string; tag: string }>;
    };
    expect(putJson.regions).toHaveLength(1);
    expect(putJson.regions[0]?.id).toBe("reg-1");

    // 3. bad region returns 400
    const badRegionRes = await fetch(
      `${server.url}/api/inspiration/${postJson.item.id}/regions`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          regions: [
            {
              id: "reg-bad",
              image: "non-existent-source.png",
              tag: "hero",
              x: 0,
              y: 0,
              width: 0.5,
              height: 0.5,
            },
          ],
        }),
      }
    );
    expect(badRegionRes.status).toBe(400);

    // 4. PATCH notes returns 200
    const patchRes = await fetch(
      `${server.url}/api/inspiration/${postJson.item.id}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          notes: "Updated board notes",
        }),
      }
    );
    expect(patchRes.status).toBe(200);
    const patchJson = (await patchRes.json()) as { notes: string };
    expect(patchJson.notes).toBe("Updated board notes");

    // 5. DELETE returns 204
    const deleteRes = await fetch(
      `${server.url}/api/inspiration/${postJson.item.id}`,
      {
        method: "DELETE",
      }
    );
    expect(deleteRes.status).toBe(204);

    const projectAfter = await store.readProject();
    expect(
      projectAfter?.inspiration.some((i) => i.id === postJson.item.id)
    ).toBe(false);
  });

  it("POST urls with a fake captureFn that resolves returns 202 and the item later becomes captured", async () => {
    await store.writeProject({
      name: "URL Inspiration Project",
      platforms: ["web"],
      stage: "brief",
      inspiration: [],
    });

    const fakeCaptureFn = vi
      .fn()
      .mockImplementation(async (opts: CaptureOptions) => {
        return {
          id: opts.id,
          url: opts.url,
          pages: [],
          screenshots: [
            {
              path: `design/inspiration/${opts.id}-desktop.png`,
              viewport: "desktop" as const,
              url: opts.url,
            },
          ],
          measured: {
            color: {},
            typography: {},
            spacing: [],
            radii: [],
            shadows: [],
          },
          traits: ["clean", "minimal"],
          suggested: {
            tokens: {},
            validation: { ok: true, issues: [] },
          },
          skipped: [],
        };
      });

    const customServer = await startHttpServer({
      store,
      reviews,
      port: 0,
      staticDir,
      captureFn: fakeCaptureFn,
    });

    try {
      const postRes = await fetch(`${customServer.url}/api/inspiration/urls`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: "https://example.com/palette",
          notes: "Sample site",
        }),
      });

      expect(postRes.status).toBe(202);
      const item = (await postRes.json()) as { id: string; status: string };
      expect(item.id).toBeDefined();
      expect(item.status).toBe("pending");

      await vi.waitFor(
        async () => {
          const proj = await store.readProject();
          const found = proj?.inspiration.find((i) => i.id === item.id);
          if (!found || found.status !== "captured") {
            throw new Error("Waiting for item to become captured");
          }
          expect(found.screenshots).toHaveLength(1);
          expect(found.traits).toContain("clean");
        },
        { timeout: 5000, interval: 20 }
      );
    } finally {
      await customServer.close();
    }
  });

  it("traversal attempt on static returns index fallback not the file outside", async () => {
    const secretFile = path.join(tempDir, "secret.txt");
    await fsPromises.writeFile(secretFile, "SUPER_SECRET_PAYLOAD");

    // Attempt directory traversal out of staticDir
    const res = await fetch(`${server.url}/../secret.txt`);
    expect(res.status).toBe(200);

    const text = await res.text();
    expect(text).not.toContain("SUPER_SECRET_PAYLOAD");
    expect(text).toContain("Canvas Static Index");
  });

  it("broadcasts SSE events on /api/events", async () => {
    const controller = new AbortController();
    const sseRes = await fetch(`${server.url}/api/events`, {
      signal: controller.signal,
    });
    expect(sseRes.status).toBe(200);
    expect(sseRes.headers.get("content-type")).toBe("text/event-stream");

    // Trigger change
    await reviews.addComment({
      target: { kind: "token", id: "space.4" },
      body: "SSE Trigger Comment",
    });

    const reader = sseRes.body?.getReader();
    expect(reader).toBeDefined();
    if (reader) {
      const decoder = new TextDecoder();
      const { value } = await reader.read();
      const text = decoder.decode(value);
      expect(text).toContain("event: change");
      expect(text).toContain('"comments"');
    }

    controller.abort();
  });

  it("state includes new fields with correct guardrailsStatus for none, unreviewed, approved, changed", async () => {
    // 1. None: initially no guardrails file exists
    const resNone = await fetch(`${server.url}/api/state`);
    expect(resNone.status).toBe(200);
    const jsonNone = (await resNone.json()) as Record<string, unknown>;
    expect(jsonNone.guardrails).toBeNull();
    expect(jsonNone.guardrailsIssues).toEqual([]);
    expect(jsonNone.guardrailsStatus).toBe("none");
    expect(jsonNone.critiques).toEqual([]);
    expect(jsonNone.renders).toEqual([]);
    expect(jsonNone.currentHashes).toEqual({ kit: null, screens: {} });

    // 2. Unreviewed: guardrails file written, no submitted review
    const guardrails: GuardrailsFile = { version: 1 };
    await store.writeGuardrails(guardrails);

    const resUnrev = await fetch(`${server.url}/api/state`);
    const jsonUnrev = (await resUnrev.json()) as Record<string, unknown>;
    expect(jsonUnrev.guardrails).toEqual(guardrails);
    expect(jsonUnrev.guardrailsStatus).toBe("unreviewed");

    // 3. Approved: submitted review with decision approved and matching subjectHash
    const currentHash = guardrailsHash(guardrails);
    await store.writeComments({
      comments: [],
      reviews: [
        {
          id: "rev-gr-1",
          gate: "guardrails",
          status: "submitted",
          requestedAt: "2026-11-01T10:00:00.000Z",
          submittedAt: "2026-11-01T10:05:00.000Z",
          decision: "approved",
          subjectHash: currentHash,
        },
      ],
    });

    const resApp = await fetch(`${server.url}/api/state`);
    const jsonApp = (await resApp.json()) as Record<string, unknown>;
    expect(jsonApp.guardrailsStatus).toBe("approved");

    // 4. Changed: guardrails modified so current hash differs from review subjectHash
    const updatedGuardrails: GuardrailsFile = {
      version: 1,
      notes: ["New design guideline added"],
    };
    await store.writeGuardrails(updatedGuardrails);

    const resChanged = await fetch(`${server.url}/api/state`);
    const jsonChanged = (await resChanged.json()) as Record<string, unknown>;
    expect(jsonChanged.guardrailsStatus).toBe("changed");

    // 5. Changes requested: latest review not approved
    await store.writeComments({
      comments: [],
      reviews: [
        {
          id: "rev-gr-2",
          gate: "guardrails",
          status: "submitted",
          requestedAt: "2026-11-01T11:00:00.000Z",
          submittedAt: "2026-11-01T11:05:00.000Z",
          decision: "changes",
          subjectHash: guardrailsHash(updatedGuardrails),
        },
      ],
    });

    const resReq = await fetch(`${server.url}/api/state`);
    const jsonReq = (await resReq.json()) as Record<string, unknown>;
    expect(jsonReq.guardrailsStatus).toBe("changes-requested");
  });

  it("state includes landing deal and guardrailsStatus reflects deal changes", async () => {
    const deal: LandingDeal = {
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "bar-left",
        footer: "columns",
        close: "action-band",
        rhythm: "alternating",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: "2026-11-01T10:00:00.000Z",
    };
    await store.writeLanding(deal);

    // State includes landing deal
    const res = await fetch(`${server.url}/api/state`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as { landing: unknown };
    expect(json.landing).toEqual(deal);

    // Approved review matching guardrails + deal
    const guardrails: GuardrailsFile = { version: 1 };
    await store.writeGuardrails(guardrails);
    const approvedHash = guardrailsHash(guardrails, deal);

    await store.writeComments({
      comments: [],
      reviews: [
        {
          id: "rev-gr-deal-1",
          gate: "guardrails",
          status: "submitted",
          requestedAt: "2026-11-01T10:00:00.000Z",
          submittedAt: "2026-11-01T10:05:00.000Z",
          decision: "approved",
          subjectHash: approvedHash,
        },
      ],
    });

    const resApp = await fetch(`${server.url}/api/state`);
    const jsonApp = (await resApp.json()) as { guardrailsStatus: string };
    expect(jsonApp.guardrailsStatus).toBe("approved");

    // Dealing after approval makes guardrailsStatus "changed"
    const changedDeal: LandingDeal = {
      ...deal,
      parts: { ...deal.parts, button: "outline" },
      vetoes: [
        {
          part: "button",
          option: "solid-pill",
          reason: "Outline needed",
          at: "2026-11-01T10:10:00.000Z",
        },
      ],
    };
    await store.writeLanding(changedDeal);

    const resChanged = await fetch(`${server.url}/api/state`);
    const jsonChanged = (await resChanged.json()) as { guardrailsStatus: string };
    expect(jsonChanged.guardrailsStatus).toBe("changed");
  });

  it("state includes fonts and fontsStatus for none, unreviewed, approved, changed, changes-requested", async () => {
    const resNone = await fetch(`${server.url}/api/state`);
    const jsonNone = (await resNone.json()) as Record<string, unknown>;
    expect(jsonNone.fonts).toBeNull();
    expect(jsonNone.fontsStatus).toBe("none");

    const pick = (id: string, family: string) => ({
      id,
      family,
      fallback: "ui-sans-serif, system-ui, sans-serif",
      files: [],
      license: { id: "OFL-1.1", file: `design/fonts/${id}/OFL.txt` },
    });
    const fonts: FontsFile = {
      version: 1,
      selection: { heading: pick("inter", "Inter"), body: pick("inter", "Inter") },
      pairing: { score: 80, verdict: "accept", reasons: ["ok"] },
      rationale: "Neutral.",
      setAt: "2026-11-02T00:00:00.000Z",
    };
    await store.writeFonts(fonts);

    const stateOf = async () =>
      (await (await fetch(`${server.url}/api/state`)).json()) as Record<
        string,
        unknown
      >;
    const unrev = await stateOf();
    expect(unrev.fonts).toEqual(fonts);
    expect(unrev.fontsStatus).toBe("unreviewed");

    const review = (
      decision: "approved" | "changes",
      subjectHash: string
    ) => ({
      comments: [],
      reviews: [
        {
          id: "rev-fonts-1",
          gate: "fonts" as const,
          status: "submitted" as const,
          requestedAt: "2026-11-02T10:00:00.000Z",
          submittedAt: "2026-11-02T10:05:00.000Z",
          decision,
          subjectHash,
        },
      ],
    });

    await store.writeComments(review("approved", fontsHash(fonts)));
    expect((await stateOf()).fontsStatus).toBe("approved");

    await store.writeFonts({ ...fonts, rationale: "Changed rationale." });
    expect((await stateOf()).fontsStatus).toBe("changed");

    await store.writeComments(review("changes", fontsHash(fonts)));
    expect((await stateOf()).fontsStatus).toBe("changes-requested");
  });

  it("guardrailsStatus is changes-requested when approved review is followed by a later submitted changes review", async () => {
    const guardrails: GuardrailsFile = { version: 1 };
    await store.writeGuardrails(guardrails);
    const currentHash = guardrailsHash(guardrails);

    await store.writeComments({
      comments: [],
      reviews: [
        {
          id: "rev-gr-1",
          gate: "guardrails",
          status: "submitted",
          requestedAt: "2026-11-01T10:00:00.000Z",
          submittedAt: "2026-11-01T10:05:00.000Z",
          decision: "approved",
          subjectHash: currentHash,
        },
        {
          id: "rev-gr-2",
          gate: "guardrails",
          status: "submitted",
          requestedAt: "2026-11-01T09:00:00.000Z",
          submittedAt: "2026-11-01T09:05:00.000Z",
          decision: "changes",
          subjectHash: currentHash,
        },
      ],
    });

    const res = await fetch(`${server.url}/api/state`);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.guardrailsStatus).toBe("changes-requested");
  });

  it("state populates renders with url and currentHashes for kit and screens", async () => {
    await store.writeTokens({
      color: {
        text: {
          primary: {
            $value: "oklch(0 0 0)",
          },
        },
      },
    });
    await store.upsertComponent({
      id: "btn-primary",
      name: "Button",
      description: "Primary button",
      variants: ["default"],
      states: ["default"],
      tokens: ["color.text.primary"],
      html: "<button>Click</button>",
    });
    await store.upsertScreen({
      id: "screen-1",
      name: "Home",
      html: "<main>Home</main>",
      components: ["btn-primary"],
    });

    const rendersDir = path.join(store.designDir, "renders");
    await fsPromises.mkdir(rendersDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(rendersDir, "index.json"),
      JSON.stringify({
        entries: [
          {
            kind: "screen",
            id: "screen-1",
            hash: "hash123",
            viewport: "desktop",
            theme: "light",
            file: "design/renders/screen-1-desktop-light.png",
            metrics: null,
            issues: [],
            createdAt: "2026-11-01T10:00:00.000Z",
          },
          {
            kind: "kit",
            id: "kit",
            hash: "hash456",
            viewport: null,
            theme: null,
            file: null,
            metrics: null,
            issues: [],
            createdAt: "2026-11-01T10:00:00.000Z",
          },
        ],
      })
    );

    const res = await fetch(`${server.url}/api/state`);
    const json = (await res.json()) as {
      renders: Array<{ kind: string; url?: string }>;
      currentHashes: { kit: string | null; screens: Record<string, string> };
    };

    expect(json.renders).toHaveLength(2);
    expect(json.renders[0]?.url).toBe("/renders/screen-1-desktop-light.png");
    expect(json.renders[1]?.url).toBeUndefined();

    expect(typeof json.currentHashes.kit).toBe("string");
    expect(typeof json.currentHashes.screens["screen-1"]).toBe("string");
  });

  it("serves PNGs from /renders/ and rejects traversal attempts", async () => {
    const rendersDir = path.join(store.designDir, "renders");
    await fsPromises.mkdir(rendersDir, { recursive: true });
    const dummyPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await fsPromises.writeFile(path.join(rendersDir, "mock-render.png"), dummyPng);

    // Serves file
    const resOk = await fetch(`${server.url}/renders/mock-render.png`);
    expect(resOk.status).toBe(200);
    expect(resOk.headers.get("content-type")).toBe("image/png");
    const bytes = Buffer.from(await resOk.arrayBuffer());
    expect(bytes).toEqual(dummyPng);

    // Missing file returns 404
    const resNotFound = await fetch(`${server.url}/renders/nonexistent.png`);
    expect(resNotFound.status).toBe(404);

    // Traversal attempt returns 403
    const secretFile = path.join(tempDir, "secret.png");
    await fsPromises.writeFile(secretFile, dummyPng);

    const resTraversal = await fetch(`${server.url}/renders/..%2fsecret.png`);
    expect(resTraversal.status).toBe(403);
    const jsonErr = (await resTraversal.json()) as { error: string };
    expect(jsonErr.error).toBe("Forbidden");
  });
  describe("fonts", () => {
    const woff2 = Buffer.concat([Buffer.from("wOF2"), Buffer.from("bytes")]);

    async function seedFonts(): Promise<void> {
      const dir = path.join(store.designDir, "fonts", "inter");
      await fsPromises.mkdir(dir, { recursive: true });
      await fsPromises.writeFile(path.join(dir, "inter-latin-normal.woff2"), woff2);
      await fsPromises.writeFile(path.join(dir, "OFL.txt"), "license text");
      await fsPromises.writeFile(
        path.join(store.designDir, "fonts", "fonts.css"),
        "@font-face {}\n"
      );
      const pick = {
        id: "inter",
        family: "Inter",
        fallback: "sans-serif",
        files: [
          {
            path: "design/fonts/inter/inter-latin-normal.woff2",
            style: "normal" as const,
            weight: "100 900",
            unicodeRange: "U+0000-00FF",
          },
        ],
        license: { id: "OFL-1.1", file: "design/fonts/inter/OFL.txt" },
      };
      await store.writeFonts({
        version: 1,
        selection: { heading: pick, body: pick },
        pairing: { score: 80, verdict: "accept", reasons: [] },
        rationale: "r",
        setAt: "2026-11-02T00:00:00.000Z",
      });
    }

    it("serves font files, licenses and fonts.css with their content types", async () => {
      await seedFonts();
      const font = await fetch(`${server.url}/fonts/inter/inter-latin-normal.woff2`);
      expect(font.status).toBe(200);
      expect(font.headers.get("content-type")).toBe("font/woff2");
      expect(font.headers.get("access-control-allow-origin")).toBe("*");
      expect(Buffer.from(await font.arrayBuffer())).toEqual(woff2);

      const license = await fetch(`${server.url}/fonts/inter/OFL.txt`);
      expect(license.headers.get("content-type")).toBe("text/plain; charset=utf-8");
      expect(await license.text()).toBe("license text");

      const css = await fetch(`${server.url}/fonts/fonts.css`);
      expect(css.status).toBe(200);
      expect(css.headers.get("content-type")).toBe("text/css; charset=utf-8");

      expect((await fetch(`${server.url}/fonts/inter/missing.woff2`)).status).toBe(404);
    });

    it("rejects traversal out of design/fonts", async () => {
      await seedFonts();
      await fsPromises.writeFile(path.join(store.designDir, "fonts.json.bak"), "secret");
      const up = await fetch(`${server.url}/fonts/..%2ffonts.json`);
      expect(up.status).toBe(403);
      const sibling = await fetch(`${server.url}/fonts/..%2ffonts.json.bak`);
      expect(sibling.status).toBe(403);
      const root = await fetch(`${server.url}/fonts/%2e%2e%2f%2e%2e%2fpackage.json`);
      expect(root.status).toBe(403);
    });

    it("prepends @font-face rules with served urls to state cssVars", async () => {
      await store.writeTokens({
        color: { text: { primary: { $value: "oklch(0.1776 0 0)" } } },
      });
      await seedFonts();
      const res = await fetch(`${server.url}/api/state`);
      const json = (await res.json()) as { cssVars: string };
      expect(json.cssVars.startsWith("@font-face {")).toBe(true);
      expect(json.cssVars).toContain('font-family: "Inter";');
      expect(json.cssVars).toContain('url("/fonts/inter/inter-latin-normal.woff2")');
      expect(json.cssVars).toContain("--color-text-primary: oklch(0.1776 0 0);");
    });

    it("leaves cssVars unchanged without fonts.json", async () => {
      await store.writeTokens({
        color: { text: { primary: { $value: "oklch(0.1776 0 0)" } } },
      });
      const json = (await (await fetch(`${server.url}/api/state`)).json()) as {
        cssVars: string;
      };
      expect(json.cssVars).not.toContain("@font-face");
    });
  });

  describe("font uploads", () => {
    it("stores a dropped font and lists it in /api/state", async () => {
      const res = await fetch(`${server.url}/api/fonts/uploads?name=${encodeURIComponent("Inter[opsz,wght].ttf")}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: interSubset(),
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ id: "upload:inter", family: "Inter" });
      const state = (await (await fetch(`${server.url}/api/state`)).json()) as {
        fontUploads: Array<{ id: string; via: string; meta: unknown }>;
      };
      expect(state.fontUploads).toEqual([expect.objectContaining({ id: "upload:inter", via: "canvas", meta: null })]);
      const original = await fetch(`${server.url}/fonts/uploads/inter/original/${encodeURIComponent("Inter[opsz,wght].ttf")}`);
      expect(original.status).toBe(200);
    });

    it("rejects files that are not fonts", async () => {
      const res = await fetch(`${server.url}/api/fonts/uploads?name=notes.txt`, { method: "POST", body: "hello" });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toMatch(/not a TTF/);
    });
  });

  describe("icon uploads", () => {
    const icon = (y: number) => `<svg viewBox="0 0 24 24" fill="none"><path d="M4 ${y}h16v12H4z" stroke="oklch(0.252 0 0)" stroke-width="2"/></svg>`;
    const file = (p: string, text: string) => ({ path: p, data: Buffer.from(text).toString("base64") });

    it("stores dropped SVGs and lists the set in /api/state", async () => {
      const res = await fetch(`${server.url}/api/icons/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Acme", files: [file("acme/home.svg", icon(4)), file("acme/bell.svg", icon(6)), file("acme/LICENSE", "SPDX-License-Identifier: MIT")] }),
      });
      expect(res.status).toBe(201);
      expect(await res.json()).toMatchObject({ id: "upload-acme", added: 2, license: "MIT", licenseStatus: "allowed", skipped: [] });
      const state = (await (await fetch(`${server.url}/api/state`)).json()) as {
        iconUploads: Array<{ id: string; via: string; icons: number; samples: Array<{ name: string; svg: string }> }>;
      };
      expect(state.iconUploads).toEqual([expect.objectContaining({ id: "upload-acme", via: "canvas", icons: 2 })]);
      expect(state.iconUploads[0]?.samples.map((s) => s.name)).toEqual(["bell", "home"]);
    });

    it("rejects drops with no usable icon", async () => {
      const res = await fetch(`${server.url}/api/icons/uploads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ files: [file("notes.txt", "hello")] }),
      });
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toMatch(/no .svg files/);
    });
  });

  it("GET /api/state includes designState, decisions, and branches with cssVars", async () => {
    await store.writeTokens({
      color: { text: { primary: { $value: "oklch(0.1776 0 0)", $type: "color" } } },
    });
    await store.writeBranch({
      meta: {
        id: "warm-alt",
        label: "Warm Alt",
        rationale: "Try warmer ink",
        probability: 0.4,
        createdAt: "2026-11-05T10:00:00.000Z",
        base: "current",
      },
      tokens: {
        color: { text: { primary: { $value: "oklch(0.245 0.0294 58.99)", $type: "color" } } },
      },
      artDirection: null,
    });

    const decision: DecisionRecord = {
      id: "ddr-1",
      title: "Primary text ink",
      context: "Contrast on light paper",
      decision: "Use #111111",
      alternatives: [
        { option: "oklch(0.3867 0 0)", whyRejected: "Lower contrast" },
        { option: "oklch(0 0 0)", whyRejected: "Too harsh" },
      ],
      consequences: ["Stronger contrast"],
      nodes: ["tokens:color.text"],
      commentIds: [],
      status: "accepted",
      createdAt: "2026-11-05T10:00:00.000Z",
    };
    await store.addDecision(decision);

    const res = await fetch(`${server.url}/api/state`);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      designState: { nodes: Array<{ id: string; state: string }>; pendingProposals: unknown[] };
      decisions: DecisionRecord[];
      branches: Array<{
        id: string;
        label: string;
        rationale: string;
        probability: number;
        createdAt: string;
        base: string;
        artDirection: unknown;
        cssVars: string;
      }>;
    };

    expect(json.designState.nodes.some((n) => n.id === "tokens:color.text")).toBe(true);
    expect(json.designState.pendingProposals).toEqual([]);
    expect(json.decisions).toEqual([decision]);
    expect(json.branches).toHaveLength(1);
    expect(json.branches[0]?.id).toBe("warm-alt");
    expect(json.branches[0]?.artDirection).toBeNull();
    expect(json.branches[0]?.cssVars).toContain("--color-text-primary: oklch(0.245 0.0294 58.99);");
  });

  it("PATCH /api/comments/:id sets and clears triage", async () => {
    const comment = await reviews.addComment({
      target: { kind: "token", id: "color.text.primary" },
      body: "Adjust shade",
    });

    const setRes = await fetch(`${server.url}/api/comments/${comment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ triage: "consider" }),
    });
    expect(setRes.status).toBe(200);
    const setJson = (await setRes.json()) as { triage?: string };
    expect(setJson.triage).toBe("consider");

    const clearRes = await fetch(`${server.url}/api/comments/${comment.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ triage: null }),
    });
    expect(clearRes.status).toBe(200);
    const clearJson = (await clearRes.json()) as Record<string, unknown>;
    expect("triage" in clearJson).toBe(false);
  });

  it("POST /api/state/lock locks a node, /api/state reflects approved_locked, unlock clears lock, and unknown id returns 400", async () => {
    await store.writeTokens({
      color: { text: { primary: { $value: "oklch(0.1776 0 0)" } } },
    });

    const lockRes = await fetch(`${server.url}/api/state/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids: ["tokens:color.text"],
        reason: "Protect Anchors",
      }),
    });
    expect(lockRes.status).toBe(200);
    const lockJson = (await lockRes.json()) as { ids: string[]; checkpointId: string };
    expect(lockJson.ids).toEqual(["tokens:color.text"]);
    expect(typeof lockJson.checkpointId).toBe("string");

    const stateLockedRes = await fetch(`${server.url}/api/state`);
    const stateLocked = (await stateLockedRes.json()) as {
      designState: {
        nodes: Array<{ id: string; state: string; lock?: { by: string; reason: string } }>;
      };
    };
    const lockedNode = stateLocked.designState.nodes.find((n) => n.id === "tokens:color.text");
    expect(lockedNode?.state).toBe("approved_locked");
    expect(lockedNode?.lock?.by).toBe("user");
    expect(lockedNode?.lock?.reason).toBe("Protect Anchors");

    const unlockRes = await fetch(`${server.url}/api/state/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids: ["tokens:color.text"],
      }),
    });
    expect(unlockRes.status).toBe(200);

    const stateUnlockedRes = await fetch(`${server.url}/api/state`);
    const stateUnlocked = (await stateUnlockedRes.json()) as {
      designState: {
        nodes: Array<{ id: string; state: string; lock?: unknown }>;
      };
    };
    const unlockedNode = stateUnlocked.designState.nodes.find((n) => n.id === "tokens:color.text");
    expect(unlockedNode?.state).toBe("approved");
    expect(unlockedNode?.lock).toBeUndefined();

    const unknownLockRes = await fetch(`${server.url}/api/state/lock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids: ["tokens:does.not.exist"],
        reason: "Test",
      }),
    });
    expect(unknownLockRes.status).toBe(400);
    const unknownLockJson = (await unknownLockRes.json()) as { error: string };
    expect(unknownLockJson.error).toContain("Unknown node id");

    const unknownUnlockRes = await fetch(`${server.url}/api/state/unlock`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids: ["tokens:does.not.exist"],
      }),
    });
    expect(unknownUnlockRes.status).toBe(400);
    const unknownUnlockJson = (await unknownUnlockRes.json()) as { error: string };
    expect(unknownUnlockJson.error).toContain("Unknown node id");
  });
});
