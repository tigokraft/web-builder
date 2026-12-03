import type {
  ArtDirectionFile,
  ArtDirectionPosture,
  LayoutProfileName,
} from "@design-agent/rules";

export interface PostureBenchmarkEntry {
  posture: ArtDirectionPosture;
  profile: LayoutProfileName;
  artDirection: ArtDirectionFile;
  crafted: string;
  drifted: string;
  expectedDrift: readonly string[];
}

const EDITORIAL_DIAGRAM_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 280'%3E%3Crect width='480' height='280' fill='%23f5f3ee'/%3E%3Crect x='36' y='32' width='220' height='216' fill='none' stroke='%23a8a29e' stroke-width='1.5'/%3E%3Crect x='276' y='32' width='168' height='120' fill='%239a3412' opacity='0.18'/%3E%3Cline x1='36' y1='152' x2='444' y2='152' stroke='%2357534e' stroke-width='1.5'/%3E%3Ccircle cx='146' cy='96' r='34' fill='%231c1917'/%3E%3C/svg%3E";

const CONSUMER_WAVE_SVG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 480 240'%3E%3Crect width='480' height='240' fill='%23e0e7ff'/%3E%3Ccircle cx='240' cy='120' r='74' fill='%234f46e5' opacity='0.22'/%3E%3Ccircle cx='240' cy='120' r='44' fill='%234f46e5'/%3E%3Cpath d='M48 120c44-48 88 48 132 0s88 48 132 0 88 48 120 0' fill='none' stroke='%23312e81' stroke-width='3' stroke-linecap='round'/%3E%3C/svg%3E";

const SWISS_SHARED_STYLE = `
  button, input, select, textarea { font: inherit; }
  .swiss-page {
    max-width: 1120px;
    margin: 0 auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 24px;
    color: oklch(0.2103 0.0059 285.89);
    background: oklch(1 0 0);
  }
  .swiss-grid-2 {
    display: grid;
    grid-template-columns: 1fr;
    gap: 16px;
    align-items: stretch;
  }
  .swiss-grid-2-always {
    display: grid;
    grid-template-columns: repeat(2, 1fr);
    gap: 12px;
    align-items: stretch;
  }
  .swiss-panel {
    border: 1px solid oklch(0.9197 0.004 286.32);
    border-radius: 2px;
    padding: 16px;
    background: oklch(1 0 0);
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .swiss-eyebrow {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: oklch(0.4419 0.0146 285.79);
  }
  .swiss-h1 {
    font-size: 40px;
    font-weight: 600;
    line-height: 1.1;
    letter-spacing: -0.02em;
    margin: 0;
  }
  .swiss-h2 {
    font-size: 20px;
    font-weight: 600;
    line-height: 1.25;
    margin: 0;
  }
  .swiss-kpi {
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
  }
  .swiss-body {
    font-size: 16px;
    line-height: 1.5;
    color: oklch(0.4419 0.0146 285.79);
    margin: 0;
  }
  .swiss-caption {
    font-size: 12px;
    line-height: 1.4;
    color: oklch(0.4419 0.0146 285.79);
  }
  .swiss-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
  }
  .swiss-btn-primary {
    padding: 10px 20px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 2px;
    border: 1px solid oklch(0.5565 0.243 261.95);
    background: oklch(0.5565 0.243 261.95);
    color: oklch(1 0 0);
    cursor: pointer;
    transition: transform 150ms cubic-bezier(0.2, 0, 0.38, 0.9), background-color 150ms cubic-bezier(0.2, 0, 0.38, 0.9);
  }
  .swiss-btn-primary:hover {
    background: oklch(0.509 0.2355 262.19);
    transform: translateY(-1px);
  }
  .swiss-btn-secondary {
    padding: 10px 20px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 2px;
    border: 1px solid oklch(0.8711 0.0055 286.29);
    background: oklch(1 0 0);
    color: oklch(0.2103 0.0059 285.89);
    cursor: pointer;
    transition: background-color 150ms cubic-bezier(0.2, 0, 0.38, 0.9), border-color 150ms cubic-bezier(0.2, 0, 0.38, 0.9);
  }
  .swiss-btn-secondary:hover {
    background: oklch(0.9674 0.0013 286.38);
    border-color: oklch(0.7118 0.0129 286.07);
  }
  .swiss-btn-primary:focus-visible,
  .swiss-btn-secondary:focus-visible {
    outline: 2px solid oklch(0.5565 0.243 261.95);
    outline-offset: 2px;
  }
  .swiss-table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  .swiss-table th {
    padding: 8px 8px;
    text-align: left;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: oklch(0.4419 0.0146 285.79);
  }
  .swiss-table td {
    padding: 12px 8px;
    font-size: 16px;
    line-height: 1.4;
    border-top: 1px solid oklch(0.9197 0.004 286.32);
  }
  .swiss-num {
    text-align: right;
  }
  .swiss-list {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .swiss-row {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    padding: 12px 0;
    border-top: 1px solid oklch(0.9197 0.004 286.32);
    font-size: 16px;
    line-height: 1.4;
  }
  .swiss-row:first-child {
    border-top: 0;
  }
  @media (min-width: 768px) {
    .swiss-page {
      padding: 32px;
    }
    .swiss-grid-2 {
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }
    .swiss-grid-2-always {
      gap: 24px;
    }
    .swiss-panel {
      padding: 24px;
    }
    .swiss-fold-spacer {
      margin-top: 176px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      transition: none !important;
      animation: none !important;
    }
  }
`;

