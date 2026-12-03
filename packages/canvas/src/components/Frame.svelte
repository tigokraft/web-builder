<script lang="ts">
  import { tick, type Snippet } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import { lockNodes, unlockNodes } from "../lib/api";
  import {
    badgeFor,
    nodeFor,
    nodeIdFor,
    sectionNodesOf,
  } from "../lib/design-state";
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

  let nodeId = $derived(nodeIdFor(store.view, id));
  let node = $derived(nodeFor(store.state, nodeId));
  let badge = $derived(node ? badgeFor(node) : null);
  let isLocked = $derived(node?.state === "approved_locked");
  let isStale = $derived(node?.state === "stale_upstream_changed");
  let sectionNodes = $derived(
    node?.kind === "screen" ? sectionNodesOf(store.state, id) : []
  );
  let lockedSectionCount = $derived(
    sectionNodes.filter((s) => s.state === "approved_locked").length
  );

  let actionMode = $state<"idle" | "lock" | "unlock">("idle");
  let lockReason = $state("");
  let submittingLock = $state(false);
  let lockError = $state<string | null>(null);
  let reasonInputEl = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (actionMode === "lock" && isLocked) {
      actionMode = "idle";
      lockReason = "";
    } else if (actionMode === "unlock" && !isLocked) {
      actionMode = "idle";
    }
  });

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

  function stopPointerDown(e: PointerEvent) {
    e.stopPropagation();
  }

  function openLockForm(e: MouseEvent) {
    e.stopPropagation();
    lockError = null;
    if (actionMode === "lock") {
      actionMode = "idle";
      lockReason = "";
      return;
    }
    lockReason = "";
    actionMode = "lock";
    void tick().then(() => reasonInputEl?.focus());
  }

  function openUnlockConfirm(e: MouseEvent) {
    e.stopPropagation();
    lockError = null;
    actionMode = actionMode === "unlock" ? "idle" : "unlock";
  }

  function cancelAction(e?: MouseEvent) {
    e?.stopPropagation();
    actionMode = "idle";
    lockReason = "";
    lockError = null;
  }

  function handleFormKeyDown(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      cancelAction();
    }
  }

  async function handleLockSubmit(e: SubmitEvent): Promise<void> {
    e.preventDefault();
    e.stopPropagation();
    if (!node || submittingLock) return;
    const trimmed = lockReason.trim();
    if (!trimmed) {
      lockError = "Reason is required.";
      return;
    }
    submittingLock = true;
    lockError = null;
    try {
      await lockNodes([node.id], trimmed);
      actionMode = "idle";
      lockReason = "";
    } catch (err) {
      lockError = err instanceof Error ? err.message : String(err);
    } finally {
      submittingLock = false;
    }
  }

  async function handleUnlockConfirm(e: MouseEvent): Promise<void> {
    e.stopPropagation();
    if (!node || submittingLock) return;
    submittingLock = true;
    lockError = null;
    try {
      await unlockNodes([node.id]);
      actionMode = "idle";
    } catch (err) {
      lockError = err instanceof Error ? err.message : String(err);
    } finally {
      submittingLock = false;
    }
  }
</script>

