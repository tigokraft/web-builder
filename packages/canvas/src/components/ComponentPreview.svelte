<script lang="ts">
  import { onMount } from "svelte";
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

  function escapeHtml(str: string): string {
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  let cssVars = $derived(store.state?.cssVars ?? "");
  let theme = $derived(store.theme);

  let srcdoc = $derived.by(() => {
    const states =
      component.states && component.states.length > 0
        ? component.states
        : ["default"];

    const statesHtml = states
      .map((state) => {
        const safeState = escapeHtml(state);
        return `
        <div class="state-container">
          <div class="state-label">${safeState}</div>
          <div class="state-${safeState}" data-state="${safeState}">
            ${component.html}
          </div>
        </div>
      `;
      })
      .join("\n");

    return `<!DOCTYPE html>
<html data-theme="${theme}">
<head>
  <meta charset="utf-8">
  <style>
    ${cssVars}

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html, body {
      margin: 0;
      padding: 0;
    }

    body {
      background-color: var(--color-bg-base, white);
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    .preview-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 24px;
    }

    .state-container {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .state-label {
      font-size: 11px;
      font-weight: 500;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--color-text-muted, #888888);
      user-select: none;
    }
  </style>
</head>
<body data-theme="${theme}">
  <div class="preview-grid">
    ${statesHtml}
  </div>
  <script>
    function reportHeight() {
      var h = document.documentElement.scrollHeight || document.body.scrollHeight;
      window.parent.postMessage({ type: 'preview-height', height: h }, '*');
    }
    window.addEventListener('load', reportHeight);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(reportHeight).observe(document.body);
    }
    setTimeout(reportHeight, 50);
  <` + `/script>
</body>
</html>`;
  });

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
