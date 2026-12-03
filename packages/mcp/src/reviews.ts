import * as crypto from "node:crypto";
import { EventEmitter } from "node:events";
import type {
  Comment,
  CommentAuthor,
  CommentTarget,
  CommentTriage,
  Review,
  ReviewDecision,
  ReviewGate,
} from "@design-agent/rules";
import { lintCopy } from "@design-agent/rules";
import type { DesignKind, DesignStore } from "./storage.js";
export { findUnansweredComments } from "./unanswered.js";

export type CommentWithReplies = Comment & { replies: Comment[] };

export type AwaitReviewResult =
  | { status: "pending"; reviewId: string }
  | { status: "submitted"; review: Review; comments: CommentWithReplies[] };

export interface TriageCounts {
  do: number;
  try: number;
  consider: number;
  untriaged: number;
}

export interface FeedbackResult {
  unsent: Comment[];
  open: CommentWithReplies[];
  triageCounts: TriageCounts;
}

export interface AddCommentInput {
  target: CommentTarget;
  body: string;
  parentId?: string;
  author?: CommentAuthor;
}

export interface UpdateCommentPatch {
  resolved?: boolean;
  body?: string;
  triage?: CommentTriage | null;
}

function collectThreadedComments(
  submittedAt: string,
  allComments: Comment[]
): CommentWithReplies[] {
  const userComments = allComments.filter(
    (c) => c.author === "user" && c.sentAt === submittedAt
  );
  return userComments.map((c) => ({
    ...c,
    replies: allComments.filter((r) => r.parentId === c.id),
  }));
}

function sortByTriage<T extends { triage?: CommentTriage }>(items: readonly T[]): T[] {
  const doGroup: T[] = [];
  const tryGroup: T[] = [];
  const considerGroup: T[] = [];
  const untriagedGroup: T[] = [];

  for (const item of items) {
    if (item.triage === "do") {
      doGroup.push(item);
    } else if (item.triage === "try") {
      tryGroup.push(item);
    } else if (item.triage === "consider") {
      considerGroup.push(item);
    } else {
      untriagedGroup.push(item);
    }
  }

  return [...doGroup, ...tryGroup, ...considerGroup, ...untriagedGroup];
}

function countByTriage(items: ReadonlyArray<{ triage?: CommentTriage }>): TriageCounts {
  const counts: TriageCounts = {
    do: 0,
    try: 0,
    consider: 0,
    untriaged: 0,
  };
  for (const item of items) {
    if (item.triage === "do") {
      counts.do += 1;
    } else if (item.triage === "try") {
      counts.try += 1;
    } else if (item.triage === "consider") {
      counts.consider += 1;
    } else {
      counts.untriaged += 1;
    }
  }
  return counts;
}

export class ReviewService {
  readonly store: DesignStore;
  readonly events: EventEmitter;

  constructor(store: DesignStore) {
    this.store = store;
    this.events = new EventEmitter();
  }

  private queue: Promise<unknown> = Promise.resolve();

  /** Serialize file access so read-modify-write cycles never interleave. */
  private serialize<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  requestReview(gate: ReviewGate, subjectHash?: string): Promise<Review> {
    return this.serialize(() => this.requestReviewLocked(gate, subjectHash));
  }

  private async requestReviewLocked(
    gate: ReviewGate,
    subjectHash?: string
  ): Promise<Review> {
    const file = await this.store.readComments();
    const existingIndex = file.reviews.findIndex(
      (r) => r.gate === gate && r.status === "pending"
    );
    if (existingIndex !== -1) {
      const existing = file.reviews[existingIndex];
      if (existing) {
        if (subjectHash !== undefined && existing.subjectHash !== subjectHash) {
          file.reviews.splice(existingIndex, 1);
        } else {
          return existing;
        }
      }
    }

    const newReview: Review = {
      id: crypto.randomUUID(),
      gate,
      status: "pending",
      requestedAt: new Date().toISOString(),
      ...(subjectHash !== undefined ? { subjectHash } : {}),
    };
    file.reviews.push(newReview);
    await this.store.writeComments(file);
    this.events.emit("change", "reviews");
    return newReview;
  }

