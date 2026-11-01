<script lang="ts">
  import { onMount } from "svelte";
  import { buildComponentDoc } from "@design-agent/rules";
  import { store } from "../lib/canvas-state.svelte";
  import type { Component } from "../lib/types";

  interface ComponentPreviewProps {
    component: Component;
    onheight?: (height: number) => void;
  }

  let { component, onheight }: ComponentPreviewProps = $props();

  let iframeEl = $state<HTMLIFrameElement | null>(null);
  let height = $state<number>(320);
  let lastReportedHeight: number | null = null;

  let cssVars = $derived(store.state?.cssVars ?? "");
  let theme = $derived(store.theme);

  let srcdoc = $derived(
    buildComponentDoc({
      html: component.html,
      states: component.states,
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
      const nextHeight = event.data.height;
      if (nextHeight !== lastReportedHeight) {
        lastReportedHeight = nextHeight;
        height = nextHeight;
        onheight?.(nextHeight);
      }
    }
  }

  onMount(() => {
    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
    };
  });
</script>

<iframe
  bind:this={iframeEl}
  {srcdoc}
  sandbox="allow-scripts"
  title={component.name}
  style:height="{height}px"
  class="preview-iframe"
></iframe>

<style>
  .preview-iframe {
    width: 100%;
    border: none;
    display: block;
    background-color: transparent;
  }
</style>