const SWISS_CRAFTED_BODY = `
  <main class="swiss-page">
    <section data-section="header">
      <div id="swiss-hdr-main" style="display: flex; flex-direction: column; gap: 12px; align-items: flex-start;">
        <span class="swiss-eyebrow">Cluster Console</span>
        <h1 class="swiss-h1">Release Ledger</h1>
        <p class="swiss-body" style="max-width: 58ch;">Monitor regional deployment queues, p95 edge latency, and active worker capacity.</p>
        <div class="swiss-actions">
          <button id="swiss-cta-primary" type="button" class="swiss-btn-primary">Deploy release</button>
          <button id="swiss-cta-secondary" type="button" class="swiss-btn-secondary">Export CSV</button>
        </div>
      </div>
    </section>

    <section data-section="metrics" class="swiss-grid-2-always">
      <div id="swiss-kpi-throughput" class="swiss-panel">
        <span class="swiss-eyebrow">Throughput</span>
        <span data-kpi class="swiss-kpi">1,428</span>
        <span class="swiss-caption">requests per minute</span>
      </div>
      <div id="swiss-kpi-latency" class="swiss-panel">
        <span class="swiss-eyebrow">P95 Latency</span>
        <span data-kpi class="swiss-kpi">42 ms</span>
        <span class="swiss-caption">edge gateway median</span>
      </div>
    </section>

    <section data-section="queue" class="swiss-grid-2">
      <div id="swiss-queue-panel" class="swiss-panel">
        <h2 class="swiss-h2">Active Rollouts</h2>
        <table class="swiss-table">
          <thead>
            <tr>
              <th>Region</th>
              <th class="swiss-num">Latency</th>
              <th class="swiss-num">Load</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>US East</td><td class="swiss-num">34 ms</td><td class="swiss-num">62.4%</td></tr>
            <tr><td>EU West</td><td class="swiss-num">41 ms</td><td class="swiss-num">58.1%</td></tr>
            <tr><td>AP South</td><td class="swiss-num">52 ms</td><td class="swiss-num">49.8%</td></tr>
            <tr><td>US West</td><td class="swiss-num">38 ms</td><td class="swiss-num">71.0%</td></tr>
          </tbody>
        </table>
      </div>
      <div id="swiss-audit-panel" class="swiss-panel">
        <h2 class="swiss-h2">Node Checkpoints</h2>
        <ul class="swiss-list">
          <li class="swiss-row"><span>Build oklch(0.5611 0.151 137.35 / 0.067) verified</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">08:14 UTC</time></li>
          <li class="swiss-row"><span>Replica sync complete</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">08:09 UTC</time></li>
          <li class="swiss-row"><span>TLS bundle rotated</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">07:52 UTC</time></li>
          <li class="swiss-row"><span>Snapshot archived</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">07:30 UTC</time></li>
        </ul>
      </div>
    </section>

    <section data-section="regions" class="swiss-grid-2-always swiss-fold-spacer">
      <div id="swiss-region-na" class="swiss-panel">
        <span class="swiss-eyebrow">North America</span>
        <span data-kpi class="swiss-kpi">99.98%</span>
        <span class="swiss-caption">32 healthy workers</span>
      </div>
      <div id="swiss-region-eu" class="swiss-panel">
        <span class="swiss-eyebrow">Europe</span>
        <span data-kpi class="swiss-kpi">99.95%</span>
        <span class="swiss-caption">24 healthy workers</span>
      </div>
    </section>

    <section data-section="capacity" class="swiss-grid-2-always">
      <div id="swiss-cap-cpu" class="swiss-panel">
        <span class="swiss-eyebrow">Compute Pool</span>
        <span data-kpi class="swiss-kpi">64 / 96</span>
        <span class="swiss-caption">allocated cores</span>
      </div>
      <div id="swiss-cap-mem" class="swiss-panel">
        <span class="swiss-eyebrow">Memory Pool</span>
        <span data-kpi class="swiss-kpi">312 GB</span>
        <span class="swiss-caption">reserved heap</span>
      </div>
    </section>
  </main>
`;

