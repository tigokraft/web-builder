<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import {
    createComment,
    updateComment,
    deleteComment,
  } from "../lib/api";
  import type { Comment, Issue } from "../lib/types";
  import IssueList from "./IssueList.svelte";

  interface CommentPanelProps {
    issues?: Issue[];
    onClose?: () => void;
  }

  let { issues = [], onClose }: CommentPanelProps = $props();

  let comments = $derived<Comment[]>(store.state?.comments?.comments ?? []);

  let topLevelComments = $derived<Comment[]>(
    comments.filter((c) => !c.parentId)
  );

  let filteredComments = $derived<Comment[]>(
    topLevelComments.filter((c) => store.showResolved || !c.resolved)
  );

  let sortedComments = $derived<Comment[]>(
    [...filteredComments].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
  );

  let unsentThreads = $derived<Comment[]>(
    sortedComments.filter((c) => !c.sentAt && c.author === "user")
  );

  let sentThreads = $derived<Comment[]>(
    sortedComments.filter((c) => !(!c.sentAt && c.author === "user"))
  );

  let replyDrafts = $state<Record<string, string>>({});
  let submittingReply = $state<Record<string, boolean>>({});

  function formatRelativeTime(isoString: string): string {
    try {
      const diffMs = Date.now() - new Date(isoString).getTime();
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 60) return "just now";
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHour = Math.floor(diffMin / 60);
      if (diffHour < 24) return `${diffHour}h ago`;
      const diffDay = Math.floor(diffHour / 24);
      if (diffDay < 7) return `${diffDay}d ago`;
      return new Date(isoString).toLocaleDateString();
    } catch {
      return isoString;
    }
  }

  function selectThread(thread: Comment): void {
    store.activeThreadId = thread.id;
    if (thread.target.kind === "component") {
      store.setView("kit");
      store.select({ kind: "component", id: thread.target.id });
    } else if (thread.target.kind === "screen") {
      store.setView("screens");
      store.select({ kind: "screen", id: thread.target.id });
    } else if (thread.target.kind === "inspiration") {
      store.setView("inspiration");
      store.select({ kind: "inspiration", id: thread.target.id });
    } else if (thread.target.kind === "token") {
      store.setView("tokens");
      store.select({ kind: "token", id: thread.target.id });
      if (typeof document !== "undefined") {
        setTimeout(() => {
          const el = document.querySelector(
            `[data-target-kind="token"][data-target-id="${thread.target.id}"]`
          );
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    } else if (thread.target.kind === "kit") {
      store.setView("kit");
      store.select({ kind: "kit", id: thread.target.id });
    } else if (thread.target.kind === "icon") {
      store.setView("icons");
      store.select({ kind: "icon", id: thread.target.id });
      if (typeof document !== "undefined") {
        setTimeout(() => {
          const el = document.querySelector(
            `[data-target-kind="icon"][data-target-id="${thread.target.id}"]`
          );
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    } else if (thread.target.kind === "font") {
      store.setView("fonts");
      store.select({ kind: "font", id: thread.target.id });
      if (typeof document !== "undefined") {
        setTimeout(() => {
          const el = document.querySelector(
            `[data-target-kind="font"][data-target-id="${thread.target.id}"]`
          );
          el?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 50);
      }
    }
  }

  async function handleToggleResolve(
    thread: Comment,
    e: MouseEvent
  ): Promise<void> {
    e.stopPropagation();
    try {
      await updateComment(thread.id, { resolved: !thread.resolved });
    } catch (err) {
      console.error("Failed to toggle resolved", err);
    }
  }

  async function handleDeleteComment(
    thread: Comment,
    e: MouseEvent
  ): Promise<void> {
    e.stopPropagation();
    try {
      await deleteComment(thread.id);
      if (store.activeThreadId === thread.id) {
        store.activeThreadId = null;
      }
    } catch (err) {
      console.error("Failed to delete comment", err);
    }
  }

  async function submitReply(thread: Comment): Promise<void> {
    const text = (replyDrafts[thread.id] ?? "").trim();
    if (!text || submittingReply[thread.id]) return;

    submittingReply[thread.id] = true;
    try {
      await createComment({
        target: thread.target,
        body: text,
        parentId: thread.id,
      });
      replyDrafts[thread.id] = "";
    } catch (err) {
      console.error("Failed to post reply", err);
    } finally {
      submittingReply[thread.id] = false;
    }
  }

  function handleReplyKeyDown(thread: Comment, e: KeyboardEvent): void {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitReply(thread);
    }
  }

  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );
</script>

<div class="panel-container">
  <div class="panel-tabs">
    <div class="tab-buttons">
      <button
        class="tab-btn"
        class:active={store.rightPanelTab === "comments"}
        onclick={() => (store.rightPanelTab = "comments")}
      >
        Comments
        {#if topLevelComments.length > 0}
          <span class="count-badge">{topLevelComments.length}</span>
        {/if}
      </button>
      <button
        class="tab-btn"
        class:active={store.rightPanelTab === "issues"}
        onclick={() => (store.rightPanelTab = "issues")}
      >
        Issues
        {#if issues.length > 0}
          <span
            class="count-badge"
            class:has-errors={errorCount > 0}
            class:has-warnings={warningCount > 0 && errorCount === 0}
          >
            {issues.length}
          </span>
        {/if}
      </button>
    </div>
    <button
      class="panel-close-btn"
      onclick={() => (onClose ? onClose() : store.closePanel())}
      aria-label="Close panel"
    >
      Close
    </button>
  </div>

  <div class="panel-body">
    {#if store.rightPanelTab === "issues"}
      <IssueList {issues} />
    {:else}
      <div class="comments-section">
        <div class="comments-subbar">
          <label class="resolved-toggle">
            <input
              type="checkbox"
              bind:checked={store.showResolved}
            />
            <span>Show resolved</span>
          </label>
        </div>

        {#if sortedComments.length === 0}
          <div class="empty-comments">
            <p class="empty-hint">No comments yet</p>
          </div>
        {:else}
          <div class="threads-list">
            {#if unsentThreads.length > 0}
              <div class="group-heading">Unsent ({unsentThreads.length})</div>
              {#each unsentThreads as thread (thread.id)}
                {@render threadCard(thread)}
              {/each}
            {/if}

            {#if sentThreads.length > 0}
              <div class="group-heading">Sent ({sentThreads.length})</div>
              {#each sentThreads as thread (thread.id)}
                {@render threadCard(thread)}
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>

{#snippet threadCard(thread: Comment)}
  {@const replies = comments
    .filter((r) => r.parentId === thread.id)
    .sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    )}
  {@const isActive = store.activeThreadId === thread.id}
  {@const isOwnUnsent = !thread.sentAt && thread.author === "user"}

  <div
    class="thread-card"
    class:active={isActive}
    class:resolved={thread.resolved}
    onclick={() => selectThread(thread)}
    role="button"
    tabindex="0"
    onkeydown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        selectThread(thread);
      }
    }}
  >
    <div class="thread-header">
      <div class="author-row">
        <span class="author-label" class:is-agent={thread.author === "agent"}>
          {thread.author === "user" ? "You" : "Agent"}
        </span>
        <span class="time-label">{formatRelativeTime(thread.createdAt)}</span>
      </div>
      <span class="target-chip">{thread.target.kind}</span>
    </div>

    <div class="thread-body">
      {thread.body}
    </div>

    <div class="thread-actions">
      <button
        class="action-btn"
        onclick={(e) => handleToggleResolve(thread, e)}
      >
        {thread.resolved ? "Reopen" : "Resolve"}
      </button>
      {#if isOwnUnsent}
        <button
          class="action-btn delete-btn"
          onclick={(e) => handleDeleteComment(thread, e)}
        >
          Delete
        </button>
      {/if}
    </div>

    {#if replies.length > 0}
      <div class="replies-list">
        {#each replies as reply (reply.id)}
          <div class="reply-item">
            <div class="reply-meta">
              <span
                class="author-label reply-author"
                class:is-agent={reply.author === "agent"}
              >
                {reply.author === "user" ? "You" : "Agent"}
              </span>
              <span class="time-label">{formatRelativeTime(reply.createdAt)}</span>
            </div>
            <div class="reply-body">{reply.body}</div>
          </div>
        {/each}
      </div>
    {/if}

    <div class="reply-composer">
      <input
        type="text"
        placeholder="Reply..."
        bind:value={replyDrafts[thread.id]}
        onclick={(e) => e.stopPropagation()}
        onkeydown={(e) => {
          e.stopPropagation();
          handleReplyKeyDown(thread, e);
        }}
        class="reply-input"
      />
      <button
        class="reply-send-btn"
        onclick={(e) => {
          e.stopPropagation();
          void submitReply(thread);
        }}
        disabled={!(replyDrafts[thread.id] ?? "").trim() ||
          submittingReply[thread.id]}
      >
        Reply
      </button>
    </div>
  </div>
{/snippet}

<style>
  .panel-container {
    display: flex;
    flex-direction: column;
    height: 100%;
    background-color: var(--ui-surface);
  }

  .panel-tabs {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 40px;
    padding: 0 var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    flex-shrink: 0;
  }

  .tab-buttons {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .tab-btn {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    transition: background-color 0.1s ease;
  }

  .tab-btn:hover {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .tab-btn.active {
    color: var(--ui-text);
    font-weight: 600;
    background-color: var(--ui-surface-hover);
  }

  .count-badge {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-active);
    color: var(--ui-text-muted);
  }

  .count-badge.has-errors {
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .count-badge.has-warnings {
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .panel-close-btn {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
  }

  .panel-close-btn:hover {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .panel-body {
    flex: 1;
    overflow-y: auto;
  }

  .comments-section {
    display: flex;
    flex-direction: column;
    padding: var(--ui-space-2);
    gap: var(--ui-space-2);
  }

  .comments-subbar {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    padding: var(--ui-space-1);
  }

  .resolved-toggle {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    cursor: pointer;
  }

  .empty-comments {
    padding: var(--ui-space-6);
    text-align: center;
  }

  .empty-hint {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    margin: 0;
  }

  .threads-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .group-heading {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    color: var(--ui-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: var(--ui-space-1) var(--ui-space-1) 0;
  }

  .thread-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    padding: var(--ui-space-3);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background-color: var(--ui-surface);
    cursor: pointer;
    transition: border-color 0.1s ease, box-shadow 0.1s ease;
  }

  .thread-card:hover {
    border-color: var(--ui-border-strong);
  }

  .thread-card.active {
    border-color: var(--ui-accent);
    box-shadow: 0 0 0 1px var(--ui-accent);
  }

  .thread-card.resolved {
    opacity: 0.7;
  }

  .thread-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .author-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .author-label {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    color: var(--ui-text);
  }

  .author-label.is-agent {
    color: var(--ui-accent);
  }

  .time-label {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .target-chip {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }

  .thread-body {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .thread-actions {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .action-btn {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    transition: color 0.1s ease;
  }

  .action-btn:hover {
    color: var(--ui-text);
  }

  .delete-btn:hover {
    color: var(--ui-danger-text);
  }

  .replies-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    padding-left: var(--ui-space-2);
    border-left: 2px solid var(--ui-border);
    margin-top: var(--ui-space-1);
  }

  .reply-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .reply-meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .reply-author {
    font-size: var(--ui-font-size-xs);
  }

  .reply-body {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
    white-space: pre-wrap;
    word-break: break-word;
  }

  .reply-composer {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    margin-top: var(--ui-space-1);
  }

  .reply-input {
    flex: 1;
    font-family: inherit;
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-bg);
    color: var(--ui-text);
    outline: none;
  }

  .reply-input:focus {
    border-color: var(--ui-accent);
  }

  .reply-send-btn {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .reply-send-btn:hover:not(:disabled) {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
  }

  .reply-send-btn:disabled {
    opacity: 0.4;
    cursor: not-allowed;
  }
</style>
