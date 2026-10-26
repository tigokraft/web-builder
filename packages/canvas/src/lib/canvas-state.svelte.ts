import { getState, subscribe } from "./api";
import type {
  CanvasState,
  CanvasView,
  CanvasTheme,
  CanvasSelection,
  CanvasTransform,
} from "./types";

export class CanvasStore {
  state = $state<CanvasState | null>(null);
  error = $state<string | null>(null);
  loading = $state<boolean>(false);
  selection = $state<CanvasSelection | null>(null);
  view = $state<CanvasView>("tokens");
  theme = $state<CanvasTheme>("light");
  canvasTransform = $state<CanvasTransform>({ x: 0, y: 0, scale: 1 });

  #unsubscribe: (() => void) | null = null;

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
    } catch (err) {
      this.error = err instanceof Error ? err.message : String(err);
    } finally {
      this.loading = false;
    }
  }

  select(selection: CanvasSelection | null): void;
  select(kind: string, id: string): void;
  select(arg1: CanvasSelection | string | null, arg2?: string): void {
    if (typeof arg1 === "string" && typeof arg2 === "string") {
      this.selection = { kind: arg1, id: arg2 };
    } else {
      this.selection = (arg1 as CanvasSelection | null) ?? null;
    }
  }

  setView(view: CanvasView): void {
    this.view = view;
  }

  setTheme(theme: CanvasTheme): void {
    this.theme = theme;
  }

  toggleTheme(): void {
    this.theme = this.theme === "light" ? "dark" : "light";
  }

  destroy(): void {
    if (this.#unsubscribe) {
      this.#unsubscribe();
      this.#unsubscribe = null;
    }
  }
}

export const store = new CanvasStore();
