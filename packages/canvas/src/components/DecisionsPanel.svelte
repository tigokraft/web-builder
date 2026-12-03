<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import {
    nodeTargetFor,
    sortDecisionsNewestFirst,
  } from "../lib/design-state";
  import type { DecisionRecord } from "../lib/types";

  let decisions = $derived<DecisionRecord[]>(store.state?.decisions ?? []);
  let sortedDecisions = $derived(sortDecisionsNewestFirst(decisions));
  let decisionById = $derived(new Map(decisions.map((d) => [d.id, d])));

  let highlightedId = $state<string | null>(null);

  function formatDate(iso: string): string {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return iso;
    return new Date(ms).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  }

  function jumpToDecision(targetId: string): void {
    highlightedId = targetId;
    if (typeof document !== "undefined") {
      const el = document.getElementById(`decision-${targetId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function openNode(nodeId: string): void {
    const target = nodeTargetFor(nodeId);
    if (!target) return;
    store.setView(target.view);
    store.select(target.selection);
  }
</script>

{#if decisions.length === 0}
  <div class="empty-state">
    <p class="empty-text">
      Decisions appear here after the agent records them with decision_record
    </p>
  </div>
{:else}
  <div class="decisions-panel">
    <header class="decisions-header">
      <div class="decisions-title-group">
        <h2 class="decisions-title">Decisions</h2>
        <span class="decisions-count">{decisions.length}</span>
      </div>
    </header>

    <div class="decisions-list">
      {#each sortedDecisions as item (item.id)}
        {@const superseding = item.supersededBy
          ? decisionById.get(item.supersededBy)
          : undefined}
        <article
          id="decision-{item.id}"
          class="decision-card"
          class:is-superseded={item.status === "superseded" ||
            Boolean(item.supersededBy)}
          class:is-highlighted={highlightedId === item.id}
        >
          <header class="card-header">
            <div class="card-title-row">
              <h3 class="card-title">{item.title}</h3>
              <div class="card-meta">
                {#if item.supersededBy}
                  <button
                    type="button"
                    class="superseded-link"
                    onclick={() => jumpToDecision(item.supersededBy!)}
                    title={superseding
                      ? `Jump to ${superseding.title}`
                      : `Jump to ${item.supersededBy}`}
                  >
                    Superseded by {superseding
                      ? superseding.title
                      : item.supersededBy}
                  </button>
                {:else if item.status === "superseded"}
                  <span class="superseded-tag">Superseded</span>
                {/if}
                <code class="decision-id">{item.id}</code>
                <span class="decision-date" title={item.createdAt}>
                  {formatDate(item.createdAt)}
                </span>
              </div>
            </div>
          </header>

          <div class="card-section">
            <div class="section-label">Decision</div>
            <p class="decision-text">{item.decision}</p>
          </div>

          <div class="card-section">
            <div class="section-label">Context</div>
            <p class="context-text">{item.context}</p>
          </div>

          {#if item.alternatives.length > 0}
            <div class="card-section">
              <div class="section-label">Rejected alternatives</div>
              <ul class="alternatives-list">
                {#each item.alternatives as alt, idx (alt.option + idx)}
                  <li class="alternative-item">
                    <span class="alternative-option">{alt.option}</span>
                    <span class="alternative-reason">{alt.whyRejected}</span>
                  </li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if item.consequences.length > 0}
            <div class="card-section">
              <div class="section-label">Consequences</div>
              <ul class="consequences-list">
                {#each item.consequences as consequence, idx (idx)}
                  <li class="consequence-item">{consequence}</li>
                {/each}
              </ul>
            </div>
          {/if}

          {#if item.nodes.length > 0}
            <div class="card-section">
              <div class="section-label">Linked nodes</div>
              <div class="nodes-list">
                {#each item.nodes as nodeId (nodeId)}
                  {@const target = nodeTargetFor(nodeId)}
                  {#if target}
                    <button
                      type="button"
                      class="node-link-btn"
                      onclick={() => openNode(nodeId)}
                      title="Open {nodeId} in {target.view}"
                    >
                      <code>{nodeId}</code>
                    </button>
                  {:else}
                    <span class="node-chip">
                      <code>{nodeId}</code>
                    </span>
                  {/if}
                {/each}
              </div>
            </div>
          {/if}
        </article>
      {/each}
    </div>
  </div>
{/if}

<style>
  .empty-state {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    min-height: 240px;
    padding: var(--ui-space-6);
  }

  .empty-text {
    font-size: var(--ui-font-size-base);
    color: var(--ui-text-muted);
    margin: 0;
  }

  .decisions-panel {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    background-color: var(--ui-bg);
  }

  .decisions-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-2) var(--ui-space-4);
    border-bottom: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
  }

  .decisions-title-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .decisions-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .decisions-count {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    min-width: 18px;
    text-align: center;
  }

  .decisions-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
    padding: var(--ui-space-4);
    max-width: 840px;
  }

  .decision-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
    padding: var(--ui-space-4);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .decision-card.is-superseded {
    border-color: var(--ui-border);
    background-color: var(--ui-surface);
    opacity: 0.85;
  }

  .decision-card.is-highlighted {
    border-color: var(--ui-accent);
    box-shadow: 0 0 0 1px var(--ui-accent);
  }

  .card-header {
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: var(--ui-space-2);
  }

  .card-title-row {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--ui-space-2);
    flex-wrap: wrap;
  }

  .card-title {
    margin: 0;
    font-size: var(--ui-font-size-lg);
    font-weight: 600;
    color: var(--ui-text);
  }

  .card-meta {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    flex-wrap: wrap;
  }

  .superseded-tag,
  .superseded-link {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    padding: 1px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .superseded-link:hover {
    text-decoration: underline;
  }

  .decision-id {
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    color: var(--ui-text-muted);
  }

  .decision-date {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .card-section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .section-label {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--ui-text-muted);
  }

  .decision-text,
  .context-text {
    margin: 0;
    font-size: var(--ui-font-size-base);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
    white-space: pre-wrap;
  }

  .context-text {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .alternatives-list {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .alternative-item {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-bg);
  }

  .alternative-option {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .alternative-reason {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    line-height: var(--ui-line-height);
  }

  .consequences-list {
    margin: 0;
    padding-left: var(--ui-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .consequence-item {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
  }

  .nodes-list {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    flex-wrap: wrap;
  }

  .node-link-btn {
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-accent);
    transition: background-color 0.1s ease, border-color 0.1s ease;
  }

  .node-link-btn:hover {
    background-color: var(--ui-accent-subtle);
    border-color: var(--ui-accent);
  }

  .node-chip {
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }
</style>
