<script lang="ts">
  import { onMount } from "svelte";
  import { store } from "../lib/canvas-state.svelte";
  import type { Inspiration, CanvasFrame } from "../lib/types";
  import { uploadInspirationImage, addInspirationUrl } from "../lib/api";
  import { urlsFromText, isLikelyUrl, inspirationLabel } from "../lib/regions";
  import { fileToPngBase64 } from "../lib/image-upload";
  import Canvas from "./Canvas.svelte";
  import InspirationCard from "./InspirationCard.svelte";

  let items = $derived<Inspiration[]>(
    store.state?.project?.inspiration ?? []
  );

  let itemMap = $derived(
    new Map<string, Inspiration>(items.map((it) => [it.id, it]))
  );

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
      title: `${inspirationLabel(item, items)} · ${formatStatus(item.status)}`,
      x: idx * (560 + 64),
      y: 0,
      width: 560,
      height: 700,
    }))
  );

  // Upload queue and in-flight tracking
  type UploadTask =
    | { kind: "file"; file: Blob | File }
    | { kind: "url"; url: string };

  let queue: UploadTask[] = [];
  let isProcessing = false;
  let inFlightCount = $state(0);
  let latestError = $state<string | null>(null);

  function enqueueTasks(tasks: UploadTask[]) {
    if (tasks.length === 0) return;
    latestError = null; // New action clears previous error
    inFlightCount += tasks.length;
    queue.push(...tasks);
    if (!isProcessing) {
      void processQueue();
    }
  }

  async function processQueue() {
    if (isProcessing) return;
    isProcessing = true;
    while (queue.length > 0) {
      const task = queue.shift()!;
      try {
        if (task.kind === "file") {
          const { fileName, dataBase64 } = await fileToPngBase64(task.file);
          await uploadInspirationImage({ fileName, dataBase64 });
        } else {
          await addInspirationUrl({ url: task.url });
        }
      } catch (err) {
        latestError = err instanceof Error ? err.message : String(err);
      } finally {
        inFlightCount = Math.max(0, inFlightCount - 1);
      }
    }
    isProcessing = false;
  }

  // Toolbar state
  let fileInputEl = $state<HTMLInputElement | null>(null);
  let urlInputValue = $state("");

  function handleFileInputChange(e: Event) {
    const input = e.target as HTMLInputElement;
    const files = input.files;
    if (files && files.length > 0) {
      const tasks: UploadTask[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file) {
          tasks.push({ kind: "file", file });
        }
      }
      enqueueTasks(tasks);
    }
    input.value = "";
  }

  function handleAddUrlClick() {
    const trimmed = urlInputValue.trim();
    if (!trimmed) return;
    if (!isLikelyUrl(trimmed)) {
      latestError = "Enter a link that starts with http:// or https://";
      return;
    }
    latestError = null;
    enqueueTasks([{ kind: "url", url: trimmed }]);
    urlInputValue = "";
  }

  function handleUrlKeyDown(e: KeyboardEvent) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddUrlClick();
    }
  }

  // Drag and drop state
  let isDraggingOver = $state(false);
  let dragCounter = 0;
  let isInternalDrag = false;

  function handleWindowDragStart() {
    isInternalDrag = true;
  }

  function handleWindowDragEnd() {
    isInternalDrag = false;
  }

  function handleDragEnter(e: DragEvent) {
    e.preventDefault();
    if (isInternalDrag) return;
    dragCounter++;
    if (e.dataTransfer) {
      const types = Array.from(e.dataTransfer.types);
      if (
        types.includes("Files") ||
        types.includes("text/uri-list") ||
        types.includes("text/plain")
      ) {
        isDraggingOver = true;
      }
    }
  }

  function handleDragOver(e: DragEvent) {
    e.preventDefault();
    if (isInternalDrag) return;
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = "copy";
    }
  }

  function handleDragLeave(e: DragEvent) {
    e.preventDefault();
    if (isInternalDrag) return;
    dragCounter--;
    if (dragCounter <= 0) {
      dragCounter = 0;
      isDraggingOver = false;
    }
  }

  async function handleDrop(e: DragEvent) {
    e.preventDefault();
    dragCounter = 0;
    isDraggingOver = false;
    if (isInternalDrag) {
      isInternalDrag = false;
      return;
    }
    const dt = e.dataTransfer;
    if (!dt) return;

    const tasks: UploadTask[] = [];

    // Check for image files
    if (dt.files && dt.files.length > 0) {
      for (let i = 0; i < dt.files.length; i++) {
        const file = dt.files[i];
        if (
          file &&
          (file.type.startsWith("image/") ||
            /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name))
        ) {
          tasks.push({ kind: "file", file });
        }
      }
    }

    // Check for URLs if no image files
    if (tasks.length === 0) {
      const uriList = dt.getData("text/uri-list");
      if (uriList) {
        const urls = urlsFromText(uriList);
        for (const url of urls) {
          tasks.push({ kind: "url", url });
        }
      } else {
        const plainText = dt.getData("text/plain");
        if (plainText) {
          const urls = urlsFromText(plainText);
          for (const url of urls) {
            tasks.push({ kind: "url", url });
          }
        }
      }
    }

    if (tasks.length > 0) {
      enqueueTasks(tasks);
    }
  }

  // Window paste handler
  function handleWindowPaste(e: ClipboardEvent) {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable)
    ) {
      return;
    }

    const cd = e.clipboardData;
    if (!cd) return;

    const tasks: UploadTask[] = [];

    // Check files / items for images
    if (cd.files && cd.files.length > 0) {
      for (let i = 0; i < cd.files.length; i++) {
        const file = cd.files[i];
        if (
          file &&
          (file.type.startsWith("image/") ||
            /\.(png|jpe?g|webp|gif|svg)$/i.test(file.name))
        ) {
          tasks.push({ kind: "file", file });
        }
      }
    } else if (cd.items && cd.items.length > 0) {
      for (let i = 0; i < cd.items.length; i++) {
        const item = cd.items[i];
        if (item && item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            tasks.push({ kind: "file", file });
          }
        }
      }
    }

    // If no images found, look for URLs in pasted text
    if (tasks.length === 0) {
      const text = cd.getData("text/plain");
      if (text) {
        const urls = urlsFromText(text);
        for (const url of urls) {
          tasks.push({ kind: "url", url });
        }
      }
    }

    if (tasks.length > 0) {
      e.preventDefault();
      enqueueTasks(tasks);
    }
  }

  onMount(() => {
    window.addEventListener("paste", handleWindowPaste);
    window.addEventListener("dragstart", handleWindowDragStart);
    window.addEventListener("dragend", handleWindowDragEnd);
    return () => {
      window.removeEventListener("paste", handleWindowPaste);
      window.removeEventListener("dragstart", handleWindowDragStart);
      window.removeEventListener("dragend", handleWindowDragEnd);
    };
  });
