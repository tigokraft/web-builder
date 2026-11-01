<script lang="ts">
  import type { Snippet } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import {
    getCritiqueForTarget,
    getCurrentHashForTarget,
    getCritiqueStatus,
  } from "../lib/types";
  import type { CanvasFrame, CritiqueStatus } from "../lib/types";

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

  let critique = $derived(
    kind === "screen" && id
      ? getCritiqueForTarget(store.state?.critiques, { kind: "screen", id })
      : undefined
  );
  let currentHash = $derived(
    kind === "screen" && id
      ? getCurrentHashForTarget(store.state?.currentHashes, {
          kind: "screen",
          id,
        })
      : null
  );
  let critiqueStatus = $derived<CritiqueStatus | null>(
    kind === "screen" && id ? getCritiqueStatus(critique, currentHash) : null
  );

  function handleClick(e: MouseEvent) {
    if (store.commentMode) {
      return;
    }
    e.stopPropagation();
    store.select({ kind, id, source: "canvas" });
  }

  function handleCritiqueClick(e: MouseEvent) {
    e.stopPropagation();
    store.openCritique({ kind: "screen", id });
  }

  function handleCritiquePointerDown(e: PointerEvent) {
    e.stopPropagation();
  }
</script>

<div class="frame" style:width={width ? `${width}px` : undefined}>
  <div class="frame-title">
    {#if header}
      {@render header()}
    {:else}
      <span class="frame-title-text">{title}</span>
    {/if}
    {#if critiqueStatus}
      <button
        type="button"
        class="critique-chip critique-chip-{critiqueStatus.toLowerCase()}"
        onclick={handleCritiqueClick}
        onpointerdown={handleCritiquePointerDown}
        title="Open critique ({critiqueStatus})"
      >
        Critique: {critiqueStatus}
      </button>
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
    padding: 0 var(--ui-space-1);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .frame-title-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .critique-chip {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
    cursor: pointer;
    line-height: 1.4;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 0.1s ease, border-color 0.1s ease;
  }

  .critique-chip:hover {
    background-color: var(--ui-surface-hover);
  }

  .critique-chip-current {
    border-color: var(--ui-border-strong);
    color: var(--ui-text);
    background-color: var(--ui-surface-hover);
  }

  .critique-chip-stale {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .critique-chip-missing {
    border-color: var(--ui-border);
    color: var(--ui-text-muted);
    background-color: var(--ui-surface);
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
