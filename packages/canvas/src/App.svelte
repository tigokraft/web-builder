<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "./lib/canvas-state.svelte";
  import Sidebar from "./components/Sidebar.svelte";
  import TokenSheet from "./components/TokenSheet.svelte";
  import GuardrailsPanel from "./components/GuardrailsPanel.svelte";
  import FontSpecimen from "./components/FontSpecimen.svelte";
  import IconSheet from "./components/IconSheet.svelte";
  import CritiquePanel from "./components/CritiquePanel.svelte";
  import Canvas from "./components/Canvas.svelte";
  import ComponentPreview from "./components/ComponentPreview.svelte";
  import ScreenPreview from "./components/ScreenPreview.svelte";
  import BranchCompare from "./components/BranchCompare.svelte";
  import DecisionsPanel from "./components/DecisionsPanel.svelte";
  import InspirationBoard from "./components/InspirationBoard.svelte";
  import CommentPanel from "./components/CommentPanel.svelte";
  import CommentPins from "./components/CommentPins.svelte";
  import ReviewBar from "./components/ReviewBar.svelte";
  import Composer from "./components/Composer.svelte";
  import { computeKitFrames } from "./lib/layout";
  import { FONTS_STYLESHEET } from "./lib/fonts";
  import {
    getCritiqueForTarget,
    getCurrentHashForTarget,
    getCritiqueStatus,
  } from "./lib/types";
  import type {
    CanvasFrame,
    CommentTarget,
    CommentTargetKind,
    CritiqueStatus,
  } from "./lib/types";

  let composerState = $state<{
    target: CommentTarget;
    screenX: number;
    screenY: number;
  } | null>(null);

  let issues = $derived([
    ...(store.state?.validation?.tokens?.issues ?? []),
    ...(store.state?.validation?.components?.issues ?? []),
  ]);

  let kitCritique = $derived(
    getCritiqueForTarget(store.state?.critiques, { kind: "kit" })
  );
  let kitCurrentHash = $derived(
    getCurrentHashForTarget(store.state?.currentHashes, { kind: "kit" })
  );
  let kitCritiqueStatus = $derived<CritiqueStatus>(
    getCritiqueStatus(kitCritique, kitCurrentHash)
  );

  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );

  function handleWindowClick(e: MouseEvent): void {
    if (!store.commentMode) return;
    if ((e.target as HTMLElement).closest(".composer-card")) {
      return;
    }
    const targetEl = (e.target as HTMLElement).closest(
      "[data-target-kind][data-target-id]"
    ) as HTMLElement | null;
    if (!targetEl) return;

    const kind = targetEl.getAttribute(
      "data-target-kind"
    ) as CommentTargetKind;
    const id = targetEl.getAttribute("data-target-id");
    if (!kind || !id) return;

    e.preventDefault();
    e.stopPropagation();

    const rect = targetEl.getBoundingClientRect();
    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const x = Math.min(100, Math.max(0, Math.round(rawX * 100) / 100));
    const y = Math.min(100, Math.max(0, Math.round(rawY * 100) / 100));

    composerState = {
      target: { kind, id, x, y },
      screenX: e.clientX,
      screenY: e.clientY,
    };
  }

  function handleGlobalKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement)?.tagName;
    const isInput =
      tag === "INPUT" ||
      tag === "TEXTAREA" ||
      (e.target as HTMLElement)?.isContentEditable;

    if (e.key === "Escape") {
      if (composerState) {
        composerState = null;
        e.preventDefault();
      } else if (store.commentMode) {
        store.setCommentMode(false);
        e.preventDefault();
      }
      return;
    }

    if (
      !isInput &&
      (e.key === "c" || e.key === "C") &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey
    ) {
      e.preventDefault();
      store.toggleCommentMode();
    }
  }

  onMount(() => {
    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("click", handleWindowClick, { capture: true });
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("click", handleWindowClick, {
        capture: true,
      });
    };
  });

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

  let measuredHeights = $state<Record<string, number>>({});

  function handlePreviewHeight(id: string, height: number): void {
    if (measuredHeights[id] !== height) {
      measuredHeights = {
        ...measuredHeights,
        [id]: height,
      };
    }
  }

  let kitFrames = $derived<CanvasFrame[]>(
    computeKitFrames(store.state?.components ?? [], measuredHeights)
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
      (store.view === "screens" && (store.state?.screens?.length ?? 0) > 0) ||
      (store.view === "inspiration" &&
        (store.state?.project?.inspiration?.length ?? 0) > 0)
  );
</script>