</script>

<div
  class="board-container"
  ondragenter={handleDragEnter}
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
  role="region"
  aria-label="Inspiration board"
>
  <div class="board-toolbar">
    <div class="toolbar-left">
      <input
        type="file"
        accept="image/*"
        multiple
        class="hidden-file-input"
        bind:this={fileInputEl}
        onchange={handleFileInputChange}
      />
      <button
        type="button"
        class="toolbar-btn"
        onclick={() => fileInputEl?.click()}
      >
        Add image
      </button>

      <div class="url-input-wrap">
        <input
          type="text"
          placeholder="https://..."
          class="toolbar-url-input"
          bind:value={urlInputValue}
          onkeydown={handleUrlKeyDown}
        />
        <button
          type="button"
          class="toolbar-btn primary-btn"
          onclick={handleAddUrlClick}
          disabled={!urlInputValue.trim()}
        >
          Add link
        </button>
      </div>
    </div>

    <div class="toolbar-status">
      {#if inFlightCount > 0}
        <span class="status-uploading">Uploading {inFlightCount}</span>
      {/if}
      {#if latestError}
        <span class="status-error">{latestError}</span>
      {/if}
    </div>
  </div>

  <div class="canvas-wrapper">
    <Canvas {frames}>
      {#snippet header(frame)}
        {@const item = itemMap.get(frame.id)}
        {#if item}
          <div class="frame-header-row">
            <span class="host-title">{inspirationLabel(item, items)}</span>
            <span
              class="status-chip"
              class:is-pending={item.status === "pending"}
              class:is-failed={item.status === "failed"}
              class:is-captured={item.status === "captured" || !item.status}
            >
              {formatStatus(item.status)}
            </span>
          </div>
        {:else}
          {frame.title}
        {/if}
      {/snippet}

      {#snippet body(frame)}
        {@const item = itemMap.get(frame.id)}
        {#if item}
          <InspirationCard {item} />
        {/if}
      {/snippet}
    </Canvas>
  </div>

  {#if isDraggingOver}
    <div class="drop-overlay" aria-hidden="true">
      <div class="drop-message">Drop images or links</div>
    </div>
  {/if}
</div>

<style>
  .board-container {
    width: 100%;
    height: 100%;
    position: relative;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }

  .board-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--ui-space-2) var(--ui-space-4);
    background-color: var(--ui-surface);
    border-bottom: 1px solid var(--ui-border);
    gap: var(--ui-space-3);
    flex-shrink: 0;
    z-index: 10;
  }

  .toolbar-left {
    display: flex;
    align-items: center;
    gap: var(--ui-space-3);
    flex-wrap: wrap;
  }

  .hidden-file-input {
    display: none;
  }

  .toolbar-btn {
    font-size: var(--ui-font-size-sm);
    font-weight: 500;
    padding: var(--ui-space-1) var(--ui-space-3);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-bg);
    color: var(--ui-text);
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
    white-space: nowrap;
  }

  .toolbar-btn:hover:not(:disabled) {
    background-color: var(--ui-surface-hover);
    border-color: var(--ui-border-strong);
  }

  .toolbar-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .toolbar-btn.primary-btn {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
  }

  .toolbar-btn.primary-btn:hover:not(:disabled) {
    background-color: var(--ui-accent-hover);
  }

  .url-input-wrap {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .toolbar-url-input {
    font-size: var(--ui-font-size-sm);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-bg);
    color: var(--ui-text);
    width: 240px;
    box-sizing: border-box;
    font-family: inherit;
  }

  .toolbar-url-input:focus {
    outline: 2px solid var(--ui-accent);
    border-color: transparent;
  }

  .toolbar-status {
    display: flex;
    align-items: center;
    gap: var(--ui-space-3);
    font-size: var(--ui-font-size-sm);
  }

  .status-uploading {
    color: var(--ui-accent);
    font-weight: 500;
  }

  .status-error {
    color: var(--ui-danger-text);
    font-weight: 500;
  }

  .canvas-wrapper {
    flex: 1;
    position: relative;
    width: 100%;
    overflow: hidden;
  }

  .drop-overlay {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    background-color: rgba(59, 130, 246, 0.15);
    border: 3px dashed var(--ui-accent);
    z-index: 1000;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .drop-message {
    font-size: var(--ui-font-size-xl);
    font-weight: 600;
    color: var(--ui-accent);
    background-color: var(--ui-surface);
    padding: var(--ui-space-3) var(--ui-space-6);
    border-radius: var(--ui-radius-lg);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.15);
    border: 1px solid var(--ui-border);
  }

  .frame-header-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: 100%;
    gap: var(--ui-space-2);
  }

  .host-title {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status-chip {
    font-size: var(--ui-font-size-xs);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    flex-shrink: 0;
    font-weight: 500;
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }

  .status-chip.is-pending {
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
    border-color: var(--ui-warning);
  }

  .status-chip.is-failed {
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
    border-color: var(--ui-danger);
  }

  .status-chip.is-captured {
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }
</style>
