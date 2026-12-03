<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import { flattenTokens } from "../lib/types";
  import { inspirationLabel } from "../lib/regions";
  import { customCount, iconCards } from "../lib/icons";

  let tokenCount = $derived(
    store.state?.tokens ? flattenTokens(store.state.tokens).length : 0
  );
  let inspirationCount = $derived(
    store.state?.project?.inspiration?.length ?? 0
  );
  let kitCount = $derived(store.state?.components?.length ?? 0);
  let screensCount = $derived(store.state?.screens?.length ?? 0);
  let branchesCount = $derived(store.state?.branches?.length ?? 0);
  let decisionsCount = $derived(store.state?.decisions?.length ?? 0);

  function openGuardrails() {
    store.setView("guardrails");
    store.select(null);
  }

  function openFonts() {
    store.setView("fonts");
    store.select(null);
  }

  function openInspiration() {
    store.setView("inspiration");
    store.select(null);
  }

  let iconCount = $derived(iconCards(store.state?.icons).length);
  let customIconCount = $derived(customCount(store.state?.icons));

  function openIcons() {
    store.setView("icons");
    store.select(null);
  }

  function openTokens() {
    store.setView("tokens");
    store.select(null);
  }

  function openKit() {
    store.setView("kit");
    store.select(null);
  }

  function openScreens() {
    store.setView("screens");
    store.select(null);
  }

  function openBranches() {
    store.setView("branches");
    store.select(null);
  }

  function openDecisions() {
    store.setView("decisions");
    store.select(null);
  }

  function selectComponent(id: string) {
    store.setView("kit");
    store.select({ kind: "component", id });
  }

  function selectScreen(id: string) {
    store.setView("screens");
    store.select({ kind: "screen", id });
  }

  function selectInspiration(id: string) {
    store.setView("inspiration");
    store.select({ kind: "inspiration", id });
  }

  let fontsStatus = $derived(store.state?.fontsStatus ?? "none");

  function formatFontsStatus(status: string): string {
    switch (status) {
      case "approved":
        return "Approved";
      case "unreviewed":
        return "Unreviewed";
      case "changed":
        return "Changed";
      case "changes-requested":
        return "Changes requested";
      default:
        return "";
    }
  }

  function formatStatus(status?: string): string {
    switch (status) {
      case "pending":
        return "Capturing";
      case "captured":
        return "Captured";
      case "failed":
        return "Failed";
      default:
        return status
          ? status.charAt(0).toUpperCase() + status.slice(1)
          : "Captured";
    }
  }
</script>

