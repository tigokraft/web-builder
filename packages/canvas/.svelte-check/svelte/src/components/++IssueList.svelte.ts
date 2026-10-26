///<reference types="svelte" />
;
import type { Issue } from "../lib/types";

;type $$ComponentProps =  { issues?: Issue[] };function $$render() {

  

  let { issues = [] }:/*Ωignore_startΩ*/$$ComponentProps/*Ωignore_endΩ*/ = $props();

  let errors = $derived(issues.filter((i) => i.severity === "error"));
  let warnings = $derived(issues.filter((i) => i.severity === "warning"));
;
async () => {

 { svelteHTML.createElement("div", { "class":`issue-list`,});
  if(issues.length === 0){
     { svelteHTML.createElement("div", { "class":`empty`,});   }
  }else{
    if(errors.length > 0){
       { svelteHTML.createElement("section", { "class":`group`,});
         { svelteHTML.createElement("h3", { "class":`group-title error-title`,}); errors.length;  }
         { svelteHTML.createElement("div", { "class":`items`,});
              for(let issue of __sveltets_2_ensureArray(errors)){let idx = 1;`${issue.rule}-${issue.path}-${idx}`;
             { svelteHTML.createElement("div", { "class":`item error-item`,});
               { svelteHTML.createElement("div", { "class":`item-meta`,});
                 { svelteHTML.createElement("span", { "class":`badge rule-badge`,});issue.rule; }
                 { svelteHTML.createElement("span", { "class":`badge path-badge`,});issue.path; }
               }
               { svelteHTML.createElement("p", { "class":`message`,});issue.message; }
              if(issue.fix){
                 { svelteHTML.createElement("div", { "class":`fix-row`,});
                   { svelteHTML.createElement("span", { "class":`fix-label`,});  }
                   { svelteHTML.createElement("code", { "class":`fix-code`,});issue.fix; }
                 }
              }
             }
          }
         }
       }
    }

    if(warnings.length > 0){
       { svelteHTML.createElement("section", { "class":`group`,});
         { svelteHTML.createElement("h3", { "class":`group-title warning-title`,}); warnings.length;  }
         { svelteHTML.createElement("div", { "class":`items`,});
              for(let issue of __sveltets_2_ensureArray(warnings)){let idx = 1;`${issue.rule}-${issue.path}-${idx}`;
             { svelteHTML.createElement("div", { "class":`item warning-item`,});
               { svelteHTML.createElement("div", { "class":`item-meta`,});
                 { svelteHTML.createElement("span", { "class":`badge rule-badge`,});issue.rule; }
                 { svelteHTML.createElement("span", { "class":`badge path-badge`,});issue.path; }
               }
               { svelteHTML.createElement("p", { "class":`message`,});issue.message; }
              if(issue.fix){
                 { svelteHTML.createElement("div", { "class":`fix-row`,});
                   { svelteHTML.createElement("span", { "class":`fix-label`,});  }
                   { svelteHTML.createElement("code", { "class":`fix-code`,});issue.fix; }
                 }
              }
             }
          }
         }
       }
    }
  }
 }


};
return { props: {} as any as $$ComponentProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const IssueList__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type IssueList__SvelteComponent_ = ReturnType<typeof IssueList__SvelteComponent_>;
/*Ωignore_endΩ*/export default IssueList__SvelteComponent_;