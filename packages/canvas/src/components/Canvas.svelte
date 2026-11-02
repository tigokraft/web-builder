<script lang="ts">
  import { onMount, untrack } from "svelte";
  import type { Snippet } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import type { CanvasFrame } from "../lib/types";
  import { boundsOf, fitTransform, FIT_PADDING } from "../lib/fit";
  import type { Rect } from "../lib/fit";
  import Frame from "./Frame.svelte";

  interface CanvasProps {
    frames: CanvasFrame[];
    header?: Snippet<[CanvasFrame]>;
    body?: Snippet<[CanvasFrame]>;
    children?: Snippet<[CanvasFrame]>;
  }

  let {
    frames = [],
    header: headerSnippet,
    body: bodySnippet,
    children,
  }: CanvasProps = $props();

  let containerEl = $state<HTMLDivElement | null>(null);
  let isSpacePressed = $state(false);
  let isDragging = $state(false);

  let dragStartX = 0;
  let dragStartY = 0;
  let initialX = 0;
  let initialY = 0;

  /** Frame rects using the rendered size, which can exceed the nominal size. */
  function measuredRects(): Rect[] {
    const slots = containerEl?.querySelectorAll<HTMLElement>(
      ".canvas-frame-slot"
    );
    return frames.map((f, i) => {
      const slot = slots?.[i];
      return {
        x: f.x,
        y: f.y,
        width: Math.max(f.width, slot?.offsetWidth ?? 0),
        height: Math.max(f.height, slot?.offsetHeight ?? 0),
      };
    });
  }

  function applyFit(content: Rect | null, padding = FIT_PADDING): void {
    if (!containerEl || !content) return;
    const rect = containerEl.getBoundingClientRect();
    const t = fitTransform(
      content,
      { width: rect.width, height: rect.height },
      padding
    );
    if (t) store.canvasTransform = t;
  }

  export function fitToContent(padding = FIT_PADDING): void {
    if (!containerEl || frames.length === 0) {
      store.canvasTransform = { x: padding, y: padding, scale: 1 };
      return;
    }
    applyFit(boundsOf(measuredRects()), padding);
  }

  function panToFrame(target: CanvasFrame) {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const scale = store.canvasTransform.scale;
    const frameCenterX = target.x + target.width / 2;
    const frameCenterY = target.y + target.height / 2;

    const targetX = rect.width / 2 - frameCenterX * scale;
    const targetY = rect.height / 2 - frameCenterY * scale;

    store.canvasTransform = {
      x: Math.round(targetX),
      y: Math.round(targetY),
      scale,
    };
  }

  let fittedSelection: unknown = null;

  $effect(() => {
    const sel = store.selection;
    if (!sel || !containerEl) return;
    if (sel.source === "canvas") return;

    const targetFrame = frames.find(
      (f) => f.id === sel.id && f.kind === sel.kind
    );
    if (!targetFrame) return;

    if (targetFrame.kind === "screen") {
      // Screens are wider than the viewport at 100%: fit once per selection so
      // later frame updates do not undo the user's zoom or Fit.
      if (sel === fittedSelection) return;
      fittedSelection = sel;
      untrack(() => applyFit(targetFrame));
      return;
    }
    // panToFrame reads and writes canvasTransform; untrack to avoid a loop.
    untrack(() => panToFrame(targetFrame));
  });

  function zoomAround(viewportX: number, viewportY: number, newScale: number) {
    newScale = Math.min(4, Math.max(0.1, newScale));
    const current = store.canvasTransform;
    if (Math.abs(current.scale - newScale) < 0.0001) return;

    const canvasX = (viewportX - current.x) / current.scale;
    const canvasY = (viewportY - current.y) / current.scale;

    const newX = viewportX - canvasX * newScale;
    const newY = viewportY - canvasY * newScale;

    store.canvasTransform = {
      x: Math.round(newX * 10) / 10,
      y: Math.round(newY * 10) / 10,
      scale: Math.round(newScale * 1000) / 1000,
    };
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    if (!containerEl) return;

    if (e.ctrlKey || e.metaKey) {
      const rect = containerEl.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 20;
      else if (e.deltaMode === 2) delta *= 400;

      const zoomFactor = Math.exp(-delta * 0.005);
      const newScale = Math.min(
        4,
        Math.max(0.1, store.canvasTransform.scale * zoomFactor)
      );
      zoomAround(mouseX, mouseY, newScale);
    } else {
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dx *= 20;
        dy *= 20;
      }
      store.canvasTransform = {
        x: store.canvasTransform.x - dx,
        y: store.canvasTransform.y - dy,
        scale: store.canvasTransform.scale,
      };
    }
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button === 1 || (e.button === 0 && isSpacePressed)) {
      e.preventDefault();
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      initialX = store.canvasTransform.x;
      initialY = store.canvasTransform.y;
      try {
        containerEl?.setPointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    store.canvasTransform = {
      x: initialX + dx,
      y: initialY + dy,
      scale: store.canvasTransform.scale,
    };
  }

  function handlePointerUp(e: PointerEvent) {
    if (isDragging) {
      isDragging = false;
      try {
        containerEl?.releasePointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.code === "Space" && !e.repeat) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      isSpacePressed = true;
      e.preventDefault();
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    if (e.code === "Space") {
      isSpacePressed = false;
    }
  }

  function zoomIn() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    const nextScale = Math.min(
      4,
      Math.round((store.canvasTransform.scale + 0.1) * 10) / 10
    );
    zoomAround(rect.width / 2, rect.height / 2, nextScale);
  }

  function zoomOut() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    const nextScale = Math.max(
      0.1,
      Math.round((store.canvasTransform.scale - 0.1) * 10) / 10
    );
    zoomAround(rect.width / 2, rect.height / 2, nextScale);
  }

  function resetZoom() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    zoomAround(rect.width / 2, rect.height / 2, 1);
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    const el = containerEl;
    if (el) {
      el.addEventListener("wheel", handleWheel, { passive: false });
    }

    if (!store.selection && frames.length > 0) {
      requestAnimationFrame(() => {
        fitToContent();
      });
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      if (el) {
        el.removeEventListener("wheel", handleWheel);
      }
    };
  });
