<script lang="ts">
  import { toOklchCss } from "@design-agent/rules";
  import { onMount } from "svelte";
  import {
    getInspirationCapture,
    subscribe,
    saveInspirationRegions,
    updateInspirationNotes,
    deleteInspiration,
  } from "../lib/api";
  import {
    flattenTokens,
    INSPIRATION_REGION_TAGS,
  } from "../lib/types";
  import type {
    Inspiration,
    InspirationCapture,
    InspirationRegion,
    InspirationRegionTag,
  } from "../lib/types";
  import { store } from "../lib/canvas-state.svelte";
  import {
    rectFromDrag,
    toPercentStyle,
    newRegionId,
    inspirationLabel,
    type NormalizedRect,
  } from "../lib/regions";
  import IssueList from "./IssueList.svelte";

  interface InspirationCardProps {
    item: Inspiration;
  }

  let { item }: InspirationCardProps = $props();

  let capture = $state<InspirationCapture | null>(null);
  let showIssues = $state(false);
  let isMarking = $state(false);
  let isSavingRegion = $state(false);
  let regionError = $state<string | null>(null);

  interface ActiveDrawState {
    pointerId: number;
    imagePath: string;
    container: HTMLElement;
    startX: number;
    startY: number;
    currentX: number;
    currentY: number;
    clickedRegionId: string | null;
  }

  let activeDraw = $state<ActiveDrawState | null>(null);

  interface EditingRegionState {
    isNew: boolean;
    id: string;
    image: string;
    tag: InspirationRegionTag;
    note: string;
    x: number;
    y: number;
    width: number;
    height: number;
  }

  let editingRegion = $state<EditingRegionState | null>(null);
  let tagSelectEl = $state<HTMLSelectElement | null>(null);

  let notesValue = $state("");
  let isNotesFocused = $state(false);

  $effect(() => {
    if (!isNotesFocused) {
      notesValue = item.notes ?? "";
    }
  });

  $effect(() => {
    if (editingRegion && tagSelectEl) {
      tagSelectEl.focus();
    }
  });

  let host = $derived(
    inspirationLabel(item, store.state?.project?.inspiration ?? [])
  );

  function loadCapture(): void {
    if (item.kind !== "url" || item.status === "failed") return;
    void getInspirationCapture(item.id)
      .then((data) => {
        capture = data;
      })
      .catch(() => {
        // Defensive fallback if capture fetch fails
      });
  }

  function handleWindowKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape" && editingRegion) {
      e.preventDefault();
      editingRegion = null;
    }
  }

  onMount(() => {
    loadCapture();
    const unsub = subscribe(() => {
      if (!capture && item.kind === "url" && item.status !== "failed") {
        loadCapture();
      }
    });
    window.addEventListener("keydown", handleWindowKeyDown);
    return () => {
      unsub();
      window.removeEventListener("keydown", handleWindowKeyDown);
    };
  });

  function getImageUrl(path?: string): string {
    if (!path) return "";
    const rel = path
      .replace(/^design\/inspiration\//, "")
      .replace(/^\/?inspiration\//, "");
    return `/inspiration/${encodeURI(rel)}`;
  }

  function getScreenshotUrl(path?: string): string {
    if (!path) return "";
    const basename = path.split("/").pop() ?? path;
    return `/inspiration/${encodeURIComponent(basename)}`;
  }

  const DESKTOP_DIMS = { width: 1440, height: 900 };
  const MOBILE_DIMS = { width: 390, height: 844 };

  function getShotDimensions(viewport?: string): {
    width: number;
    height: number;
  } {
    if (viewport === "mobile") {
      return MOBILE_DIMS;
    }
    return DESKTOP_DIMS;
  }

  let screenshots = $derived(
    item.screenshots ?? capture?.screenshots ?? []
  );

  let desktopShot = $derived(
    screenshots.find((s) => s.viewport === "desktop") ??
      (screenshots.length > 0 && screenshots[0]?.viewport !== "mobile"
        ? screenshots[0]
        : undefined)
  );

  let mobileShot = $derived(
    screenshots.find((s) => s.viewport === "mobile")
  );

  let extraShots = $derived(
    screenshots.filter((s) => s !== desktopShot && s !== mobileShot)
  );

  function getPageTitle(
    shot: { path?: string; url?: string; viewport?: string },
    idx: number
  ): string {
    const page = capture?.pages?.find(
      (p) => p.url === shot.url && p.viewport === shot.viewport
    );
    return page?.title || `Page ${idx + 1}`;
  }

  let traits = $derived(
    item.traits && item.traits.length > 0
      ? item.traits
      : capture?.traits ?? []
  );

  let measured = $derived(capture?.measured);

  function formatShare(share?: number): string {
    if (share === undefined) return "";
    const val = share > 1 ? share : share * 100;
    return `${Math.round(val)}%`;
  }

  let expandedRoles = $state<Record<string, boolean>>({});

  function toggleRoleExpanded(role: string): void {
    expandedRoles[role] = !expandedRoles[role];
  }

  const ROLES = ["text", "surface", "accent", "border"] as const;

  let colorGroups = $derived.by(() => {
    const colors = measured?.colors ?? [];
    const map = new Map<string, Map<string, { hex: string; share?: number }>>();
    for (const r of ROLES) {
      map.set(r, new Map());
    }

    for (const c of colors) {
      if (!c.hex) continue;
      const roles = c.roles ?? [];
      for (const r of roles) {
        const roleKey = r.role?.toLowerCase();
        if (roleKey && map.has(roleKey)) {
          const roleMap = map.get(roleKey)!;
          const existing = roleMap.get(c.hex);
          if (!existing || (r.share ?? 0) > (existing.share ?? 0)) {
            roleMap.set(c.hex, { hex: c.hex, share: r.share });
          }
        }
      }
    }

    return ROLES.map((role) => {
      const colors = Array.from(map.get(role)?.values() ?? []);
      colors.sort((a, b) => (b.share ?? 0) - (a.share ?? 0));
      return {
        role,
        colors,
      };
    }).filter((g) => g.colors.length > 0);
  });

  let sortedSizes = $derived.by(() => {
    const sizes = measured?.fonts?.sizes ?? [];
    return [...sizes].sort((a, b) => (a.px ?? 0) - (b.px ?? 0));
  });

  let suggested = $derived(capture?.suggested);
  let tokenCount = $derived.by(() => {
    const tokens = suggested?.tokens;
    if (!tokens || typeof tokens !== "object") return 0;
    try {
      return flattenTokens(
        tokens as import("@design-agent/rules").TokensFile
      ).length;
    } catch {
      return 0;
    }
  });
  let issues = $derived(suggested?.validation?.issues ?? []);
  let errorCount = $derived(
    issues.filter((i) => i.severity === "error").length
  );
  let warningCount = $derived(
    issues.filter((i) => i.severity === "warning").length
  );

  // Region helpers
  function regionsForImage(imagePath: string): InspirationRegion[] {
    return (item.regions ?? []).filter((r) => r.image === imagePath);
  }

  let activeDrawRect = $derived.by(() => {
    if (!activeDraw) return null;
    const box = activeDraw.container.getBoundingClientRect();
    return rectFromDrag(
      { clientX: activeDraw.startX, clientY: activeDraw.startY },
      { clientX: activeDraw.currentX, clientY: activeDraw.currentY },
      box
    );
  });

  function openEditorForNew(imagePath: string, rect: NormalizedRect) {
    const existingIds = (item.regions ?? []).map((r) => r.id);
    const id = newRegionId(existingIds);
    regionError = null;
    editingRegion = {
      isNew: true,
      id,
      image: imagePath,
      tag: "hero",
      note: "",
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
    };
  }

  function openEditorForExisting(region: InspirationRegion) {
    regionError = null;
    editingRegion = {
      isNew: false,
      id: region.id,
      image: region.image,
      tag: region.tag,
      note: region.note ?? "",
      x: region.x,
      y: region.y,
      width: region.width,
      height: region.height,
    };
  }

  function handleOverlayPointerDown(e: PointerEvent, imagePath: string) {
    if (isMarking) {
      e.stopPropagation();
    }
    if (editingRegion) {
      editingRegion = null;
      return;
    }
    if (!isMarking) return;

    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {}

    const clickedBox = (e.target as HTMLElement).closest(".region-box");
    const clickedRegionId = clickedBox?.getAttribute("data-region-id") ?? null;

    activeDraw = {
      pointerId: e.pointerId,
      imagePath,
      container: target,
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
      clickedRegionId,
    };
  }

  function handleOverlayPointerMove(e: PointerEvent) {
    if (isMarking) {
      e.stopPropagation();
    }
    if (!activeDraw || activeDraw.pointerId !== e.pointerId) return;
    activeDraw.currentX = e.clientX;
    activeDraw.currentY = e.clientY;
  }

  function handleOverlayPointerUp(e: PointerEvent) {
    if (isMarking) {
      e.stopPropagation();
    }
    if (!activeDraw || activeDraw.pointerId !== e.pointerId) return;
    const { container, startX, startY, imagePath, clickedRegionId } = activeDraw;
    try {
      container.releasePointerCapture(e.pointerId);
    } catch {}
    const box = container.getBoundingClientRect();
    const rect = rectFromDrag(
      { clientX: startX, clientY: startY },
      { clientX: e.clientX, clientY: e.clientY },
      box
    );
    activeDraw = null;

    if (rect) {
      openEditorForNew(imagePath, rect);
    } else if (clickedRegionId) {
      const existing = (item.regions ?? []).find(
        (r) => r.id === clickedRegionId
      );
      if (existing) {
        openEditorForExisting(existing);
      }
    }
  }

  function handleRegionBoxClick(e: MouseEvent, region: InspirationRegion) {
    e.stopPropagation();
    openEditorForExisting(region);
  }

  function getEditorPositionStyle(region: EditingRegionState): string {
    const topPct =
      region.y > 0.6
        ? Math.max(0, region.y * 100 - 15)
        : Math.min(85, (region.y + region.height) * 100 + 2);
    const leftPct = Math.min(65, Math.max(0, region.x * 100));
    return `top: ${topPct}%; left: ${leftPct}%;`;
  }

  async function handleSaveRegion() {
    if (!editingRegion) return;
    const current = item.regions ?? [];
    const regionToSave: InspirationRegion = {
      id: editingRegion.id,
      image: editingRegion.image,
      tag: editingRegion.tag,
      note: editingRegion.note.trim() ? editingRegion.note.trim() : undefined,
      x: editingRegion.x,
      y: editingRegion.y,
      width: editingRegion.width,
      height: editingRegion.height,
    };

    let updated: InspirationRegion[];
    if (editingRegion.isNew) {
      updated = [...current, regionToSave];
    } else {
      updated = current.map((r) =>
        r.id === editingRegion!.id ? regionToSave : r
      );
    }

    isSavingRegion = true;
    regionError = null;
    try {
      await saveInspirationRegions(item.id, updated);
      editingRegion = null;
    } catch (err) {
      regionError = err instanceof Error ? err.message : String(err);
    } finally {
      isSavingRegion = false;
    }
  }

  async function handleDeleteRegion() {
    if (!editingRegion || editingRegion.isNew) return;
    const current = item.regions ?? [];
    const updated = current.filter((r) => r.id !== editingRegion!.id);

    isSavingRegion = true;
    regionError = null;
    try {
      await saveInspirationRegions(item.id, updated);
      editingRegion = null;
    } catch (err) {
      regionError = err instanceof Error ? err.message : String(err);
    } finally {
      isSavingRegion = false;
    }
  }

  function cancelEditingRegion() {
    editingRegion = null;
    regionError = null;
  }

  function handleEditorKeyDown(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancelEditingRegion();
    }
  }

  async function handleNotesBlur() {
    const current = item.notes ?? "";
    if (notesValue !== current) {
      try {
        await updateInspirationNotes(item.id, notesValue);
      } catch {
        // Defensive
      }
    }
  }

  async function handleRemove() {
    const confirmed =
      typeof window !== "undefined"
        ? window.confirm("Are you sure you want to remove this inspiration item?")
        : true;
    if (!confirmed) return;
    try {
      await deleteInspiration(item.id);
    } catch {
      // Defensive
    }
  }
</script>

{#snippet imageWithOverlay(imageSrc: string, imagePath: string, altText: string, width?: number, height?: number, extraClass = "")}
  <div class="image-region-wrapper {extraClass}">
    <img
      draggable="false"
      loading="lazy"
      src={imageSrc}
      alt={altText}
      {width}
      {height}
      class="screenshot-img"
    />
    <div
      class="region-overlay"
      class:marking={isMarking}
      onpointerdown={(e) => handleOverlayPointerDown(e, imagePath)}
      onpointermove={handleOverlayPointerMove}
      onpointerup={handleOverlayPointerUp}
      role="presentation"
    >
      {#each regionsForImage(imagePath) as region (region.id)}
        <div
          class="region-box"
          class:is-active={editingRegion?.id === region.id}
          style={toPercentStyle(region)}
          data-region-id={region.id}
          onclick={(e) => handleRegionBoxClick(e, region)}
          onpointerdown={(e) => {
            if (!isMarking) e.stopPropagation();
          }}
          role="button"
          tabindex="0"
          onkeydown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openEditorForExisting(region);
            }
          }}
        >
          <span class="region-tag-label">{region.tag}</span>
        </div>
      {/each}

      {#if activeDraw && activeDraw.imagePath === imagePath && activeDrawRect}
        <div
          class="region-box live-box"
          style={toPercentStyle(activeDrawRect)}
        ></div>
      {/if}

      {#if editingRegion && editingRegion.isNew && editingRegion.image === imagePath}
        <div
          class="region-box pending-box"
          style={toPercentStyle(editingRegion)}
        >
          <span class="region-tag-label">{editingRegion.tag}</span>
        </div>
      {/if}

      {#if editingRegion && editingRegion.image === imagePath}
        <div
          class="region-editor-popover"
          style={getEditorPositionStyle(editingRegion)}
          onpointerdown={(e) => e.stopPropagation()}
          onclick={(e) => e.stopPropagation()}
          onkeydown={handleEditorKeyDown}
          role="dialog"
          aria-label="Edit region"
          tabindex="-1"
        >
          <div class="editor-field-row">
            <label for="editor-tag-select-{editingRegion.id}" class="editor-label">Tag</label>
            <select
              id="editor-tag-select-{editingRegion.id}"
              bind:this={tagSelectEl}
              bind:value={editingRegion.tag}
              class="editor-select"
            >
              {#each INSPIRATION_REGION_TAGS as tag (tag)}
                <option value={tag}>{tag}</option>
              {/each}
            </select>
          </div>

          <div class="editor-field-row">
            <label for="editor-note-{editingRegion.id}" class="editor-label">Note</label>
            <textarea
              id="editor-note-{editingRegion.id}"
              bind:value={editingRegion.note}
              class="editor-textarea"
              rows="2"
              placeholder="Optional note..."
            ></textarea>
          </div>

          {#if regionError}
            <div class="editor-error">{regionError}</div>
          {/if}

          <div class="editor-actions">
            {#if !editingRegion.isNew}
              <button
                type="button"
                class="editor-btn delete-btn"
                disabled={isSavingRegion}
                onclick={handleDeleteRegion}
              >
                Delete
              </button>
            {/if}
            <div class="editor-actions-right">
              <button
                type="button"
                class="editor-btn cancel-btn"
                onclick={cancelEditingRegion}
                disabled={isSavingRegion}
              >
                Cancel
              </button>
              <button
                type="button"
                class="editor-btn save-btn"
                onclick={handleSaveRegion}
                disabled={isSavingRegion}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      {/if}
    </div>
  </div>
{/snippet}

<div class="card-content">
  <div class="card-top-bar">
    <div class="top-bar-left">
      <button
        type="button"
        class="mark-toggle-btn"
        class:is-marking={isMarking}
        onclick={() => (isMarking = !isMarking)}
        title="Toggle region drawing mode"
      >
        {isMarking ? "Done marking" : "Mark region"}
      </button>
    </div>
    <button
      type="button"
      class="remove-btn"
      onclick={handleRemove}
      title="Remove inspiration item"
    >
      Remove
    </button>
  </div>

  <div class="notes-field-wrap">
    <label for="item-notes-{item.id}" class="sub-label">Notes</label>
    <textarea
      id="item-notes-{item.id}"
      class="item-notes-textarea"
      rows="2"
      placeholder="Add notes..."
      bind:value={notesValue}
      onfocus={() => (isNotesFocused = true)}
      onblur={() => {
        isNotesFocused = false;
        handleNotesBlur();
      }}
    ></textarea>
  </div>

  {#if item.status === "failed" || item.error}
    <div
      class="state-box failed-box"
      data-target-kind="inspiration"
      data-target-id={item.id}
    >
      <p class="error-text">{item.error || "Capture failed"}</p>
    </div>
  {:else if item.status === "pending"}
    <div
      class="state-box pending-box"
      data-target-kind="inspiration"
      data-target-id={item.id}
    >
      <p class="pending-text">Capturing…</p>
    </div>
  {:else}
    <!-- Image Display -->
    {#if item.kind === "image"}
      <div class="uploaded-image-section">
        {@render imageWithOverlay(
          getImageUrl(item.source),
          item.source,
          `Uploaded image ${item.source}`
        )}
      </div>
    {:else if screenshots.length > 0}
      <div class="screenshots-section">
        <div class="main-shots-row">
          {#if desktopShot}
            {@const dims = getShotDimensions(desktopShot.viewport ?? "desktop")}
            <div class="desktop-shot-col" class:with-mobile={!!mobileShot}>
              {@render imageWithOverlay(
                getScreenshotUrl(desktopShot.path),
                desktopShot.path ?? "",
                `Screenshot of ${host} at desktop width`,
                dims.width,
                dims.height
              )}
            </div>
          {/if}

          {#if mobileShot}
            {@const dims = getShotDimensions(mobileShot.viewport ?? "mobile")}
            <div class="mobile-shot-col">
              {@render imageWithOverlay(
                getScreenshotUrl(mobileShot.path),
                mobileShot.path ?? "",
                `Screenshot of ${host} at mobile width`,
                dims.width,
                dims.height
              )}
            </div>
          {/if}
        </div>

        {#if extraShots.length > 0}
          <div class="extra-shots-row">
            {#each extraShots as shot, idx (shot.path ?? idx)}
              {@const dims = getShotDimensions(shot.viewport)}
              <div class="extra-shot-item">
                {@render imageWithOverlay(
                  getScreenshotUrl(shot.path),
                  shot.path ?? "",
                  getPageTitle(shot, idx),
                  dims.width,
                  dims.height,
                  "extra-img-wrap"
                )}
                <span class="extra-title">{getPageTitle(shot, idx)}</span>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}

    <!-- Palette Section -->
    {#if item.palette && item.palette.length > 0}
      <div class="section-group">
        <h3 class="section-title">Palette</h3>
        <div class="palette-swatches-row">
          {#each item.palette as color (color.hex)}
            {@const sharePct = Math.round(color.share > 1 ? color.share : color.share * 100)}
            <div
              class="palette-swatch-item"
              data-target-kind="inspiration"
              data-target-id={item.id}
            >
              <div
                class="swatch-box"
                style="background-color: {toOklchCss(color.hex) ?? color.hex};"
              ></div>
              <span class="hex-label">{toOklchCss(color.hex) ?? color.hex}</span>
              <span class="share-label">{sharePct}%</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Traits Section -->
    {#if traits.length > 0}
      <div class="section-group">
        <h3 class="section-title">Traits</h3>
        <div class="traits-list">
          {#each traits as trait (trait)}
            <div
              class="trait-row"
              data-target-kind="inspiration"
              data-target-id={item.id}
            >
              {trait}
            </div>
          {/each}
        </div>
      </div>
    {/if}

    <!-- Measured Section -->
    {#if measured}
      <div class="section-group">
        <h3 class="section-title">Measured</h3>

        <!-- Fonts -->
        {#if (measured.fonts?.families?.length ?? 0) > 0}
          <div class="subsection">
            <span class="sub-label">Fonts</span>
            <div class="chips-wrap">
              {#each measured.fonts?.families ?? [] as fam (fam.family)}
                {@const sharePct = formatShare(fam.share)}
                <span
                  class="data-chip"
                  data-target-kind="inspiration"
                  data-target-id={item.id}
                >
                  {fam.family}{sharePct ? ` ${sharePct}` : ""}
                </span>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Sizes scale -->
        {#if sortedSizes.length > 0}
          <div class="subsection">
            <span class="sub-label">Sizes</span>
            <div class="chips-wrap">
              {#each sortedSizes as s (s.px)}
                <span
                  class="data-chip size-chip"
                  data-target-kind="inspiration"
                  data-target-id={item.id}
                >
                  {s.px}
                </span>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Colors grouped by role -->
        {#if colorGroups.length > 0}
          <div class="subsection">
            <span class="sub-label">Colors</span>
            <div class="color-roles-col">
              {#each colorGroups as group (group.role)}
                {@const isExpanded = !!expandedRoles[group.role]}
                {@const displayedColors = isExpanded
                  ? group.colors
                  : group.colors.slice(0, 6)}
                <div class="color-role-row">
                  <span class="role-name"
                    >{group.role === "border"
                      ? "Borders and dividers"
                      : group.role.charAt(0).toUpperCase() +
                        group.role.slice(1)}</span
                  >
                  <div class="swatches-wrap">
                    {#each displayedColors as col (col.hex)}
                      <div
                        class="color-swatch-item"
                        data-target-kind="inspiration"
                        data-target-id={item.id}
                      >
                        <div
                          class="swatch-box"
                          style="background-color: {toOklchCss(col.hex) ?? col.hex};"
                        ></div>
                        <span class="hex-label">{toOklchCss(col.hex) ?? col.hex}</span>
                        {#if col.share !== undefined}
                          <span class="share-label">{formatShare(col.share)}</span>
                        {/if}
                      </div>
                    {/each}

                    {#if group.colors.length > 6}
                      <button
                        class="toggle-role-btn"
                        onclick={() => toggleRoleExpanded(group.role)}
                      >
                        {isExpanded
                          ? "Show fewer"
                          : `Show all ${group.colors.length}`}
                      </button>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Radii -->
        {#if (measured.radii?.length ?? 0) > 0}
          <div class="subsection">
            <span class="sub-label">Radii</span>
            <div class="chips-wrap">
              {#each measured.radii ?? [] as rad (rad.value)}
                {@const isFull = rad.value === "full"}
                {@const radVal = isFull ? "9999px" : `${rad.value ?? 0}px`}
                <div
                  class="data-chip radius-chip"
                  data-target-kind="inspiration"
                  data-target-id={item.id}
                >
                  <div
                    class="radius-preview"
                    class:is-pill={isFull}
                    style="border-radius: {radVal};"
                  ></div>
                  <span class="chip-text">
                    {isFull ? "Full" : `${rad.value}px`}
                  </span>
                </div>
              {/each}
            </div>
          </div>
        {/if}

        <!-- Spacing -->
        {#if measured.spacing}
          <div class="subsection">
            <span class="sub-label">Spacing</span>
            <div class="spacing-content">
              {#if measured.spacing.onGridShare !== undefined}
                <span class="grid-share-label">
                  {formatShare(measured.spacing.onGridShare)} on grid
                </span>
              {/if}
              {#if (measured.spacing.commonSteps?.length ?? 0) > 0}
                <div class="spacing-bars-wrap">
                  {#each measured.spacing.commonSteps ?? [] as step (step)}
                    <div
                      class="spacing-step-item"
                      data-target-kind="inspiration"
                      data-target-id={item.id}
                    >
                      <div
                        class="spacing-bar"
                        style="width: {step}px;"
                      ></div>
                      <span class="step-num">{step}px</span>
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          </div>
        {/if}

        <!-- Controls -->
        {#if measured.controls?.medianHeight !== undefined}
          <div class="subsection">
            <span class="sub-label">Controls</span>
            <div
              class="data-chip"
              data-target-kind="inspiration"
              data-target-id={item.id}
            >
              Height: {measured.controls.medianHeight}px
            </div>
          </div>
        {/if}
      </div>
    {/if}

    <!-- Suggested Tokens Section -->
    {#if suggested}
      <div class="section-group">
        <h3 class="section-title">Suggested tokens</h3>
        <div class="suggested-row">
          <span class="suggested-count">
            {tokenCount} {tokenCount === 1 ? "token" : "tokens"}
          </span>
          {#if issues.length > 0}
            <span class="issues-summary">
              {errorCount} {errorCount === 1 ? "error" : "errors"}, {warningCount} {warningCount === 1 ? "warning" : "warnings"}
            </span>
            <button
              class="link-btn"
              onclick={() => (showIssues = !showIssues)}
            >
              {showIssues ? "Hide issues" : "Show issues"}
            </button>
          {:else}
            <span class="issues-clean">0 issues</span>
          {/if}
        </div>

        {#if showIssues && issues.length > 0}
          <div class="inline-issues-box">
            <IssueList {issues} />
          </div>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .card-content {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
    padding: var(--ui-space-4);
    background-color: var(--ui-surface);
  }

  .card-top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
    padding-bottom: var(--ui-space-2);
    border-bottom: 1px solid var(--ui-border);
  }

  .top-bar-left {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .mark-toggle-btn {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-bg);
    color: var(--ui-text);
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .mark-toggle-btn:hover {
    background-color: var(--ui-surface-hover);
    border-color: var(--ui-border-strong);
  }

  .mark-toggle-btn.is-marking {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
  }

  .remove-btn {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background: none;
    color: var(--ui-text-muted);
    cursor: pointer;
    transition: color 0.1s ease, border-color 0.1s ease, background-color 0.1s ease;
  }

  .remove-btn:hover {
    color: var(--ui-danger-text);
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
  }

  .notes-field-wrap {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .item-notes-textarea {
    width: 100%;
    font-family: inherit;
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1) var(--ui-space-2);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    color: var(--ui-text);
    resize: vertical;
    box-sizing: border-box;
  }

  .item-notes-textarea:focus {
    outline: 2px solid var(--ui-accent);
    border-color: transparent;
  }

  .state-box {
    padding: var(--ui-space-6);
    text-align: center;
  }

  .pending-text {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
    margin: 0;
  }

  .error-text {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-danger-text);
    margin: 0;
  }

  .uploaded-image-section {
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    background-color: var(--ui-bg);
  }

  .screenshots-section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .main-shots-row {
    display: flex;
    gap: var(--ui-space-2);
    align-items: flex-start;
  }

  .desktop-shot-col {
    flex: 1;
    min-width: 0;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    background-color: var(--ui-bg);
  }

  .desktop-shot-col.with-mobile {
    flex: 2;
  }

  .mobile-shot-col {
    flex: 1;
    max-width: 33.33%;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    overflow: hidden;
    background-color: var(--ui-bg);
  }

  .image-region-wrapper {
    position: relative;
    width: 100%;
    display: block;
    line-height: 0;
  }

  .screenshot-img {
    width: 100%;
    height: auto;
    display: block;
  }

  .region-overlay {
    position: absolute;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    z-index: 5;
    user-select: none;
  }

  .region-overlay.marking {
    pointer-events: auto;
    cursor: crosshair;
  }

  .region-box {
    position: absolute;
    border: 2px solid var(--ui-accent);
    background-color: rgba(59, 130, 246, 0.15);
    border-radius: var(--ui-radius-sm);
    box-sizing: border-box;
    cursor: pointer;
    pointer-events: auto;
  }

  .region-box:hover {
    border-color: var(--ui-accent-hover);
    background-color: rgba(59, 130, 246, 0.25);
  }

  .region-box.is-active {
    outline: 2px solid var(--ui-accent);
    outline-offset: 1px;
  }

  .region-box.live-box,
  .region-box.pending-box {
    border: 2px dashed var(--ui-accent);
    background-color: rgba(59, 130, 246, 0.2);
    pointer-events: none;
  }

  .region-tag-label {
    position: absolute;
    top: -18px;
    left: -2px;
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    padding: 1px 4px;
    border-radius: var(--ui-radius-sm);
    line-height: 1.2;
    white-space: nowrap;
    pointer-events: none;
  }

  .region-editor-popover {
    position: absolute;
    z-index: 50;
    width: 220px;
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border-strong);
    border-radius: var(--ui-radius-md);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.2);
    padding: var(--ui-space-3);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    pointer-events: auto;
    cursor: default;
    line-height: var(--ui-line-height);
  }

  .editor-field-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .editor-label {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    color: var(--ui-text-muted);
  }

  .editor-select {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    color: var(--ui-text);
    font-family: inherit;
  }

  .editor-textarea {
    font-size: var(--ui-font-size-xs);
    padding: var(--ui-space-1);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    color: var(--ui-text);
    resize: vertical;
    font-family: inherit;
  }

  .editor-error {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-danger-text);
  }

  .editor-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
    margin-top: var(--ui-space-1);
  }

  .editor-actions-right {
    display: flex;
    gap: var(--ui-space-1);
    margin-left: auto;
  }

  .editor-btn {
    font-size: var(--ui-font-size-xs);
    padding: 3px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-bg);
    color: var(--ui-text);
    cursor: pointer;
  }

  .editor-btn:hover:not(:disabled) {
    background-color: var(--ui-surface-hover);
  }

  .editor-btn.save-btn {
    background-color: var(--ui-accent);
    color: var(--ui-accent-text);
    border-color: var(--ui-accent);
  }

  .editor-btn.save-btn:hover:not(:disabled) {
    background-color: var(--ui-accent-hover);
  }

  .editor-btn.delete-btn {
    color: var(--ui-danger-text);
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
  }

  .editor-btn.delete-btn:hover:not(:disabled) {
    background-color: var(--ui-danger-text);
    color: #ffffff;
  }

  .extra-shots-row {
    display: flex;
    gap: var(--ui-space-2);
    overflow-x: auto;
    padding-top: var(--ui-space-1);
  }

  .extra-shot-item {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    width: 96px;
    flex-shrink: 0;
  }

  .extra-img-wrap {
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    overflow: hidden;
  }

  .extra-title {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .section-group {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    border-top: 1px solid var(--ui-border);
    padding-top: var(--ui-space-3);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
  }

  .palette-swatches-row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-1);
    align-items: center;
  }

  .palette-swatch-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 2px var(--ui-space-1);
  }

  .traits-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .trait-row {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    padding: var(--ui-space-1) var(--ui-space-2);
    background-color: var(--ui-bg);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
  }

  .subsection {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .sub-label {
    font-size: var(--ui-font-size-xs);
    font-weight: 500;
    color: var(--ui-text-muted);
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .chips-wrap {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-1);
  }

  .data-chip {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 2px var(--ui-space-2);
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .size-chip {
    min-width: 28px;
    justify-content: center;
  }

  .radius-chip {
    display: inline-flex;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .radius-preview {
    width: 12px;
    height: 12px;
    border: 1.5px solid var(--ui-text);
    background-color: transparent;
  }

  .radius-preview.is-pill {
    width: 16px;
  }

  .color-roles-col {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .color-role-row {
    display: flex;
    align-items: flex-start;
    gap: var(--ui-space-2);
  }

  .role-name {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    width: 112px;
    flex-shrink: 0;
    padding-top: 2px;
  }

  .swatches-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-1);
  }

  .color-swatch-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 2px var(--ui-space-1);
  }

  .swatch-box {
    width: 12px;
    height: 12px;
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border-strong);
    flex-shrink: 0;
  }

  .hex-label {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas,
      monospace;
  }

  .share-label {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .toggle-role-btn {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    cursor: pointer;
    background: none;
    border: none;
    transition: color 0.1s ease;
  }

  .toggle-role-btn:hover {
    color: var(--ui-text);
  }

  .spacing-content {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .grid-share-label {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .spacing-bars-wrap {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .spacing-step-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    background-color: var(--ui-bg);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    padding: 2px var(--ui-space-1);
  }

  .spacing-bar {
    height: 8px;
    background-color: var(--ui-accent);
    border-radius: var(--ui-radius-sm);
    min-width: 2px;
  }

  .step-num {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text);
  }

  .suggested-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .suggested-count {
    font-size: var(--ui-font-size-sm);
    font-weight: 500;
    color: var(--ui-text);
  }

  .issues-summary {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-warning-text);
  }

  .issues-clean {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .link-btn {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-accent);
    text-decoration: underline;
    cursor: pointer;
    background: none;
    border: none;
    padding: 0;
  }

  .link-btn:hover {
    color: var(--ui-accent-hover);
  }

  .inline-issues-box {
    margin-top: var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    background-color: var(--ui-bg);
    max-height: 240px;
    overflow-y: auto;
  }
</style>
