<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import IssueList from "./IssueList.svelte";
  import {
    getCritiqueForTarget,
    getCurrentHashForTarget,
    getCritiqueStatus,
  } from "../lib/types";
  import type { CritiqueTarget, CritiqueStatus, Issue } from "../lib/types";

  interface Props {
    target: CritiqueTarget;
    onClose?: () => void;
  }

  let { target, onClose }: Props = $props();

  let critique = $derived(getCritiqueForTarget(store.state?.critiques, target));
  let currentHash = $derived(
    getCurrentHashForTarget(store.state?.currentHashes, target)
  );
  let status = $derived<CritiqueStatus>(
    getCritiqueStatus(critique, currentHash)
  );

  let targetTitle = $derived.by(() => {
    if (target.kind === "kit") return "Kit critique";
    const screen = store.state?.screens?.find((s) => s.id === target.id);
    return screen ? `${screen.name} critique` : "Screen critique";
  });

  let failedChecks = $derived(
    (critique?.checklist ?? []).filter((item) => !item.pass)
  );

  let targetRenders = $derived.by(() => {
    const renders = store.state?.renders ?? [];
    const effectiveHash = currentHash ?? critique?.hash;
    return renders.filter((r) => {
      const matchKind =
        target.kind === "kit"
          ? r.kind === "kit"
          : r.kind === "screen" && r.id === target.id;
      if (!matchKind) return false;
      if (effectiveHash && r.hash !== effectiveHash) return false;
      return true;
    });
  });

  let layoutIssues = $derived.by(() => {
    const list: Issue[] = [];
    for (const r of targetRenders) {
      if (r.issues) {
        for (const iss of r.issues) {
          list.push(iss);
        }
      }
    }
    return list;
  });

  let renderThumbnails = $derived(
    targetRenders.filter((r) => Boolean(r.url))
  );
</script>

