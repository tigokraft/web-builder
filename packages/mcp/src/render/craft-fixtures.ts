export type CraftPosture = "swiss" | "editorial" | "consumer";

export interface CraftedFixture {
  id: string;
  posture: CraftPosture;
  html: string;
}

export interface FlawedFixture extends CraftedFixture {
  expectRule: string;
}

const SAMPLE_MEDIA_BLUE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'%3E%3Crect width='320' height='180' fill='%23dbeafe'/%3E%3Ccircle cx='160' cy='90' r='44' fill='%232563eb'/%3E%3C/svg%3E";
const SAMPLE_MEDIA_AMBER =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 320 180'%3E%3Crect width='320' height='180' fill='%23fef3c7'/%3E%3Crect x='96' y='44' width='128' height='92' rx='12' fill='%23d97706'/%3E%3C/svg%3E";
const SAMPLE_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 80 80'%3E%3Crect width='80' height='80' fill='%23e4e4e7'/%3E%3Ccircle cx='40' cy='32' r='14' fill='%2352525b'/%3E%3Cpath d='M16 74c4-14 14-20 24-20s20 6 24 20' fill='%2352525b'/%3E%3C/svg%3E";

/**
 * Ten calibrated HTML screens across Swiss, editorial, and consumer postures
 * that satisfy all Wave 2 craft rules without errors.
 */
