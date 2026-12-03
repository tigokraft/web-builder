import {
  buildScreenDoc,
  usabilityIssues,
  type UsabilityFindings,
} from "@design-agent/rules";
import type { Browser } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { collectUsabilityFindings } from "./usability.js";

const realChromium = { retry: 2, timeout: 60_000 };

function isCaptureUnavailable(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "CAPTURE_UNAVAILABLE"
  );
}

const FLAWED = `<main style="font: 16px/1.5 system-ui; color: #222; padding: 32px; max-width: 720px">
  <h1 style="margin: 0 0 24px">Account settings</h1>
  <p style="margin: 0">Intro copy for the settings page that sits above the next heading.</p>
  <h2 style="margin: 16px 0 24px">Profile Details And Preferences</h2>
  <p style="margin: 0">Read our <a href="#" style="color: #333; text-decoration: none">privacy terms</a> before you change anything on this page.</p>
  <form>
    <input type="email" placeholder="you@example.com">
    <label><input type="checkbox" checked> Send me product news and offers</label>
    <label><input type="checkbox" checked> Remember me</label>
    <div class="actions" style="display: flex; gap: 8px; margin-top: 16px">
      <button type="button" style="padding: 8px 16px">Delete account</button>
      <button type="submit" style="padding: 8px 16px">Save All Changes</button>
    </div>
  </form>
  <div style="display: flex; gap: 2px">
    <a href="#" aria-label="Edit" style="display: block; width: 16px; height: 16px"></a>
    <a href="#" aria-label="Copy" style="display: block; width: 16px; height: 16px"></a>
  </div>
  <table>
    <thead><tr><th>Invoice</th><th>Amount</th></tr></thead>
    <tbody>
      <tr><td>INV-001</td><td style="text-align: left; width: 160px">$1,240.00</td></tr>
      <tr><td>INV-002</td><td style="text-align: left; width: 160px">$12.50</td></tr>
    </tbody>
  </table>
  <img src="does-not-exist.png" alt="" width="40" height="40">
  <div role="dialog" aria-label="Edit profile" style="position: fixed; top: 100px; left: 100px; width: 400px; height: 300px; background: #fff"></div>
  <div role="dialog" aria-label="Discard changes" style="position: fixed; top: 150px; left: 150px; width: 300px; height: 150px; background: #fff"></div>
</main>`;

const CLEAN = `<main style="font: 16px/1.5 system-ui; color: #222; padding: 32px; max-width: 720px">
  <h1 style="margin: 0 0 24px">Account settings</h1>
  <p style="margin: 0">Intro copy for the settings page that sits above the next heading.</p>
  <h2 style="margin: 48px 0 16px">Profile details</h2>
  <p style="margin: 0">Read our <a href="#" style="color: #333">privacy terms</a> before you change anything on this page.</p>
  <form>
    <label for="email">Email</label>
    <input id="email" type="email" placeholder="you@example.com">
    <label><input type="checkbox"> Send me product news and offers</label>
    <label><input type="checkbox" checked> Remember me</label>
    <div class="actions" style="display: flex; gap: 8px; margin-top: 16px">
      <button type="button" style="padding: 8px 16px; margin-inline-end: auto">Delete account</button>
      <button type="submit" style="padding: 8px 16px">Save changes</button>
    </div>
  </form>
  <div style="display: flex; gap: 12px">
    <a href="#" aria-label="Edit" style="display: block; width: 24px; height: 24px"></a>
    <a href="#" aria-label="Copy" style="display: block; width: 24px; height: 24px"></a>
  </div>
  <table>
    <thead><tr><th>Invoice</th><th style="text-align: right">Amount</th></tr></thead>
    <tbody>
      <tr><td>INV-001</td><td style="text-align: right; width: 160px">$1,240.00</td></tr>
      <tr><td>INV-002</td><td style="text-align: right; width: 160px">$12.50</td></tr>
    </tbody>
  </table>
</main>`;

describe("collectUsabilityFindings (real Chromium)", realChromium, () => {
  let launched: LaunchedBrowser | null = null;

  beforeAll(async () => {
    try {
      launched = await launchBrowser();
    } catch (err: unknown) {
      if (!isCaptureUnavailable(err)) throw err;
    }
  });

  afterAll(async () => {
    await launched?.close();
  });

  async function collect(browser: Browser, html: string): Promise<UsabilityFindings> {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      const page = await context.newPage();
      await page.setContent(
        buildScreenDoc({ html, title: "Usability", cssVars: "", theme: "light", measureHook: true }),
        { waitUntil: "load" }
      );
      return await page.evaluate(collectUsabilityFindings);
    } finally {
      await context.close();
    }
  }

  function rulesOf(findings: UsabilityFindings): string[] {
    return usabilityIssues(findings, { path: "screens.t", where: "at desktop", isScreen: true })
      .map((i) => i.rule)
      .sort();
  }

  it("reports each phase 1 defect on a flawed page", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const findings = await collect(launched.browser, FLAWED);
    expect(findings.fields).toEqual([
      expect.objectContaining({ kind: "email", hasPlaceholder: true, hasNearbyText: false }),
    ]);
    expect(findings.checkedBoxes.map((b) => b.label)).toEqual([
      "Send me product news and offers",
      "Remember me",
    ]);
    expect(findings.headings).toContainEqual(
      expect.objectContaining({ level: 2, spaceAbove: 16, spaceBelow: 24 })
    );
    expect(findings.smallTargets).toHaveLength(2);
    expect(findings.brokenImages).toHaveLength(1);
    expect(rulesOf(findings)).toEqual([
      "ctl-destructive-gap",
      "frm-label",
      "frm-prechecked-consent",
      "hit-target",
      "hit-target",
      "lnk-prose-cue",
      "ovl-stacked-modal",
      "rt-broken-image",
      "typ-heading-space",
      "typ-label-case",
      "typ-numeric-align",
    ]);
  });

  it("reports nothing on the corrected page", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const findings = await collect(launched.browser, CLEAN);
    expect(rulesOf(findings)).toEqual([]);
  });
});