  async awaitReview(
    gate: ReviewGate,
    timeoutMs: number = 50000,
    subjectHash?: string
  ): Promise<AwaitReviewResult> {
    const review = await this.requestReview(gate, subjectHash);
    const reviewId = review.id;

    const initialFile = await this.serialize(() => this.store.readComments());
    const initialReview = initialFile.reviews.find((r) => r.id === reviewId);
    if (
      initialReview &&
      initialReview.status === "submitted" &&
      initialReview.submittedAt
    ) {
      const comments = collectThreadedComments(
        initialReview.submittedAt,
        initialFile.comments
      );
      return { status: "submitted", review: initialReview, comments };
    }

    return new Promise<AwaitReviewResult>((resolve) => {
      let settled = false;
      let timer: NodeJS.Timeout | null = null;
      let pollInterval: NodeJS.Timeout | null = null;

      const cleanup = () => {
        settled = true;
        if (timer) clearTimeout(timer);
        if (pollInterval) clearInterval(pollInterval);
        this.events.removeListener("change", onChange);
      };

      const check = async () => {
        if (settled) return;
        try {
          const file = await this.serialize(() => this.store.readComments());
          const found = file.reviews.find((r) => r.id === reviewId);
          if (found && found.status === "submitted" && found.submittedAt) {
            cleanup();
            const comments = collectThreadedComments(
              found.submittedAt,
              file.comments
            );
            resolve({ status: "submitted", review: found, comments });
          }
        } catch {
          // Ignore read errors during concurrent operations
        }
      };

      const onChange = (kind: DesignKind | string) => {
        if (kind === "reviews" || kind === "comments") {
          void check();
        }
      };

      this.events.on("change", onChange);

      pollInterval = setInterval(() => {
        void check();
      }, 1000);

      timer = setTimeout(() => {
        cleanup();
        resolve({ status: "pending", reviewId });
      }, timeoutMs);
    });
  }

  submitReview(reviewId: string, decision: ReviewDecision): Promise<Review> {
    return this.serialize(() => this.submitReviewLocked(reviewId, decision));
  }

  private async submitReviewLocked(reviewId: string, decision: ReviewDecision): Promise<Review> {
    const file = await this.store.readComments();
    const review = file.reviews.find((r) => r.id === reviewId);
    if (!review) {
      const err = new Error(`Review not found: ${reviewId}`);
      Object.assign(err, { code: "NOT_FOUND" });
      throw err;
    }

    const now = new Date().toISOString();
    review.status = "submitted";
    review.submittedAt = now;
    review.decision = decision;

    for (const c of file.comments) {
      if (c.author === "user" && !c.sentAt) {
        c.sentAt = now;
      }
    }

    await this.store.writeComments(file);

    if (decision === "approved") {
      const project = await this.store.readProject();
      if (project && project.stage === review.gate) {
        if (review.gate === "fonts") {
          project.stage = "tokens";
        } else if (review.gate === "tokens") {
          project.stage = "kit";
        } else if (review.gate === "kit") {
          project.stage = "screens";
        } else if (review.gate === "screens") {
          project.stage = "build";
        }
        await this.store.writeProject(project);
      }
    }

    this.events.emit("change", "reviews");
    return review;
  }

  addComment(input: AddCommentInput): Promise<Comment> {
    return this.serialize(() => this.addCommentLocked(input));
  }

  private async addCommentLocked(input: AddCommentInput): Promise<Comment> {
    const file = await this.store.readComments();
    const comment: Comment = {
      id: crypto.randomUUID(),
      target: input.target,
      author: input.author ?? "user",
      body: input.body,
      createdAt: new Date().toISOString(),
      resolved: false,
      parentId: input.parentId,
    };
    file.comments.push(comment);
    await this.store.writeComments(file);
    this.events.emit("change", "comments");
    return comment;
  }

