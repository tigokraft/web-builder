<script lang="ts">
  import type { Snippet } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import type { CanvasFrame } from "../lib/types";

  interface FrameProps {
    frame?: CanvasFrame;
    id?: string;
    kind?: string;
    title?: string;
    width?: number;
    height?: number;
    header?: Snippet;
    children?: Snippet;
  }

  let {
    frame,
    id = frame?.id ?? "",
    kind = frame?.kind ?? "",
    title = frame?.title ?? "",
    width = frame?.width,
    height = frame?.height,
    header,
    children,
  }: FrameProps = $props();

  let isSelected = $derived(
    store.selection?.kind === kind && store.selection?.id === id
  );

  function handleClick(e: MouseEvent) {
    if (store.commentMode) {
      return;
    }
    e.stopPropagation();
    store.select({ kind, id, source: "canvas" });
  }
</script>

<div class="frame" style:width={width ? `${width}px` : undefined}>
  <div class="frame-title">
    {#if header}
      {@render header()}
    {:else}
      {title}
    {/if}
  </div>
  <div
    class="frame-body"
    class:selected={isSelected}
    data-target-kind={kind}
    data-target-id={id}
    onclick={handleClick}
    role="button"
    tabindex="0"
    onkeydown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (store.commentMode) return;
        e.preventDefault();
        store.select({ kind, id, source: "canvas" });
      }
    }}
    style:min-height={height ? `${height}px` : undefined}
  >
    {#if store.commentMode}
      <div class="comment-overlay" aria-hidden="true"></div>
    {/if}
    {#if children}
      {@render children()}
    {/if}
  </div>
</div>

<style>
  .frame {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    user-select: none;
  }

  .frame-title {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    line-height: var(--ui-line-height);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    padding: 0 var(--ui-space-1);
  }

  .frame-body {
    position: relative;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    background-color: var(--ui-surface);
    overflow: hidden;
    cursor: pointer;
    transition: outline 0.1s ease, border-color 0.1s ease;
  }

  .comment-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 10;
    cursor: crosshair;
    background: transparent;
  }

  .frame-body:hover {
    border-color: var(--ui-border-strong);
  }

  .frame-body.selected {
    outline: 2px solid var(--ui-accent);
    outline-offset: 1px;
  }
</style>