<aside class="sidebar">
  <nav class="sections">
    <!-- Guardrails -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "guardrails" && !store.selection}
        onclick={openGuardrails}
      >
        <span class="section-title">Guardrails</span>
      </button>
    </div>

    <!-- Inspiration -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "inspiration" && !store.selection}
        onclick={openInspiration}
      >
        <span class="section-title">Inspiration</span>
        <span class="count-badge">{inspirationCount}</span>
      </button>

      {#if (store.state?.project?.inspiration?.length ?? 0) > 0}
        <div class="sub-list">
          {#each store.state?.project?.inspiration ?? [] as item (item.id)}
            <button
              class="sub-item"
              class:selected={store.view === "inspiration" &&
                store.selection?.kind === "inspiration" &&
                store.selection.id === item.id}
              onclick={() => selectInspiration(item.id)}
            >
              <span class="item-name">{inspirationLabel(item, store.state?.project?.inspiration ?? [])}</span>
              <span
                class="status-tag"
                class:is-pending={item.status === "pending"}
                class:is-failed={item.status === "failed"}
              >
                {formatStatus(item.status)}
              </span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Fonts -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "fonts" && !store.selection}
        onclick={openFonts}
      >
        <span class="section-title">Fonts</span>
        {#if fontsStatus !== "none"}
          <span
            class="status-tag"
            class:is-pending={fontsStatus === "changed" ||
              fontsStatus === "unreviewed"}
            class:is-failed={fontsStatus === "changes-requested"}
          >
            {formatFontsStatus(fontsStatus)}
          </span>
        {/if}
      </button>
    </div>

    <!-- Icons -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "icons" && !store.selection}
        onclick={openIcons}
      >
        <span class="section-title">Icons</span>
        {#if store.state?.iconLicenseRequest}
          <span class="status-tag is-pending" title="An icon set license waits for your approval">license</span>
        {/if}
        {#if customIconCount > 0}
          <span class="status-tag is-pending" title="Custom icons to review">
            {customIconCount} custom
          </span>
        {/if}
        <span class="count-badge">{iconCount}</span>
      </button>
    </div>

    <!-- Tokens -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "tokens" && !store.selection}
        onclick={openTokens}
      >
        <span class="section-title">Tokens</span>
        <span class="count-badge">{tokenCount}</span>
      </button>
    </div>

    <!-- Kit -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "kit" && !store.selection}
        onclick={openKit}
      >
        <span class="section-title">Kit</span>
        <span class="count-badge">{kitCount}</span>
      </button>

      {#if (store.state?.components?.length ?? 0) > 0}
        <div class="sub-list">
          {#each store.state?.components ?? [] as comp (comp.id)}
            <button
              class="sub-item"
              class:selected={store.view === "kit" &&
                store.selection?.kind === "component" &&
                store.selection.id === comp.id}
              onclick={() => selectComponent(comp.id)}
            >
              <span class="item-name">{comp.name}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    <!-- Screens -->
    <div class="section">
      <button
        class="section-header"
        class:active={store.view === "screens" && !store.selection}
        onclick={openScreens}
      >
        <span class="section-title">Screens</span>
        <span class="count-badge">{screensCount}</span>
      </button>

      {#if (store.state?.screens?.length ?? 0) > 0}
        <div class="sub-list">
          {#each store.state?.screens ?? [] as screen (screen.id)}
            <button
              class="sub-item"
              class:selected={store.view === "screens" &&
                store.selection?.kind === "screen" &&
                store.selection.id === screen.id}
              onclick={() => selectScreen(screen.id)}
            >
              <span class="item-name">{screen.name}</span>
            </button>
          {/each}
        </div>
      {/if}
    </div>

    {#if branchesCount > 0}
      <!-- Branches -->
      <div class="section">
        <button
          class="section-header"
          class:active={store.view === "branches" && !store.selection}
          onclick={openBranches}
        >
          <span class="section-title">Branches</span>
          <span class="count-badge">{branchesCount}</span>
        </button>
      </div>
    {/if}

    {#if decisionsCount > 0}
      <!-- Decisions -->
      <div class="section">
        <button
          class="section-header"
          class:active={store.view === "decisions" && !store.selection}
          onclick={openDecisions}
        >
          <span class="section-title">Decisions</span>
          <span class="count-badge">{decisionsCount}</span>
        </button>
      </div>
    {/if}
  </nav>
</aside>

<style>
  .sidebar {
    width: 240px;
    height: 100%;
    border-right: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .sections {
    padding: var(--ui-space-2) var(--ui-space-2);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .section {
    display: flex;
    flex-direction: column;
  }

  .section-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    padding: var(--ui-space-2) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    text-align: left;
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .section-header:hover {
    background-color: var(--ui-surface-hover);
  }

  .section-header.active {
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
    font-weight: 600;
  }

  .section-title {
    font-size: var(--ui-font-size-base);
  }

  .count-badge {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface-hover);
    min-width: 18px;
    text-align: center;
  }

  .section-header.active .count-badge {
    background-color: var(--ui-surface);
    color: var(--ui-accent);
  }

  .sub-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-left: var(--ui-space-3);
    margin: var(--ui-space-1) 0;
  }

  .sub-item {
    display: flex;
    align-items: center;
    width: 100%;
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    text-align: left;
    color: var(--ui-text);
    font-size: var(--ui-font-size-sm);
    transition: background-color 0.1s ease;
  }

  .sub-item:hover {
    background-color: var(--ui-surface-hover);
  }

  .sub-item.selected {
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
    font-weight: 500;
  }

  .item-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status-tag {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    margin-left: auto;
    padding-left: var(--ui-space-1);
    flex-shrink: 0;
  }

  .status-tag.is-pending {
    color: var(--ui-warning-text);
  }

  .status-tag.is-failed {
    color: var(--ui-danger-text);
  }
</style>