<div class="critique-panel">
  <header class="panel-header">
    <div class="panel-top-row">
      <h2 class="panel-title">{targetTitle}</h2>
      {#if onClose}
        <button
          type="button"
          class="close-btn"
          onclick={onClose}
          aria-label="Close critique panel"
        >
          ×
        </button>
      {/if}
    </div>
    <div class="panel-status-row">
      <span class="status-badge status-{status.toLowerCase()}">{status}</span>
      {#if critique?.hash}
        <span class="hash-tag">
          Critique hash: <code>{critique.hash.slice(0, 8)}</code>
        </span>
      {/if}
      {#if currentHash && currentHash !== critique?.hash}
        <span class="hash-tag">
          Current hash: <code>{currentHash.slice(0, 8)}</code>
        </span>
      {/if}
    </div>
  </header>

  <div class="panel-content">
    {#if !critique && layoutIssues.length === 0 && renderThumbnails.length === 0}
      <div class="empty-state">
        <p class="empty-text">No critique or renders available.</p>
      </div>
    {:else}
      {#if critique?.strengths && critique.strengths.length > 0}
        <section class="section">
          <h3 class="section-title">Strengths</h3>
          <ul class="bullet-list">
            {#each critique.strengths as item, idx (idx)}
              <li class="bullet-item">{item}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if critique?.weaknesses && critique.weaknesses.length > 0}
        <section class="section">
          <h3 class="section-title">Weaknesses</h3>
          <ul class="bullet-list">
            {#each critique.weaknesses as item, idx (idx)}
              <li class="bullet-item">{item}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if failedChecks.length > 0}
        <section class="section">
          <h3 class="section-title failed-title">
            Failed checks ({failedChecks.length})
          </h3>
          <div class="failed-list">
            {#each failedChecks as item (item.id)}
              <div class="failed-card">
                <div class="failed-id">{item.id}</div>
                {#if item.evidence}
                  <p class="failed-evidence">{item.evidence}</p>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}

      {#if critique?.fixes && critique.fixes.length > 0}
        <section class="section">
          <h3 class="section-title">Fixes</h3>
          <ul class="bullet-list">
            {#each critique.fixes as fix, idx (idx)}
              <li class="bullet-item">{fix}</li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if critique?.rationale && critique.rationale.length > 0}
        <section class="section">
          <h3 class="section-title">Rationale</h3>
          <div class="rationale-list">
            {#each critique.rationale as item, idx (idx)}
              <div class="rationale-card">
                <div class="rationale-decision">{item.decision}</div>
                <div class="rationale-row">
                  <span class="rationale-label">Why:</span>
                  <span class="rationale-val">{item.why}</span>
                </div>
                {#if item.rejected}
                  <div class="rationale-row">
                    <span class="rationale-label">Rejected:</span>
                    <span class="rationale-val">{item.rejected}</span>
                  </div>
                {/if}
                {#if item.tradeoff}
                  <div class="rationale-row">
                    <span class="rationale-label">Tradeoff:</span>
                    <span class="rationale-val">{item.tradeoff}</span>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}

      {#if layoutIssues.length > 0}
        <section class="section">
          <h3 class="section-title layout-title">
            Layout issues ({layoutIssues.length})
          </h3>
          <IssueList issues={layoutIssues} />
        </section>
      {/if}

      {#if renderThumbnails.length > 0}
        <section class="section">
          <h3 class="section-title">Renders</h3>
          <div class="renders-grid">
            {#each renderThumbnails as render, idx (render.file ?? render.url ?? idx)}
              <a
                class="render-card"
                href={render.url}
                target="_blank"
                rel="noopener noreferrer"
                title="Open render full size in new tab"
              >
                <div class="render-thumb-wrap">
                  <img
                    src={render.url}
                    alt="Render {render.viewport ?? ''} {render.theme ?? ''}"
                    class="render-thumb"
                    loading="lazy"
                  />
                </div>
                <div class="render-labels">
                  {#if render.viewport}
                    <span class="render-chip">{render.viewport}</span>
                  {/if}
                  {#if render.theme}
                    <span class="render-chip">{render.theme}</span>
                  {/if}
                </div>
              </a>
            {/each}
          </div>
        </section>
      {/if}
    {/if}
  </div>
</div>

<style>
  .critique-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    background-color: var(--ui-surface);
    overflow: hidden;
  }

  .panel-header {
    padding: var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    flex-shrink: 0;
  }

  .panel-top-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .panel-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .close-btn {
    border: none;
    background: transparent;
    font-size: var(--ui-font-size-lg);
    line-height: 1;
    color: var(--ui-text-muted);
    cursor: pointer;
    padding: 0 var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
  }

  .close-btn:hover {
    color: var(--ui-text);
    background-color: var(--ui-surface-hover);
  }

  .panel-status-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    flex-wrap: wrap;
  }

  .status-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
  }

  .status-badge.status-current {
    border-color: var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .status-badge.status-stale {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .status-badge.status-missing {
    border-color: var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .hash-tag {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .hash-tag code {
    padding: 1px 3px;
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
  }

  .panel-content {
    flex: 1;
    overflow-y: auto;
    padding: var(--ui-space-3);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
  }

  .empty-state {
    padding: var(--ui-space-4) 0;
  }

  .empty-text {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    margin: 0;
  }

  .section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--ui-text-muted);
  }

  .failed-title {
    color: var(--ui-danger-text);
  }

  .layout-title {
    color: var(--ui-warning-text);
  }

  .bullet-list {
    margin: 0;
    padding-left: var(--ui-space-3);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .bullet-item {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
  }

  .failed-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .failed-card {
    padding: var(--ui-space-2);
    border: 1px solid var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    border-radius: var(--ui-radius-sm);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .failed-id {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    color: var(--ui-danger-text);
  }

  .failed-evidence {
    margin: 0;
    font-size: var(--ui-font-size-xs);
    line-height: var(--ui-line-height);
    color: var(--ui-text);
  }

  .rationale-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .rationale-card {
    padding: var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .rationale-decision {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .rationale-row {
    font-size: var(--ui-font-size-xs);
    line-height: var(--ui-line-height);
    display: flex;
    gap: var(--ui-space-1);
  }

  .rationale-label {
    color: var(--ui-text-muted);
    flex-shrink: 0;
  }

  .rationale-val {
    color: var(--ui-text);
  }

  .renders-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: var(--ui-space-2);
  }

  .render-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface);
    padding: var(--ui-space-1);
    text-decoration: none;
    color: inherit;
    transition: border-color 0.1s ease;
  }

  .render-card:hover {
    border-color: var(--ui-border-strong);
  }

  .render-thumb-wrap {
    width: 100%;
    aspect-ratio: 16 / 10;
    overflow: hidden;
    background-color: var(--ui-surface-hover);
    border-radius: var(--ui-radius-sm);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .render-thumb {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }

  .render-labels {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-wrap: wrap;
  }

  .render-chip {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 1px 4px;
  }
</style>