const SWISS_DRIFTED_BODY = `
  <main class="swiss-page">
    <section data-section="header">
      <div id="swiss-hdr-main" style="display: flex; flex-direction: column; gap: 12px; align-items: flex-start;">
        <span class="swiss-eyebrow">Cluster Console</span>
        <h1 class="swiss-h1">Release Ledger</h1>
        <p class="swiss-body" style="max-width: 58ch;">Monitor regional deployment queues, p95 edge latency, and active worker capacity.</p>
        <div class="swiss-actions">
          <button id="swiss-cta-primary" type="button" class="swiss-btn-primary swiss-btn-bouncy">Deploy release</button>
          <button id="swiss-cta-competing" type="button" class="swiss-btn-danger">Rollback cluster</button>
        </div>
      </div>
    </section>

    <section data-section="metrics" class="swiss-grid-2-always">
      <div id="swiss-kpi-throughput" class="swiss-panel">
        <span class="swiss-eyebrow">Throughput</span>
        <span data-kpi class="swiss-kpi">1,428</span>
        <span class="swiss-caption">requests per minute</span>
      </div>
      <div id="swiss-kpi-latency" class="swiss-panel">
        <span class="swiss-eyebrow">P95 Latency</span>
        <span data-kpi class="swiss-kpi">42 ms</span>
        <span class="swiss-caption">edge gateway median</span>
      </div>
    </section>

    <section data-section="queue" class="swiss-grid-2">
      <div id="swiss-queue-panel" class="swiss-panel">
        <h2 class="swiss-h2">Active Rollouts</h2>
        <table class="swiss-table">
          <thead>
            <tr>
              <th>Region</th>
              <th class="swiss-num">Latency</th>
              <th class="swiss-num">Load</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>US East</td><td class="swiss-num">34 ms</td><td class="swiss-num">62.4%</td></tr>
            <tr><td>EU West</td><td class="swiss-num">41 ms</td><td class="swiss-num">58.1%</td></tr>
            <tr><td>AP South</td><td class="swiss-num">52 ms</td><td class="swiss-num">49.8%</td></tr>
            <tr><td>US West</td><td class="swiss-num">38 ms</td><td class="swiss-num">71.0%</td></tr>
          </tbody>
        </table>
      </div>
      <div id="swiss-audit-panel" class="swiss-panel">
        <h2 class="swiss-h2">Node Checkpoints</h2>
        <ul class="swiss-list">
          <li class="swiss-row"><span>Build oklch(0.5611 0.151 137.35 / 0.067) verified</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">08:14 UTC</time></li>
          <li class="swiss-row"><span>Replica sync complete</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">08:09 UTC</time></li>
          <li class="swiss-row"><span>TLS bundle rotated</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">07:52 UTC</time></li>
          <li class="swiss-row"><span>Snapshot archived</span><time class="swiss-caption" style="font-variant-numeric: tabular-nums;">07:30 UTC</time></li>
        </ul>
      </div>
    </section>

    <section data-section="regions" class="swiss-grid-2-always swiss-fold-spacer">
      <div id="swiss-region-na" class="swiss-panel">
        <span class="swiss-eyebrow">North America</span>
        <span data-kpi class="swiss-kpi">99.98%</span>
        <span class="swiss-caption">32 healthy workers</span>
      </div>
      <div id="swiss-region-eu" class="swiss-panel">
        <span class="swiss-eyebrow">Europe</span>
        <span data-kpi class="swiss-kpi">99.95%</span>
        <span class="swiss-caption">24 healthy workers</span>
      </div>
    </section>

    <section data-section="capacity" class="swiss-grid-2-always">
      <div id="swiss-cap-orphan" class="swiss-panel" style="margin-left: 6px;">
        <span class="swiss-eyebrow">Compute Pool</span>
        <span data-kpi class="swiss-kpi">64 / 96</span>
        <span class="swiss-caption">allocated cores</span>
      </div>
      <div id="swiss-cap-mem" class="swiss-panel">
        <span class="swiss-eyebrow">Memory Pool</span>
        <span data-kpi class="swiss-kpi">312 GB</span>
        <span class="swiss-caption">reserved heap</span>
      </div>
    </section>
  </main>
`;

