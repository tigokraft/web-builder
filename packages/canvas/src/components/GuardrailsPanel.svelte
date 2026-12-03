<script lang="ts">
  import { store } from "../lib/canvas-state.svelte";
  import IssueList from "./IssueList.svelte";
  import type { GuardrailsStatus } from "../lib/types";
  import { dealRows } from "../lib/landing";
  import {
    artDirectionSentences,
    compiledFields,
    postureLabel,
  } from "../lib/art-direction";

  let rawGuardrails = $derived(store.state?.guardrails ?? null);
  let effectiveGuardrails = $derived(store.state?.effectiveGuardrails ?? null);
  let guardrails = $derived(effectiveGuardrails ?? rawGuardrails);
  let compiled = $derived(compiledFields(rawGuardrails, effectiveGuardrails));
  let fontsFromPosture = $derived(compiled.has("fonts.maxFamilies"));
  let radiusFromPosture = $derived(
    compiled.has("radius.allowedPx") || compiled.has("radius.maxPx")
  );
  let colorFromPosture = $derived(compiled.has("color.maxAccents"));
  let layoutFromPosture = $derived(compiled.has("layout.minWhitespaceRatio"));
  let forbidFromPosture = $derived(
    compiled.has("forbid.gradient") || compiled.has("forbid.box-shadow")
  );

  let artDirection = $derived(store.state?.artDirection ?? null);
  let artPosture = $derived(
    artDirection ? postureLabel(artDirection.meta.posture) : ""
  );
  let artMetaphor = $derived(artDirection?.meta.metaphor?.trim() ?? "");
  let artSentences = $derived(
    artDirection ? artDirectionSentences(artDirection) : []
  );

  let brief = $derived(store.state?.project?.brief);
  let onlyness = $derived(brief?.onlyness?.trim() ?? "");
  let thisNotThat = $derived(brief?.thisNotThat ?? []);
  let antiReferences = $derived(brief?.antiReferences ?? []);
  let hasBriefDirection = $derived(
    onlyness.length > 0 ||
      thisNotThat.length > 0 ||
      antiReferences.length > 0
  );

  let guardrailsStatus = $derived<GuardrailsStatus>(
    store.state?.guardrailsStatus ?? "none"
  );
  let issues = $derived(store.state?.guardrailsIssues ?? []);
  let landing = $derived(store.state?.landing);
  let landingRows = $derived(landing ? dealRows(landing) : []);

  function formatStatus(status: GuardrailsStatus): string {
    switch (status) {
      case "approved":
        return "Approved";
      case "unreviewed":
        return "Not reviewed yet";
      case "changed":
        return "Changed since approval";
      case "changes-requested":
        return "Changes requested";
      case "none":
      default:
        return "No guardrails yet";
    }
  }

  let statusText = $derived(formatStatus(guardrailsStatus));

  let fontsSentence = $derived.by(() => {
    const f = guardrails?.fonts;
    if (!f) return null;
    if (
      f.maxFamilies !== undefined &&
      f.allowedFamilies &&
      f.allowedFamilies.length > 0
    ) {
      return `Max ${f.maxFamilies} font ${f.maxFamilies === 1 ? "family" : "families"}: ${f.allowedFamilies.join(", ")}.`;
    }
    if (f.maxFamilies !== undefined) {
      return `Max ${f.maxFamilies} font ${f.maxFamilies === 1 ? "family" : "families"}.`;
    }
    if (f.allowedFamilies && f.allowedFamilies.length > 0) {
      return `Allowed font families: ${f.allowedFamilies.join(", ")}.`;
    }
    return null;
  });

  let radiusSentence = $derived.by(() => {
    const r = guardrails?.radius;
    if (!r) return null;
    if (r.maxPx !== undefined && r.allowedPx && r.allowedPx.length > 0) {
      return `Radius at most ${r.maxPx}px, allowed ${r.allowedPx.join(", ")}.`;
    }
    if (r.maxPx !== undefined) {
      return `Radius at most ${r.maxPx}px.`;
    }
    if (r.allowedPx && r.allowedPx.length > 0) {
      return `Allowed radius values: ${r.allowedPx.join(", ")}.`;
    }
    return null;
  });

  let colorSentence = $derived.by(() => {
    const c = guardrails?.color;
    if (!c) return null;
    if (c.maxAccents !== undefined) {
      return `Max ${c.maxAccents} accent ${c.maxAccents === 1 ? "color" : "colors"}.`;
    }
    return null;
  });

  let layoutSentences = $derived.by(() => {
    const l = guardrails?.layout;
    if (!l) return [];
    const list: string[] = [];
    if (l.profile) {
      list.push(`Profile: ${l.profile}.`);
    }
    if (
      l.minWhitespaceRatio !== undefined ||
      l.maxWhitespaceRatio !== undefined
    ) {
      const min =
        l.minWhitespaceRatio !== undefined
          ? String(l.minWhitespaceRatio)
          : "0";
      const max =
        l.maxWhitespaceRatio !== undefined
          ? String(l.maxWhitespaceRatio)
          : "unlimited";
      list.push(`Whitespace ratio: min ${min}, max ${max}.`);
    }
    if (l.firstViewportMinWhitespaceRatio !== undefined) {
      list.push(
        `First viewport min whitespace ratio: ${l.firstViewportMinWhitespaceRatio}.`
      );
    }
    if (l.maxDistinctFontSizes !== undefined) {
      list.push(`Max ${l.maxDistinctFontSizes} distinct font sizes.`);
    }
    if (l.maxAlignmentEdges !== undefined) {
      list.push(`Max ${l.maxAlignmentEdges} alignment edges.`);
    }
    if (l.maxDistinctColors !== undefined) {
      list.push(`Max ${l.maxDistinctColors} distinct colors.`);
    }
    return list;
  });

  let forbidItems = $derived(guardrails?.forbid ?? []);
  let notes = $derived(guardrails?.notes ?? []);
