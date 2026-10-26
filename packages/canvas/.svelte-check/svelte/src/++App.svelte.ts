///<reference types="svelte" />
;
import { store } from "./lib/canvas-state.svelte";
import Sidebar from "./components/Sidebar.svelte";
import TokenSheet from "./components/TokenSheet.svelte";
import IssueList from "./components/IssueList.svelte";
import Canvas from "./components/Canvas.svelte";
import ComponentPreview from "./components/ComponentPreview.svelte";
import ScreenPreview from "./components/ScreenPreview.svelte";
import type { CanvasFrame } from "./lib/types";
function $$render() {

  
  
  
  
  
  
  
  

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

       { svelteHTML.createElement("button", {       "class":`validation-btn`,"onclick":toggleIssues,});errorCount > 0;warningCount > 0 && errorCount === 0;
        if(errorCount === 0 && warningCount === 0){
           { svelteHTML.createElement("span", { "class":`val-text`,});  }
        }else{
           { svelteHTML.createElement("span", { "class":`val-text`,});errorCount;  warningCount;  }
        }
       }
     }
   }

   { svelteHTML.createElement("div", { "class":`body`,});
     { const $$_rabediS2C = __sveltets_2_ensureComponent(Sidebar); new $$_rabediS2C({ target: __sveltets_2_any(), props: {}});}

     { svelteHTML.createElement("main", {  "class":`main-area`,});isCanvasView;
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
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text`,});         }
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

     { svelteHTML.createElement("div", { "class":`panel`,});
      if(showIssues){
         { svelteHTML.createElement("div", { "class":`panel-header`,});
           { svelteHTML.createElement("h2", { "class":`panel-title`,});  }
           { svelteHTML.createElement("button", {   "class":`panel-close`,"onclick":() => (showIssues = false),});
            
           }
         }
         { svelteHTML.createElement("div", { "class":`panel-content`,});
           { const $$_tsiLeussI4C = __sveltets_2_ensureComponent(IssueList); new $$_tsiLeussI4C({ target: __sveltets_2_any(), props: { issues,}});}
         }
      }
     }
   }
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const App__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type App__SvelteComponent_ = ReturnType<typeof App__SvelteComponent_>;
/*Ωignore_endΩ*/export default App__SvelteComponent_;