<script lang="ts">
  import { onMount } from "svelte";
  import { buildScreenDoc } from "@design-agent/rules";
  import { store } from "../lib/canvas-state.svelte";
  import type { Screen } from "../lib/types";

  interface ScreenPreviewProps {
    screen: Screen;
    cssVarsOverride?: string;
    label?: string;
  }

  let { screen, cssVarsOverride, label }: ScreenPreviewProps = $props();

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

  let iframeEl = $state<HTMLIFrameElement | null>(null);
  let height = $state<number>(900);

  $effect(() => {
    height = deviceSize.height;
  });

  let cssVars = $derived(cssVarsOverride ?? store.state?.cssVars ?? "");
  let theme = $derived(store.theme);

  let srcdoc = $derived(
    buildScreenDoc({
      html: screen.html,
      title: screen.name,
      cssVars,
      theme,
    })
  );

  function handleMessage(event: MessageEvent) {
    if (!iframeEl || event.source !== iframeEl.contentWindow) {
      return;
    }
    if (
      event.data &&
      typeof event.data === "object" &&
      typeof event.data.height === "number" &&
      event.data.height > 0
    ) {
      height = Math.max(deviceSize.height, event.data.height);
    }
  }

  onMount(() => {
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  });
</script>

{#if label}
  <div class="preview-label">{label}</div>
{/if}

{#if screen.previewUrl}
  <iframe
    src={screen.previewUrl}
    sandbox="allow-scripts allow-same-origin allow-forms"
    title={screen.name}
    style:width="{deviceSize.width}px"
    style:height="{deviceSize.height}px"
    class="screen-iframe"
  ></iframe>
{:else}
  <iframe
    bind:this={iframeEl}
    {srcdoc}
    sandbox="allow-scripts"
    title={screen.name}
    style:width="{deviceSize.width}px"
    style:height="{height}px"
    class="screen-iframe"
  ></iframe>
{/if}

<style>
  .preview-label {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    color: var(--ui-text-muted);
    margin-bottom: var(--ui-space-1);
  }

  .screen-iframe {
    border: none;
    display: block;
    background-color: var(--ui-surface);
  }
</style>
