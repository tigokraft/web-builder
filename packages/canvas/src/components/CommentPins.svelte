<script lang="ts">
  import { onMount, untrack } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import type { Comment } from "../lib/types";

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
</script>

<div class="pins-overlay" aria-hidden="false">
  {#each visibleComments as comment (comment.id)}
    {@const pos = positions[comment.id]}
    {#if pos && pos.visible}
      {@const num = commentNumbers.get(comment.id) ?? 1}
      {@const isUnsent = !comment.sentAt && comment.author === "user"}
      {@const hasAgent = hasAgentReplies.get(comment.id) ?? false}
      {@const isActive = store.activeThreadId === comment.id}

      <button
        class="comment-pin"
        class:is-unsent={isUnsent}
        class:is-sent={!isUnsent}
        class:is-active={isActive}
        style="left: {pos.x}px; top: {pos.y}px;"
        onclick={(e) => {
          e.stopPropagation();
          store.openThread(comment.id);
        }}
        title="Comment #{num}"
        aria-label="Comment #{num}"
      >
        <span class="pin-number">{num}</span>
        {#if hasAgent}
          <span class="agent-dot" title="Agent reply"></span>
        {/if}
      </button>
    {/if}
  {/each}
</div>

<style>
  .pins-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    overflow: visible;
    pointer-events: none;
    z-index: 40;
  }

  .comment-pin {
    position: fixed;
    width: 24px;
    height: 24px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15);
    transition: transform 0.1s ease, box-shadow 0.1s ease;
    user-select: none;
  }

  .comment-pin:hover {
    transform: translate(-50%, -50%) scale(1.15);
    box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
  }

  .comment-pin.is-active {
    outline: 2px solid var(--ui-accent);
    outline-offset: 2px;
  }

  /* Unsent: accent color */
  .comment-pin.is-unsent {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    border: 1.5px solid var(--ui-surface);
  }

  /* Sent: neutral */
  .comment-pin.is-sent {
    background-color: var(--ui-surface);
    color: var(--ui-text);
    border: 1.5px solid var(--ui-border-strong);
  }

  .pin-number {
    line-height: 1;
  }

  .agent-dot {
    position: absolute;
    top: -2px;
    right: -2px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background-color: var(--ui-accent);
    border: 1.5px solid var(--ui-surface);
  }
</style>
