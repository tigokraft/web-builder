<script lang="ts">
  import { onMount } from "svelte";
  import { createComment } from "../lib/api";
  import type { CommentTarget } from "../lib/types";

  interface ComposerProps {
    target: CommentTarget;
    x: number;
    y: number;
    onClose: () => void;
  }

  let { target, x, y, onClose }: ComposerProps = $props();

  let textareaEl = $state<HTMLTextAreaElement | null>(null);
  let body = $state("");
  let isSubmitting = $state(false);

  let left = $derived(
    typeof window !== "undefined"
      ? Math.min(window.innerWidth - 300, Math.max(16, x))
      : x
  );
  let top = $derived(
    typeof window !== "undefined"
      ? Math.min(window.innerHeight - 180, Math.max(50, y + 8))
      : y + 8
  );

  onMount(() => {
    textareaEl?.focus();
  });

  async function submit(): Promise<void> {
    const trimmed = body.trim();
    if (!trimmed || isSubmitting) return;
    isSubmitting = true;
    try {
      await createComment({ target, body: trimmed });
      onClose();
    } catch (err) {
      console.error("Failed to post comment", err);
    } finally {
      isSubmitting = false;
    }
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }
</script>

<div
  class="composer-card"
  style="left: {left}px; top: {top}px;"
  onclick={(e) => e.stopPropagation()}
  onkeydown={(e) => e.stopPropagation()}
  role="dialog"
  aria-label="New comment"
  tabindex="-1"
>
  <div class="composer-header">
    <span class="composer-title">New comment</span>
    <button class="close-btn" onclick={onClose} aria-label="Close composer">
      Close
    </button>
  </div>
  <textarea
    bind:this={textareaEl}
    bind:value={body}
    onkeydown={handleKeyDown}
    placeholder="Add a comment..."
    class="composer-textarea"
    rows="3"
  ></textarea>
  <div class="composer-footer">
    <span class="composer-hint">Enter to send</span>
    <div class="composer-actions">
      <button
        class="btn btn-secondary"
        onclick={onClose}
        disabled={isSubmitting}
      >
        Cancel
      </button>
      <button
        class="btn btn-primary"
        onclick={() => void submit()}
        disabled={!body.trim() || isSubmitting}
      >
        {isSubmitting ? "Sending..." : "Send"}
      </button>
    </div>
  </div>
</div>

<style>
  .composer-card {
    position: fixed;
    width: 280px;
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
    padding: var(--ui-space-3);
    z-index: 100;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .composer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .composer-title {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .close-btn {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
  }

  .close-btn:hover {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .composer-textarea {
    font-family: inherit;
    font-size: var(--ui-font-size-base);
    color: var(--ui-text);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: var(--ui-space-2);
    resize: none;
    outline: none;
    line-height: var(--ui-line-height);
  }

  .composer-textarea:focus {
    border-color: var(--ui-accent);
  }

  .composer-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .composer-hint {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .composer-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .btn {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    transition: background-color 0.1s ease;
  }

  .btn-secondary {
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
  }

  .btn-secondary:hover:not(:disabled) {
    background-color: var(--ui-surface-hover);
  }

  .btn-primary {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    font-weight: 500;
  }

  .btn-primary:hover:not(:disabled) {
    background-color: var(--ui-accent-hover);
  }

  .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
</style>
