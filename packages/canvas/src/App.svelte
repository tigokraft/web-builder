<script lang="ts">
  import { store } from "./lib/canvas-state.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import TokenSheet from "./components/TokenSheet.svelte";
  import IssueList from "./components/IssueList.svelte";
  import Canvas from "./components/Canvas.svelte";
  import ComponentPreview from "./components/ComponentPreview.svelte";
  import ScreenPreview from "./components/ScreenPreview.svelte";
  import type { CanvasFrame } from "./lib/types";

  let showIssues = $state(false);

  let issues = $derived([
    ...(store.state?.validation?.tokens?.issues ?? []),
    ...(store.state?.validation?.components?.issues ?? []),
  ]);

  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );

  function toggleIssues() {
    showIssues = !showIssues;
  }

  const PLATFORM_SIZES: Record<string, { width: number; height: number }> = {
    ios: { width: 393, height: 852 },
    android: { width: 412, height: 915 },
    web: { width: 1440, height: 900 },
    desktop: { width: 1280, height: 800 },
  };

  let deviceSize = $derived.by(() => {
    const platforms = store.state?.project?.platforms ?? [];
    for (const p of platforms) {
      const size = PLATFORM_SIZES[p];
      if (size) return size;
    }
    return PLATFORM_SIZES.web!;
  });

  let kitFrames = $derived<CanvasFrame[]>(
    (store.state?.components ?? []).map((comp, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      return {
        id: comp.id,
        kind: "component",
        title: comp.name,
        x: col * (360 + 48),
        y: row * (320 + 48),
        width: 360,
        height: 320,
      };
    })
  );

  let screenFrames = $derived<CanvasFrame[]>(
    (store.state?.screens ?? []).map((screen, idx) => ({
      id: screen.id,
      kind: "screen",
      title: screen.name,
      x: idx * (deviceSize.width + 96),
      y: 0,
      width: deviceSize.width,
      height: deviceSize.height,
    }))
  );

  let componentMap = $derived(
    new Map((store.state?.components ?? []).map((c) => [c.id, c]))
  );

  let screenMap = $derived(
    new Map((store.state?.screens ?? []).map((s) => [s.id, s]))
  );

  let isCanvasView = $derived(
    (store.view === "kit" && (store.state?.components?.length ?? 0) > 0) ||
      (store.view === "screens" && (store.state?.screens?.length ?? 0) > 0)
  );
</script>

<div class="shell">
  <header class="top-bar">
    <div class="top-left">
      <h1 class="project-name">
        {store.state?.project?.name ?? "Design canvas"}
      </h1>
      {#if store.state?.project?.stage}
        <span class="stage-chip">{store.state.project.stage}</span>
      {/if}
      <div class="platforms">
        {#each store.state?.project?.platforms ?? [] as platform (platform)}
          <span class="platform-chip">{platform}</span>
        {/each}
      </div>
    </div>

    <div class="top-right">
      <button
        class="preview-toggle"
        onclick={() => store.toggleTheme()}
        title="Toggle preview theme"
      >
        Preview: {store.theme}
      </button>

      <button
        class="validation-btn"
        class:has-errors={errorCount > 0}
        class:has-warnings={warningCount > 0 && errorCount === 0}
        onclick={toggleIssues}
      >
        {#if errorCount === 0 && warningCount === 0}
          <span class="val-text">0 issues</span>
        {:else}
          <span class="val-text">{errorCount} errors, {warningCount} warnings</span>
        {/if}
      </button>
    </div>
  </header>

  <div class="body">
    <Sidebar />

    <main class="main-area" class:canvas-view={isCanvasView}>
      {#if store.loading && !store.state}
        <div class="empty-state">
          <p class="empty-text">Loading...</p>
        </div>
      {:else if store.error}
        <div class="empty-state">
          <p class="empty-text error-text">{store.error}</p>
        </div>
      {:else if store.view === "tokens"}
        <TokenSheet />
      {:else if store.view === "kit"}
        {#if (store.state?.components?.length ?? 0) === 0}
          <div class="empty-state">
            <p class="empty-text">Kit appears here after the agent adds components</p>
          </div>
        {:else}
          <Canvas frames={kitFrames}>
            {#snippet body(frame)}
              {@const comp = componentMap.get(frame.id)}
              {#if comp}
                <ComponentPreview component={comp} />
              {/if}
            {/snippet}
          </Canvas>
        {/if}
      {:else if store.view === "inspiration"}
        <div class="empty-state">
          <p class="empty-text">Inspiration appears here after the agent adds moodboard items</p>
        </div>
      {:else if store.view === "screens"}
        {#if (store.state?.screens?.length ?? 0) === 0}
          <div class="empty-state">
            <p class="empty-text">Screens appear here after the agent adds screens</p>
          </div>
        {:else}
          <Canvas frames={screenFrames}>
            {#snippet body(frame)}
              {@const screen = screenMap.get(frame.id)}
              {#if screen}
                <ScreenPreview {screen} />
              {/if}
            {/snippet}
          </Canvas>
        {/if}
      {/if}
    </main>

    <div class="panel">
      {#if showIssues}
        <div class="panel-header">
          <h2 class="panel-title">Validation</h2>
          <button class="panel-close" onclick={() => (showIssues = false)}>
            Close
          </button>
        </div>
        <div class="panel-content">
          <IssueList {issues} />
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .shell {
    display: flex;
    flex-direction: column;
    height: 100vh;
    overflow: hidden;
    background-color: var(--ui-bg);
  }

  .top-bar {
    height: 44px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
    gap: var(--ui-space-3);
  }

  .top-left {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    min-width: 0;
  }

  .project-name {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .stage-chip {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }

  .platforms {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .platform-chip {
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .top-right {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    flex-shrink: 0;
  }

  .preview-toggle {
    font-size: var(--ui-font-size-sm);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .preview-toggle:hover {
    background-color: var(--ui-surface-hover);
  }

  .validation-btn {
    font-size: var(--ui-font-size-sm);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
    transition: background-color 0.1s ease;
  }

  .validation-btn:hover {
    background-color: var(--ui-surface-hover);
  }

  .validation-btn.has-errors {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
    font-weight: 500;
  }

  .validation-btn.has-warnings {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
    font-weight: 500;
  }

  .body {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .main-area {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    background-color: var(--ui-bg);
  }

  .main-area.canvas-view {
    overflow: hidden;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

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

  .error-text {
    color: var(--ui-danger-text);
  }

  .panel {
    width: 300px;
    border-left: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    overflow-y: auto;
  }

  .panel-header {
    height: 40px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
  }

  .panel-title {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .panel-close {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
  }

  .panel-close:hover {
    color: var(--ui-text);
    background-color: var(--ui-surface-hover);
  }

  .panel-content {
    flex: 1;
    overflow-y: auto;
  }
</style>
