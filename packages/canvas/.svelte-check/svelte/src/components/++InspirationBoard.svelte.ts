///<reference types="svelte" />
;
import { store } from "../lib/canvas-state.svelte";
import type { Inspiration, CanvasFrame } from "../lib/types";
import Canvas from "./Canvas.svelte";
import InspirationCard from "./InspirationCard.svelte";
function $$render() {

  
  
  
  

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
;
async () => {

 { svelteHTML.createElement("div", { "class":`board-container`,});
   { const $$_savnaC1C = __sveltets_2_ensureComponent(Canvas); const $$_savnaC1 = new $$_savnaC1C({ target: __sveltets_2_any(), props: {frames,header:(frame) => { async ()/*Ωignore_positionΩ*/ => {
      const item = itemMap.get(frame.id);
      if(item){
         { svelteHTML.createElement("div", { "class":`frame-header-row`,});
           { svelteHTML.createElement("span", { "class":`host-title`,});getHost(item); }
           { svelteHTML.createElement("span", {      "class":`status-chip`,});item.status === "pending";item.status === "failed";item.status === "captured" || !item.status;
            formatStatus(item.status);
           }
         }
      }else{
        frame.title;
      }
    };return __sveltets_2_any(0)},body:(frame) => { async ()/*Ωignore_positionΩ*/ => {
      const item = itemMap.get(frame.id);
      if(item){
         { const $$_draCnoitaripsnI0C = __sveltets_2_ensureComponent(InspirationCard); new $$_draCnoitaripsnI0C({ target: __sveltets_2_any(), props: { item,}});}
      }
    };return __sveltets_2_any(0)},}});/*Ωignore_startΩ*/const {header, body} = $$_savnaC1.$$prop_def;/*Ωignore_endΩ*/
    

    
   Canvas}
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const InspirationBoard__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type InspirationBoard__SvelteComponent_ = ReturnType<typeof InspirationBoard__SvelteComponent_>;
/*Ωignore_endΩ*/export default InspirationBoard__SvelteComponent_;