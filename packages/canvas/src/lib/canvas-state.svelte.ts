import { getState, subscribe } from "./api";
import type {
  CanvasState,
  CanvasView,
  CanvasTheme,
  CanvasSelection,
  CanvasTransform,
  CritiqueTarget,
} from "./types";
import { shouldAutoNavigate, targetForGate } from "./review-nav";

export class CanvasStore {
  state = $state<CanvasState | null>(null);
  error = $state<string | null>(null);
  loading = $state<boolean>(false);
  selection = $state<CanvasSelection | null>(null);
  view = $state<CanvasView>("tokens");
  theme = $state<CanvasTheme>("light");
  canvasTransform = $state<CanvasTransform>({ x: 0, y: 0, scale: 1 });
  commentMode = $state<boolean>(false);
  activeThreadId = $state<string | null>(null);
  showResolved = $state<boolean>(false);
  rightPanelOpen = $state<boolean>(false);
  rightPanelTab = $state<"comments" | "issues">("comments");
  activeCritiqueTarget = $state<CritiqueTarget | null>(null);

  #unsubscribe: (() => void) | null = null;
  #lastUserNavAt = 0;
  #handledReviewId: string | null = null;
  #autoNavigating = false;

  constructor() {
    void this.load();
    if (typeof window !== "undefined" && typeof EventSource !== "undefined") {
      this.#unsubscribe = subscribe(() => {
        void this.load();
      });
    }
  }

  async load(): Promise<void> {
    this.loading = true;
    this.error = null;
    try {
      this.state = await getState();
      this.#followPendingReview();
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.loading = false;
    }
  }

  /** Show the view for a newly opened review unless the user navigated since. */
  #followPendingReview(): void {
    const review = this.state?.pendingReview;
    if (!review) return;
    const go = shouldAutoNavigate({
      reviewId: review.id,
      requestedAt: review.requestedAt,
      handledReviewId: this.#handledReviewId,
      lastUserNavAt: this.#lastUserNavAt,
    });
    this.#handledReviewId = review.id;
    if (!go) return;
    const target = targetForGate(review.gate, this.state?.screens ?? []);
    this.#autoNavigating = true;
    try {
      this.setView(target.view);
      this.select(target.selection);
    } finally {
      this.#autoNavigating = false;
    }
  }

  #markUserNavigation(): void {
    if (!this.#autoNavigating) this.#lastUserNavAt = Date.now();
  }

  select(selection: CanvasSelection | null): void;
  select(kind: string, id: string): void;
  select(arg1: CanvasSelection | string | null, arg2?: string): void {
    this.#markUserNavigation();
    if (typeof arg1 === "string" && typeof arg2 === "string") {
      this.selection = { kind: arg1, id: arg2 };
    } else {
      this.selection = (arg1 as CanvasSelection | null) ?? null;
    }
  }

  setView(view: CanvasView): void {
    this.#markUserNavigation();
    if (this.view !== view) {
      this.activeCritiqueTarget = null;
    }
    this.view = view;
  }

  setTheme(theme: CanvasTheme): void {
    this.theme = theme;
  }

  toggleTheme(): void {
    this.theme = this.theme === "light" ? "dark" : "light";
  }

  toggleCommentMode(): void {
    this.commentMode = !this.commentMode;
  }

  setCommentMode(active: boolean): void {
    this.commentMode = active;
  }

  openThread(id: string): void {
    this.activeCritiqueTarget = null;
    this.activeThreadId = id;
    this.rightPanelTab = "comments";
    this.rightPanelOpen = true;
  }

  openIssues(): void {
    this.activeCritiqueTarget = null;
    this.rightPanelTab = "issues";
    this.rightPanelOpen = true;
  }

  openCritique(target: CritiqueTarget): void {
    this.rightPanelOpen = false;
    this.activeCritiqueTarget = target;
  }

  closeCritique(): void {
    this.activeCritiqueTarget = null;
  }

  togglePanel(tab?: "comments" | "issues"): void {
    this.activeCritiqueTarget = null;
    if (tab) {
      if (this.rightPanelOpen && this.rightPanelTab === tab) {
        this.rightPanelOpen = false;
      } else {
        this.rightPanelOpen = true;
        this.rightPanelTab = tab;
      }
    } else {
      this.rightPanelOpen = !this.rightPanelOpen;
    }
  }

  closePanel(): void {
    this.rightPanelOpen = false;
    this.activeCritiqueTarget = null;
  }

  destroy(): void {
    if (this.#unsubscribe) {
      this.#unsubscribe();
      this.#unsubscribe = null;
    }
  }
}

export const store = new CanvasStore();