export const CRAFTED_FIXTURES: readonly CraftedFixture[] = [
  {
    id: "swiss-settings-list",
    posture: "swiss",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 720px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89); }
      .list { list-style: none; margin: 0; }
      .panel { border: 1px solid oklch(0.9197 0.004 286.32); border-radius: 12px; padding: 16px; background: oklch(1 0 0); }
      @media (min-width: 768px) { .page { padding: 32px; } .panel { padding: 24px; } }
      .row { display: flex; align-items: center; gap: 12px; padding: 12px 0; }
      .divider { border: 0; border-top: 1px solid oklch(0.9197 0.004 286.32); margin: 0 0 0 32px; }
      .check { appearance: none; width: 16px; height: 16px; border: 1px solid oklch(0.5517 0.0138 285.94); border-radius: 3px; background: oklch(1 0 0); margin-left: auto; flex-shrink: 0; }
    </style>
    <main class="page">
      <h1 style="font-size: 28px; font-weight: 600; line-height: 1.2; margin: 0 0 8px 0;">Workspace Settings</h1>
      <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0 0 24px 0;">Control notifications and automated export defaults.</p>
      <ul class="panel list">
        <li class="row"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="oklch(0.2103 0.0059 285.89)" stroke-width="2"><circle cx="12" cy="12" r="8"/></svg><div><div id="setting-1" style="font-size: 16px; line-height: 1.4;">Daily audit digest</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Sent at 08:00 UTC</div></div><input class="check" type="checkbox" aria-labelledby="setting-1" checked /></li>
        <hr class="divider" />
        <li class="row"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="oklch(0.2103 0.0059 285.89)" stroke-width="2"><rect x="4" y="4" width="16" height="16" rx="2"/></svg><div><div id="setting-2" style="font-size: 16px; line-height: 1.4;">Strict token export</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Validate schema on save</div></div><input class="check" type="checkbox" aria-labelledby="setting-2" /></li>
        <hr class="divider" />
        <li class="row"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="oklch(0.2103 0.0059 285.89)" stroke-width="2"><path d="M4 12h16"/></svg><div><div id="setting-3" style="font-size: 16px; line-height: 1.4;">Release webhooks</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Notify build runners</div></div><input class="check" type="checkbox" aria-labelledby="setting-3" checked /></li>
        <hr class="divider" />
        <li class="row"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="oklch(0.2103 0.0059 285.89)" stroke-width="2"><path d="M12 4v16"/></svg><div><div id="setting-4" style="font-size: 16px; line-height: 1.4;">Archive inactive branches</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">After 30 days</div></div><input class="check" type="checkbox" aria-labelledby="setting-4" /></li>
      </ul>
    </main>`,
  },
  {
    id: "swiss-data-table",
    posture: "swiss",
    html: `<style>
      .page { padding: 16px; max-width: 960px; margin: 0 auto; display: flex; flex-direction: column; gap: 24px; color: oklch(0.2103 0.0059 285.89); }
      .kpis { display: grid; grid-template-columns: 1fr; gap: 16px; }
      .kpi { border: 1px solid oklch(0.9197 0.004 286.32); border-radius: 8px; padding: 16px; background: oklch(1 0 0); display: flex; flex-direction: column; gap: 8px; }
      @media (min-width: 768px) { .page { padding: 32px; } .kpis { grid-template-columns: repeat(3, 1fr); } .kpi { padding: 24px; } }
      .num { font-variant-numeric: tabular-nums; text-align: right; }
    </style>
    <main class="page">
      <div>
        <h1 style="font-size: 28px; font-weight: 600; line-height: 1.2; margin: 0 0 8px 0;">Regional Revenue</h1>
        <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Fourth-quarter settlement totals across active regions.</p>
      </div>
      <div class="kpis">
        <div class="kpi"><span style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Net Volume</span><span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">$482,910</span></div>
        <div class="kpi"><span style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Settlements</span><span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">1,428</span></div>
        <div class="kpi"><span style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Growth</span><span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">+14.2%</span></div>
      </div>
      <table style="width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums;">
        <thead><tr><th style="padding: 8px 8px; text-align: left; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Region</th><th class="num" style="padding: 8px 8px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Volume</th><th class="num" style="padding: 8px 8px; font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Change</th></tr></thead>
        <tbody>
          <tr style="border-top: 1px solid oklch(0.9197 0.004 286.32);"><td style="padding: 12px 8px; font-size: 16px;">North America</td><td class="num" style="padding: 12px 8px; font-size: 16px;">$240,120</td><td class="num" style="padding: 12px 8px; font-size: 16px;">+12.4%</td></tr>
          <tr style="border-top: 1px solid oklch(0.9197 0.004 286.32);"><td style="padding: 12px 8px; font-size: 16px;">Europe</td><td class="num" style="padding: 12px 8px; font-size: 16px;">$164,500</td><td class="num" style="padding: 12px 8px; font-size: 16px;">+18.1%</td></tr>
          <tr style="border-top: 1px solid oklch(0.9197 0.004 286.32);"><td style="padding: 12px 8px; font-size: 16px;">Asia Pacific</td><td class="num" style="padding: 12px 8px; font-size: 16px;">$78,290</td><td class="num" style="padding: 12px 8px; font-size: 16px;">+9.6%</td></tr>
        </tbody>
      </table>
    </main>`,
  },
  {
    id: "swiss-grouped-form",
    posture: "swiss",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 600px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89); }
      @media (min-width: 768px) { .page { padding: 32px; } }
      .form { display: flex; flex-direction: column; gap: 24px; }
      .field { display: flex; flex-direction: column; gap: 8px; }
      .input { padding: 10px 16px; font-size: 16px; line-height: 1.4; border: 1px solid oklch(0.8711 0.0055 286.29); border-radius: 6px; background: oklch(1 0 0); color: oklch(0.2103 0.0059 285.89); }
    </style>
    <main class="page">
      <h1 style="font-size: 28px; font-weight: 600; line-height: 1.2; margin: 0 0 8px 0;">Create API Key</h1>
      <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0 0 24px 0;">Issue a scoped credential for automated deployment jobs.</p>
      <form class="form">
        <div class="field"><label for="k-name" style="font-size: 16px; font-weight: 500; line-height: 1.4;">Key label</label><input id="k-name" class="input" type="text" value="Production runner" /></div>
        <div class="field"><label for="k-owner" style="font-size: 16px; font-weight: 500; line-height: 1.4;">Owner email</label><input id="k-owner" class="input" type="email" value="ops@example.com" /></div>
        <div class="field"><label for="k-env" style="font-size: 16px; font-weight: 500; line-height: 1.4;">Environment</label><select id="k-env" class="input"><option>Production</option><option>Staging</option></select></div>
        <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 16px; line-height: 1.5;"><input type="checkbox" style="appearance: none; width: 16px; height: 16px; border: 1px solid oklch(0.5517 0.0138 285.94); border-radius: 3px; background: oklch(1 0 0); flex-shrink: 0;" />Require signed commits on push</label>
        <button type="submit" style="align-self: flex-start; padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2103 0.0059 285.89); background: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0);">Generate key</button>
      </form>
    </main>`,
  },
  {
    id: "editorial-article",
    posture: "editorial",
    html: `<style>
      .page { padding: 16px; max-width: 720px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04); display: flex; flex-direction: column; gap: 20px; }
      .quote { background: oklch(0.9699 0.0013 106.42); border-radius: 8px; padding: 16px; margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: 20px; line-height: 1.4; }
      @media (min-width: 768px) { .page { padding: 32px; } .quote { padding: 24px; } }
    </style>
    <main class="page">
      <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4444 0.0096 73.64);">Architecture Essay</div>
      <h1 style="font-family: Georgia, 'Times New Roman', serif; font-size: 40px; font-weight: 700; line-height: 1.1; letter-spacing: -0.02em; margin: 0;">Proportional Grids in Print and Screen</h1>
      <p style="font-size: 20px; line-height: 1.45; color: oklch(0.3741 0.0087 67.56); max-width: 58ch; margin: 0;">How classical margin ratios translate cleanly into responsive interfaces without losing typographic calm.</p>
      <div style="font-size: 12px; color: oklch(0.4444 0.0096 73.64);">By Clara Vance · <time style="font-variant-numeric: tabular-nums;">2026-11-14</time></div>
      <figure style="margin: 0;">
        <img src="${SAMPLE_MEDIA_BLUE}" alt="Geometric proportion diagram" style="display: block; width: 100%; height: 220px; border-radius: 8px; object-fit: cover;" />
        <figcaption style="font-size: 12px; line-height: 1.4; color: oklch(0.4444 0.0096 73.64); margin-top: 8px;">Figure 1: Nested margin progression across breakpoints.</figcaption>
      </figure>
      <p style="font-size: 16px; line-height: 1.6; max-width: 62ch; margin: 0;">Bookmakers established clear relationships between outer margins and inner column gutters centuries before pixels existed. When containers shrink on smaller viewports, preserving step-down padding keeps the visual hierarchy legible.</p>
      <blockquote class="quote">Rhythm emerges when whitespace scales together with type rather than collapsing at the edges.</blockquote>
      <p style="font-size: 16px; line-height: 1.6; max-width: 62ch; margin: 0;">By tying line length to sixty characters and keeping display tracking tight, long-form reading surfaces remain restful across desktop and handheld screens alike.</p>
    </main>`,
  },
  {
    id: "editorial-landing",
    posture: "editorial",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 1080px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04); display: flex; flex-direction: column; gap: 40px; }
      .split { display: grid; grid-template-columns: 1fr; gap: 24px; align-items: center; }
      .cols { display: grid; grid-template-columns: 1fr; gap: 24px; }
      .band { background: oklch(0.9699 0.0013 106.42); border-radius: 12px; padding: 20px; display: flex; flex-direction: column; gap: 16px; }
      @media (min-width: 768px) { .page { padding: 32px; gap: 48px; } .split { grid-template-columns: 1fr 1fr; } .cols { grid-template-columns: repeat(3, 1fr); } .band { padding: 32px; } }
    </style>
    <main class="page">
      <section style="display: flex; flex-direction: column; gap: 16px; align-items: flex-start;">
        <span style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4444 0.0096 73.64);">Autumn Issue</span>
        <h1 style="font-family: Georgia, 'Times New Roman', serif; font-size: 44px; font-weight: 700; line-height: 1.1; letter-spacing: -0.02em; margin: 0; max-width: 18ch;">Independent Publishing for Technical Teams</h1>
        <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); max-width: 56ch; margin: 0;">Long-form engineering essays, archival monographs, and annotated release notes crafted for quiet reading.</p>
        <button type="button" style="padding: 12px 24px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2161 0.0061 56.04); background: oklch(0.2161 0.0061 56.04); color: oklch(1 0 0);">Read latest issue</button>
      </section>
      <section class="split">
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <h2 style="font-family: Georgia, 'Times New Roman', serif; font-size: 28px; line-height: 1.2; margin: 0;">Edited with care</h2>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Every article passes structural typography checks before publication so footnotes, tables, and diagrams sit cleanly in flow.</p>
        </div>
        <img src="${SAMPLE_MEDIA_AMBER}" alt="Editorial composition" style="display: block; width: 100%; height: 220px; border-radius: 8px; object-fit: cover;" />
      </section>
      <section class="cols">
        <div><h3 style="font-size: 20px; line-height: 1.25; margin: 0 0 8px 0;">Archival permanence</h3><p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Static editions export cleanly without broken dependencies.</p></div>
        <div><h3 style="font-size: 20px; line-height: 1.25; margin: 0 0 8px 0;">Tabular clarity</h3><p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Benchmarks and financial ledgers stay vertically aligned.</p></div>
        <div><h3 style="font-size: 20px; line-height: 1.25; margin: 0 0 8px 0;">Measured margins</h3><p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Comfortable line lengths hold steady across every screen.</p></div>
      </section>
      <section class="band">
        <h2 style="font-family: Georgia, 'Times New Roman', serif; font-size: 28px; line-height: 1.2; margin: 0;">Subscribe to the quarterly dispatch</h2>
        <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); max-width: 56ch; margin: 0;">Four curated volumes each year covering systems craft, visual rhythm, and durable software.</p>
        <button type="button" style="align-self: flex-start; padding: 12px 24px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2161 0.0061 56.04); background: oklch(1 0 0); color: oklch(0.2161 0.0061 56.04);">Request invitation</button>
      </section>
    </main>`,
  },
  {
    id: "editorial-pricing",
    posture: "editorial",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 1040px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04); display: flex; flex-direction: column; gap: 28px; }
      .tiers { display: grid; grid-template-columns: 1fr; gap: 20px; }
      .tier { border: 1px solid oklch(0.8687 0.0043 56.37); border-radius: 12px; padding: 20px; background: oklch(1 0 0); display: flex; flex-direction: column; gap: 16px; }
      @media (min-width: 768px) { .page { padding: 32px; } .tiers { grid-template-columns: repeat(3, 1fr); } .tier { padding: 28px; } }
    </style>
    <main class="page">
      <div>
        <div style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4444 0.0096 73.64); margin-bottom: 8px;">Membership</div>
        <h1 style="font-family: Georgia, 'Times New Roman', serif; font-size: 40px; line-height: 1.1; letter-spacing: -0.02em; margin: 0 0 8px 0;">Simple annual editions</h1>
        <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Choose the tier that matches your reading group or studio.</p>
      </div>
      <div class="tiers">
        <div class="tier">
          <h2 style="font-family: Georgia, 'Times New Roman', serif; font-size: 20px; line-height: 1.25; margin: 0;">Reader</h2>
          <span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">$48</span>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Full digital archive and quarterly essays for one seat.</p>
          <button type="button" style="margin-top: auto; padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2161 0.0061 56.04); background: oklch(1 0 0); color: oklch(0.2161 0.0061 56.04);">Select Reader</button>
        </div>
        <div class="tier" style="border-color: oklch(0.2161 0.0061 56.04);">
          <h2 style="font-family: Georgia, 'Times New Roman', serif; font-size: 20px; line-height: 1.25; margin: 0;">Print &amp; Web</h2>
          <span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">$96</span>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Quarterly sewn-spine volumes shipped worldwide plus archive.</p>
          <button type="button" style="margin-top: auto; padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2161 0.0061 56.04); background: oklch(0.2161 0.0061 56.04); color: oklch(1 0 0);">Select Print</button>
        </div>
        <div class="tier">
          <h2 style="font-family: Georgia, 'Times New Roman', serif; font-size: 20px; line-height: 1.25; margin: 0;">Studio</h2>
          <span data-kpi style="font-size: 28px; font-weight: 600; line-height: 1.2; font-variant-numeric: tabular-nums;">$240</span>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.3741 0.0087 67.56); margin: 0;">Ten team seats, shared reading notes, and print copies.</p>
          <button type="button" style="margin-top: auto; padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2161 0.0061 56.04); background: oklch(1 0 0); color: oklch(0.2161 0.0061 56.04);">Select Studio</button>
        </div>
      </div>
    </main>`,
  },
  {
    id: "consumer-home",
    posture: "consumer",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { background: oklch(0.9707 0.0027 286.35); min-height: 100vh; padding: 24px; display: flex; flex-direction: column; gap: 24px; color: oklch(0.2103 0.0059 285.89); }
      .chips { display: flex; flex-wrap: wrap; gap: 8px; }
      .chip { font-size: 14px; font-weight: 500; line-height: 16px; padding: 8px 16px; border-radius: 9999px; border: 1px solid oklch(0.8711 0.0055 286.29); background: oklch(1 0 0); color: oklch(0.2103 0.0059 285.89); }
      .cards { display: grid; grid-template-columns: 1fr; gap: 16px; }
      .card { background: oklch(1 0 0); border-radius: 16px; padding: 16px; box-shadow: 0 4px 16px oklch(0 0 0 / 0.06); display: flex; flex-direction: column; gap: 12px; }
      @media (min-width: 768px) { .page { padding: 32px; } .cards { grid-template-columns: 1fr 1fr; } .card { padding: 24px; } }
    </style>
    <main class="page">
      <h1 style="font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0;">Today</h1>
      <div class="chips">
        <button type="button" class="chip" style="background: oklch(0.2103 0.0059 285.89); border-color: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0);">All updates</button>
        <button type="button" class="chip">Trips</button>
        <button type="button" class="chip">Saved</button>
      </div>
      <div class="cards">
        <div class="card">
          <h2 style="font-size: 20px; font-weight: 600; line-height: 1.25; margin: 0;">Morning trail</h2>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Clear ridge conditions expected before noon with light coastal wind.</p>
        </div>
        <div class="card">
          <h2 style="font-size: 20px; font-weight: 600; line-height: 1.25; margin: 0;">Weekend ferry</h2>
          <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Boarding opens twenty minutes prior to the morning departure.</p>
        </div>
      </div>
    </main>`,
  },
  {
    id: "consumer-onboarding",
    posture: "consumer",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 520px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89); }
      .card { border: 1px solid oklch(0.9197 0.004 286.32); border-radius: 16px; padding: 20px; background: oklch(1 0 0); display: flex; flex-direction: column; gap: 16px; }
      @media (min-width: 768px) { .page { padding: 32px; } .card { padding: 28px; } }
      .icon-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-size: 16px; font-weight: 500; line-height: 1.4; padding: 12px 24px 12px 20px; border-radius: 12px; border: 1px solid oklch(0.2103 0.0059 285.89); }
    </style>
    <main class="page">
      <div class="card">
        <span style="font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; color: oklch(0.4419 0.0146 285.79);">Step 1 of 3</span>
        <h1 style="font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0;">Import your playlists</h1>
        <p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Connect an existing library or start fresh with curated radio mixes.</p>
        <div style="display: flex; flex-direction: column; gap: 12px;">
          <button type="button" class="icon-btn" style="background: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="8"/><path d="M12 8v8M8 12h8"/></svg>
            <span>Connect music library</span>
          </button>
          <button type="button" class="icon-btn" style="background: oklch(1 0 0); color: oklch(0.2103 0.0059 285.89);">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14M13 6l6 6-6 6"/></svg>
            <span>Continue with fresh feed</span>
          </button>
        </div>
      </div>
    </main>`,
  },
  {
    id: "consumer-product-grid",
    posture: "consumer",
    html: `<style>
      button, input, select, textarea { font: inherit; }
      .page { padding: 16px; max-width: 1080px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89); display: flex; flex-direction: column; gap: 24px; }
      .grid { display: grid; grid-template-columns: 1fr; gap: 20px; }
      .card { border: 1px solid oklch(0.9197 0.004 286.32); border-radius: 16px; padding: 16px; background: oklch(1 0 0); overflow: hidden; display: flex; flex-direction: column; gap: 12px; }
      @media (min-width: 768px) { .page { padding: 32px; } .grid { grid-template-columns: repeat(3, 1fr); } .card { padding: 24px; } }
      .btn { padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 8px; border: 1px solid oklch(0.2103 0.0059 285.89); background: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0); align-self: flex-start; }
    </style>
    <main class="page">
      <div style="display: flex; align-items: baseline; justify-content: space-between;">
        <h1 style="font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0;">Desk Goods</h1>
        <span data-kpi style="font-size: 16px; font-variant-numeric: tabular-nums; color: oklch(0.4419 0.0146 285.79);">3 items</span>
      </div>
      <div class="grid">
        <div class="card"><img src="${SAMPLE_MEDIA_BLUE}" alt="Ceramic mug" style="display: block; width: 100%; height: 160px; object-fit: cover;" /><h2 style="font-size: 20px; line-height: 1.25; margin: 0;">Stoneware Mug</h2><p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Matte glaze ceramic vessel.</p><span data-kpi style="font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums;">$34.00</span><button type="button" class="btn">Add to bag</button></div>
        <div class="card"><img src="${SAMPLE_MEDIA_AMBER}" alt="Brass tray" style="display: block; width: 100%; height: 160px; object-fit: cover;" /><h2 style="font-size: 20px; line-height: 1.25; margin: 0;">Valet Tray</h2><p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Brushed brass pen organizer.</p><span data-kpi style="font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums;">$58.00</span><button type="button" class="btn">Add to bag</button></div>
        <div class="card"><img src="${SAMPLE_MEDIA_BLUE}" alt="Linen notebook" style="display: block; width: 100%; height: 160px; object-fit: cover;" /><h2 style="font-size: 20px; line-height: 1.25; margin: 0;">Grid Notebook</h2><p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Lay-flat stitched 120gsm stock.</p><span data-kpi style="font-size: 16px; font-weight: 600; font-variant-numeric: tabular-nums;">$22.00</span><button type="button" class="btn">Add to bag</button></div>
      </div>
    </main>`,
  },
  {
    id: "consumer-profile",
    posture: "consumer",
    html: `<style>
      .page { padding: 16px; max-width: 680px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89); display: flex; flex-direction: column; gap: 24px; }
      .panel { border: 1px solid oklch(0.9197 0.004 286.32); border-radius: 16px; padding: 20px; background: oklch(1 0 0); }
      @media (min-width: 768px) { .page { padding: 32px; } .panel { padding: 28px; } }
      .list { list-style: none; margin: 0; padding: 0; }
      .row { display: flex; align-items: center; gap: 12px; padding: 12px 0; }
      .divider { border: 0; border-top: 1px solid oklch(0.9197 0.004 286.32); margin: 0 0 0 52px; }
    </style>
    <main class="page">
      <div class="panel" style="display: flex; align-items: center; gap: 16px;">
        <img src="${SAMPLE_AVATAR}" alt="Maya Lin" style="width: 64px; height: 64px; border-radius: 50%; flex-shrink: 0;" />
        <div><h1 style="font-size: 28px; font-weight: 700; line-height: 1.2; margin: 0 0 4px 0;">Maya Lin</h1><p style="font-size: 16px; line-height: 1.5; color: oklch(0.4419 0.0146 285.79); margin: 0;">Industrial designer in Seattle</p></div>
      </div>
      <div class="panel" style="display: flex; flex-direction: column; gap: 16px;">
        <h2 style="font-size: 20px; font-weight: 600; line-height: 1.25; margin: 0;">Collaborators</h2>
        <ul class="list">
          <li class="row"><img src="${SAMPLE_AVATAR}" alt="Noah" style="width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;" /><div><div style="font-size: 16px; line-height: 1.4;">Noah Patel</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Hardware Lead</div></div></li>
          <hr class="divider" />
          <li class="row"><img src="${SAMPLE_AVATAR}" alt="Elena" style="width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;" /><div><div style="font-size: 16px; line-height: 1.4;">Elena Rostova</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Design Systems</div></div></li>
          <hr class="divider" />
          <li class="row"><img src="${SAMPLE_AVATAR}" alt="Sam" style="width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;" /><div><div style="font-size: 16px; line-height: 1.4;">Samira Haddad</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Prototyping</div></div></li>
          <hr class="divider" />
          <li class="row"><img src="${SAMPLE_AVATAR}" alt="Leo" style="width: 40px; height: 40px; border-radius: 50%; flex-shrink: 0;" /><div><div style="font-size: 16px; line-height: 1.4;">Leo Takahashi</div><div style="font-size: 12px; line-height: 1.4; color: oklch(0.4419 0.0146 285.79);">Research</div></div></li>
        </ul>
      </div>
    </main>`,
  },
];