  updateComment(id: string, patch: UpdateCommentPatch): Promise<Comment> {
    return this.serialize(() => this.updateCommentLocked(id, patch));
  }

  private async updateCommentLocked(
    id: string,
    patch: UpdateCommentPatch
  ): Promise<Comment> {
    const file = await this.store.readComments();
    const comment = file.comments.find((c) => c.id === id);
    if (!comment) {
      const err = new Error(`Comment not found: ${id}`);
      Object.assign(err, { code: "NOT_FOUND" });
      throw err;
    }

    if (patch.resolved !== undefined) {
      comment.resolved = patch.resolved;
    }
    if (patch.body !== undefined) {
      comment.body = patch.body;
    }
    if (patch.triage === null) {
      delete comment.triage;
    } else if (patch.triage !== undefined) {
      comment.triage = patch.triage;
    }

    await this.store.writeComments(file);
    this.events.emit("change", "comments");
    return comment;
  }

  deleteComment(id: string): Promise<void> {
    return this.serialize(() => this.deleteCommentLocked(id));
  }

  private async deleteCommentLocked(id: string): Promise<void> {
    const file = await this.store.readComments();
    const index = file.comments.findIndex((c) => c.id === id);
    if (index === -1) {
      const err = new Error(`Comment not found: ${id}`);
      Object.assign(err, { code: "NOT_FOUND" });
      throw err;
    }

    const comment = file.comments[index];
    if (!comment) {
      const err = new Error(`Comment not found: ${id}`);
      Object.assign(err, { code: "NOT_FOUND" });
      throw err;
    }

    if (comment.author === "agent" || comment.sentAt) {
      const err = new Error(
        "Cannot delete comment that is from an agent or has already been sent"
      );
      Object.assign(err, { code: "CONFLICT" });
      throw err;
    }

    file.comments.splice(index, 1);
    await this.store.writeComments(file);
    this.events.emit("change", "comments");
  }

  getFeedback(): Promise<FeedbackResult> {
    return this.serialize(() => this.getFeedbackLocked());
  }

  private async getFeedbackLocked(): Promise<FeedbackResult> {
    const file = await this.store.readComments();
    const unsent = sortByTriage(
      file.comments.filter((c) => c.author === "user" && !c.sentAt && !c.resolved)
    );
    const openUserComments = file.comments.filter(
      (c) => c.author === "user" && !!c.sentAt && !c.resolved
    );
    const open = sortByTriage(
      openUserComments.map((c) => ({
        ...c,
        replies: file.comments.filter((r) => r.parentId === c.id),
      }))
    );
    const triageCounts = countByTriage([...unsent, ...open]);
    return { unsent, open, triageCounts };
  }

  replyComment(parentId: string, body: string): Promise<Comment> {
    return this.serialize(() => this.replyCommentLocked(parentId, body));
  }

  private async replyCommentLocked(
    parentId: string,
    body: string
  ): Promise<Comment> {
    const lint = lintCopy(body, { context: "comment" });
    const errors = lint.issues.filter((i) => i.severity === "error");
    if (errors.length > 0) {
      const err = new Error(
        "Copy lint failed: " + errors.map((e) => e.message).join(", ")
      );
      Object.assign(err, { code: "COPY_LINT", issues: lint.issues });
      throw err;
    }

    const file = await this.store.readComments();
    const parent = file.comments.find((c) => c.id === parentId);
    if (!parent) {
      const err = new Error(`Parent comment not found: ${parentId}`);
      Object.assign(err, { code: "NOT_FOUND" });
      throw err;
    }

    return this.addCommentLocked({
      target: parent.target,
      body,
      parentId,
      author: "agent",
    });
  }

  pendingReview(): Promise<Review | null> {
    return this.serialize(() => this.pendingReviewLocked());
  }

  private async pendingReviewLocked(): Promise<Review | null> {
    const file = await this.store.readComments();
    const pending = file.reviews.filter((r) => r.status === "pending");
    if (pending.length === 0) {
      return null;
    }
    pending.sort(
      (a, b) =>
        new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
    );
    return pending[0] ?? null;
  }
}
