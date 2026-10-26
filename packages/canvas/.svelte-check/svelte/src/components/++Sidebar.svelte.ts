///<reference types="svelte" />
;
import { store } from "../lib/canvas-state.svelte";
import { flattenTokens } from "../lib/types";
function $$render() {

  
  

  let tokenCount = $derived(
    store.state?.tokens ? flattenTokens(store.state.tokens).length : 0
  );
  let inspirationCount = $derived(
    store.state?.project?.inspiration?.length ?? 0
  );
  let kitCount = $derived(store.state?.components?.length ?? 0);
  let screensCount = $derived(store.state?.screens?.length ?? 0);

  function openInspiration() {
    store.setView("inspiration");
    store.select(null);
  }

  function openTokens() {
    store.setView("tokens");
    store.select(null);
  }

  function openKit() {
    store.setView("kit");
    store.select(null);
  }

  function openScreens() {
    store.setView("screens");
    store.select(null);
  }

  function selectComponent(id: string) {
    store.setView("kit");
    store.select({ kind: "component", id });
  }

  function selectScreen(id: string) {
    store.setView("screens");
    store.select({ kind: "screen", id });
  }

  function selectInspiration(id: string) {
    store.setView("inspiration");
    store.select({ kind: "inspiration", id });
  }

  function getHost(item: import("../lib/types").Inspiration): string {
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
;
async () => {

 { svelteHTML.createElement("aside", { "class":`sidebar`,});
   { svelteHTML.createElement("nav", { "class":`sections`,});
    
     { svelteHTML.createElement("div", { "class":`section`,});
       { svelteHTML.createElement("button", {      "class":`section-header`,"onclick":openInspiration,});store.view === "inspiration" && !store.selection;
         { svelteHTML.createElement("span", { "class":`section-title`,});  }
         { svelteHTML.createElement("span", { "class":`count-badge`,});inspirationCount; }
       }

      if((store.state?.project?.inspiration?.length ?? 0) > 0){
         { svelteHTML.createElement("div", { "class":`sub-list`,});
             for(let item of __sveltets_2_ensureArray(store.state?.project?.inspiration ?? [])){item.id;
             { svelteHTML.createElement("button", {      "class":`sub-item`,"onclick":() => selectInspiration(item.id),});store.view === "inspiration" &&
                store.selection?.kind === "inspiration" &&
                store.selection.id === item.id;
               { svelteHTML.createElement("span", { "class":`item-name`,});getHost(item); }
               { svelteHTML.createElement("span", {     "class":`status-tag`,});item.status === "pending";item.status === "failed";
                formatStatus(item.status);
               }
             }
          }
         }
      }
     }

    
     { svelteHTML.createElement("div", { "class":`section`,});
       { svelteHTML.createElement("button", {      "class":`section-header`,"onclick":openTokens,});store.view === "tokens" && !store.selection;
         { svelteHTML.createElement("span", { "class":`section-title`,});  }
         { svelteHTML.createElement("span", { "class":`count-badge`,});tokenCount; }
       }
     }

    
     { svelteHTML.createElement("div", { "class":`section`,});
       { svelteHTML.createElement("button", {      "class":`section-header`,"onclick":openKit,});store.view === "kit" && !store.selection;
         { svelteHTML.createElement("span", { "class":`section-title`,});  }
         { svelteHTML.createElement("span", { "class":`count-badge`,});kitCount; }
       }

      if((store.state?.components?.length ?? 0) > 0){
         { svelteHTML.createElement("div", { "class":`sub-list`,});
             for(let comp of __sveltets_2_ensureArray(store.state?.components ?? [])){comp.id;
             { svelteHTML.createElement("button", {      "class":`sub-item`,"onclick":() => selectComponent(comp.id),});store.view === "kit" &&
                store.selection?.kind === "component" &&
                store.selection.id === comp.id;
               { svelteHTML.createElement("span", { "class":`item-name`,});comp.name; }
             }
          }
         }
      }
     }

    
     { svelteHTML.createElement("div", { "class":`section`,});
       { svelteHTML.createElement("button", {      "class":`section-header`,"onclick":openScreens,});store.view === "screens" && !store.selection;
         { svelteHTML.createElement("span", { "class":`section-title`,});  }
         { svelteHTML.createElement("span", { "class":`count-badge`,});screensCount; }
       }

      if((store.state?.screens?.length ?? 0) > 0){
         { svelteHTML.createElement("div", { "class":`sub-list`,});
             for(let screen of __sveltets_2_ensureArray(store.state?.screens ?? [])){screen.id;
             { svelteHTML.createElement("button", {      "class":`sub-item`,"onclick":() => selectScreen(screen.id),});store.view === "screens" &&
                store.selection?.kind === "screen" &&
                store.selection.id === screen.id;
               { svelteHTML.createElement("span", { "class":`item-name`,});screen.name; }
             }
          }
         }
      }
     }
   }
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const Sidebar__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type Sidebar__SvelteComponent_ = ReturnType<typeof Sidebar__SvelteComponent_>;
/*Ωignore_endΩ*/export default Sidebar__SvelteComponent_;