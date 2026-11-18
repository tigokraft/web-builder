<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import { submitReview } from "../lib/api";

  let isSubmitting = $state(false);
  let confirmingApprove = $state(false);
  let toastMessage = $state<string | null>(null);

  let pendingReview = $derived(store.state?.pendingReview);

  let unsentComments = $derived(
    (store.state?.comments?.comments ?? []).filter(
      (c) => !c.sentAt && c.author === "user"
    )
  );

  let unsentCount = $derived(unsentComments.length);

  function gateLabel(gate: string): string {
    switch (gate) {
      case "fonts":
        return "Fonts";
      case "tokens":
        return "Tokens";
      case "kit":
        return "Kit";
      case "screens":
        return "Screens";
      case "icon-license":
        return "Icon set license";
      default:
        return gate.charAt(0).toUpperCase() + gate.slice(1);
    }
  }

  function showToast(msg: string): void {
    toastMessage = msg;
    setTimeout(() => {
      if (toastMessage === msg) {
        toastMessage = null;
      }
    }, 3000);
  }

  async function handleRequestChanges(): Promise<void> {
    if (!pendingReview || unsentCount === 0 || isSubmitting) return;
    isSubmitting = true;
    try {
      await submitReview(pendingReview.id, "changes");
      showToast("Sent to agent");
    } catch (err) {
      console.error("Failed to request changes", err);
    } finally {
      isSubmitting = false;
    }
  }

  function handleApproveClick(): void {
    if (unsentCount > 0) {
      confirmingApprove = true;
    } else {
      void executeApprove();
    }
  }

  async function executeApprove(): Promise<void> {
    if (!pendingReview || isSubmitting) return;
    isSubmitting = true;
    confirmingApprove = false;
    try {
      await submitReview(pendingReview.id, "approved");
      showToast("Sent to agent");
    } catch (err) {
      console.error("Failed to approve review", err);
    } finally {
      isSubmitting = false;
    }
  }
</script>

{#if toastMessage}
  <div class="toast-bar">
    <span class="toast-text">{toastMessage}</span>
  </div>
{:else if pendingReview}
  <aside class="review-bar" aria-label="Review request">
    {#if confirmingApprove}
      <span class="review-prompt">
        Send {unsentCount} {unsentCount === 1 ? "comment" : "comments"} along with approval?
      </span>
      <div class="action-group">
        <button
          class="btn btn-secondary"
          onclick={() => (confirmingApprove = false)}
          disabled={isSubmitting}
        >
          Cancel
        </button>
        <button
          class="btn btn-primary"
          onclick={() => void executeApprove()}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Approving..." : "Confirm approve"}
        </button>
      </div>
    {:else}
      <div class="info-group">
        <span class="review-title">
          Review requested: {gateLabel(pendingReview.gate)}
        </span>
        <span class="review-divider">·</span>
        <span class="review-count">
          {unsentCount} unsent {unsentCount === 1 ? "comment" : "comments"}
        </span>
      </div>

      <div class="action-group">
        <button
          class="btn btn-secondary"
          disabled={unsentCount === 0 || isSubmitting}
          onclick={() => void handleRequestChanges()}
        >
          Request changes
        </button>
        <button
          class="btn btn-primary"
          disabled={isSubmitting}
          onclick={handleApproveClick}
        >
          Approve
        </button>
      </div>
    {/if}
  </aside>
{:else if unsentCount > 0}
  <div class="quiet-hint">
    <span>
      {unsentCount} {unsentCount === 1 ? "comment" : "comments"} will be sent at the next review
    </span>
  </div>
{/if}

<style>
  .review-bar {
    position: fixed;
    bottom: var(--ui-space-4);
    left: 50%;
    transform: translateX(-50%);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-lg);
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.12);
    padding: var(--ui-space-2) var(--ui-space-4);
    display: flex;
    align-items: center;
    gap: var(--ui-space-4);
    z-index: 50;
    max-width: 90vw;
  }

  .info-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .review-title {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
    white-space: nowrap;
  }

  .review-divider {
    color: var(--ui-text-muted);
  }

  .review-count {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    white-space: nowrap;
  }

  .review-prompt {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
  }

  .action-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .btn {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-3);
    border-radius: var(--ui-radius-sm);
    transition: background-color 0.1s ease;
    white-space: nowrap;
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

  .quiet-hint {
    position: fixed;
    bottom: var(--ui-space-4);
    left: 50%;
    transform: translateX(-50%);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-1) var(--ui-space-3);
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    z-index: 50;
    white-space: nowrap;
  }

  .toast-bar {
    position: fixed;
    bottom: var(--ui-space-4);
    left: 50%;
    transform: translateX(-50%);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border-strong);
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-2) var(--ui-space-4);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.16);
    z-index: 60;
  }

  .toast-text {
    font-size: var(--ui-font-size-sm);
    font-weight: 500;
    color: var(--ui-text);
  }
</style>
