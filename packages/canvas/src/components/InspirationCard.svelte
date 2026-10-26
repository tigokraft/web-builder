<script lang="ts">
  import { onMount } from "svelte";
  import { getInspirationCapture, subscribe } from "../lib/api";
  import { flattenTokens } from "../lib/types";
  import type { Inspiration, InspirationCapture } from "../lib/types";
  import IssueList from "./IssueList.svelte";

  interface InspirationCardProps {
    item: Inspiration;
  }

  let { item }: InspirationCardProps = $props();

  let capture = $state<InspirationCapture | null>(null);
  let showIssues = $state(false);

  function getHost(it: Inspiration): string {
    if (it.kind !== "url") {
      return it.source;
    }
    try {
      const src =
        it.source.startsWith("http://") || it.source.startsWith("https://")
          ? it.source
          : `https://${it.source}`;
      const u = new URL(src);
      return u.hostname.replace(/^www\./, "");
    } catch {
      return it.source;
    }
  }

  let host = $derived(getHost(item));

  function loadCapture(): void {
    if (item.status === "failed") return;
    void getInspirationCapture(item.id)
      .then((data) => {
        capture = data;
      })
      .catch(() => {
        // Defensive fallback if capture fetch fails
      });
  }

  onMount(() => {
    loadCapture();
    const unsub = subscribe(() => {
      if (!capture && item.status !== "failed") {
        loadCapture();
      }
    });
    return () => {
      unsub();
    };
  });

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
</script>

<div class="card-content">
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
    <!-- Screenshots Section -->
    {#if screenshots.length > 0}
      <div class="screenshots-section">
        <div class="main-shots-row">
          {#if desktopShot}
            {@const dims = getShotDimensions(desktopShot.viewport ?? "desktop")}
            <div class="desktop-shot-col" class:with-mobile={!!mobileShot}>
              <img
                loading="lazy"
                src={getScreenshotUrl(desktopShot.path)}
                alt="Screenshot of {host} at desktop width"
                width={dims.width}
                height={dims.height}
                class="screenshot-img"
              />
            </div>
          {/if}

          {#if mobileShot}
            {@const dims = getShotDimensions(mobileShot.viewport ?? "mobile")}
            <div class="mobile-shot-col">
              <img
                loading="lazy"
                src={getScreenshotUrl(mobileShot.path)}
                alt="Screenshot of {host} at mobile width"
                width={dims.width}
                height={dims.height}
                class="screenshot-img"
              />
            </div>
          {/if}
        </div>

        {#if extraShots.length > 0}
          <div class="extra-shots-row">
            {#each extraShots as shot, idx (shot.path ?? idx)}
              {@const dims = getShotDimensions(shot.viewport)}
              <div class="extra-shot-item">
                <img
                  loading="lazy"
                  src={getScreenshotUrl(shot.path)}
                  alt={getPageTitle(shot, idx)}
                  width={dims.width}
                  height={dims.height}
                  class="extra-img"
                />
                <span class="extra-title">{getPageTitle(shot, idx)}</span>
              </div>
            {/each}
          </div>
        {/if}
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
                          style="background-color: {col.hex};"
                        ></div>
                        <span class="hex-label">{col.hex}</span>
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

  .screenshot-img {
    width: 100%;
    height: auto;
    display: block;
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

  .extra-img {
    width: 100%;
    height: auto;
    display: block;
    object-fit: cover;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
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