/**
 * Ten single-defect HTML screens, each clean except for one targeted Wave 2
 * craft error rule.
 */
export const FLAWED_FIXTURES: readonly FlawedFixture[] = [
  {
    id: "flawed-nested-padding",
    posture: "swiss",
    expectRule: "spa-nested-padding",
    html: `<main style="padding: 24px; max-width: 640px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 16px 0;">Nested Surface</h1>
      <div style="background: oklch(0.9674 0.0013 286.38); padding: 16px; border-radius: 12px;">
        <div style="background: oklch(1 0 0); padding: 32px;">
          <p style="font-size: 16px; line-height: 1.5; margin: 0;">Inner surface uses larger padding than its outer container.</p>
        </div>
      </div>
    </main>`,
  },
  {
    id: "flawed-grouping",
    posture: "swiss",
    expectRule: "spa-grouping",
    html: `<main style="padding: 24px; max-width: 560px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 16px 0;">Account Details</h1>
      <form style="display: flex; flex-direction: column; gap: 16px;">
        <div style="display: flex; flex-direction: column; gap: 16px;">
          <label for="g-name" style="font-size: 16px; line-height: 1.5;">Full name</label>
          <input id="g-name" type="text" value="Ada Lovelace" style="padding: 10px 16px; font-size: 16px; border: 1px solid oklch(0.8711 0.0055 286.29); border-radius: 6px;" />
        </div>
        <div style="display: flex; flex-direction: column; gap: 16px;">
          <label for="g-mail" style="font-size: 16px; line-height: 1.5;">Work email</label>
          <input id="g-mail" type="email" value="ada@example.com" style="padding: 10px 16px; font-size: 16px; border: 1px solid oklch(0.8711 0.0055 286.29); border-radius: 6px;" />
        </div>
        <button type="submit" style="align-self: flex-start; padding: 10px 20px; font-size: 16px; line-height: 1.4; border-radius: 6px; border: 1px solid oklch(0.2103 0.0059 285.89); background: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0);">Save</button>
      </form>
    </main>`,
  },
  {
    id: "flawed-pill-padding",
    posture: "consumer",
    expectRule: "spa-pill-padding",
    html: `<main style="padding: 24px; max-width: 600px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 12px 0;">Search Filters</h1>
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Apply active view constraints to narrow the catalog.</p>
      <button type="button" style="height: 40px; padding: 0 8px; border-radius: 9999px; font-size: 16px; line-height: 1.4; border: 1px solid oklch(0.2103 0.0059 285.89); background: oklch(0.2103 0.0059 285.89); color: oklch(1 0 0);">Filter results</button>
    </main>`,
  },
  {
    id: "flawed-checkbox-radius",
    posture: "swiss",
    expectRule: "srf-checkbox-radius",
    html: `<main style="padding: 24px; max-width: 600px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 12px 0;">Notification Preferences</h1>
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Choose which weekly summaries arrive in your inbox.</p>
      <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 16px; line-height: 1.5;">
        <input type="checkbox" style="appearance: none; width: 16px; height: 16px; border: 1px solid oklch(0.3703 0.0119 285.81); border-radius: 50%; background: oklch(1 0 0);" />
        Enable daily digest
      </label>
    </main>`,
  },
  {
    id: "flawed-tabular-nums",
    posture: "swiss",
    expectRule: "typ-tabular-nums",
    html: `<main style="padding: 24px; max-width: 640px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 12px 0;">Quarterly Totals</h1>
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Gross revenue figures reported without tabular numerals.</p>
      <table style="width: 100%; border-collapse: collapse;">
        <thead><tr><th style="padding: 8px 12px; text-align: left; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em;">Quarter</th><th style="padding: 8px 12px; text-align: right; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em;">Revenue</th></tr></thead>
        <tbody>
          <tr style="border-top: 1px solid oklch(0.9197 0.004 286.32);"><td style="padding: 12px; font-size: 16px;">Q4 2026</td><td style="padding: 12px; font-family: Arial, sans-serif; font-size: 16px; text-align: right;">$148,290</td></tr>
        </tbody>
      </table>
    </main>`,
  },
  {
    id: "flawed-depth-stack",
    posture: "consumer",
    expectRule: "srf-depth-stack",
    html: `<main style="padding: 24px; max-width: 640px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 16px 0;">Account Overview</h1>
      <div style="max-width: 420px; background: oklch(0.9288 0.0126 255.51); border: 1px solid oklch(0.7107 0.0351 256.79); box-shadow: 0 8px 24px oklch(0.2077 0.0398 265.75 / 0.12); border-radius: 12px; padding: 24px;">
        <h2 style="font-size: 20px; line-height: 1.25; margin: 0 0 8px 0;">Quarterly summary</h2>
        <p style="font-size: 16px; line-height: 1.5; margin: 0;">Net retention held at 114 percent across enterprise accounts.</p>
      </div>
    </main>`,
  },
  {
    id: "flawed-concentric-radius",
    posture: "consumer",
    expectRule: "spa-concentric-radius",
    html: `<main style="padding: 24px; max-width: 600px; margin: 0 auto; color: oklch(0.2103 0.0059 285.89);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 12px 0;">Featured Artwork</h1>
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Card and inner preview share an identical radius despite an 8px gap.</p>
      <div style="max-width: 340px; border: 1px solid oklch(0.8711 0.0055 286.29); border-radius: 16px; padding: 8px; background: oklch(1 0 0);">
        <img src="${SAMPLE_MEDIA_BLUE}" alt="Preview" style="display: block; width: 100%; height: 180px; border-radius: 16px; object-fit: cover;" />
      </div>
    </main>`,
  },
  {
    id: "flawed-corner-clip",
    posture: "editorial",
    expectRule: "spa-corner-clip",
    html: `<main style="padding: 24px; max-width: 600px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 12px 0;">Gallery Card</h1>
      <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">Square image sits 2px inside a 24px-radius card without clipping.</p>
      <div style="max-width: 340px; border: 1px solid oklch(0.8711 0.0055 286.29); border-radius: 24px; padding: 2px; background: oklch(1 0 0);">
        <img src="${SAMPLE_MEDIA_AMBER}" alt="Square media" style="display: block; width: 100%; height: 180px; object-fit: cover;" />
      </div>
    </main>`,
  },
  {
    id: "flawed-tracking",
    posture: "editorial",
    expectRule: "typ-tracking",
    html: `<main style="padding: 24px; max-width: 720px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04);">
      <h1 style="font-size: 48px; line-height: 1.1; letter-spacing: 0.05em; margin: 0 0 16px 0;">Editorial Headline</h1>
      <p style="font-size: 16px; line-height: 1.5; max-width: 60ch; margin: 0;">Supporting editorial prose set at a readable measure and comfortable line height.</p>
    </main>`,
  },
  {
    id: "flawed-leading",
    posture: "editorial",
    expectRule: "typ-leading",
    html: `<main style="padding: 24px; max-width: 600px; margin: 0 auto; color: oklch(0.2161 0.0061 56.04);">
      <h1 style="font-size: 28px; line-height: 1.2; margin: 0 0 16px 0;">Editorial Essay</h1>
      <p style="font-size: 16px; line-height: 1.1; max-width: 320px; margin: 0;">Design systems succeed when spacing, type hierarchy, and surface contrast follow measurable physical rules rather than arbitrary visual guesswork across screens.</p>
    </main>`,
  },
];
