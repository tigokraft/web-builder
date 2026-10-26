<script lang="ts">
  import type { Issue } from "../lib/types";

  let { issues = [] }: { issues?: Issue[] } = $props();

  let errors = $derived(issues.filter((i) => i.severity === "error"));
  let warnings = $derived(issues.filter((i) => i.severity === "warning"));
</script>

<div class="issue-list">
  {#if issues.length === 0}
    <div class="empty">No validation issues.</div>
  {:else}
    {#if errors.length > 0}
      <section class="group">
        <h3 class="group-title error-title">Errors ({errors.length})</h3>
        <div class="items">
          {#each errors as issue, idx (`${issue.rule}-${issue.path}-${idx}`)}
            <div class="item error-item">
              <div class="item-meta">
                <span class="badge rule-badge">{issue.rule}</span>
                <span class="badge path-badge">{issue.path}</span>
              </div>
              <p class="message">{issue.message}</p>
              {#if issue.fix}
                <div class="fix-row">
                  <span class="fix-label">Suggested fix:</span>
                  <code class="fix-code">{issue.fix}</code>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/if}

    {#if warnings.length > 0}
      <section class="group">
        <h3 class="group-title warning-title">Warnings ({warnings.length})</h3>
        <div class="items">
          {#each warnings as issue, idx (`${issue.rule}-${issue.path}-${idx}`)}
            <div class="item warning-item">
              <div class="item-meta">
                <span class="badge rule-badge">{issue.rule}</span>
                <span class="badge path-badge">{issue.path}</span>
              </div>
              <p class="message">{issue.message}</p>
              {#if issue.fix}
                <div class="fix-row">
                  <span class="fix-label">Suggested fix:</span>
                  <code class="fix-code">{issue.fix}</code>
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/if}
  {/if}
</div>

<style>
  .issue-list {
    padding: var(--ui-space-3);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
  }

  .empty {
    font-size: var(--ui-font-size-base);
    color: var(--ui-text-muted);
    padding: var(--ui-space-2) 0;
  }

  .group {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .group-title {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .error-title {
    color: var(--ui-danger-text);
  }

  .warning-title {
    color: var(--ui-warning-text);
  }

  .items {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .item {
    padding: var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .error-item {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
  }

  .warning-item {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
  }

  .item-meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    flex-wrap: wrap;
  }

  .badge {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
  }

  .rule-badge {
    font-weight: 600;
  }

  .path-badge {
    color: var(--ui-text-muted);
  }

  .message {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    line-height: var(--ui-line-height);
    color: var(--ui-text);
  }

  .fix-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    font-size: var(--ui-font-size-xs);
    margin-top: var(--ui-space-1);
  }

  .fix-label {
    color: var(--ui-text-muted);
  }

  .fix-code {
    padding: 1px var(--ui-space-1);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    color: var(--ui-text);
  }
</style>
