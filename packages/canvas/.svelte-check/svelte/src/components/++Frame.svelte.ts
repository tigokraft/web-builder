///<reference types="svelte" />
;
import type { Snippet } from "svelte";
import { store } from "../lib/canvas-state.svelte";
import type { CanvasFrame } from "../lib/types";
;

  interface FrameProps {
    frame?: CanvasFrame;
    id?: string;
    kind?: string;
    title?: string;
    width?: number;
    height?: number;
    header?: Snippet;
    children?: Snippet;
  };function $$render() {

  
  
  


  let {
    frame,
    id = frame?.id ?? "",
    kind = frame?.kind ?? "",
    title = frame?.title ?? "",
    width = frame?.width,
    height = frame?.height,
    header,
    children,
  }: FrameProps = $props();

  let isSelected = $derived(
    store.selection?.kind === kind && store.selection?.id === id
  );

  function handleClick(e: MouseEvent) {
    if (store.commentMode) {
      return;
    }
    e.stopPropagation();
    store.select({ kind, id, source: "canvas" });
  }
;
async () => {

 { svelteHTML.createElement("div", {  "class":`frame`,});__sveltets_2_ensureType(String, Number, width ? `${width}px` : undefined);
   { svelteHTML.createElement("div", { "class":`frame-title`,});
    if(header){
      ;__sveltets_2_ensureSnippet(header());
    }else{
      title;
    }
   }
   { svelteHTML.createElement("div", {                 "class":`frame-body`,...__sveltets_2_empty({"data-target-kind":kind}),...__sveltets_2_empty({"data-target-id":id}),"onclick":handleClick,"role":`button`,"tabindex":0,"onkeydown":(e) => {
      if (e.key === "Enter" || e.key === " ") {
        if (store.commentMode) return;
        e.preventDefault();
        store.select({ kind, id, source: "canvas" });
      }
    },});isSelected;__sveltets_2_ensureType(String, Number, height ? `${height}px` : undefined);
    if(store.commentMode){
       { svelteHTML.createElement("div", {   "class":`comment-overlay`,"aria-hidden":`true`,}); }
    }
    if(children){
      ;__sveltets_2_ensureSnippet(children());
    }
   }
 }


};
return { props: {} as any as FrameProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const Frame__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type Frame__SvelteComponent_ = ReturnType<typeof Frame__SvelteComponent_>;
/*Ωignore_endΩ*/export default Frame__SvelteComponent_;