<div class="frame" style:width={width ? `${width}px` : undefined}>
  <div class="frame-title">
    <span class="frame-title-text">
      {#if header}
        {@render header()}
      {:else}
        {title}
      {/if}
    </span>
    {#if badge || critiqueStatus || (sectionNodes.length > 0 && lockedSectionCount > 0)}
      <div class="frame-actions">
        {#if sectionNodes.length > 0 && lockedSectionCount > 0}
          <span
            class="section-lock-count"
            title="Locked sections on this screen"
          >
            {lockedSectionCount} of {sectionNodes.length} sections locked
          </span>
        {/if}
        {#if badge}
          <span
            class="state-badge tone-{badge.tone}"
            title={isLocked && node?.lock?.reason ? node.lock.reason : badge.title}
          >
            {badge.label}
          </span>
          {#if isLocked}
            <button
              type="button"
              class="anchor-btn is-locked"
              aria-expanded={actionMode === "unlock"}
              onclick={openUnlockConfirm}
              onpointerdown={stopPointerDown}
            >
              Unprotect
            </button>
          {:else}
            <button
              type="button"
              class="anchor-btn"
              aria-expanded={actionMode === "lock"}
              onclick={openLockForm}
              onpointerdown={stopPointerDown}
            >
              Protect anchor
            </button>
          {/if}
        {/if}
        {#if critiqueStatus}
          <button
            type="button"
            class="critique-chip critique-chip-{critiqueStatus.toLowerCase()}"
            onclick={handleCritiqueClick}
            onpointerdown={stopPointerDown}
            title="Open critique ({critiqueStatus})"
          >
            Critique: {critiqueStatus}
          </button>
        {/if}
      </div>
    {/if}
  </div>

  {#if actionMode === "lock"}
    <form class="anchor-panel" onsubmit={handleLockSubmit}>
      <label class="sr-only" for="lock-reason-{id}">Lock reason</label>
      <input
        id="lock-reason-{id}"
        bind:this={reasonInputEl}
        bind:value={lockReason}
        type="text"
        class="anchor-input"
        placeholder="Reason for locking..."
        required
        disabled={submittingLock}
        onclick={(e) => e.stopPropagation()}
        onpointerdown={stopPointerDown}
        onkeydown={handleFormKeyDown}
      />
      <div class="anchor-panel-actions">
        <button
          type="submit"
          class="anchor-primary-btn"
          disabled={submittingLock || !lockReason.trim()}
          onclick={(e) => e.stopPropagation()}
          onpointerdown={stopPointerDown}
          onkeydown={handleFormKeyDown}
        >
          {submittingLock ? "Locking..." : "Lock"}
        </button>
        <button
          type="button"
          class="anchor-cancel-btn"
          onclick={cancelAction}
          onpointerdown={stopPointerDown}
          onkeydown={handleFormKeyDown}
          disabled={submittingLock}
        >
          Cancel
        </button>
      </div>
    </form>
  {:else if actionMode === "unlock"}
    <div
      class="anchor-panel anchor-confirm-panel"
      role="group"
      aria-label="Confirm unprotect"
    >
      <span class="anchor-confirm-text">Are you sure?</span>
      <div class="anchor-panel-actions">
        <button
          type="button"
          class="anchor-primary-btn"
          onclick={(e) => void handleUnlockConfirm(e)}
          onpointerdown={stopPointerDown}
          onkeydown={handleFormKeyDown}
          disabled={submittingLock}
        >
          {submittingLock ? "Unlocking..." : "Unlock"}
        </button>
        <button
          type="button"
          class="anchor-cancel-btn"
          onclick={cancelAction}
          onpointerdown={stopPointerDown}
          onkeydown={handleFormKeyDown}
          disabled={submittingLock}
        >
          Cancel
        </button>
      </div>
    </div>
  {/if}

  {#if lockError}
    <div class="anchor-error" role="alert">
      {lockError}
    </div>
  {/if}

  <div
    class="frame-body"
    class:selected={isSelected}
    class:stale={isStale}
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
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .frame-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .section-lock-count {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    white-space: nowrap;
  }

  .state-badge {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
    line-height: 1.4;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .state-badge.tone-positive {
    border-color: var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .state-badge.tone-accent {
    border-color: var(--ui-accent);
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
    font-weight: 500;
  }

  .state-badge.tone-warning {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
    font-weight: 500;
  }

  .anchor-btn {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
    line-height: 1.4;
    white-space: nowrap;
    flex-shrink: 0;
    transition: background-color 0.1s ease, border-color 0.1s ease;
  }

  .anchor-btn:hover {
    background-color: var(--ui-surface-hover);
    border-color: var(--ui-border-strong);
  }

  .anchor-btn.is-locked {
    color: var(--ui-text-muted);
  }

  .anchor-panel {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-1);
    padding: var(--ui-space-1) var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background-color: var(--ui-surface);
  }

  .anchor-confirm-panel {
    justify-content: flex-end;
    gap: var(--ui-space-2);
  }

  .anchor-confirm-text {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text);
  }

  .anchor-input {
    flex: 1;
    min-width: 0;
    font-family: inherit;
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-1);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-bg);
    color: var(--ui-text);
  }

  .anchor-input:focus {
    outline: 2px solid var(--ui-accent);
    outline-offset: 0;
    border-color: var(--ui-accent);
  }

  .anchor-panel-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    flex-shrink: 0;
  }

  .anchor-primary-btn {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    transition: background-color 0.1s ease;
  }

  .anchor-primary-btn:hover:not(:disabled) {
    background-color: var(--ui-accent-hover);
  }

  .anchor-primary-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .anchor-cancel-btn {
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
    transition: background-color 0.1s ease, color 0.1s ease;
  }

  .anchor-cancel-btn:hover:not(:disabled) {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .anchor-cancel-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .anchor-error {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-danger-text);
    background-color: var(--ui-danger-subtle);
    border: 1px solid var(--ui-danger);
    border-radius: var(--ui-radius-sm);
    padding: 2px var(--ui-space-2);
    text-align: right;
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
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

  .frame-body.stale {
    border-color: var(--ui-warning);
    outline: 1px solid var(--ui-warning);
    outline-offset: 1px;
  }

  .frame-body.selected {
    outline: 2px solid var(--ui-accent);
    outline-offset: 1px;
  }
</style>