</script>

<!-- The viewport must be keyboard focusable for space-to-pan/zoom shortcuts; role="application" with a label is the ARIA pattern for custom-keyboard widgets, but svelte's a11y lint classifies it as non-interactive. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  bind:this={containerEl}
  class="canvas-container"
  class:is-dragging={isDragging}
  class:space-pressed={isSpacePressed}
  class:comment-mode={store.commentMode}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerUp}
  onpointercancel={handlePointerUp}
  tabindex="0"
  role="application"
  aria-label="Design canvas"
>
  <div
    class="canvas-layer"
    style="transform: translate({store.canvasTransform.x}px, {store.canvasTransform.y}px) scale({store.canvasTransform.scale}); transform-origin: 0 0;"
  >
    {#each frames as frame (frame.id)}
      <div
        class="canvas-frame-slot"
        style="left: {frame.x}px; top: {frame.y}px;"
      >
        <Frame {frame}>
          {#snippet header()}
            {#if headerSnippet}
              {@render headerSnippet(frame)}
            {:else}
              {frame.title}
            {/if}
          {/snippet}
          {#if bodySnippet}
            {@render bodySnippet(frame)}
          {:else if children}
            {@render children(frame)}
          {/if}
        </Frame>
      </div>
    {/each}
  </div>

  <div class="zoom-controls">
    <button
      class="zoom-btn"
      onclick={zoomOut}
      aria-label="Zoom out"
      title="Zoom out"
    >
      −
    </button>
    <button
      class="zoom-pct-btn"
      onclick={resetZoom}
      aria-label="Reset zoom"
      title="Reset zoom"
    >
      {Math.round(store.canvasTransform.scale * 100)}%
    </button>
    <button
      class="zoom-btn"
      onclick={zoomIn}
      aria-label="Zoom in"
      title="Zoom in"
    >
      +
    </button>
    <div class="zoom-divider"></div>
    <button
      class="zoom-fit-btn"
      onclick={() => fitToContent()}
      aria-label="Fit to content"
      title="Fit to content"
    >
      Fit
    </button>
  </div>
</div>

<style>
  .canvas-container {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background-color: var(--ui-bg);
    touch-action: none;
    user-select: none;
    outline: none;
  }

  .canvas-container.space-pressed {
    cursor: grab;
  }

  .canvas-container.is-dragging {
    cursor: grabbing;
  }

  .canvas-container.comment-mode {
    cursor: crosshair;
  }

  .canvas-layer {
    position: absolute;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    overflow: visible;
    will-change: transform;
  }

  .canvas-container.is-dragging .canvas-layer,
  .canvas-container.space-pressed .canvas-layer {
    pointer-events: none;
  }

  .canvas-frame-slot {
    position: absolute;
    top: 0;
    left: 0;
  }

  .zoom-controls {
    position: absolute;
    bottom: var(--ui-space-4);
    right: var(--ui-space-4);
    display: flex;
    align-items: center;
    gap: 2px;
    padding: var(--ui-space-1);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    z-index: 10;
  }

  .zoom-btn {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--ui-radius-sm);
    font-size: var(--ui-font-size-base);
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .zoom-btn:hover {
    background-color: var(--ui-surface-hover);
  }

  .zoom-pct-btn {
    height: 24px;
    padding: 0 var(--ui-space-1);
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--ui-radius-sm);
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    color: var(--ui-text-muted);
    min-width: 44px;
    transition: background-color 0.1s ease;
  }

  .zoom-pct-btn:hover {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .zoom-divider {
    width: 1px;
    height: 16px;
    background-color: var(--ui-border);
    margin: 0 2px;
  }

  .zoom-fit-btn {
    height: 24px;
    padding: 0 var(--ui-space-2);
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--ui-radius-sm);
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .zoom-fit-btn:hover {
    background-color: var(--ui-surface-hover);
  }
</style>
