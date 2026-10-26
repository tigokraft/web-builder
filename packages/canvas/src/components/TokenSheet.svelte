<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import {
    flattenTokens,
    contrastRatio,
    resolveDarkMode,
  } from "../lib/types";
  import type { FlattenedToken } from "../lib/types";

  let flattenedTokens = $derived(
    store.state?.tokens ? flattenTokens(store.state.tokens) : []
  );

  let tokenMap = $derived(
    new Map<string, FlattenedToken>(flattenedTokens.map((t) => [t.path, t]))
  );

  function getTokenValue(t: FlattenedToken): string {
    if (store.theme === "dark") {
      const darkVal = resolveDarkMode(t.token, tokenMap);
      if (darkVal !== undefined) return String(darkVal);
    }
    return t.resolvedValue !== undefined ? String(t.resolvedValue) : "";
  }

  // Color tokens
  let colorTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("color.") || t.path === "color"
    )
  );

  let firstSurfaceToken = $derived(
    flattenedTokens.find(
      (t) => t.path.startsWith("color.surface.") || t.path === "color.surface"
    )
  );

  let firstSurfaceColor = $derived(
    firstSurfaceToken ? getTokenValue(firstSurfaceToken) : ""
  );

  interface ColorGroup {
    name: string;
    tokens: FlattenedToken[];
  }

  let colorGroups = $derived.by(() => {
    const groups = new Map<string, FlattenedToken[]>();
    for (const token of colorTokens) {
      const parts = token.path.split(".");
      const groupName = parts[1] ?? "other";
      const existing = groups.get(groupName);
      if (existing) {
        existing.push(token);
      } else {
        groups.set(groupName, [token]);
      }
    }
    return Array.from(groups.entries()).map(
      ([name, tokens]): ColorGroup => ({ name, tokens })
    );
  });

  // For color.on.X, find the background token color.X (or its base/default/first token).
  function onBackgroundToken(name: string): FlattenedToken | undefined {
    const exact = flattenedTokens.find((t) => t.path === `color.${name}`);
    if (exact) return exact;
    const group = flattenedTokens.filter((t) =>
      t.path.startsWith(`color.${name}.`)
    );
    return (
      group.find((t) => t.path === `color.${name}.base`) ??
      group.find((t) => t.path === `color.${name}.default`) ??
      group[0]
    );
  }

  interface ContrastResult {
    text: string;
    status: "pass" | "fail" | "neutral";
    isDivider?: boolean;
  }

  function getContrast(
    token: FlattenedToken,
    groupName: string
  ): ContrastResult | null {
    const isTextOrOn =
      groupName === "text" ||
      groupName === "on" ||
      token.path.startsWith("color.text.") ||
      token.path.startsWith("color.on.");

    const isBorder =
      groupName === "border" ||
      token.path.startsWith("color.border.");

    const isDivider =
      groupName === "divider" ||
      token.path.startsWith("color.divider.");

    if (!isTextOrOn && !isBorder && !isDivider) {
      return null;
    }

    const colorVal = getTokenValue(token);
    if (!colorVal) return null;

    let bg = firstSurfaceColor;
    if (token.path.startsWith("color.on.")) {
      const base = onBackgroundToken(token.path.slice("color.on.".length));
      if (base) bg = getTokenValue(base);
    }
    if (!bg) return null;

    const ratio = contrastRatio(colorVal, bg);
    if (ratio === null) return null;

    const text = `${ratio.toFixed(2)}:1`;

    if (isDivider) {
      return {
        text,
        status: "neutral",
        isDivider: true,
      };
    }

    if (isBorder) {
      return {
        text,
        status: ratio >= 3.0 ? "pass" : "fail",
      };
    }

    return {
      text,
      status: ratio >= 4.5 ? "pass" : "fail",
    };
  }

  // Typography tokens
  let typographyTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("font.size.") || t.path === "font.size"
    )
  );

  // Spacing tokens
  let spacingTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("space.") ||
        t.path === "space" ||
        t.path.startsWith("spacing.")
    )
  );

  function formatSpacing(val: string): string {
    const trimmed = val.trim();
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    return trimmed || "0px";
  }

  // Radius tokens
  let radiusTokens = $derived(
    flattenedTokens.filter(
      (t) => t.path.startsWith("radius.") || t.path === "radius"
    )
  );

  function formatRadius(val: string): string {
    const trimmed = val.trim().toLowerCase();
    if (trimmed === "full" || trimmed === "9999" || trimmed === "9999px") {
      return "9999px";
    }
    if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
      return `${trimmed}px`;
    }
    return trimmed || "0px";
  }

  // Shadow tokens
  let shadowTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("shadow.") ||
        t.path === "shadow" ||
        t.path.startsWith("elevation.")
    )
  );

  // Motion tokens
  let motionTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        t.path.startsWith("motion.") ||
        t.path === "motion" ||
        t.path.startsWith("transition.") ||
        t.path.startsWith("duration.") ||
        t.path.startsWith("easing.")
    )
  );

  // Other tokens
  let otherTokens = $derived(
    flattenedTokens.filter(
      (t) =>
        !t.path.startsWith("color.") &&
        t.path !== "color" &&
        !t.path.startsWith("font.size.") &&
        t.path !== "font.size" &&
        !t.path.startsWith("space.") &&
        t.path !== "space" &&
        !t.path.startsWith("spacing.") &&
        !t.path.startsWith("radius.") &&
        t.path !== "radius" &&
        !t.path.startsWith("shadow.") &&
        t.path !== "shadow" &&
        !t.path.startsWith("elevation.") &&
        !t.path.startsWith("motion.") &&
        t.path !== "motion" &&
        !t.path.startsWith("transition.") &&
        !t.path.startsWith("duration.") &&
        !t.path.startsWith("easing.")
    )
  );
