<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import {
    createComment,
    updateComment,
    deleteComment,
  } from "../lib/api";
  import {
    TRIAGE_ORDER,
    groupByTriage,
    triageDescription,
    triageLabel,
  } from "../lib/design-state";
  import type { Comment, CommentTriage, Issue } from "../lib/types";
  import IssueList from "./IssueList.svelte";

  interface CommentPanelProps {
    issues?: Issue[];
    onClose?: () => void;
  }

  type TriageFilter = "all" | CommentTriage | "untriaged";

  const FILTER_OPTIONS: ReadonlyArray<{ value: TriageFilter; label: string }> = [
    { value: "all", label: "All" },
    { value: "do", label: triageLabel("do") },
    { value: "try", label: triageLabel("try") },
    { value: "consider", label: triageLabel("consider") },
    { value: "untriaged", label: triageLabel(null) },
  ];

  let { issues = [], onClose }: CommentPanelProps = $props();

  let triageFilter = $state<TriageFilter>("all");
  let updatingTriage = $state<Record<string, boolean>>({});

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

  let visibleComments = $derived.by<Comment[]>(() => {
    if (triageFilter === "all") return sortedComments;
    if (triageFilter === "untriaged") {
      return sortedComments.filter((c) => !c.triage);
    }
    return sortedComments.filter((c) => c.triage === triageFilter);
  });

  let hasVisibleTriage = $derived(
    visibleComments.some((c) => Boolean(c.triage))
  );

  let triageGroups = $derived(
    triageFilter === "all" && hasVisibleTriage
      ? groupByTriage(visibleComments)
      : []
  );

  let unsentThreads = $derived<Comment[]>(
    visibleComments.filter((c) => !c.sentAt && c.author === "user")
  );

  let sentThreads = $derived<Comment[]>(
    visibleComments.filter((c) => !(!c.sentAt && c.author === "user"))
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

  async function handleSetTriage(
    thread: Comment,
    option: CommentTriage,
    e: MouseEvent
  ): Promise<void> {
    e.stopPropagation();
    if (updatingTriage[thread.id]) return;
    const nextTriage: CommentTriage | null =
      thread.triage === option ? null : option;
    updatingTriage[thread.id] = true;
    try {
      await updateComment(thread.id, { triage: nextTriage });
    } catch (err) {
      console.error("Failed to update comment triage", err);
    } finally {
      updatingTriage[thread.id] = false;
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
          <div class="triage-filter-row" role="group" aria-label="Filter by triage">
            {#each FILTER_OPTIONS as opt (opt.value)}
              <button
                type="button"
                class="filter-btn"
                class:active={triageFilter === opt.value}
                aria-pressed={triageFilter === opt.value}
                onclick={() => (triageFilter = opt.value)}
              >
                {opt.label}
              </button>
            {/each}
          </div>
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
        {:else if visibleComments.length === 0}
          <div class="empty-comments">
            <p class="empty-hint">No matching comments</p>
          </div>
        {:else if triageFilter === "all" && hasVisibleTriage}
          <div class="threads-list">
            {#each triageGroups as group (group.triage ?? "untriaged")}
              <div class="group-heading">
                {group.label} ({group.comments.length})
              </div>
              {#each group.comments as thread (thread.id)}
                {@render threadCard(thread, true)}
              {/each}
            {/each}
          </div>
        {:else if triageFilter !== "all"}
          <div class="threads-list">
            {#each visibleComments as thread (thread.id)}
              {@render threadCard(thread, true)}
            {/each}
          </div>
        {:else}
          <div class="threads-list">
            {#if unsentThreads.length > 0}
              <div class="group-heading">Unsent ({unsentThreads.length})</div>
              {#each unsentThreads as thread (thread.id)}
                {@render threadCard(thread, false)}
              {/each}
            {/if}

            {#if sentThreads.length > 0}
              <div class="group-heading">Sent ({sentThreads.length})</div>
              {#each sentThreads as thread (thread.id)}
                {@render threadCard(thread, false)}
              {/each}
            {/if}
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>

{#snippet threadCard(thread: Comment, showUnsentTag: boolean)}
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
      if ((e.target as HTMLElement)?.closest("button, input, textarea")) {
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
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
        {#if showUnsentTag && isOwnUnsent}
          <span class="unsent-chip">Unsent</span>
        {/if}
      </div>
      <span class="target-chip">{thread.target.kind}</span>
    </div>

    <div class="thread-body">
      {thread.body}
    </div>

    {#if thread.author === "user"}
      <div
        class="triage-segmented"
        role="group"
        aria-label="Comment triage"
      >
        {#each TRIAGE_ORDER as opt (opt)}
          <button
            type="button"
            class="triage-btn triage-{opt}"
            class:active={thread.triage === opt}
            aria-pressed={thread.triage === opt}
            title={triageDescription(opt)}
            disabled={Boolean(updatingTriage[thread.id])}
            onclick={(e) => void handleSetTriage(thread, opt, e)}
          >
            {triageLabel(opt)}
          </button>
        {/each}
      </div>
    {/if}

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
    flex-direction: column;
    align-items: stretch;
    gap: var(--ui-space-2);
    padding: var(--ui-space-1);
  }

  .triage-filter-row {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-wrap: wrap;
  }

  .filter-btn {
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
    transition: background-color 0.1s ease, color 0.1s ease, border-color 0.1s ease;
  }

  .filter-btn:hover {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .filter-btn.active {
    background-color: var(--ui-accent-subtle);
    border-color: var(--ui-accent);
    color: var(--ui-accent);
    font-weight: 600;
  }

  .resolved-toggle {
    display: flex;
    align-items: center;
    align-self: flex-end;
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

  .unsent-chip {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    color: var(--ui-text-muted);
  }

  .triage-segmented {
    display: inline-flex;
    align-self: flex-start;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
  }

  .triage-btn {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    padding: 2px var(--ui-space-2);
    color: var(--ui-text-muted);
    background-color: var(--ui-surface);
    border-right: 1px solid var(--ui-border);
    transition: background-color 0.1s ease, color 0.1s ease;
  }

  .triage-btn:first-child {
    border-top-left-radius: calc(var(--ui-radius-sm) - 1px);
    border-bottom-left-radius: calc(var(--ui-radius-sm) - 1px);
  }

  .triage-btn:last-child {
    border-right: none;
    border-top-right-radius: calc(var(--ui-radius-sm) - 1px);
    border-bottom-right-radius: calc(var(--ui-radius-sm) - 1px);
  }

  .triage-btn:hover:not(:disabled) {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .triage-btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .triage-btn.active {
    font-weight: 600;
  }

  .triage-btn.triage-do.active {
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .triage-btn.triage-try.active {
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .triage-btn.triage-consider.active {
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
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
