///<reference types="svelte" />
;
import { store } from "./lib/canvas-state.svelte";
import Sidebar from "./components/Sidebar.svelte";
import TokenSheet from "./components/TokenSheet.svelte";
import IssueList from "./components/IssueList.svelte";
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

     { svelteHTML.createElement("main", { "class":`main-area`,});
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
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text`,});        }
         }
      } else if (store.view === "inspiration"){
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text`,});         }
         }
      } else if (store.view === "screens"){
         { svelteHTML.createElement("div", { "class":`empty-state`,});
           { svelteHTML.createElement("p", { "class":`empty-text`,});        }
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