</script>

<div class="token-sheet-wrapper" data-theme={store.theme}>
  {#if store.state?.cssVars}
    {@html `<style>
      ${
        store.state.cssVars.includes("{")
          ? store.state.cssVars
          : `.token-sheet-wrapper[data-theme="${store.theme}"] { ${store.state.cssVars} }`
      }
    </style>`}
  {/if}

  {#if flattenedTokens.length === 0}
    <div class="empty-tokens">
      <p class="empty-text">No tokens defined in project.</p>
    </div>
  {:else}
    <div class="sections-container">
      <!-- Color Section -->
      {#if colorTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Color</h2>
            {#if firstSurfaceToken}
              <span class="section-note">
                Contrast evaluated against {firstSurfaceToken.path} ({firstSurfaceColor})
              </span>
            {/if}
          </header>

          <div class="color-groups">
            {#each colorGroups as group (group.name)}
              <div class="color-group">
                <h3 class="group-name">{group.name}</h3>
                <div class="token-table">
                  {#each group.tokens as token (token.path)}
                    {@const val = getTokenValue(token)}
                    {@const contrast = getContrast(token, group.name)}
                    <div
                      class="token-row"
                      data-target-kind="token"
                      data-target-id={token.path}
                    >
                      <div
                        class="color-preview"
                        class:divider-preview={group.name === "divider" ||
                          token.path.startsWith("color.divider.")}
                      >
                        <div
                          class="swatch"
                          style="background-color: {val};"
                        ></div>
                        {#if group.name === "divider" || token.path.startsWith("color.divider.")}
                          <div
                            class="divider-line-sample"
                            style="background-color: {val};"
                            aria-hidden="true"
                          ></div>
                        {/if}
                      </div>
                      <span class="token-path">{token.path}</span>
                      <code class="token-value">{val}</code>
                      {#if contrast}
                        <div class="contrast-group">
                          {#if contrast.isDivider}
                            <span class="contrast-badge neutral"
                              >{contrast.text}</span
                            >
                            <span class="contrast-label"
                              >Decorative, no minimum</span
                            >
                          {:else}
                            <span
                              class="contrast-badge"
                              class:pass={contrast.status === "pass"}
                              class:fail={contrast.status === "fail"}
                            >
                              {contrast.text}
                            </span>
                          {/if}
                        </div>
                      {/if}
                    </div>
                  {/each}
                </div>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Typography Section -->
      {#if typographyTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Typography</h2>
          </header>
          <div class="token-table">
            {#each typographyTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              <div
                class="token-row type-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <div class="type-preview">
                  <span class="sample-line" style="font-size: {val};">Aa</span>
                </div>
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Spacing Section -->
      {#if spacingTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Spacing</h2>
          </header>
          <div class="token-table">
            {#each spacingTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              {@const sizeCss = formatSpacing(val)}
              <div
                class="token-row spacing-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <div class="spacing-bar-cell">
                  <div
                    class="spacing-bar"
                    style="width: {sizeCss};"
                  ></div>
                </div>
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Radius Section -->
      {#if radiusTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Radius</h2>
          </header>
          <div class="token-table">
            {#each radiusTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              {@const radiusCss = formatRadius(val)}
              <div
                class="token-row radius-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <div class="radius-preview-cell">
                  <div
                    class="radius-square"
                    style="border-radius: {radiusCss};"
                  ></div>
                </div>
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Shadow Section -->
      {#if shadowTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Shadow</h2>
          </header>
          <div class="token-table">
            {#each shadowTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              <div
                class="token-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Motion Section -->
      {#if motionTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Motion</h2>
          </header>
          <div class="token-table">
            {#each motionTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              <div
                class="token-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}

      <!-- Other Section -->
      {#if otherTokens.length > 0}
        <section class="token-section">
          <header class="section-heading">
            <h2 class="section-title">Other</h2>
          </header>
          <div class="token-table">
            {#each otherTokens as token (token.path)}
              {@const val = getTokenValue(token)}
              <div
                class="token-row"
                data-target-kind="token"
                data-target-id={token.path}
              >
                <span class="token-path">{token.path}</span>
                <code class="token-value">{val}</code>
              </div>
            {/each}
          </div>
        </section>
      {/if}
    </div>
  {/if}
</div>

<style>
  .token-sheet-wrapper {
    padding: var(--ui-space-4);
    min-height: 100%;
    background-color: var(--ui-bg);
  }

  .empty-tokens {
    padding: var(--ui-space-8);
    text-align: center;
  }

  .empty-text {
    font-size: var(--ui-font-size-base);
    color: var(--ui-text-muted);
    margin: 0;
  }

  .sections-container {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-6);
    max-width: 960px;
  }

  .token-section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-4);
  }

  .section-heading {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: var(--ui-space-2);
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: var(--ui-space-2);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-lg);
    font-weight: 600;
    color: var(--ui-text);
  }

  .section-note {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .color-groups {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
  }

  .color-group {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .group-name {
    margin: 0;
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.5px;
    color: var(--ui-text-muted);
  }

  .token-table {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .token-row {
    display: flex;
    align-items: center;
    padding: var(--ui-space-1) var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    gap: var(--ui-space-3);
    transition: background-color 0.1s ease;
  }

  .token-row:hover {
    background-color: var(--ui-surface-hover);
  }

  .color-preview {
    width: 24px;
    height: 24px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .color-preview.divider-preview {
    width: 64px;
    gap: var(--ui-space-2);
    justify-content: flex-start;
  }

  .divider-line-sample {
    width: 32px;
    height: 1px;
    flex-shrink: 0;
  }

  .swatch {
    width: 20px;
    height: 20px;
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    flex-shrink: 0;
  }

  .token-path {
    font-size: var(--ui-font-size-base);
    font-weight: 500;
    color: var(--ui-text);
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .token-value {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
  }

  .contrast-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    flex-shrink: 0;
  }

  .contrast-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text);
    white-space: nowrap;
  }

  .contrast-badge.pass {
    border-color: var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .contrast-badge.fail {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .contrast-badge.neutral {
    border-color: var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .contrast-label {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
    padding: 2px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface);
    white-space: nowrap;
  }

  .type-preview {
    width: 48px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    overflow: hidden;
  }

  .sample-line {
    line-height: 1;
    color: var(--ui-text);
    font-family: var(--ui-font-family);
  }

  .spacing-bar-cell {
    width: 140px;
    display: flex;
    align-items: center;
    flex-shrink: 0;
    overflow: hidden;
  }

  .spacing-bar {
    height: 12px;
    min-width: 1px;
    background-color: var(--ui-accent-subtle);
    border: 1px solid var(--ui-accent);
    border-radius: var(--ui-radius-sm);
  }

  .radius-preview-cell {
    width: 40px;
    height: 32px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .radius-square {
    width: 28px;
    height: 28px;
    background-color: var(--ui-surface-active);
    border: 1px solid var(--ui-border-strong);
  }
</style>
