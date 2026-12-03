import { buildScreenDoc, toOklchCss } from "@design-agent/rules";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { measureDocument } from "./measure.js";
import { collectSlopFindings } from "./slop.js";

const realChromium = { retry: 2, timeout: 60_000 };

const HEX_PAGE = `<main style="padding: 32px; color: #111827; background: #f8fafc">
  <h1 style="margin: 0 0 16px">Ledger</h1>
  <div style="background: #2563eb; color: #ffffff; padding: 16px; border-left: 4px solid #f97316">Accent card</div>
  <div style="background: rgba(0, 0, 0, 0); border: 1px solid #e2e8f0; padding: 16px; margin-top: 16px">Plain card</div>
  <div style="padding: 16px; margin-top: 16px; box-shadow: 0 0 24px rgba(99, 102, 241, 0.5)">Glow card</div>
</main>`;

function toOklchPage(html: string): string {
  return html
    .replace(/#[0-9a-f]{6}\b/gi, (m) => toOklchCss(m) ?? m)
    .replace(/rgba?\([^()]*\)/g, (m) => toOklchCss(m) ?? m);
}

describe("collectors read oklch colors like hex (real Chromium)", realChromium, () => {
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

  async function collect(html: string) {
    if (!launched) throw new Error("no browser");
    const context = await launched.browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      await page.setContent(
        buildScreenDoc({ html, title: "t", cssVars: "", theme: "light", measureHook: true }),
        { waitUntil: "load" }
      );
      return {
        layout: await page.evaluate(measureDocument, { isComponent: false }),
        slop: await page.evaluate(collectSlopFindings),
      };
    } finally {
      await context.close();
    }
  }

  it("produces the same layout colors and slop findings", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const oklchPage = toOklchPage(HEX_PAGE);
    expect(oklchPage).not.toMatch(/#[0-9a-f]{6}|rgba?\(/i);
    const hex = await collect(HEX_PAGE);
    const oklch = await collect(oklchPage);
    expect(oklch.layout).toEqual(hex.layout);
    // oklch literals round to 4 decimals, so chroma can drift in the 4th place.
    const roundChroma = (slop: typeof hex.slop) =>
      JSON.parse(JSON.stringify(slop), (k, v: unknown) =>
        k === "chroma" && typeof v === "number" ? Math.round(v * 100) / 100 : v
      ) as unknown;
    expect(roundChroma(oklch.slop)).toEqual(roundChroma(hex.slop));
    expect(hex.slop.glowShadows).toHaveLength(1);
  });
});
