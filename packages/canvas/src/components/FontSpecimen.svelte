<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import {
    CAPTION_SIZES,
    HEADING_SIZES,
    HEADING_WEIGHTS,
    fontStack,
    fontTargets,
    fontsStatusLabel,
    formatSizeAdjust,
    specimenPalette,
    verdictLabel,
  } from "../lib/fonts";
  import type { SpecimenColors } from "../lib/fonts";
  import type { FontsStatus } from "../lib/types";

  let fonts = $derived(store.state?.fonts ?? null);
  let status = $derived<FontsStatus>(store.state?.fontsStatus ?? "none");
  let targets = $derived(fontTargets(fonts));
  let pairing = $derived(fonts?.pairing ?? null);
  let sizeAdjust = $derived(pairing?.sizeAdjust);
  let palette = $derived(specimenPalette(store.state?.tokens));
  let colors = $derived<SpecimenColors>(palette[store.theme]);

  let headingStack = $derived(
    fonts ? fontStack(fonts.selection.heading) : "inherit"
  );
  let bodyStack = $derived(fonts ? fontStack(fonts.selection.body) : "inherit");
  let monoStack = $derived(
    fonts?.selection.mono ? fontStack(fonts.selection.mono) : "monospace"
  );

  const HEADING_SAMPLE = "Clear structure, quietly set";
  const PARAGRAPH =
    "Good typography keeps a reader moving without drawing attention to itself. A comfortable line holds between forty-five and seventy-five characters, so the eye can return to the next line without searching for it. Generous leading gives each line room, and a steady size lets a paragraph read as one even surface. Headings carry the structure of the page: they are larger and heavier, but they never need to shout. When the text is set well, the page feels calm, and the person reading can focus on what the words say.";
  const CAPTIONS = [
    "Last edited by Sam Rivera, 14 minutes ago",
    "Shipping is calculated at the next step",
    "Prices include tax where it applies",
  ];
  const INVOICE_ROWS = [
    { item: "Design review", qty: "4", unit: "$120.00", amount: "$480.00" },
    { item: "Prototype build", qty: "12", unit: "$95.00", amount: "$1,140.00" },
    { item: "Hosting, annual", qty: "1", unit: "$240.00", amount: "$240.00" },
  ];
  const INVOICE_TOTAL = "$1,860.00";
  const MONO_CODE =
    "const total = items.reduce((sum, item) => sum + item.amount, 0);";
  const MONO_IDS = "inv_8F3K2-0042   ord_71AQ9   0O  1lI  rn m";
</script>

