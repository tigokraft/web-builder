///<reference types="svelte" />
;
import { onMount } from "svelte";
import { store } from "../lib/canvas-state.svelte";
import type { Screen } from "../lib/types";
;

  interface ScreenPreviewProps {
    screen: Screen;
  };function $$render() {

  
  
  


  let { screen }: ScreenPreviewProps = $props();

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

  let cssVars = $derived(store.state?.cssVars ?? "");
  let theme = $derived(store.theme);

  let srcdoc = $derived(
    `<!DOCTYPE html>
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
      min-height: 100%;
    }

    body {
      background-color: var(--color-bg-base, white);
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
  </style>
</head>
<body data-theme="${theme}">
  ${screen.html}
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
</html>`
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
;
async () => {

if(screen.previewUrl){
   { svelteHTML.createElement("iframe", {           "src":screen.previewUrl,"sandbox":`allow-scripts allow-same-origin allow-forms`,"title":screen.name,"class":`screen-iframe`,});__sveltets_2_ensureType(String, Number, `${deviceSize.width} `);__sveltets_2_ensureType(String, Number, `${deviceSize.height} `); }
}else{
   { const $$_iframe0 = svelteHTML.createElement("iframe", {           srcdoc,"sandbox":`allow-scripts`,"title":screen.name,"class":`screen-iframe`,});iframeEl = $$_iframe0;__sveltets_2_ensureType(String, Number, `${deviceSize.width} `);__sveltets_2_ensureType(String, Number, `${height} `); }
}


};
return { props: {} as any as ScreenPreviewProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const ScreenPreview__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type ScreenPreview__SvelteComponent_ = ReturnType<typeof ScreenPreview__SvelteComponent_>;
/*Ωignore_endΩ*/export default ScreenPreview__SvelteComponent_;