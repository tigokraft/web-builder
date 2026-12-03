import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { DesignStore } from "../storage.js";
import { renderTarget } from "./render.js";
import { collectSlopFindings } from "./slop.js";

const realChromium = { retry: 2, timeout: 60_000 };

const ROW_LIST_HTML = `
<style>
  body { margin: 0; font-family: system-ui, sans-serif; color: #111827; background: #ffffff; }
  .rows { max-width: 640px; margin: 48px auto; padding: 0 24px; }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 16px 0;
    border-bottom: 1px solid #d1d5db;
    font-size: 16px;
    line-height: 1.5;
  }
  .row:last-child { border-bottom: 0; }
</style>
<main>
  <h1 style="font-size: 32px; margin: 48px auto 0; max-width: 640px; padding: 0 24px;">Recent runs</h1>
  <div class="rows">
    <div class="row"><span>Build 412</span><span>Passed</span></div>
    <div class="row"><span>Build 411</span><span>Passed</span></div>
    <div class="row"><span>Build 410</span><span>Failed</span></div>
    <div class="row"><span>Build 409</span><span>Passed</span></div>
  </div>
</main>
`;

describe(
  "craft divider and distributed spacing (real Chromium)",
  realChromium,
  () => {
    let tempDir: string;
    let store: DesignStore;

    beforeEach(async () => {
      tempDir = await fsPromises.mkdtemp(
        path.join(os.tmpdir(), "design-agent-craft-reg-"),
      );
      store = new DesignStore(tempDir);
      await store.writeProject({
        name: "Craft Regressions",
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

    it("border-bottom rows with space-between yield no spa-containment or spa-nested-gap", async () => {
      await store.upsertScreen({
        id: "rows",
        name: "rows",
        html: ROW_LIST_HTML,
        components: [],
      });
      const result = await renderTarget(store, {
        target: { kind: "screen", id: "rows" },
        viewports: ["desktop", "mobile"],
        theme: "light",
      });
      const hits = result.issues.filter(
        (i) => i.rule === "spa-containment" || i.rule === "spa-nested-gap",
      );
      expect(hits).toEqual([]);
    });
  },
);

describe("slop eyebrow numbers (real Chromium)", realChromium, () => {
  let launched: LaunchedBrowser | null = null;
  let available = true;

  beforeAll(async () => {
    try {
      launched = await launchBrowser();
    } catch {
      available = false;
    }
  });

  afterAll(async () => {
    await launched?.close();
    launched = null;
  });

  async function eyebrowCount(body: string): Promise<number> {
    const context = await launched!.browser.newContext();
    try {
      const page = await context.newPage();
      await page.setContent(`<main>${body}</main>`);
      const findings = await page.evaluate(collectSlopFindings);
      return findings.eyebrowNumbers.length;
    } finally {
      await context.close();
    }
  }

  it("does not treat clock times as numbered eyebrows", async (ctx) => {
    if (!available) {
      ctx.skip();
      return;
    }
    expect(await eyebrowCount("<p>08:14 UTC</p>")).toBe(0);
    expect(await eyebrowCount("<p>08:14</p>")).toBe(0);
    expect(await eyebrowCount('<time datetime="08:14">01 — Intro</time>')).toBe(
      0,
    );
  });

  it("still flags numbered eyebrows", async (ctx) => {
    if (!available) {
      ctx.skip();
      return;
    }
    expect(await eyebrowCount("<p>01 — Intro</p>")).toBe(1);
  });
});
