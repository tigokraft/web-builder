///<reference types="svelte" />
;
import { onMount } from "svelte";
import { createComment } from "../lib/api";
import type { CommentTarget } from "../lib/types";
;

  interface ComposerProps {
    target: CommentTarget;
    x: number;
    y: number;
    onClose: () => void;
  };function $$render() {

  
  
  


  let { target, x, y, onClose }: ComposerProps = $props();

  let textareaEl = $state<HTMLTextAreaElement | null>(null);
  let body = $state("");
  let isSubmitting = $state(false);

  let left = $derived(
    typeof window !== "undefined"
      ? Math.min(window.innerWidth - 300, Math.max(16, x))
      : x
  );
  let top = $derived(
    typeof window !== "undefined"
      ? Math.min(window.innerHeight - 180, Math.max(50, y + 8))
      : y + 8
  );

  onMount(() => {
    textareaEl?.focus();
  });

  async function submit(): Promise<void> {
    const trimmed = body.trim();
    if (!trimmed || isSubmitting) return;
    isSubmitting = true;
    try {
      await createComment({ target, body: trimmed });
      onClose();
    } catch (err) {
      console.error("Failed to post comment", err);
    } finally {
      isSubmitting = false;
    }
  }

  function handleKeyDown(e: KeyboardEvent): void {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  }
;
async () => {

  { svelteHTML.createElement("div", {              "class":`composer-card`,"style":`left: ${left}px; top: ${top}px;`,"onclick":(e) => e.stopPropagation(),"onkeydown":(e) => e.stopPropagation(),"role":`dialog`,"aria-label":`New comment`,"tabindex":-1,});
   { svelteHTML.createElement("div", { "class":`composer-header`,});
     { svelteHTML.createElement("span", { "class":`composer-title`,});  }
     { svelteHTML.createElement("button", {     "class":`close-btn`,"onclick":onClose,"aria-label":`Close composer`,});
      
     }
   }
   { const $$_textarea1 = svelteHTML.createElement("textarea", {            "bind:value":body,"onkeydown":handleKeyDown,"placeholder":`Add a comment...`,"class":`composer-textarea`,"rows":3,});textareaEl = $$_textarea1;/*Ωignore_startΩ*/() => body = __sveltets_2_any(null);/*Ωignore_endΩ*/ }
   { svelteHTML.createElement("div", { "class":`composer-footer`,});
     { svelteHTML.createElement("span", { "class":`composer-hint`,});   }
     { svelteHTML.createElement("div", { "class":`composer-actions`,});
       { svelteHTML.createElement("button", {       "class":`btn btn-secondary`,"onclick":onClose,"disabled":isSubmitting,});
        
       }
       { svelteHTML.createElement("button", {       "class":`btn btn-primary`,"onclick":() => void submit(),"disabled":!body.trim() || isSubmitting,});
        isSubmitting ? "Sending..." : "Send";
       }
     }
   }
 }


};
return { props: {} as any as ComposerProps, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const Composer__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type Composer__SvelteComponent_ = ReturnType<typeof Composer__SvelteComponent_>;
/*Ωignore_endΩ*/export default Composer__SvelteComponent_;