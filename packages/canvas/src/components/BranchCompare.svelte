<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import { columnsFor, formatProbability } from "../lib/branches";
  import ScreenPreview from "./ScreenPreview.svelte";

  let branches = $derived(store.state?.branches ?? []);
  let screens = $derived(store.state?.screens ?? []);
  let columns = $derived(columnsFor(store.state));

  let selectedScreenId = $state<string | null>(null);
  let selectedScreen = $derived(
    screens.find((s) => s.id === selectedScreenId) ?? screens[0] ?? null
  );

  function handleScreenChange(event: Event): void {
    const target = event.currentTarget as HTMLSelectElement;
    selectedScreenId = target.value || null;
  }
</script>

{#if branches.length < 1}
  <div class="empty-state">
    <p class="empty-text">Branches appear here after the agent calls branch_fork</p>
  </div>
{:else}
  <div class="branch-compare">
    <header class="compare-header">
      <div class="compare-title-group">
        <h2 class="compare-title">Branches</h2>
        <span class="compare-count">{branches.length}</span>
      </div>

      {#if screens.length > 0}
        <label class="screen-picker">
          <span class="picker-label">Screen</span>
          <select
            class="screen-select"
            value={selectedScreen?.id ?? ""}
            onchange={handleScreenChange}
          >
            {#each screens as screen (screen.id)}
              <option value={screen.id}>{screen.name}</option>
            {/each}
          </select>
        </label>
      {/if}
    </header>

    {#if !selectedScreen}
      <div class="empty-state">
        <p class="empty-text">Screens appear here after the agent adds screens</p>
      </div>
    {:else}
      <div class="columns-scroll">
        {#each columns as col (col.id)}
          <section class="branch-column" class:is-current={col.isCurrent}>
            <header class="column-header">
              <div class="column-title-row">
                <h3 class="column-label">{col.label}</h3>
                {#if col.isCurrent}
                  <span class="column-badge is-live">Live tokens</span>
                {:else if col.probability !== null}
                  <span class="column-badge">{formatProbability(col.probability)}</span>
                {/if}
              </div>
              {#if col.rationale}
                <p class="column-rationale" title={col.rationale}>{col.rationale}</p>
              {/if}
            </header>

            <div class="column-preview">
              <ScreenPreview
                screen={selectedScreen}
                cssVarsOverride={col.isCurrent ? undefined : col.cssVars}
              />
            </div>
          </section>
        {/each}
      </div>
    {/if}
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

  .branch-compare {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    min-width: 0;
  }

  .compare-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-3);
    padding: var(--ui-space-2) var(--ui-space-4);
    border-bottom: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
  }

  .compare-title-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .compare-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .compare-count {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    min-width: 18px;
    text-align: center;
  }

  .screen-picker {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .picker-label {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .screen-select {
    font-family: inherit;
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: var(--ui-space-1) var(--ui-space-2);
  }

  .columns-scroll {
    display: flex;
    flex-direction: row;
    align-items: flex-start;
    gap: var(--ui-space-4);
    padding: var(--ui-space-4);
    overflow-x: auto;
    flex: 1;
  }

  .branch-column {
    flex: 0 0 auto;
    display: flex;
    flex-direction: column;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background-color: var(--ui-surface);
    overflow: hidden;
  }

  .branch-column.is-current {
    border-color: var(--ui-border-strong);
  }

  .column-header {
    padding: var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    background-color: var(--ui-surface);
  }

  .column-title-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .column-label {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .column-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    color: var(--ui-text-muted);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 1px var(--ui-space-1);
    white-space: nowrap;
  }

  .column-badge.is-live {
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
    border-color: var(--ui-accent);
  }

  .column-rationale {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow: hidden;
  }

  .column-preview {
    background-color: var(--ui-bg);
  }
</style>
