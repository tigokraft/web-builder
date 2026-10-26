///<reference types="svelte" />
;
import { store } from "../lib/canvas-state.svelte";
import { submitReview } from "../lib/api";
function $$render() {

  
  

  let isSubmitting = $state(false);
  let confirmingApprove = $state(false);
  let toastMessage = $state<string | null>(null);

  let pendingReview = $derived(store.state?.pendingReview);

  let unsentComments = $derived(
    (store.state?.comments?.comments ?? []).filter(
      (c) => !c.sentAt && c.author === "user"
    )
  );

  let unsentCount = $derived(unsentComments.length);

  function gateLabel(gate: string): string {
    switch (gate) {
      case "tokens":
        return "Tokens";
      case "kit":
        return "Kit";
      case "screens":
        return "Screens";
      default:
        return gate.charAt(0).toUpperCase() + gate.slice(1);
    }
  }

  function showToast(msg: string): void {
    toastMessage = msg;
    setTimeout(() => {
      if (toastMessage === msg) {
        toastMessage = null;
      }
    }, 3000);
  }

  async function handleRequestChanges(): Promise<void> {
    if (!pendingReview || unsentCount === 0 || isSubmitting) return;
    isSubmitting = true;
    try {
      await submitReview(pendingReview.id, "changes");
      showToast("Sent to agent");
    } catch (err) {
      console.error("Failed to request changes", err);
    } finally {
      isSubmitting = false;
    }
  }

  function handleApproveClick(): void {
    if (unsentCount > 0) {
      confirmingApprove = true;
    } else {
      void executeApprove();
    }
  }

  async function executeApprove(): Promise<void> {
    if (!pendingReview || isSubmitting) return;
    isSubmitting = true;
    confirmingApprove = false;
    try {
      await submitReview(pendingReview.id, "approved");
      showToast("Sent to agent");
    } catch (err) {
      console.error("Failed to approve review", err);
    } finally {
      isSubmitting = false;
    }
  }
;
async () => {

if(toastMessage){
   { svelteHTML.createElement("div", { "class":`toast-bar`,});
     { svelteHTML.createElement("span", { "class":`toast-text`,});toastMessage; }
   }
} else if (pendingReview){
   { svelteHTML.createElement("aside", {   "class":`review-bar`,"aria-label":`Review request`,});
    if(confirmingApprove){
       { svelteHTML.createElement("span", { "class":`review-prompt`,});
         unsentCount; unsentCount === 1 ? "comment" : "comments";   
       }
       { svelteHTML.createElement("div", { "class":`action-group`,});
         { svelteHTML.createElement("button", {       "class":`btn btn-secondary`,"onclick":() => (confirmingApprove = false),"disabled":isSubmitting,});
          
         }
         { svelteHTML.createElement("button", {       "class":`btn btn-primary`,"onclick":() => void executeApprove(),"disabled":isSubmitting,});
          isSubmitting ? "Approving..." : "Confirm approve";
         }
       }
    }else{
       { svelteHTML.createElement("div", { "class":`info-group`,});
         { svelteHTML.createElement("span", { "class":`review-title`,});
            gateLabel(pendingReview.gate);
         }
         { svelteHTML.createElement("span", { "class":`review-divider`,});  }
         { svelteHTML.createElement("span", { "class":`review-count`,});
          unsentCount;  unsentCount === 1 ? "comment" : "comments";
         }
       }

       { svelteHTML.createElement("div", { "class":`action-group`,});
         { svelteHTML.createElement("button", {       "class":`btn btn-secondary`,"disabled":unsentCount === 0 || isSubmitting,"onclick":() => void handleRequestChanges(),});
           
         }
         { svelteHTML.createElement("button", {       "class":`btn btn-primary`,"disabled":isSubmitting,"onclick":handleApproveClick,});
          
         }
       }
    }
   }
} else if (unsentCount > 0){
   { svelteHTML.createElement("div", { "class":`quiet-hint`,});
     { svelteHTML.createElement("span", {});
      unsentCount; unsentCount === 1 ? "comment" : "comments";       
     }
   }
}


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const ReviewBar__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type ReviewBar__SvelteComponent_ = ReturnType<typeof ReviewBar__SvelteComponent_>;
/*Ωignore_endΩ*/export default ReviewBar__SvelteComponent_;