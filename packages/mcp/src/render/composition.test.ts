import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { launchBrowser } from "../capture/browser.js";
import { DesignStore } from "../storage.js";
import { collectCompositionFindings } from "./composition.js";
import { renderTarget } from "./render.js";

const realChromium = { retry: 2, timeout: 60_000 };

function isCaptureUnavailable(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "CAPTURE_UNAVAILABLE"
  );
}

describe("renderTarget composition (real Chromium)", realChromium, () => {
  let browserAvailable = true;
  let tempDir: string;
  let store: DesignStore;

  beforeAll(async () => {
    try {
      const launched = await launchBrowser();
      await launched.close();
    } catch (err: unknown) {
      if (isCaptureUnavailable(err)) {
        browserAvailable = false;
      } else {
        throw err;
      }
    }
  });

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-composition-")
    );
    store = new DesignStore(tempDir);
    await store.writeProject({
      name: "Composition Check",
      platforms: ["web"],
      stage: "screens",
      inspiration: [],
    });
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("reports one cmp-orphan-edge when a two-column layout has an orphan block 6px off a three-block rail", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "orphan-rail",
      name: "Orphan Rail",
      html: `<main style="padding: 32px; display: grid; grid-template-columns: 300px 300px; gap: 32px;">
        <div id="left-1" style="height: 80px;">Left 1</div>
        <div id="right-1" style="height: 80px;">Right 1</div>
        <div id="left-2" style="height: 80px;">Left 2</div>
        <div id="right-2" style="height: 80px;">Right 2</div>
        <div id="left-3" style="height: 80px;">Left 3</div>
        <div id="right-3" style="height: 80px;">Right 3</div>
        <div id="orphan" style="height: 80px; margin-left: 6px;">Orphan</div>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "orphan-rail" },
      viewports: ["desktop"],
      theme: "light",
    });

    const orphanIssues = result.issues.filter(
      (i) => i.rule === "cmp-orphan-edge"
    );
    expect(orphanIssues).toHaveLength(1);
    expect(orphanIssues[0]?.severity).toBe("error");
    expect(orphanIssues[0]?.message).toContain("orphan");
  });

  it("reports cmp-primary-cta for two filled accent buttons in the first fold", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "two-ctas",
      name: "Two CTAs",
      html: `<main style="padding: 32px; display: flex; gap: 16px;">
        <button id="cta-1" type="button" style="background: #2563eb; color: #ffffff; border: 0; padding: 12px 24px;">Start trial</button>
        <a id="cta-2" href="#demo" style="background: #dc2626; color: #ffffff; padding: 12px 24px; text-decoration: none;">Book demo</a>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "two-ctas" },
      viewports: ["desktop"],
      theme: "light",
    });

    const ctaIssues = result.issues.filter((i) => i.rule === "cmp-primary-cta");
    expect(ctaIssues).toHaveLength(1);
    expect(ctaIssues[0]?.severity).toBe("error");
    expect(ctaIssues[0]?.message).toContain("cta-1");
    expect(ctaIssues[0]?.message).toContain("cta-2");
  });

  it("reports cmp-double-border for two adjacent cards with borders 2px apart", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "double-border",
      name: "Double Border",
      html: `<main style="padding: 32px; display: flex; gap: 2px;">
        <div id="card-a" style="width: 240px; height: 140px; border: 1px solid #d4d4d8; padding: 16px;">Card A</div>
        <div id="card-b" style="width: 240px; height: 140px; border: 1px solid #d4d4d8; padding: 16px;">Card B</div>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "double-border" },
      viewports: ["desktop"],
      theme: "light",
    });

    const borderIssues = result.issues.filter(
      (i) => i.rule === "cmp-double-border"
    );
    expect(borderIssues).toHaveLength(1);
    expect(borderIssues[0]?.severity).toBe("error");
    expect(borderIssues[0]?.message).toContain("card-a");
    expect(borderIssues[0]?.message).toContain("card-b");
  });

  it("yields no cmp-balance issue for a balanced centered hero", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "centered-hero",
      name: "Centered Hero",
      html: `<main style="min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 32px; gap: 16px;">
        <span style="font-size: 14px; color: #52525b;">Release 2.0</span>
        <h1 style="font-size: 48px; margin: 0; color: #18181b;">Build With Precision</h1>
        <p style="font-size: 18px; margin: 0; max-width: 520px; color: #3f3f46;">Balanced layouts align optical weight around the viewport center.</p>
        <a href="#start" style="padding: 12px 24px; background: #18181b; color: #ffffff; text-decoration: none; border-radius: 6px;">Get started</a>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "centered-hero" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(result.issues.filter((i) => i.rule === "cmp-balance")).toEqual([]);
  });

  it("reports cmp-density-cv for three sections of equal density with profile marketing", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "equal-density",
      name: "Equal Density",
      profile: "marketing",
      html: `<main>
        <section data-section="s1" style="height: 300px; padding: 48px;">
          <h2 style="margin: 0 0 12px 0; font-size: 28px;">Section One</h2>
          <p style="margin: 0; font-size: 16px; max-width: 480px;">Identical content density in the first band.</p>
        </section>
        <section data-section="s2" style="height: 300px; padding: 48px;">
          <h2 style="margin: 0 0 12px 0; font-size: 28px;">Section Two</h2>
          <p style="margin: 0; font-size: 16px; max-width: 480px;">Identical content density in the second band.</p>
        </section>
        <section data-section="s3" style="height: 300px; padding: 48px;">
          <h2 style="margin: 0 0 12px 0; font-size: 28px;">Section Three</h2>
          <p style="margin: 0; font-size: 16px; max-width: 480px;">Identical content density in the third band.</p>
        </section>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "equal-density" },
      viewports: ["desktop"],
      theme: "light",
    });

    const densityIssues = result.issues.filter(
      (i) => i.rule === "cmp-density-cv"
    );
    expect(densityIssues).toHaveLength(1);
    expect(densityIssues[0]?.severity).toBe("warning");
  });

  it("ignores chrome elements in both collector findings and render issues", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertScreen({
      id: "chrome-ignored",
      name: "Chrome Ignored",
      html: `<main style="padding: 32px; display: flex; flex-direction: column; gap: 16px;">
        <div id="b1" style="height: 40px;">Block 1</div>
        <div id="b2" style="height: 40px;">Block 2</div>
        <div id="b3" style="height: 40px;">Block 3</div>
        <div data-design-agent-chrome style="margin-left: 6px;">
          <div style="display: flex; gap: 2px;">
            <div style="width: 120px; height: 60px; border: 1px solid #18181b;">Chrome card 1</div>
            <div style="width: 120px; height: 60px; border: 1px solid #18181b;">Chrome card 2</div>
          </div>
          <button type="button" style="background: #2563eb; color: #ffffff;">Chrome CTA 1</button>
          <a href="#chrome" style="background: #dc2626; color: #ffffff;">Chrome CTA 2</a>
        </div>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "chrome-ignored" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(result.issues.filter((i) => i.rule === "cmp-orphan-edge")).toEqual(
      []
    );
    expect(result.issues.filter((i) => i.rule === "cmp-primary-cta")).toEqual(
      []
    );
    expect(result.issues.filter((i) => i.rule === "cmp-double-border")).toEqual(
      []
    );

    const launched = await launchBrowser();
    try {
      const context = await launched.browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      try {
        const page = await context.newPage();
        await page.setContent(
          `<div data-design-agent-root>
            <p id="visible-copy">Visible</p>
            <div data-design-agent-chrome data-section="chrome-sec" style="height: 120px; border: 1px solid #000000; background: #f4f4f5;">
              <button type="button" style="background: #2563eb; color: #ffffff;">Hidden Chrome CTA</button>
            </div>
          </div>`,
          { waitUntil: "load" }
        );
        const findings = await page.evaluate(collectCompositionFindings);
        expect(findings.elements.map((e) => e.id)).toEqual(["visible-copy"]);
        expect(findings.blocks.map((b) => b.id)).toEqual(["visible-copy"]);
        expect(findings.ctas).toEqual([]);
        expect(findings.borders).toEqual([]);
        expect(findings.sections).toEqual([]);
      } finally {
        await context.close();
      }
    } finally {
      await launched.close();
    }
  });

  it("does not emit composition issues when rendering components", async (ctx) => {
    if (!browserAvailable) {
      ctx.skip();
      return;
    }

    await store.upsertComponent({
      id: "cta-pair",
      name: "CTA Pair",
      description: "Two accent buttons",
      variants: ["default"],
      states: ["default"],
      tokens: [],
      html: `<div style="display: flex; gap: 2px;">
        <button type="button" style="background: #2563eb; color: #ffffff; border: 1px solid #1d4ed8;">One</button>
        <button type="button" style="background: #dc2626; color: #ffffff; border: 1px solid #b91c1c;">Two</button>
      </div>`,
    });

    const result = await renderTarget(store, {
      target: { kind: "component", id: "cta-pair" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(result.issues.filter((i) => i.rule.startsWith("cmp-"))).toEqual([]);
  });
});