const EDITORIAL_SHARED_STYLE = `
  button, input, select, textarea { font: inherit; }
  .ed-page {
    max-width: 1080px;
    margin: 0 auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 32px;
    color: oklch(0.2161 0.0061 56.04);
    background: oklch(1 0 0);
  }
  .ed-hero {
    display: grid;
    grid-template-columns: 1fr;
    gap: 24px;
    align-items: start;
  }
  .ed-eyebrow {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: oklch(0.4444 0.0096 73.64);
  }
  .ed-h1 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 48px;
    font-weight: 700;
    line-height: 1.08;
    letter-spacing: -0.02em;
    margin: 0;
  }
  .ed-h2 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    margin: 0;
  }
  .ed-body {
    font-size: 16px;
    line-height: 1.6;
    color: oklch(0.3741 0.0087 67.56);
    margin: 0;
  }
  .ed-caption {
    font-size: 12px;
    line-height: 1.4;
    color: oklch(0.4444 0.0096 73.64);
  }
  .ed-quote {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 20px;
    line-height: 1.45;
    max-width: 46ch;
    margin: 0;
    color: oklch(0.2161 0.0061 56.04);
  }
  .ed-quiet-band {
    padding: 48px 0;
    border-top: 1px solid oklch(0.9232 0.0026 48.72);
    border-bottom: 1px solid oklch(0.9232 0.0026 48.72);
  }
  .ed-essays {
    display: grid;
    grid-template-columns: 1fr;
    gap: 20px;
  }
  .ed-card {
    background: oklch(0.9643 0.007 88.64);
    border-radius: 2px;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    transition: opacity 240ms cubic-bezier(0.4, 0.14, 0.3, 1), transform 280ms cubic-bezier(0.22, 1, 0.36, 1);
  }
  .ed-card:hover {
    transform: translateY(-2px);
  }
  .ed-btn-primary {
    padding: 12px 24px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 2px;
    border: 1px solid oklch(0.4698 0.143 37.3);
    background: oklch(0.4698 0.143 37.3);
    color: oklch(1 0 0);
    cursor: pointer;
    transition: background-color 240ms cubic-bezier(0.4, 0.14, 0.3, 1), opacity 240ms cubic-bezier(0.4, 0.14, 0.3, 1);
  }
  .ed-btn-primary:hover {
    background: oklch(0.4084 0.1165 38.17);
  }
  .ed-btn-secondary {
    padding: 12px 24px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 2px;
    border: 1px solid oklch(0.2161 0.0061 56.04);
    background: oklch(1 0 0);
    color: oklch(0.2161 0.0061 56.04);
    cursor: pointer;
    transition: background-color 240ms cubic-bezier(0.4, 0.14, 0.3, 1);
  }
  .ed-btn-secondary:hover {
    background: oklch(0.9643 0.007 88.64);
  }
  .ed-btn-primary:focus-visible,
  .ed-btn-secondary:focus-visible {
    outline: 2px solid oklch(0.4698 0.143 37.3);
    outline-offset: 2px;
  }
  @media (min-width: 768px) {
    .ed-page {
      padding: 32px;
      gap: 48px;
    }
    .ed-hero {
      grid-template-columns: 7fr 5fr;
      gap: 32px;
    }
    .ed-quiet-band {
      padding: 72px 0;
    }
    .ed-essays {
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }
    .ed-card {
      padding: 24px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      transition: none !important;
      animation: none !important;
    }
  }
`;

