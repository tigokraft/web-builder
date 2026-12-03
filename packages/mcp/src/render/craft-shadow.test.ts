import { buildScreenDoc, craftIssues, type CraftFindings } from "@design-agent/rules";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { collectCraftFindings } from "./craft.js";

const realChromium = { retry: 2, timeout: 60_000 };

const PAGE = `<main style="padding: 48px; background: oklch(0.97 0.005 260); display: grid; gap: 32px; max-width: 480px">
  <div style="background: oklch(1 0 0); padding: 24px; border: 1px solid oklch(0.2 0.02 260 / 0.08); box-shadow: 0 1px 2px oklch(0.2 0.02 260 / 0.06), 0 4px 8px oklch(0.2 0.02 260 / 0.06), 0 12px 24px oklch(0.2 0.02 260 / 0.08)">Layered card</div>
  <div style="background: oklch(1 0 0); padding: 24px; box-shadow: 0 10px 30px oklch(0 0 0 / 0.15)">Muddy card</div>
  <div style="background: oklch(1 0 0); padding: 24px; box-shadow: 0 0 0 1px oklch(0.6 0.02 260), 0 4px 12px oklch(0 0 0 / 0.1), 0 1px 2px oklch(0 0 0 / 0.1)">Ringed card</div>
</main>`;

describe("craft shadow layers (real Chromium)", realChromium, () => {
  let launched: LaunchedBrowser | null = null;

  beforeAll(async () => {
    try {
      launched = await launchBrowser();
    } catch (err: unknown) {
      if ((err as { code?: unknown }).code !== "CAPTURE_UNAVAILABLE") throw err;
    }
  });

  afterAll(async () => {
    await launched?.close();
  });

  async function collect(): Promise<CraftFindings> {
    if (!launched) throw new Error("no browser");
    const context = await launched.browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      await page.setContent(
        buildScreenDoc({ html: PAGE, title: "t", cssVars: "", theme: "light", measureHook: true }),
        { waitUntil: "load" }
      );
      return await page.evaluate(collectCraftFindings);
    } finally {
      await context.close();
    }
  }

  it("reads every layer and flags only the single soft shadow and the ring stack", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const findings = await collect();
    const byText = (t: string) => findings.boxes.find((b) => b.text === t);
    expect(byText("Layered card")?.shadow?.layers).toHaveLength(3);
    expect(byText("Layered card")?.shadow?.blur).toBe(24);
    expect(byText("Ringed card")?.shadow?.blur).toBe(12);

    const issues = craftIssues(findings, { path: "screens.t", where: "at desktop", isScreen: true, fontMetrics: {} })
      .filter((i) => i.rule.startsWith("srf-depth") || i.rule === "srf-shadow-single")
      .map((i) => `${i.rule}: ${i.message.split(" ").slice(0, 3).join(" ")}`);
    expect(issues).toEqual([
      'srf-depth-stack: Surface "Ringed card"',
      'srf-shadow-single: Surface "Muddy card"',
    ]);
  });
});
