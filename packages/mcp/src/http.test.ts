import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HttpServerInstance } from "./http.js";
import { startHttpServer } from "./http.js";
import { ReviewService } from "./reviews.js";
import { DesignStore } from "./storage.js";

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
});