const EDITORIAL_CRAFTED_BODY = `
  <main class="ed-page">
    <section data-section="hero" class="ed-hero">
      <div id="ed-hero-copy" style="display: flex; flex-direction: column; gap: 16px; align-items: flex-start;">
        <span class="ed-eyebrow">Autumn Monograph</span>
        <h1 class="ed-h1">Structures of Quiet Ink</h1>
        <p class="ed-body" style="max-width: 56ch;">How classical grid proportions and warm paper contrast carry long-form technical writing cleanly across viewports.</p>
        <button id="ed-cta-primary" type="button" class="ed-btn-primary">Read Issue 14</button>
      </div>
      <figure id="ed-hero-plate" style="margin: 0; display: flex; flex-direction: column; gap: 8px;">
        <img src="${EDITORIAL_DIAGRAM_SVG}" alt="Editorial proportional grid diagram" style="display: block; width: 100%; height: 220px; border-radius: 2px; object-fit: cover;" />
        <figcaption class="ed-caption">Plate 1 · <time style="font-variant-numeric: tabular-nums;">2026-11-14</time></figcaption>
      </figure>
    </section>

    <section data-section="pullquote" class="ed-quiet-band">
      <blockquote class="ed-quote">Rhythm emerges when open paper scales together with type rather than collapsing at the edges.</blockquote>
      <div class="ed-caption" style="margin-top: 12px;">Clara Vance, Typographic Notes</div>
    </section>

    <section data-section="essays" class="ed-essays">
      <article id="ed-essay-1" class="ed-card">
        <span class="ed-eyebrow">Essay I</span>
        <h2 class="ed-h2">Margins as Structural Tension</h2>
        <p class="ed-body">Generous outer bands hold dense typographic columns together without resorting to heavy frames or shadows.</p>
        <span class="ed-caption">14 min read</span>
      </article>
      <article id="ed-essay-2" class="ed-card">
        <span class="ed-eyebrow">Essay II</span>
        <h2 class="ed-h2">Calibrated Optical Measure</h2>
        <p class="ed-body">Setting sixty-character measures keeps scanning calm across archival monographs and release annotations.</p>
        <span class="ed-caption">11 min read</span>
      </article>
    </section>

    <section data-section="colophon">
      <div id="ed-colophon-box" style="display: flex; flex-direction: column; gap: 16px; align-items: flex-start; border-top: 1px solid oklch(0.9232 0.0026 48.72); padding-top: 24px;">
        <h2 class="ed-h2">Subscribe to the Quarterly Dispatch</h2>
        <p class="ed-body" style="max-width: 56ch;">Four printed and digital editions each year covering systems craft, editorial grids, and durable software.</p>
        <button id="ed-cta-secondary" type="button" class="ed-btn-secondary">Request invitation</button>
      </div>
    </section>
  </main>
`;

