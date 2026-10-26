///<reference types="svelte" />
;
import { onMount } from "svelte";
import { store } from "./lib/canvas-state.svelte";
import Sidebar from "./components/Sidebar.svelte";
import TokenSheet from "./components/TokenSheet.svelte";
import Canvas from "./components/Canvas.svelte";
import ComponentPreview from "./components/ComponentPreview.svelte";
import ScreenPreview from "./components/ScreenPreview.svelte";
import InspirationBoard from "./components/InspirationBoard.svelte";
import CommentPanel from "./components/CommentPanel.svelte";
import CommentPins from "./components/CommentPins.svelte";
import ReviewBar from "./components/ReviewBar.svelte";
import Composer from "./components/Composer.svelte";
import type {
    CanvasFrame,
    CommentTarget,
    CommentTargetKind,
  } from "./lib/types";
function $$render() {

  
  
  
  
  
  
  
  
  
  
  
  
  

  let composerState = $state<{
    target: CommentTarget;
    screenX: number;
    screenY: number;
  } | null>(null);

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
      (store.view === "screens" && (store.state?.screens?.length ?? 0) > 0) ||
      (store.view === "inspiration" &&
        (store.state?.project?.inspiration?.length ?? 0) > 0)
  );
;
async () => {

 { svelteHTML.createElement("div", { "class":`shell`,});
   { svelteHTML.createElement("header", { "class":`top-bar`,});
     { svelteHTML.createElement("div", { "class":`top-left`,});
       { svelteHTML.createElement("h1", { "class":`project-name`,});
        store.state?.project?.name ?? "Design canvas";
       }
      if(store.state?.project?.stage){
         { svelteHTML.createElement("span", { "class":`stage-chip`,});store.state.project.stage; }
      }
       { svelteHTML.createElement("div", { "class":`platforms`,});
           for(let platform of __sveltets_2_ensureArray(store.state?.project?.platforms ?? [])){platform;
           { svelteHTML.createElement("span", { "class":`platform-chip`,});platform; }
        }
       }
     }

     { svelteHTML.createElement("div", { "class":`top-right`,});
       { svelteHTML.createElement("button", {       "class":`preview-toggle`,"onclick":() => store.toggleTheme(),"title":`Toggle preview theme`,});
         store.theme;
       }

       { svelteHTML.createElement("button", {        "class":`comment-toggle`,"onclick":() => store.toggleCommentMode(),"title":`Toggle comment mode (C)`,});store.commentMode;
        
       }

       { svelteHTML.createElement("button", {       "class":`validation-btn`,"onclick":() => store.togglePanel("issues"),});errorCount > 0;warningCount > 0 && errorCount === 0;
        if(errorCount === 0 && warningCount === 0){
           { svelteHTML.createElement("span", { "class":`val-text`,});  }
        }else{
           { svelteHTML.createElement("span", {  "class":`val-text`,});errorCount; errorCount === 1 ? "error" : "errors"; warningCount; warningCount === 1 ? "warning" : "warnings"; }
        }
       }
     }
   }

   { svelteHTML.createElement("div", { "class":`body`,});
     { const $$_rabediS2C = __sveltets_2_ensureComponent(Sidebar); new $$_rabediS2C({ target: __sveltets_2_any(), props: {}});}

     { svelteHTML.createElement("main", {     "class":`main-area`,});isCanvasView;store.commentMode;
      if(store.loading && !store.state){
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text`,});  }
         }
      } else if (store.error){
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text error-text`,});store.error; }
         }
      } else if (store.view === "tokens"){
         { const $$_teehSnekoT3C = __sveltets_2_ensureComponent(TokenSheet); new $$_teehSnekoT3C({ target: __sveltets_2_any(), props: {}});}
      } else if (store.view === "kit"){
        if((store.state?.components?.length ?? 0) === 0){
           { svelteHTML.createElement("div", { "class":`empty-state`,});
             { svelteHTML.createElement("p", { "class":`empty-text`,});        }
           }
        }else{
           { const $$_savnaC3C = __sveltets_2_ensureComponent(Canvas); const $$_savnaC3 = new $$_savnaC3C({ target: __sveltets_2_any(), props: { "frames":kitFrames,body:(frame) => { async ()/*Ωignore_positionΩ*/ => {
              const comp = componentMap.get(frame.id);
              if(comp){
                 { const $$_weiverPtnenopmoC0C = __sveltets_2_ensureComponent(ComponentPreview); new $$_weiverPtnenopmoC0C({ target: __sveltets_2_any(), props: {  "component":comp,}});}
              }
            };return __sveltets_2_any(0)},}});/*Ωignore_startΩ*/const {body} = $$_savnaC3.$$prop_def;/*Ωignore_endΩ*/
            
           Canvas}
        }
      } else if (store.view === "inspiration"){
        if((store.state?.project?.inspiration?.length ?? 0) === 0){
           { svelteHTML.createElement("div", { "class":`empty-state`,});
             { svelteHTML.createElement("p", { "class":`empty-text`,});         }
           }
        }else{
           { const $$_draoBnoitaripsnI3C = __sveltets_2_ensureComponent(InspirationBoard); new $$_draoBnoitaripsnI3C({ target: __sveltets_2_any(), props: {}});}
        }
      } else if (store.view === "screens"){
        if((store.state?.screens?.length ?? 0) === 0){
           { svelteHTML.createElement("div", { "class":`empty-state`,});
             { svelteHTML.createElement("p", { "class":`empty-text`,});        }
           }
        }else{
           { const $$_savnaC3C = __sveltets_2_ensureComponent(Canvas); const $$_savnaC3 = new $$_savnaC3C({ target: __sveltets_2_any(), props: { "frames":screenFrames,body:(frame) => { async ()/*Ωignore_positionΩ*/ => {
              const screen = screenMap.get(frame.id);
              if(screen){
                 { const $$_weiverPneercS0C = __sveltets_2_ensureComponent(ScreenPreview); new $$_weiverPneercS0C({ target: __sveltets_2_any(), props: { screen,}});}
              }
            };return __sveltets_2_any(0)},}});/*Ωignore_startΩ*/const {body} = $$_savnaC3.$$prop_def;/*Ωignore_endΩ*/
            
           Canvas}
        }
      }
     }

    if(store.rightPanelOpen){
       { svelteHTML.createElement("aside", {   "class":`panel`,"aria-label":`Comments and issues panel`,});
         { const $$_lenaPtnemmoC3C = __sveltets_2_ensureComponent(CommentPanel); new $$_lenaPtnemmoC3C({ target: __sveltets_2_any(), props: {   issues,"onClose":() => store.closePanel(),}});}
       }
    }
   }

   { const $$_sniPtnemmoC1C = __sveltets_2_ensureComponent(CommentPins); new $$_sniPtnemmoC1C({ target: __sveltets_2_any(), props: {}});}

  if(composerState){
     { const $$_resopmoC1C = __sveltets_2_ensureComponent(Composer); new $$_resopmoC1C({ target: __sveltets_2_any(), props: {         "target":composerState.target,"x":composerState.screenX,"y":composerState.screenY,"onClose":() => (composerState = null),}});}
  }

   { const $$_raBweiveR1C = __sveltets_2_ensureComponent(ReviewBar); new $$_raBweiveR1C({ target: __sveltets_2_any(), props: {}});}
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const App__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type App__SvelteComponent_ = ReturnType<typeof App__SvelteComponent_>;
/*Ωignore_endΩ*/export default App__SvelteComponent_;