{#snippet rendition(c: SpecimenColors)}
  <div
    class="rendition-surface"
    style:background-color={c.bg}
    style:color={c.fg}
    style:border-color={c.border}
  >
    <h3
      class="rendition-heading"
      style:font-family={headingStack}
    >
      {HEADING_SAMPLE}
    </h3>
    <p class="rendition-body" style:font-family={bodyStack}>
      Good typography keeps a reader moving without drawing attention to
      itself. A steady size and generous leading let a paragraph read as one
      even surface.
    </p>
    <p
      class="rendition-caption"
      style:font-family={bodyStack}
      style:color={c.muted}
    >
      {CAPTIONS[0]}
    </p>
    <span
      class="rendition-label"
      style:font-family={bodyStack}
      style:color={c.muted}
    >
      Order summary
    </span>
    <span class="rendition-money" style:font-family={bodyStack}>
      {INVOICE_TOTAL}
    </span>
  </div>
{/snippet}

<div class="font-specimen-wrapper" data-theme={store.theme}>
  <div class="sections-container">
    <section class="font-section status-section">
      <div class="status-row">
        <span class="status-label">Fonts status</span>
        <span class="status-badge status-{status}">
          {fontsStatusLabel(status)}
        </span>
      </div>
    </section>

    {#if !fonts || !pairing}
      <div class="empty-fonts">
        <p class="empty-text">
          No fonts yet. Fonts are picked after the guardrails are approved.
        </p>
      </div>
    {:else}
      <section class="font-section">
        <header class="section-heading">
          <h2 class="section-title">Pairing</h2>
          <span class="verdict-badge verdict-{pairing.verdict}">
            {verdictLabel(pairing.verdict)}
          </span>
        </header>
        <div class="pairing-score">
          <span class="score-value">{pairing.score}</span>
          <span class="score-scale">/ 100</span>
        </div>
        {#if pairing.reasons.length > 0}
          <ul class="reasons-list">
            {#each pairing.reasons as reason, idx (idx)}
              <li class="reason-item">{reason}</li>
            {/each}
          </ul>
        {/if}
        {#if sizeAdjust !== undefined}
          <p class="size-adjust-note">
            Size adjust {formatSizeAdjust(sizeAdjust)}: the heading is scaled by
            this factor to match the body x-height. The adjusted samples below
            show it.
          </p>
        {/if}
        <p class="rationale">{fonts.rationale}</p>
      </section>

      {#each targets as target (target.id)}
        <section
          class="font-section"
          data-target-kind="font"
          data-target-id={target.id}
        >
          <header class="section-heading">
            <h2 class="section-title">{target.label}</h2>
            <span class="family-name">{target.pick.family}</span>
          </header>

          <dl class="meta-list">
            {#if target.pick.class}
              <div class="meta-row">
                <dt>Class</dt>
                <dd>{target.pick.class}</dd>
              </div>
            {/if}
            <div class="meta-row">
              <dt>License</dt>
              <dd>{target.pick.license.id}</dd>
            </div>
            <div class="meta-row">
              <dt>Files</dt>
              <dd>{target.pick.files.length}</dd>
            </div>
            <div class="meta-row">
              <dt>Fallback</dt>
              <dd><code>{target.pick.fallback}</code></dd>
            </div>
          </dl>

          <div
            class="specimen-surface"
            style:background-color={colors.bg}
            style:color={colors.fg}
            style:border-color={colors.border}
          >
            {#if target.id === "heading"}
              <div class="heading-rows">
                {#each HEADING_SIZES as size (size)}
                  <div class="heading-row">
                    <span class="size-label" style:color={colors.muted}>
                      {size} px
                    </span>
                    <div class="heading-samples">
                      {#each HEADING_WEIGHTS as weight (weight)}
                        <p
                          class="heading-sample"
                          style:font-family={headingStack}
                          style:font-size="{size}px"
                          style:font-weight={weight}
                        >
                          {HEADING_SAMPLE}
                        </p>
                      {/each}
                      {#if sizeAdjust !== undefined}
                        <p
                          class="heading-sample"
                          style:font-family={headingStack}
                          style:font-size="{Math.round(size * sizeAdjust * 100) /
                            100}px"
                          style:font-weight={600}
                        >
                          {HEADING_SAMPLE}
                          <span
                            class="adjusted-tag"
                            style:color={colors.muted}
                          >
                            adjusted {formatSizeAdjust(sizeAdjust)}
                          </span>
                        </p>
                      {/if}
                    </div>
                  </div>
                {/each}
                <p class="weights-note" style:color={colors.muted}>
                  Weights 600 and 400.
                </p>
              </div>
            {:else if target.id === "body"}
              <div class="body-specimen" style:font-family={bodyStack}>
                <p class="prose">{PARAGRAPH}</p>
                <p class="prose">
                  Payment is due within <strong>30 days</strong> of the invoice
                  date. Late balances are <em>reviewed</em> once a month, and
                  <strong><em>nothing</em></strong> changes without notice.
                </p>

                <table class="invoice">
                  <thead>
                    <tr>
                      <th scope="col">Item</th>
                      <th scope="col" class="num">Qty</th>
                      <th scope="col" class="num">Unit</th>
                      <th scope="col" class="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {#each INVOICE_ROWS as row (row.item)}
                      <tr style:border-color={colors.border}>
                        <td>{row.item}</td>
                        <td class="num">{row.qty}</td>
                        <td class="num">{row.unit}</td>
                        <td class="num">{row.amount}</td>
                      </tr>
                    {/each}
                  </tbody>
                  <tfoot>
                    <tr style:border-color={colors.border}>
                      <th scope="row" colspan="3">Total</th>
                      <td class="num">{INVOICE_TOTAL}</td>
                    </tr>
                  </tfoot>
                </table>

                <div class="captions">
                  {#each CAPTION_SIZES as size, idx (size)}
                    <p
                      class="caption"
                      style:font-size="{size}px"
                      style:color={colors.muted}
                    >
                      {CAPTIONS[idx]} <span class="caption-size">{size} px</span>
                    </p>
                  {/each}
                  <span class="tracked-label" style:color={colors.muted}>
                    Order summary
                  </span>
                </div>
              </div>
            {:else}
              <div class="mono-specimen" style:font-family={monoStack}>
                <pre class="mono-code">{MONO_CODE}</pre>
                <p class="mono-ids">{MONO_IDS}</p>
              </div>
            {/if}
          </div>
        </section>
      {/each}

      <section class="font-section">
        <header class="section-heading">
          <h2 class="section-title">Light and dark</h2>
          <span class="section-note">Colors from the project tokens</span>
        </header>
        <div class="renditions">
          <div class="rendition">
            <span class="rendition-title">Light</span>
            {@render rendition(palette.light)}
          </div>
          <div class="rendition">
            <span class="rendition-title">Dark</span>
            {@render rendition(palette.dark)}
          </div>
        </div>
      </section>
    {/if}
  </div>
</div>

<style>
  .font-specimen-wrapper {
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

  .font-section {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-4);
  }

  .status-section {
    padding: var(--ui-space-3) var(--ui-space-4);
  }

  .status-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .status-label {
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .status-badge,
  .verdict-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .status-badge.status-approved,
  .verdict-badge.verdict-accept {
    border-color: var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .status-badge.status-unreviewed,
  .status-badge.status-none {
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .status-badge.status-changed,
  .verdict-badge.verdict-warn {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .status-badge.status-changes-requested,
  .verdict-badge.verdict-reject {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: var(--ui-space-2);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .section-note,
  .family-name {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .family-name {
    font-weight: 600;
    color: var(--ui-text);
  }

  .pairing-score {
    display: flex;
    align-items: baseline;
    gap: var(--ui-space-1);
  }

  .score-value {
    font-size: 28px;
    font-weight: 600;
    color: var(--ui-text);
  }

  .score-scale {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .reasons-list {
    margin: 0;
    padding-left: var(--ui-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .reason-item,
  .rationale,
  .size-adjust-note {
    font-size: var(--ui-font-size-sm);
    line-height: var(--ui-line-height);
    color: var(--ui-text);
  }

  .rationale,
  .size-adjust-note {
    margin: 0;
  }

  .size-adjust-note {
    color: var(--ui-text-muted);
  }

  .meta-list {
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    gap: var(--ui-space-2) var(--ui-space-6);
  }

  .meta-row {
    display: flex;
    gap: var(--ui-space-2);
    font-size: var(--ui-font-size-sm);
  }

  .meta-row dt {
    color: var(--ui-text-muted);
  }

  .meta-row dd {
    margin: 0;
    color: var(--ui-text);
  }

  .meta-row code {
    padding: 1px var(--ui-space-1);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
  }

  .specimen-surface {
    border: 1px solid;
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-6);
  }

  .heading-rows {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5);
  }

  .heading-row {
    display: grid;
    grid-template-columns: 56px 1fr;
    gap: var(--ui-space-3);
    align-items: baseline;
  }

  .size-label {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-size-sm);
  }

  .heading-samples {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    min-width: 0;
  }

  .heading-sample {
    margin: 0;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }

  .adjusted-tag {
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-size-sm);
    font-weight: 400;
    margin-left: var(--ui-space-2);
  }

  .weights-note {
    margin: 0;
    font-family: var(--ui-font-family);
    font-size: var(--ui-font-size-sm);
  }

  .body-specimen {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-5);
  }

  .prose {
    margin: 0;
    font-size: 16px;
    line-height: 1.5;
    max-width: 66ch;
  }

  .invoice {
    width: 100%;
    max-width: 480px;
    border-collapse: collapse;
    font-size: 14px;
    font-variant-numeric: tabular-nums;
  }

  .invoice th,
  .invoice td {
    padding: var(--ui-space-2) var(--ui-space-2);
    text-align: left;
    font-weight: 400;
  }

  .invoice thead th {
    font-weight: 600;
  }

  .invoice tbody tr,
  .invoice tfoot tr {
    border-top: 1px solid;
  }

  .invoice tfoot th,
  .invoice tfoot td {
    font-weight: 600;
  }

  .invoice .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .captions {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .caption {
    margin: 0;
    line-height: 1.4;
  }

  .caption-size {
    margin-left: var(--ui-space-2);
    opacity: 0.8;
  }

  .tracked-label {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .mono-specimen {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
  }

  .mono-code,
  .mono-ids {
    margin: 0;
    font-family: inherit;
    font-size: 14px;
    line-height: 1.5;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }

  .renditions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: var(--ui-space-4);
  }

  .rendition {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
    min-width: 0;
  }

  .rendition-title {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text-muted);
  }

  .rendition-surface {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-3);
    border: 1px solid;
    border-radius: var(--ui-radius-md);
    padding: var(--ui-space-6);
  }

  .rendition-heading {
    margin: 0;
    font-size: 32px;
    font-weight: 600;
    line-height: 1.2;
  }

  .rendition-body {
    margin: 0;
    font-size: 16px;
    line-height: 1.5;
    max-width: 66ch;
  }

  .rendition-caption {
    margin: 0;
    font-size: 13px;
  }

  .rendition-label {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .rendition-money {
    font-size: 20px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .empty-fonts {
    padding: var(--ui-space-6);
    text-align: center;
    background-color: var(--ui-surface);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-md);
  }

  .empty-text {
    font-size: var(--ui-font-size-base);
    color: var(--ui-text-muted);
    margin: 0;
  }
</style>