const EDITORIAL_DRIFTED_BODY = `
  <main class="ed-page">
    <section data-section="s1" class="ed-equal-band">
      <div id="ed-s1-inner" class="ed-card ed-overshoot-opacity" style="height: 200px;">
        <h2 class="ed-h2">Structures of Quiet Ink</h2>
        <p class="ed-body" style="max-width: 52ch;">Identical band proportions flatten editorial pacing across the page.</p>
        <button type="button" class="ed-btn-primary" style="align-self: flex-start;">Read Issue 14</button>
      </div>
    </section>
    <section data-section="s2" class="ed-equal-band">
      <div id="ed-s2-inner" class="ed-card ed-overshoot-opacity" style="height: 200px;">
        <h2 class="ed-h2">Margins as Structural Tension</h2>
        <p class="ed-body" style="max-width: 52ch;">Identical band proportions flatten editorial pacing across the page.</p>
        <button type="button" class="ed-btn-secondary" style="align-self: flex-start;">Read Essay I</button>
      </div>
    </section>
    <section data-section="s3" class="ed-equal-band">
      <div id="ed-s3-inner" class="ed-card ed-overshoot-opacity" style="height: 200px;">
        <h2 class="ed-h2">Calibrated Optical Measure</h2>
        <p class="ed-body" style="max-width: 52ch;">Identical band proportions flatten editorial pacing across the page.</p>
        <button type="button" class="ed-btn-secondary" style="align-self: flex-start;">Read Essay II</button>
      </div>
    </section>
  </main>
`;

const CONSUMER_SHARED_STYLE = `
  button, input, select, textarea { font: inherit; }
  @keyframes hero-pop {
    from {
      transform: translateY(12px) scale(0.98);
    }
    to {
      transform: translateY(0) scale(1);
    }
  }
  .exp-page {
    max-width: 1120px;
    margin: 0 auto;
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 32px;
    color: oklch(0.2573 0.0861 281.29);
    background: oklch(1 0 0);
  }
  .exp-hero {
    display: grid;
    grid-template-columns: 1fr;
    gap: 24px;
    align-items: start;
    padding-bottom: 16px;
  }
  .exp-eyebrow {
    font-size: 12px;
    font-weight: 600;
    line-height: 1.4;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: oklch(0.4568 0.2146 277.02);
  }
  .exp-h1 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 56px;
    font-weight: 700;
    line-height: 1.05;
    letter-spacing: -0.025em;
    margin: 0;
  }
  .exp-h2 {
    font-family: Georgia, "Times New Roman", serif;
    font-size: 28px;
    font-weight: 600;
    line-height: 1.2;
    margin: 0;
  }
  .exp-h3 {
    font-size: 20px;
    font-weight: 600;
    line-height: 1.25;
    margin: 0;
  }
  .exp-body {
    font-size: 16px;
    line-height: 1.5;
    color: oklch(0.3729 0.0306 259.73);
    margin: 0;
  }
  .exp-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    margin-top: 8px;
  }
  .exp-btn-primary {
    padding: 12px 28px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 9999px;
    border: 0;
    background: oklch(0.5106 0.2301 276.97);
    color: oklch(1 0 0);
    cursor: pointer;
    transition: transform 300ms linear(0, 0.5 18%, 1.05 56%, 0.99 80%, 1), background-color 180ms cubic-bezier(0.2, 0, 0, 1);
  }
  .exp-btn-primary:hover {
    background: oklch(0.4568 0.2146 277.02);
    transform: scale(1.02);
  }
  .exp-btn-secondary {
    padding: 12px 28px;
    font-size: 16px;
    line-height: 1.4;
    white-space: nowrap;
    border-radius: 9999px;
    border: 1px solid oklch(0.2573 0.0861 281.29);
    background: oklch(1 0 0);
    color: oklch(0.2573 0.0861 281.29);
    cursor: pointer;
    transition: background-color 180ms cubic-bezier(0.2, 0, 0, 1);
  }
  .exp-btn-secondary:hover {
    background: oklch(0.9674 0.0013 286.38);
  }
  .exp-btn-primary:focus-visible,
  .exp-btn-secondary:focus-visible {
    outline: 2px solid oklch(0.5106 0.2301 276.97);
    outline-offset: 2px;
  }
  .exp-tonal-card {
    background: oklch(0.9619 0.0179 272.31);
    border-radius: 24px;
    padding: 16px;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .exp-hero-visual {
    animation: hero-pop 350ms linear(0, 0.48 16%, 1.06 54%, 0.99 78%, 1);
  }
  .exp-breather {
    padding: 48px 0;
  }
  .exp-modes {
    display: grid;
    grid-template-columns: 1fr;
    gap: 16px;
  }
  .exp-chip {
    display: inline-block;
    align-self: flex-start;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.3;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 8px 16px;
    border-radius: 9999px;
    background: oklch(1 0 0);
    color: oklch(0.2573 0.0861 281.29);
  }
  .exp-closing-card {
    background: oklch(1 0 0);
    box-shadow: 0 4px 16px oklch(0 0 0 / 0.06);
    border-radius: 24px;
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    align-items: flex-start;
  }
  @media (min-width: 768px) {
    .exp-page {
      padding: 32px;
      gap: 48px;
    }
    .exp-hero {
      grid-template-columns: 1.2fr 0.8fr;
      gap: 32px;
      padding-bottom: 32px;
    }
    .exp-tonal-card {
      padding: 24px;
    }
    .exp-breather {
      padding: 72px 0;
    }
    .exp-modes {
      grid-template-columns: 1fr 1fr;
      gap: 24px;
    }
    .exp-closing-card {
      padding: 32px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      transition: none !important;
      animation: none !important;
    }
  }
`;