<svelte:head>
  {#if store.state?.fonts}
    <link
      rel="stylesheet"
      href="{FONTS_STYLESHEET}?v={encodeURIComponent(store.state.fonts.setAt)}"
    />
  {/if}
</svelte:head>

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
        class="comment-toggle"
        class:active={store.commentMode}
        onclick={() => store.toggleCommentMode()}
        title="Toggle comment mode (C)"
      >
        Comment
      </button>

      <button
        class="validation-btn"
        class:has-errors={errorCount > 0}
        class:has-warnings={warningCount > 0 && errorCount === 0}
        onclick={() => store.togglePanel("issues")}
      >
        {#if errorCount === 0 && warningCount === 0}
          <span class="val-text">0 issues</span>
        {:else}
          <span class="val-text"
            >{errorCount} {errorCount === 1 ? "error" : "errors"}, {warningCount} {warningCount === 1 ? "warning" : "warnings"}</span
          >
        {/if}
      </button>
    </div>
  </header>

  <div class="body">
    <Sidebar />

    <main
      class="main-area"
      class:canvas-view={isCanvasView}
      class:comment-mode={store.commentMode}
    >
      {#if store.loading && !store.state}
        <div class="empty-state">
          <p class="empty-text">Loading...</p>
        </div>
      {:else if store.error}
        <div class="empty-state">
          <p class="empty-text error-text">{store.error}</p>
        </div>
      {:else if store.view === "guardrails"}
        <GuardrailsPanel />
      {:else if store.view === "fonts"}
        <FontSpecimen />
      {:else if store.view === "icons"}
        <IconSheet />
      {:else if store.view === "tokens"}
        <TokenSheet />
      {:else if store.view === "kit"}
        {#if (store.state?.components?.length ?? 0) === 0}
          <div class="empty-state">
            <p class="empty-text">Kit appears here after the agent adds components</p>
          </div>
        {:else}
          <div class="view-header" data-target-kind="kit" data-target-id="kit">
            <div class="view-header-left">
              <span class="view-header-title">Kit</span>
              <button
                type="button"
                class="critique-chip critique-chip-{kitCritiqueStatus.toLowerCase()}"
                onclick={() => store.openCritique({ kind: "kit" })}
                title="Open kit critique ({kitCritiqueStatus})"
              >
                Critique: {kitCritiqueStatus}
              </button>
            </div>
          </div>
          <Canvas frames={kitFrames}>
            {#snippet body(frame)}
              {@const comp = componentMap.get(frame.id)}
              {#if comp}
                <ComponentPreview
                  component={comp}
                  onheight={(h) => handlePreviewHeight(comp.id, h)}
                />
              {/if}
            {/snippet}
          </Canvas>
        {/if}
      {:else if store.view === "inspiration"}
        {#if (store.state?.project?.inspiration?.length ?? 0) === 0}
          <div class="empty-state">
            <p class="empty-text">Inspiration appears here after the agent adds moodboard items</p>
          </div>
        {:else}
          <InspirationBoard />
        {/if}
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
      {:else if store.view === "branches"}
        <BranchCompare />
      {:else if store.view === "decisions"}
        <DecisionsPanel />
      {/if}
    </main>

    {#if store.activeCritiqueTarget}
      <aside class="panel critique-side-panel" aria-label="Critique panel">
        <CritiquePanel
          target={store.activeCritiqueTarget}
          onClose={() => store.closeCritique()}
        />
      </aside>
    {:else if store.rightPanelOpen}
      <aside class="panel" aria-label="Comments and issues panel">
        <CommentPanel {issues} onClose={() => store.closePanel()} />
      </aside>
    {/if}
  </div>

  <CommentPins />

  {#if composerState}
    <Composer
      target={composerState.target}
      x={composerState.screenX}
      y={composerState.screenY}
      onClose={() => (composerState = null)}
    />
  {/if}

  <ReviewBar />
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

  .comment-toggle {
    font-size: var(--ui-font-size-sm);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
    transition: background-color 0.1s ease, border-color 0.1s ease;
  }

  .comment-toggle:hover {
    background-color: var(--ui-surface-hover);
  }

  .comment-toggle.active {
    background-color: var(--ui-accent-subtle);
    color: var(--ui-accent);
    border-color: var(--ui-accent);
    font-weight: 500;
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

  .main-area.comment-mode {
    cursor: crosshair;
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
    width: 320px;
    border-left: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .panel.critique-side-panel {
    width: 360px;
  }

  .view-header {
    height: 36px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 var(--ui-space-3);
    border-bottom: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    flex-shrink: 0;
  }

  .view-header-left {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .view-header-title {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .critique-chip {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
    cursor: pointer;
    line-height: 1.4;
    white-space: nowrap;
    transition: background-color 0.1s ease, border-color 0.1s ease;
  }

  .critique-chip:hover {
    background-color: var(--ui-surface-hover);
  }

  .critique-chip-current {
    border-color: var(--ui-border-strong);
    color: var(--ui-text);
    background-color: var(--ui-surface-hover);
  }

  .critique-chip-stale {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .critique-chip-missing {
    border-color: var(--ui-border);
    color: var(--ui-text-muted);
    background-color: var(--ui-surface);
  }
</style>