</script>

<div class="guardrails-panel-wrapper" data-theme={store.theme}>
  <div class="sections-container">
    <section
      class="guardrail-section status-section"
      data-target-kind="guardrails"
      data-target-id="status"
    >
      <div class="status-row">
        <span class="status-label">Guardrails status</span>
        <span class="status-badge status-{guardrailsStatus}">{statusText}</span>
      </div>
    </section>

    {#if artDirection}
      <section
        class="guardrail-section"
        data-target-kind="guardrails"
        data-target-id="art-direction"
      >
        <header class="section-heading">
          <h2 class="section-title">Art direction</h2>
          <span class="severity-badge">{artPosture}</span>
        </header>
        {#if artMetaphor}
          <p class="art-metaphor">{artMetaphor}</p>
        {/if}
        <div class="sentence-list">
          {#each artSentences as sentence, idx (idx)}
            <p class="rule-sentence">{sentence}</p>
          {/each}
        </div>
      </section>
    {/if}

    {#if hasBriefDirection}
      <section
        class="guardrail-section"
        data-target-kind="guardrails"
        data-target-id="brief-direction"
      >
        <header class="section-heading">
          <h2 class="section-title">Client direction</h2>
        </header>
        {#if onlyness}
          <p class="rule-sentence">{onlyness}</p>
        {/if}
        {#if thisNotThat.length > 0}
          <ul class="notes-list">
            {#each thisNotThat as item, idx (idx)}
              <li class="note-item">{item.isThis}, not {item.notThat}</li>
            {/each}
          </ul>
        {/if}
        {#if antiReferences.length > 0}
          <ul class="notes-list anti-ref-list">
            {#each antiReferences as item, idx (idx)}
              <li class="note-item">
                <span>
                  {item.forbiddenTraits.length > 0
                    ? `${item.label}: ${item.forbiddenTraits.join(", ")}`
                    : item.label}
                </span>
                {#if item.rationale?.trim()}
                  <span class="anti-ref-rationale">{item.rationale}</span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
      </section>
    {/if}

    {#if !guardrails}
      <div class="empty-guardrails">
        <p class="empty-text">No guardrails yet.</p>
      </div>
    {:else}
      {#if fontsSentence}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="fonts"
        >
          <header class="section-heading">
            <div class="section-title-group">
              <h2 class="section-title">Fonts</h2>
              {#if fontsFromPosture}
                <span class="severity-badge from-posture">from posture</span>
              {/if}
            </div>
            {#if guardrails.fonts?.severity}
              <span class="severity-badge">{guardrails.fonts.severity}</span>
            {/if}
          </header>
          <p class="rule-sentence">{fontsSentence}</p>
        </section>
      {/if}

      {#if radiusSentence}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="radius"
        >
          <header class="section-heading">
            <div class="section-title-group">
              <h2 class="section-title">Radius</h2>
              {#if radiusFromPosture}
                <span class="severity-badge from-posture">from posture</span>
              {/if}
            </div>
            {#if guardrails.radius?.severity}
              <span class="severity-badge">{guardrails.radius.severity}</span>
            {/if}
          </header>
          <p class="rule-sentence">{radiusSentence}</p>
        </section>
      {/if}

      {#if colorSentence}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="color"
        >
          <header class="section-heading">
            <div class="section-title-group">
              <h2 class="section-title">Color</h2>
              {#if colorFromPosture}
                <span class="severity-badge from-posture">from posture</span>
              {/if}
            </div>
            {#if guardrails.color?.severity}
              <span class="severity-badge">{guardrails.color.severity}</span>
            {/if}
          </header>
          <p class="rule-sentence">{colorSentence}</p>
        </section>
      {/if}

      {#if layoutSentences.length > 0}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="layout"
        >
          <header class="section-heading">
            <div class="section-title-group">
              <h2 class="section-title">Layout</h2>
              {#if layoutFromPosture}
                <span class="severity-badge from-posture">from posture</span>
              {/if}
            </div>
            {#if guardrails.layout?.severity}
              <span class="severity-badge">{guardrails.layout.severity}</span>
            {/if}
          </header>
          <div class="sentence-list">
            {#each layoutSentences as sentence, idx (idx)}
              <p class="rule-sentence">{sentence}</p>
            {/each}
          </div>
        </section>
      {/if}

      {#if forbidItems.length > 0}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="forbid"
        >
          <header class="section-heading">
            <div class="section-title-group">
              <h2 class="section-title">Forbidden</h2>
              {#if forbidFromPosture}
                <span class="severity-badge from-posture">from posture</span>
              {/if}
            </div>
          </header>
          <div class="forbid-list">
            {#each forbidItems as item, idx (item.id ?? idx)}
              <div class="forbid-card">
                <div class="forbid-header">
                  <span class="forbid-desc">{item.description}</span>
                  {#if item.severity}
                    <span class="severity-badge">{item.severity}</span>
                  {/if}
                </div>
                {#if item.pattern}
                  <div class="forbid-pattern">
                    <span class="pattern-label">Pattern:</span>
                    <code class="pattern-code">{item.pattern}</code>
                  </div>
                {/if}
              </div>
            {/each}
          </div>
        </section>
      {/if}

      {#if notes.length > 0}
        <section
          class="guardrail-section"
          data-target-kind="guardrails"
          data-target-id="notes"
        >
          <header class="section-heading">
            <h2 class="section-title">Checked by critique only</h2>
          </header>
          <ul class="notes-list">
            {#each notes as note, idx (idx)}
              <li class="note-item">{note}</li>
            {/each}
          </ul>
        </section>
      {/if}
    {/if}

    {#if landing}
      <section
        class="guardrail-section"
        data-target-kind="guardrails"
        data-target-id="landing"
      >
        <header class="section-heading">
          <h2 class="section-title">Landing deal</h2>
        </header>
        <p class="rule-sentence">Kind: {landing.kind}</p>
        <div class="deal-parts-list">
          {#each landingRows as row (row.part)}
            <div class="deal-part-card">
              <div class="deal-part-row">
                <span class="part-name">{row.part}</span>
                <code class="pattern-code">{row.option}</code>
                {#if row.description}
                  <span class="part-desc">{row.description}</span>
                {/if}
              </div>
              {#if row.vetoes.length > 0}
                <div class="veto-list">
                  {#each row.vetoes as veto, idx (idx)}
                    <div class="veto-item">
                      <code class="pattern-code veto-option">{veto.option}</code>
                      <span class="veto-reason">{veto.reason}</span>
                    </div>
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      </section>
    {/if}

    <section class="guardrail-section">
      <header class="section-heading">
        <h2 class="section-title">Guardrails issues</h2>
      </header>
      <IssueList {issues} />
    </section>
  </div>
</div>

<style>
  .guardrails-panel-wrapper {
    padding: var(--ui-space-4);
    min-height: 100%;
    background-color: var(--ui-bg);
  }

  .sections-container {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-4);
    max-width: 800px;
  }

  .guardrail-section {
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

  .status-badge {
    font-size: var(--ui-font-size-xs);
    font-weight: 600;
    padding: 2px var(--ui-space-2);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .status-badge.status-approved {
    border-color: var(--ui-border-strong);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text);
  }

  .status-badge.status-unreviewed {
    border-color: var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .status-badge.status-changed {
    border-color: var(--ui-warning);
    background-color: var(--ui-warning-subtle);
    color: var(--ui-warning-text);
  }

  .status-badge.status-changes-requested {
    border-color: var(--ui-danger);
    background-color: var(--ui-danger-subtle);
    color: var(--ui-danger-text);
  }

  .status-badge.status-none {
    border-color: var(--ui-border);
    background-color: var(--ui-surface);
    color: var(--ui-text-muted);
  }

  .section-heading {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
    border-bottom: 1px solid var(--ui-border);
    padding-bottom: var(--ui-space-2);
  }

  .section-title-group {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
  }

  .section-title {
    margin: 0;
    font-size: var(--ui-font-size-base);
    font-weight: 600;
    color: var(--ui-text);
  }

  .severity-badge {
    font-size: var(--ui-font-size-xs);
    padding: 1px var(--ui-space-1);
    border-radius: var(--ui-radius-sm);
    border: 1px solid var(--ui-border);
    background-color: var(--ui-surface-hover);
    color: var(--ui-text-muted);
  }

  .severity-badge.from-posture {
    font-weight: 500;
  }

  .art-metaphor {
    margin: 0;
    font-style: italic;
    font-size: var(--ui-font-size-sm);
    line-height: var(--ui-line-height);
    color: var(--ui-text-muted);
  }

  .anti-ref-list {
    gap: var(--ui-space-2);
  }

  .anti-ref-rationale {
    display: block;
    margin-top: var(--ui-space-1);
    font-size: var(--ui-font-size-xs);
    color: var(--ui-text-muted);
  }

  .rule-sentence {
    margin: 0;
    font-size: var(--ui-font-size-sm);
    line-height: var(--ui-line-height);
    color: var(--ui-text);
  }

  .sentence-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .forbid-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .forbid-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    padding: var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface);
  }

  .forbid-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--ui-space-2);
  }

  .forbid-desc {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
  }

  .forbid-pattern {
    display: flex;
    align-items: center;
    gap: var(--ui-space-1);
    font-size: var(--ui-font-size-xs);
  }

  .pattern-label {
    color: var(--ui-text-muted);
  }

  .pattern-code {
    padding: 1px var(--ui-space-1);
    background-color: var(--ui-surface-hover);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    color: var(--ui-text);
  }

  .notes-list {
    margin: 0;
    padding-left: var(--ui-space-4);
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
  }

  .note-item {
    font-size: var(--ui-font-size-sm);
    color: var(--ui-text);
    line-height: var(--ui-line-height);
  }

  .empty-guardrails {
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

  .deal-parts-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-2);
  }

  .deal-part-card {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    padding: var(--ui-space-2);
    border: 1px solid var(--ui-border);
    border-radius: var(--ui-radius-sm);
    background-color: var(--ui-surface);
  }

  .deal-part-row {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    flex-wrap: wrap;
    font-size: var(--ui-font-size-sm);
  }

  .part-name {
    font-weight: 600;
    color: var(--ui-text);
  }

  .part-desc {
    color: var(--ui-text);
    line-height: var(--ui-line-height);
  }

  .veto-list {
    display: flex;
    flex-direction: column;
    gap: var(--ui-space-1);
    padding-left: var(--ui-space-3);
    margin-top: var(--ui-space-1);
  }

  .veto-item {
    display: flex;
    align-items: center;
    gap: var(--ui-space-2);
    font-size: var(--ui-font-size-xs);
  }

  .veto-option {
    text-decoration: line-through;
    color: var(--ui-text-muted);
  }

  .veto-reason {
    color: var(--ui-text-muted);
  }
</style>