const CONSUMER_CRAFTED_BODY = `
  <main class="exp-page">
    <section data-section="hero" class="exp-hero">
      <div id="exp-hero-copy" style="display: flex; flex-direction: column; gap: 16px; align-items: flex-start;">
        <span class="exp-eyebrow">Spatial Audio</span>
        <h1 class="exp-h1">Deep Focus Sound</h1>
        <p class="exp-body" style="max-width: 52ch;">Adaptive acoustic environments tuned in real time for uninterrupted reading, coding, and studio sessions.</p>
        <div class="exp-actions">
          <button id="exp-cta-primary" type="button" class="exp-btn-primary">Start listening</button>
          <button id="exp-cta-secondary" type="button" class="exp-btn-secondary">Preview mixes</button>
        </div>
      </div>
      <div id="exp-hero-card" class="exp-tonal-card exp-hero-visual">
        <img src="${CONSUMER_WAVE_SVG}" alt="Acoustic waveform" style="display: block; width: 100%; height: 180px; border-radius: 8px; object-fit: cover;" />
        <h2 class="exp-h3">Rain on Cedar</h2>
        <p class="exp-body">42 Hz pink-noise floor with gentle spatial drift.</p>
      </div>
    </section>

    <section data-section="breather" class="exp-breather">
      <p class="exp-h2" style="max-width: 34ch; color: oklch(0.2573 0.0861 281.29);">Zero loops, zero vocals, shaped continuously around your session cadence.</p>
    </section>

    <section data-section="modes" class="exp-modes">
      <div id="exp-mode-read" class="exp-tonal-card">
        <span class="exp-chip">Reading</span>
        <h2 class="exp-h2">Soft Horizon</h2>
        <p class="exp-body">Warm low-pass room tone calibrated for long-form essays and afternoon desk work.</p>
      </div>
      <div id="exp-mode-code" class="exp-tonal-card">
        <span class="exp-chip">Deep Work</span>
        <h2 class="exp-h2">Cobalt Pulse</h2>
        <p class="exp-body">Subtle binaural cadence that holds attention steady without distracting transients.</p>
      </div>
    </section>

    <section data-section="closing">
      <div id="exp-closing-card" class="exp-closing-card">
        <h2 class="exp-h2">Offline Listening on Every Device</h2>
        <p class="exp-body" style="max-width: 54ch;">Download lossless ambient stems for flights, quiet rooms, and distraction-free retreats.</p>
        <button id="exp-cta-closing" type="button" class="exp-btn-secondary">Explore library</button>
      </div>
    </section>
  </main>
`;

