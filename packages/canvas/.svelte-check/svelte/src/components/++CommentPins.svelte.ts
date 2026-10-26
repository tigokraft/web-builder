///<reference types="svelte" />
;
import { onMount, untrack } from "svelte";
import { store } from "../lib/canvas-state.svelte";
import type { Comment } from "../lib/types";
function $$render() {

  
  
  

  let comments = $derived<Comment[]>(store.state?.comments?.comments ?? []);

  let topLevelComments = $derived<Comment[]>(
    comments.filter((c) => !c.parentId)
  );

  let visibleComments = $derived<Comment[]>(
    topLevelComments.filter((c) => store.showResolved || !c.resolved)
  );

  let commentNumbers = $derived.by(() => {
    const sorted = [...topLevelComments].sort(
      (a, b) =>
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const map = new Map<string, number>();
    sorted.forEach((c, idx) => map.set(c.id, idx + 1));
    return map;
  });

  let hasAgentReplies = $derived.by(() => {
    const map = new Map<string, boolean>();
    for (const c of topLevelComments) {
      const replies = comments.filter((r) => r.parentId === c.id);
      const hasAgent = replies.some((r) => r.author === "agent");
      map.set(c.id, hasAgent);
    }
    return map;
  });

  interface PinPos {
    x: number;
    y: number;
    visible: boolean;
  }

  let positions = $state<Record<string, PinPos>>({});

  function updatePositions(): void {
    if (typeof document === "undefined") return;

    const next: Record<string, PinPos> = {};
    for (const c of visibleComments) {
      const el = document.querySelector(
        `[data-target-kind="${c.target.kind}"][data-target-id="${c.target.id}"]`
      );
      if (!el) {
        next[c.id] = { x: -9999, y: -9999, visible: false };
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) {
        next[c.id] = { x: -9999, y: -9999, visible: false };
        continue;
      }
      const px = (c.target.x ?? 50) / 100;
      const py = (c.target.y ?? 50) / 100;
      const x = Math.round(rect.left + rect.width * px);
      const y = Math.round(rect.top + rect.height * py);
      next[c.id] = { x, y, visible: true };
    }
    positions = next;
  }

  $effect(() => {
    // Read reactive values to trigger updates on pan/zoom/view/comments change
    const _transform = store.canvasTransform;
    const _view = store.view;
    const _vis = visibleComments;
    void _transform;
    void _view;
    void _vis;

    untrack(updatePositions);
    const frame = requestAnimationFrame(updatePositions);
    return () => cancelAnimationFrame(frame);
  });

  onMount(() => {
    updatePositions();
    const handleScroll = () => updatePositions();
    const handleResize = () => updatePositions();

    window.addEventListener("scroll", handleScroll, {
      capture: true,
      passive: true,
    });
    window.addEventListener("resize", handleResize);

    const interval = setInterval(updatePositions, 300);

    return () => {
      window.removeEventListener("scroll", handleScroll, { capture: true });
      window.removeEventListener("resize", handleResize);
      clearInterval(interval);
    };
  });
;
async () => {

 { svelteHTML.createElement("div", {   "class":`pins-overlay`,"aria-hidden":`false`,});
     for(let comment of __sveltets_2_ensureArray(visibleComments)){comment.id;
    const pos = positions[comment.id];
    if(pos && pos.visible){
      const num = commentNumbers.get(comment.id) ?? 1;
      const isUnsent = !comment.sentAt && comment.author === "user";
      const hasAgent = hasAgentReplies.get(comment.id) ?? false;
      const isActive = store.activeThreadId === comment.id;

       { svelteHTML.createElement("button", {              "class":`comment-pin`,"style":`left: ${pos.x}px; top: ${pos.y}px;`,"onclick":(e) => {
          e.stopPropagation();
          store.openThread(comment.id);
        },"title":`Comment #${num}`,"aria-label":`Comment #${num}`,});isUnsent;!isUnsent;isActive;
         { svelteHTML.createElement("span", { "class":`pin-number`,});num; }
        if(hasAgent){
           { svelteHTML.createElement("span", {   "class":`agent-dot`,"title":`Agent reply`,}); }
        }
       }
    }
  }
 }


};
return { props: {} as Record<string, never>, exports: {}, bindings: __sveltets_$$bindings(''), slots: {}, events: {} }}
const CommentPins__SvelteComponent_ = __sveltets_2_fn_component($$render());
/*Ωignore_startΩ*/type CommentPins__SvelteComponent_ = ReturnType<typeof CommentPins__SvelteComponent_>;
/*Ωignore_endΩ*/export default CommentPins__SvelteComponent_;