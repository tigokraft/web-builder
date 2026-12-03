import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ProjectFile } from "@design-agent/rules";
import { ReviewService } from "./reviews.js";
import { DesignStore } from "./storage.js";

describe("ReviewService", () => {
  let tempDir: string;
  let store: DesignStore;
  let service: ReviewService;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "review-service-test-")
    );
    store = new DesignStore(tempDir);
    service = new ReviewService(store);
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("awaitReview returns pending after a short timeout", async () => {
    const result = await service.awaitReview("tokens", 60);
    expect(result.status).toBe("pending");
    if (result.status === "pending") {
      expect(typeof result.reviewId).toBe("string");
      expect(result.reviewId.length).toBeGreaterThan(0);
    }
  });

  it("awaitReview stores subjectHash on pending review and keeps it on submit", async () => {
    const hash = "0123456789abcdef";
    const waitPromise = service.awaitReview("guardrails", 5000, hash);
    const pending = await service.pendingReview();
    expect(pending).not.toBeNull();
    expect(pending?.subjectHash).toBe(hash);

    await service.submitReview(pending!.id, "approved");
    const result = await waitPromise;
    expect(result.status).toBe("submitted");
    if (result.status === "submitted") {
      expect(result.review.subjectHash).toBe(hash);
    }
  });

  it("resolves immediately when submitReview is called during the wait with the sent comments", async () => {
    const comment = await service.addComment({
      target: { kind: "token", id: "color.text.primary" },
      body: "Text color contrast check",
    });

    const waitPromise = service.awaitReview("tokens", 5000);

    const pending = await service.pendingReview();
    expect(pending).not.toBeNull();
    const reviewId = pending?.id ?? "";

    await service.submitReview(reviewId, "approved");

    const result = await waitPromise;
    expect(result.status).toBe("submitted");
    if (result.status === "submitted") {
      expect(result.review.id).toBe(reviewId);
      expect(result.review.status).toBe("submitted");
      expect(result.review.decision).toBe("approved");
      expect(result.comments).toHaveLength(1);
      expect(result.comments[0]?.id).toBe(comment.id);
      expect(result.comments[0]?.sentAt).toBe(result.review.submittedAt);
    }
  });

  it("approve advances stage", async () => {
    const project: ProjectFile = {
      name: "Stage App",
      platforms: ["web"],
      stage: "tokens",
      inspiration: [],
    };
    await store.writeProject(project);

    // 1. Advance tokens -> kit
    const rev1 = await service.requestReview("tokens");
    await service.submitReview(rev1.id, "approved");
    const p1 = await store.readProject();
    expect(p1?.stage).toBe("kit");

    // 2. Advance kit -> screens
    const rev2 = await service.requestReview("kit");
    await service.submitReview(rev2.id, "approved");
    const p2 = await store.readProject();
    expect(p2?.stage).toBe("screens");

    // 3. Advance screens -> build
    const rev3 = await service.requestReview("screens");
    await service.submitReview(rev3.id, "approved");
    const p3 = await store.readProject();
    expect(p3?.stage).toBe("build");

    // 4. "changes" does not advance stage
    const rev4 = await service.requestReview("screens");
    await service.submitReview(rev4.id, "changes");
    const p4 = await store.readProject();
    expect(p4?.stage).toBe("build");
  });

  it("approving the fonts gate advances the fonts stage to tokens", async () => {
    await store.writeProject({
      name: "Fonts App",
      platforms: ["web"],
      stage: "fonts",
      inspiration: [],
    });
    const rev = await service.requestReview("fonts", "hash");
    await service.submitReview(rev.id, "approved");
    expect((await store.readProject())?.stage).toBe("tokens");
  });

  it("deleteComment conflict after send", async () => {
    const comment = await service.addComment({
      target: { kind: "component", id: "button" },
      body: "Needs active state",
    });

    const rev = await service.requestReview("kit");
    await service.submitReview(rev.id, "approved");

    // Attempt to delete comment after it has been sent
    await expect(service.deleteComment(comment.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });

    // Attempt to delete agent comment
    const agentComment = await service.addComment({
      target: { kind: "component", id: "button" },
      body: "Agent note",
      author: "agent",
    });
    await expect(service.deleteComment(agentComment.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("replyComment rejects a body containing delve", async () => {
    const parent = await service.addComment({
      target: { kind: "screen", id: "home" },
      body: "Can we review the layout?",
    });

    // Contains banned phrase "delve"
    await expect(
      service.replyComment(
        parent.id,
        "Let us delve into the layout structure"
      )
    ).rejects.toMatchObject({
      code: "COPY_LINT",
    });

    // Valid reply without banned words
    const reply = await service.replyComment(
      parent.id,
      "The home layout aligns with the 8px grid."
    );
    expect(reply.parentId).toBe(parent.id);
    expect(reply.author).toBe("agent");
    expect(reply.body).toBe("The home layout aligns with the 8px grid.");
  });

  it("getFeedback groups unsent and open comments with replies", async () => {
    const sent = await service.addComment({
      target: { kind: "token", id: "space.8" },
      body: "Sent open comment",
    });

    const rev = await service.requestReview("tokens");
    await service.submitReview(rev.id, "changes");

    const unsent = await service.addComment({
      target: { kind: "token", id: "space.4" },
      body: "Unsent draft comment",
    });

    const reply = await service.replyComment(sent.id, "Acknowledged spacing fix.");

    const feedback = await service.getFeedback();
    expect(feedback.unsent.map((c) => c.id)).toContain(unsent.id);
    expect(feedback.open.some((o) => o.id === sent.id)).toBe(true);
    const openThread = feedback.open.find((o) => o.id === sent.id);
    expect(openThread?.replies.map((r) => r.id)).toContain(reply.id);
  });

  it("requestReview removes stale pending review and creates new one when subjectHash changes", async () => {
    const rev1 = await service.requestReview("guardrails", "hash-v1");
    expect(rev1.subjectHash).toBe("hash-v1");

    let changeEmitted = false;
    service.events.once("change", (kind) => {
      if (kind === "reviews") changeEmitted = true;
    });

    const rev2 = await service.requestReview("guardrails", "hash-v2");
    expect(changeEmitted).toBe(true);
    expect(rev2.id).not.toBe(rev1.id);
    expect(rev2.subjectHash).toBe("hash-v2");

    const commentsFile = await store.readComments();
    expect(commentsFile.reviews.some((r) => r.id === rev1.id)).toBe(false);
    expect(commentsFile.reviews.some((r) => r.id === rev2.id)).toBe(true);

    await expect(
      service.submitReview(rev1.id, "approved")
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    const submitted = await service.submitReview(rev2.id, "approved");
    expect(submitted.id).toBe(rev2.id);
    expect(submitted.status).toBe("submitted");
  });

  it("updateComment sets and clears triage while preserving resolved and body", async () => {
    const comment = await service.addComment({
      target: { kind: "screen", id: "home" },
      body: "Tighten hero spacing",
    });

    const withDo = await service.updateComment(comment.id, { triage: "do" });
    expect(withDo.triage).toBe("do");
    expect(withDo.body).toBe("Tighten hero spacing");
    expect(withDo.resolved).toBe(false);

    const withTry = await service.updateComment(comment.id, {
      triage: "try",
      resolved: true,
      body: "Updated body",
    });
    expect(withTry.triage).toBe("try");
    expect(withTry.resolved).toBe(true);
    expect(withTry.body).toBe("Updated body");

    const cleared = await service.updateComment(comment.id, { triage: null });
    expect("triage" in cleared).toBe(false);
    expect(cleared.triage).toBeUndefined();
    expect(cleared.resolved).toBe(true);
    expect(cleared.body).toBe("Updated body");

    const file = await store.readComments();
    const persisted = file.comments.find((c) => c.id === comment.id);
    expect(persisted).toBeDefined();
    expect("triage" in (persisted ?? {})).toBe(false);
  });
});
