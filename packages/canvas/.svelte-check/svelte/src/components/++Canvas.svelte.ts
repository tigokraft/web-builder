///<reference types="svelte" />
;
import { onMount, untrack } from "svelte";
import type { Snippet } from "svelte";
import { store } from "../lib/canvas-state.svelte";
import type { CanvasFrame } from "../lib/types";
import Frame from "./Frame.svelte";
;

  interface CanvasProps {
    frames: CanvasFrame[];
    header?: Snippet<[CanvasFrame]>;
    body?: Snippet<[CanvasFrame]>;
    children?: Snippet<[CanvasFrame]>;
  };function $$render() {

  
  
  
  
  


  let {
    frames = [],
    header: headerSnippet,
    body: bodySnippet,
    children,
  }: CanvasProps = $props();

  let containerEl = $state<HTMLDivElement | null>(null);
  let isSpacePressed = $state(false);
  let isDragging = $state(false);

  let dragStartX = 0;
  let dragStartY = 0;
  let initialX = 0;
  let initialY = 0;

   function fitToContent(padding = 48): void {
    if (!containerEl || frames.length === 0) {
      store.canvasTransform = { x: padding, y: padding, scale: 1 };
      return;
    }
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const f of frames) {
      if (f.x < minX) minX = f.x;
      if (f.y < minY) minY = f.y;
      if (f.x + f.width > maxX) maxX = f.x + f.width;
      if (f.y + f.height > maxY) maxY = f.y + f.height;
    }

    const contentW = maxX - minX;
    const contentH = maxY - minY;

    if (contentW <= 0 || contentH <= 0) {
      store.canvasTransform = { x: padding, y: padding, scale: 1 };
      return;
    }

    const availW = rect.width - padding * 2;
    const availH = rect.height - padding * 2;

    let scale = Math.min(availW / contentW, availH / contentH);
    scale = Math.min(1, Math.max(0.1, scale));
    scale = Math.round(scale * 100) / 100;

    const centerX = minX + contentW / 2;
    const centerY = minY + contentH / 2;

    const x = Math.round(rect.width / 2 - centerX * scale);
    const y = Math.round(rect.height / 2 - centerY * scale);

    store.canvasTransform = { x, y, scale };
  }

  function panToFrame(target: CanvasFrame) {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const scale = store.canvasTransform.scale;
    const frameCenterX = target.x + target.width / 2;
    const frameCenterY = target.y + target.height / 2;

    const targetX = rect.width / 2 - frameCenterX * scale;
    const targetY = rect.height / 2 - frameCenterY * scale;

    store.canvasTransform = {
      x: Math.round(targetX),
      y: Math.round(targetY),
      scale,
    };
  }

  $effect(() => {
    const sel = store.selection;
    if (!sel || !containerEl) return;
    if (sel.source === "canvas") return;

    const targetFrame = frames.find(
      (f) => f.id === sel.id && f.kind === sel.kind
    );
    if (targetFrame) {
      // panToFrame reads and writes canvasTransform; untrack to avoid a loop.
      untrack(() => panToFrame(targetFrame));
    }
  });

  function zoomAround(viewportX: number, viewportY: number, newScale: number) {
    newScale = Math.min(4, Math.max(0.1, newScale));
    const current = store.canvasTransform;
    if (Math.abs(current.scale - newScale) < 0.0001) return;

    const canvasX = (viewportX - current.x) / current.scale;
    const canvasY = (viewportY - current.y) / current.scale;

    const newX = viewportX - canvasX * newScale;
    const newY = viewportY - canvasY * newScale;

    store.canvasTransform = {
      x: Math.round(newX * 10) / 10,
      y: Math.round(newY * 10) / 10,
      scale: Math.round(newScale * 1000) / 1000,
    };
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    if (!containerEl) return;

    if (e.ctrlKey || e.metaKey) {
      const rect = containerEl.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      let delta = e.deltaY;
      if (e.deltaMode === 1) delta *= 20;
      else if (e.deltaMode === 2) delta *= 400;

      const zoomFactor = Math.exp(-delta * 0.005);
      const newScale = Math.min(
        4,
        Math.max(0.1, store.canvasTransform.scale * zoomFactor)
      );
      zoomAround(mouseX, mouseY, newScale);
    } else {
      let dx = e.deltaX;
      let dy = e.deltaY;
      if (e.deltaMode === 1) {
        dx *= 20;
        dy *= 20;
      }
      store.canvasTransform = {
        x: store.canvasTransform.x - dx,
        y: store.canvasTransform.y - dy,
        scale: store.canvasTransform.scale,
      };
    }
  }

  function handlePointerDown(e: PointerEvent) {
    if (e.button === 1 || (e.button === 0 && isSpacePressed)) {
      e.preventDefault();
      isDragging = true;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      initialX = store.canvasTransform.x;
      initialY = store.canvasTransform.y;
      try {
        containerEl?.setPointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handlePointerMove(e: PointerEvent) {
    if (!isDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    store.canvasTransform = {
      x: initialX + dx,
      y: initialY + dy,
      scale: store.canvasTransform.scale,
    };
  }

  function handlePointerUp(e: PointerEvent) {
    if (isDragging) {
      isDragging = false;
      try {
        containerEl?.releasePointerCapture(e.pointerId);
      } catch {}
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    if (e.code === "Space" && !e.repeat) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        (e.target as HTMLElement)?.isContentEditable
      ) {
        return;
      }
      isSpacePressed = true;
      e.preventDefault();
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    if (e.code === "Space") {
      isSpacePressed = false;
    }
  }

  function zoomIn() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    const nextScale = Math.min(
      4,
      Math.round((store.canvasTransform.scale + 0.1) * 10) / 10
    );
    zoomAround(rect.width / 2, rect.height / 2, nextScale);
  }

  function zoomOut() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    const nextScale = Math.max(
      0.1,
      Math.round((store.canvasTransform.scale - 0.1) * 10) / 10
    );
    zoomAround(rect.width / 2, rect.height / 2, nextScale);
  }

  function resetZoom() {
    if (!containerEl) return;
    const rect = containerEl.getBoundingClientRect();
    zoomAround(rect.width / 2, rect.height / 2, 1);
  }

  onMount(() => {
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);

    const el = containerEl;
    if (el) {
      el.addEventListener("wheel", handleWheel, { passive: false });
    }

    if (!store.selection && frames.length > 0) {
      requestAnimationFrame(() => {
        fitToContent();
      });
    }

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      if (el) {
        el.removeEventListener("wheel", handleWheel);
      }
    };
  });