const CONSUMER_DRIFTED_BODY = `
  <main class="exp-page">
    <section data-section="catalog" style="display: flex; flex-direction: column; gap: 20px;">
      <div id="exp-flat-header" class="exp-tonal-card" style="width: 516px; max-width: 100%; box-sizing: border-box;">
        <h1 class="exp-h3">Deep Focus Sound</h1>
        <p class="exp-body">Adaptive acoustic environments for reading and coding.</p>
      </div>
      <div id="exp-flat-grid" class="exp-modes">
        <div class="exp-tonal-card exp-width-transition">
          <h2 class="exp-h3">Rain on Cedar</h2>
          <p class="exp-body">42 Hz pink-noise floor with gentle spatial drift.</p>
        </div>
        <div class="exp-tonal-card exp-width-transition">
          <h2 class="exp-h3">Soft Horizon</h2>
          <p class="exp-body">Warm low-pass room tone for afternoon desk work.</p>
        </div>
        <div class="exp-tonal-card exp-width-transition">
          <h2 class="exp-h3">Cobalt Pulse</h2>
          <p class="exp-body">Subtle cadence that holds attention steady during work.</p>
        </div>
        <div class="exp-tonal-card exp-width-transition">
          <h2 class="exp-h3">Night Harbor</h2>
          <p class="exp-body">Quiet coastal swell for late-evening reading blocks.</p>
        </div>
      </div>
    </section>
  </main>
`;

/**
 * Three-posture end-to-end calibration benchmark covering Swiss Tool,
 * Print Editorial, and Expressive Consumer screens (crafted vs. drifted).
 */
export const POSTURE_BENCHMARK: readonly PostureBenchmarkEntry[] = [
  {
    posture: "classical_swiss",
    profile: "dashboard",
    artDirection: {
      version: 1,
      meta: {
        posture: "classical_swiss",
        metaphor: "Swiss technical ledger",
      },
    },
    crafted: `<style>${SWISS_SHARED_STYLE}</style>${SWISS_CRAFTED_BODY}`,
    drifted: `<style>${SWISS_SHARED_STYLE}
      .swiss-btn-bouncy {
        transition: transform 200ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 150ms cubic-bezier(0.2, 0, 0.38, 0.9);
      }
      .swiss-btn-danger {
        padding: 10px 20px;
        font-size: 16px;
        line-height: 1.4;
        border-radius: 2px;
        border: 1px solid oklch(0.5692 0.2174 25.93);
        background: oklch(0.5692 0.2174 25.93);
        color: oklch(1 0 0);
        cursor: pointer;
        transition: background-color 150ms cubic-bezier(0.2, 0, 0.38, 0.9);
      }
      .swiss-btn-danger:hover {
        background: oklch(0.5074 0.1912 25.68);
      }
      .swiss-btn-danger:focus-visible {
        outline: 2px solid oklch(0.5692 0.2174 25.93);
        outline-offset: 2px;
      }
    </style>${SWISS_DRIFTED_BODY}`,
    expectedDrift: [
      "cmp-primary-cta",
      "cmp-orphan-edge",
      "mot-expressive-leak",
    ],
  },
  {
    posture: "editorial_print",
    profile: "marketing",
    artDirection: {
      version: 1,
      meta: {
        posture: "editorial_print",
        metaphor: "Print literary monograph",
      },
    },
    crafted: `<style>${EDITORIAL_SHARED_STYLE}</style>${EDITORIAL_CRAFTED_BODY}`,
    drifted: `<style>${EDITORIAL_SHARED_STYLE}
      .ed-overshoot-opacity {
        transition: opacity 240ms cubic-bezier(0.34, 1.56, 0.64, 1);
      }
    </style>${EDITORIAL_DRIFTED_BODY}`,
    expectedDrift: ["cmp-density-cv", "mot-effects-overshoot"],
  },
  {
    posture: "expressive_consumer",
    profile: "marketing",
    artDirection: {
      version: 1,
      meta: {
        posture: "expressive_consumer",
        metaphor: "Tactile acoustic companion",
      },
    },
    crafted: `<style>${CONSUMER_SHARED_STYLE}</style>${CONSUMER_CRAFTED_BODY}`,
    drifted: `<style>${CONSUMER_SHARED_STYLE}
      .exp-width-transition {
        transition: width 240ms cubic-bezier(0.2, 0, 0, 1);
      }
    </style>${CONSUMER_DRIFTED_BODY}`,
    expectedDrift: ["cmp-focal", "mot-layout-property"],
  },
];
