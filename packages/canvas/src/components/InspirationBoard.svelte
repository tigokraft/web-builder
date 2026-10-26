<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import type { Inspiration, CanvasFrame } from "../lib/types";
  import Canvas from "./Canvas.svelte";
  import InspirationCard from "./InspirationCard.svelte";

  let items = $derived<Inspiration[]>(
    store.state?.project?.inspiration ?? []
  );

  let itemMap = $derived(new Map<string, Inspiration>(items.map((it) => [it.id, it])));

  function getHost(item: Inspiration): string {
    if (item.kind !== "url") {
      return item.source;
    }
    try {
      const src =
        item.source.startsWith("http://") || item.source.startsWith("https://")
          ? item.source
          : `https://${item.source}`;
      const u = new URL(src);
      return u.hostname.replace(/^www\./, "");
    } catch {
      return item.source;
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

  let frames = $derived<CanvasFrame[]>(
    items.map((item, idx) => ({
      id: item.id,
      kind: "inspiration",
      title: `${getHost(item)} · ${formatStatus(item.status)}`,
      x: idx * (560 + 64),
      y: 0,
      width: 560,
      height: 700,
    }))
  );
</script>

<div class="board-container">
  <Canvas {frames}>
    {#snippet header(frame)}
      {@const item = itemMap.get(frame.id)}
      {#if item}
        <div class="frame-header-row">
          <span class="host-title">{getHost(item)}</span>
          <span
            class="status-chip"
            class:is-pending={item.status === "pending"}
            class:is-failed={item.status === "failed"}
            class:is-captured={item.status === "captured" || !item.status}
          >
            {formatStatus(item.status)}
          </span>
        </div>
      {:else}
        {frame.title}
      {/if}
    {/snippet}

    {#snippet body(frame)}
      {@const item = itemMap.get(frame.id)}
      {#if item}
        <InspirationCard {item} />
      {/if}
    {/snippet}
  </Canvas>
</div>

<style>
  .board-container {
    width: 100%;
    height: 100%;
    position: relative;
    overflow: hidden;
  }

  .frame-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    gap: var(--ui-space-2);
  }

  .host-title {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status-chip {
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    flex-shrink: 0;
    font-weight: 500;
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }

  .status-chip.is-pending {
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
    border-color: var(--ui-warning);
  }

  .status-chip.is-failed {
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
    border-color: var(--ui-danger);
  }

  .status-chip.is-captured {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }
</style>