;
async () => {



  { const $$_div0 = svelteHTML.createElement("div", {                    "class":`canvas-container`,"onpointerdown":handlePointerDown,"onpointermove":handlePointerMove,"onpointerup":handlePointerUp,"onpointercancel":handlePointerUp,"tabindex":0,"role":`application`,"aria-label":`Design canvas`,});containerEl = $$_div0;isDragging;isSpacePressed;store.commentMode;
   { svelteHTML.createElement("div", {     "class":`canvas-layer`,"style":`transform: translate(${store.canvasTransform.x}px, ${store.canvasTransform.y}px) scale(${store.canvasTransform.scale}); transform-origin: 0 0;`,});
       for(let frame of __sveltets_2_ensureArray(frames)){frame.id;
       { svelteHTML.createElement("div", {     "class":`canvas-frame-slot`,"style":`left: ${frame.x}px; top: ${frame.y}px;`,});
         { const $$_emarF3C = __sveltets_2_ensureComponent(Frame); const $$_emarF3 = new $$_emarF3C({ target: __sveltets_2_any(), props: {children:() => { return __sveltets_2_any(0); },frame,header:() => { async ()/*Ωignore_positionΩ*/ => {
            if(headerSnippet){
              ;__sveltets_2_ensureSnippet(headerSnippet(frame));
            }else{
              frame.title;
            }
          };return __sveltets_2_any(0)},}});/*Ωignore_startΩ*/const {header} = $$_emarF3.$$prop_def;/*Ωignore_endΩ*/
          
          if(bodySnippet){
            ;__sveltets_2_ensureSnippet(bodySnippet(frame));
          } else if (children){
            ;__sveltets_2_ensureSnippet(children(frame));
          }
         Frame}
       }
    }
   }

   { svelteHTML.createElement("div", { "class":`zoom-controls`,});
     { svelteHTML.createElement("button", {         "class":`zoom-btn`,"onclick":zoomOut,"aria-label":`Zoom out`,"title":`Zoom out`,});
      
     }
     { svelteHTML.createElement("button", {         "class":`zoom-pct-btn`,"onclick":resetZoom,"aria-label":`Reset zoom`,"title":`Reset zoom`,});
      Math.round(store.canvasTransform.scale * 100);
     }
     { svelteHTML.createElement("button", {         "class":`zoom-btn`,"onclick":zoomIn,"aria-label":`Zoom in`,"title":`Zoom in`,});
      
     }
     { svelteHTML.createElement("div", { "class":`zoom-divider`,}); }
     { svelteHTML.createElement("button", {         "class":`zoom-fit-btn`,"onclick":() => fitToContent(),"aria-label":`Fit to content`,"title":`Fit to content`,});
      
     }
   }
 }


};
return { props: {} as any as CanvasProps, exports: {} as any as { fitToContent: typeof fitToContent }, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const Canvas__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type Canvas__SvelteComponent_ = ReturnType<typeof Canvas__SvelteComponent_>;
/*Ωignore_endΩ*/export default Canvas__SvelteComponent_;