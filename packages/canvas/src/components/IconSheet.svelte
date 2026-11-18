<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import { specimenPalette } from "../lib/fonts";
  import { KEYLINE_GRID, LIVE_AREA, iconCards, libraryLabel, licenseStatusLabel, sizedSvg, sourceLabel } from "../lib/icons";

  let icons = $derived(store.state?.icons ?? null);
  let licenseRequest = $derived(store.state?.iconLicenseRequest ?? null);
  let cards = $derived(iconCards(icons));
  let customCards = $derived(cards.filter((c) => c.custom));
  let libraryCards = $derived(cards.filter((c) => !c.custom));
  let context = $derived(libraryCards.slice(0, 4));
  let palette = $derived(specimenPalette(store.state?.tokens));
  let sizes = $derived(icons?.file.sizes ?? [16, 20, 24]);
  let showGrid = $state(true);

  const PREVIEW = 120;
  const SCALE = PREVIEW / 24;

  function percent(n: number): string {
    return `${Math.round(n * 100)}%`;
  }

  function firstSvg(card: (typeof cards)[number]): string | null {
    return card.styles[0]?.svg ?? null;
  }
</script>

<div class="icon-sheet-wrapper">
  {#if licenseRequest}
    <section class="icon-section license-request" aria-labelledby="license-request-title">
      <header class="section-heading">
        <h2 class="section-title" id="license-request-title">License approval: {licenseRequest.name}</h2>
        <span class="verdict-badge verdict-warn">{licenseRequest.license}</span>
      </header>
      <p class="section-note">
        The agent wants to use {licenseRequest.name} (Iconify {licenseRequest.library} {licenseRequest.version}), but {licenseRequest.reason}.
        Approve or request changes in the review bar.
      </p>
      <ul class="obligations">
        {#each licenseRequest.obligations as obligation (obligation)}<li>{obligation}</li>{/each}
      </ul>
      {#if licenseRequest.licenseUrl}
        <a class="license-link" href={licenseRequest.licenseUrl} target="_blank" rel="noreferrer">Read the license</a>
      {/if}
    </section>
  {/if}
  {#if !icons}
    <div class="empty-icons">
      <p class="empty-text">No icons yet. The agent picks a library after the fonts gate.</p>
    </div>
  {:else}
    {@const file = icons.file}
    <div class="sections-container">
      <section class="icon-section">
        <header class="section-heading">
          <h2 class="section-title">{libraryLabel(file)}</h2>
          <span class="verdict-badge verdict-{file.verdict}">{file.score} / 100</span>
        </header>
        <dl class="facts">
          <div><dt>Style</dt><dd>{file.style}</dd></div>
          {#if file.activeStyle}<div><dt>Active</dt><dd>{file.activeStyle}</dd></div>{/if}
          <div><dt>Line</dt><dd>{file.strokeWidth}px</dd></div>
          <div><dt>Sizes</dt><dd>{file.sizes.join(", ")}px</dd></div>
          <div><dt>Source</dt><dd>{sourceLabel(file)}</dd></div>
          <div>
            <dt>License</dt>
            <dd>
              {#if file.licenseUrl}<a class="license-link" href={file.licenseUrl} target="_blank" rel="noreferrer">{file.license}</a>{:else}{file.license}{/if}{#if licenseStatusLabel(file)}, {licenseStatusLabel(file)}{/if}
            </dd>
          </div>
          <div><dt>Icons</dt><dd>{libraryCards.length} library, {customCards.length} custom</dd></div>
        </dl>
        {#if file.obligations && file.obligations.length > 0}
          <ul class="obligations">
            {#each file.obligations as obligation (obligation)}<li>{obligation}</li>{/each}
          </ul>
        {/if}
        <p class="rationale">{file.rationale}</p>
      </section>

      {#if customCards.length > 0}
        <section class="icon-section">
          <header class="section-heading">
            <h2 class="section-title">Custom icons</h2>
            <label class="grid-toggle">
              <input type="checkbox" bind:checked={showGrid} />
              Keylines
            </label>
          </header>
          <p class="section-note">
            Drawn by the agent and checked against the {libraryLabel(file)} style rules. Compare each with the library icons beside it before approving the kit.
          </p>
          {#each customCards as card (card.name)}
            <article class="custom-card" data-target-kind="icon" data-target-id={card.name}>
              <header class="card-heading">
                <span class="icon-name">{card.name}</span>
                <span class="review-badge">Custom: review</span>
              </header>
              <div class="custom-body">
                <div class="keyline" style="width:{PREVIEW}px;height:{PREVIEW}px;background:{palette.light.bg};color:{palette.light.fg}">
                  {#if showGrid}
                    <svg class="grid" viewBox="0 0 24 24" width={PREVIEW} height={PREVIEW} aria-hidden="true">
                      {#each KEYLINE_GRID as n (n)}
                        <line x1={n} y1="0" x2={n} y2="24" />
                        <line x1="0" y1={n} x2="24" y2={n} />
                      {/each}
                      <rect class="live" x={LIVE_AREA.min} y={LIVE_AREA.min} width={LIVE_AREA.max - LIVE_AREA.min} height={LIVE_AREA.max - LIVE_AREA.min} />
                      <line class="center" x1="12" y1="0" x2="12" y2="24" />
                      <line class="center" x1="0" y1="12" x2="24" y2="12" />
                      {#if card.custom?.metrics?.balance}
                        {@const [gx, gy] = card.custom.metrics.balance}
                        <circle class="gravity" cx={gx} cy={gy} r="0.6">
                          <title>Center of gravity ({gx}, {gy})</title>
                        </circle>
                      {/if}
                    </svg>
                  {/if}
                  {#if firstSvg(card)}
                    <span class="keyline-icon">{@html sizedSvg(firstSvg(card) ?? "", 24 * SCALE)}</span>
                  {/if}
                </div>
                <div class="custom-details">
                  {#each card.styles as s (s.style)}
                    <div class="size-rows">
                      {#each ["light", "dark"] as const as mode (mode)}
                        <div class="tile-row" style="background:{palette[mode].bg};color:{palette[mode].fg}">
                          <span class="tile-label" style="color:{palette[mode].muted}">{s.style}{s.active ? " (active)" : ""}</span>
                          {#each sizes as size (size)}
                            <span class="tile" title="{size}px">
                              {#if s.svg}{@html sizedSvg(s.svg, size)}{:else}<span class="missing">missing</span>{/if}
                            </span>
                          {/each}
                          {#if context.length > 0}
                            <span class="divider" style="background:{palette[mode].border}"></span>
                            {#each context as other (other.name)}
                              {@const otherSvg = firstSvg(other)}
                              {#if otherSvg}
                                <span class="tile context" title="{other.name} (library)">{@html sizedSvg(otherSvg, sizes[sizes.length - 1] ?? 24)}</span>
                              {/if}
                            {/each}
                          {/if}
                        </div>
                      {/each}
                    </div>
                  {/each}
                  <p class="description">{card.custom?.description}</p>
                  <dl class="facts small">
                    {#if card.custom?.metrics}
                      {@const m = card.custom.metrics}
                      <div>
                        <dt>Weight</dt>
                        <dd>{percent(m.coverage)}{#if m.library?.coverage}{" "}(set {percent(m.library.coverage[0])} to {percent(m.library.coverage[1])}){/if}</dd>
                      </div>
                      <div>
                        <dt>Size</dt>
                        <dd>{m.extent}{#if m.library}{" "}(set median {m.library.extent}){/if}</dd>
                      </div>
                      {#if m.minGap !== null}<div><dt>Smallest gap</dt><dd>{m.minGap}</dd></div>{/if}
                    {/if}
                    <div><dt>Searched</dt><dd>{card.custom?.queries.join(", ")}</dd></div>
                    {#if card.custom?.basedOn}<div><dt>Based on</dt><dd>{card.custom.basedOn}</dd></div>{/if}
                    {#if card.usage.length > 0}<div><dt>Used for</dt><dd>{card.usage.join(", ")}</dd></div>{/if}
                  </dl>
                </div>
              </div>
            </article>
          {/each}
        </section>
      {/if}

      <section class="icon-section">
        <header class="section-heading">
          <h2 class="section-title">Library icons</h2>
          <span class="section-note">{libraryCards.length}</span>
        </header>
        {#if libraryCards.length === 0}
          <p class="section-note">None added yet.</p>
        {:else}
          <div class="library-grid">
            {#each libraryCards as card (card.name)}
              <article class="library-card" data-target-kind="icon" data-target-id={card.name}>
                {#each card.styles as s (s.style)}
                  <div class="tile-row compact" style="background:{palette[store.theme].bg};color:{palette[store.theme].fg}">
                    {#each sizes as size (size)}
                      <span class="tile" title="{s.style} {size}px">
                        {#if s.svg}{@html sizedSvg(s.svg, size)}{:else}<span class="missing">missing</span>{/if}
                      </span>
                    {/each}
                  </div>
                {/each}
                <span class="icon-name">{card.name}</span>
                {#if card.styles.some((s) => s.active)}<span class="section-note">with active style</span>{/if}
              </article>
            {/each}
          </div>
        {/if}
      </section>
    </div>
  {/if}
</div>

<style>
  .icon-sheet-wrapper {
    padding: var(--ui-space-4);
    min-height: 100%;
    background-color: var(--ui-bg);
  }

  .sections-container {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
    max-width: 960px;
  }

  .icon-section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-4);
  }

  .section-heading,
  .card-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .section-heading {
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: var(--ui-space-2);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .license-request {
    border-color: var(--ui-warning);
    margin-bottom: var(--ui-space-4);
  }

  .obligations {
    margin: 0;
    padding-left: var(--ui-space-4);
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
  }

  .license-link {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .section-note,
  .tile-label {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .verdict-badge,
  .review-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .verdict-badge.verdict-warn,
  .review-badge {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .verdict-badge.verdict-reject {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-2) var(--ui-space-4);
    margin: 0;
    font-size: var(--ui-font-size-sm);
  }

  .facts div {
    display: flex;
    gap: var(--ui-space-1);
  }

  .facts dt {
    color: var(--ui-text-muted);
  }

  .facts dd {
    margin: 0;
    color: var(--ui-text);
  }

  .rationale,
  .description {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    line-height: var(--ui-line-height);
    color: var(--ui-text);
  }

  .grid-toggle {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .custom-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    padding: var(--ui-space-3);
    border: 1px solid var(--ui-warning);
    border-radius: var(--ui-radius-md);
  }

  .icon-name {
    font-size: var(--ui-font-size-sm);
    font-weight: 600;
    color: var(--ui-text);
    overflow-wrap: anywhere;
  }

  .custom-body {
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-4);
  }

  .keyline {
    position: relative;
    flex: none;
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
  }

  .grid {
    position: absolute;
    inset: 0;
    z-index: 1;
    pointer-events: none;
    stroke: var(--ui-danger);
    stroke-opacity: 0.3;
    stroke-width: 0.06;
    fill: none;
  }

  .grid .live {
    stroke-opacity: 0.8;
    stroke-width: 0.08;
    stroke-dasharray: 0.3 0.3;
  }

  .grid .gravity {
    fill: var(--ui-accent);
    fill-opacity: 0.8;
    stroke: none;
  }

  .grid .center {
    stroke-opacity: 0.6;
  }

  .keyline-icon {
    position: absolute;
    inset: 0;
    display: flex;
  }

  .custom-details {
    display: flex;
    flex: 1 1 20rem;
    flex-direction: column;
    gap: var(--ui-space-2);
    min-width: 0;
  }

  .size-rows {
    display: flex;
    flex-direction: column;
    border-radius: var(--ui-radius-sm);
    overflow: hidden;
    border: 1px solid var(--ui-border);
  }

  .tile-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--ui-space-3);
    padding: var(--ui-space-2) var(--ui-space-3);
  }

  .tile-row.compact {
    gap: var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
  }

  .tile-label {
    min-width: 7rem;
  }

  .tile {
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .divider {
    width: 1px;
    align-self: stretch;
  }

  .missing {
    font-size: var(--ui-font-size-xs);
    color: var(--ui-danger-text);
  }

  .library-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: var(--ui-space-3);
  }

  .library-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    min-width: 0;
  }

  .empty-icons {
    display: flex;
    justify-content: center;
    padding: var(--ui-space-8);
  }

  .empty-text {
    color: var(--ui-text-muted);
    font-size: var(--ui-font-size-base);
  }
</style>
