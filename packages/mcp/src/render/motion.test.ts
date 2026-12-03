import { renderedMotionIssues } from "@design-agent/rules";
import { buildScreenDoc } from "@design-agent/rules";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { renderOnce } from "./render.js";

const realChromium = { retry: 2, timeout: 60_000 };

const PAGE = `<style>
  @keyframes drift { from { transform: translateX(0); } to { transform: translateX(-50%); } }
  @keyframes spin { to { rotate: 360deg; } }
  @keyframes rise { from { opacity: 0; translate: 0 16px; } to { opacity: 1; translate: 0 0; } }
  .marquee { width: 900px; height: 80px; animation: drift 20s linear infinite; background: oklch(0.95 0.01 260); }
  .spinner { width: 24px; height: 24px; animation: spin 1s linear infinite; border: 2px solid oklch(0.5 0.1 260); }
  .hero { width: 600px; height: 200px; animation: rise 400ms ease-out; }
  @media (prefers-reduced-motion: reduce) { .hero { animation: none; } }
</style>
<main style="padding: 32px">
  <div class="marquee">Logos marquee</div>
  <div class="spinner" aria-label="Loading"></div>
  <div class="hero">Hero copy</div>
  <div id="grow" style="width: 400px; height: 120px; background: oklch(0.9 0.02 260)">Grow panel</div>
  <script>
    document.getElementById("grow").animate([{ width: "200px" }, { width: "400px" }], { duration: 1800, id: "grow" });
  </script>
</main>`;

describe("rendered motion (real Chromium)", realChromium, () => {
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

  it("collects running animations and reruns with reduced motion", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const result = await renderOnce(launched.browser, {
      viewport: "desktop",
      size: { width: 1280, height: 800 },
      docHtml: buildScreenDoc({ html: PAGE, title: "t", cssVars: "", theme: "light", measureHook: true }),
      familiesToCheck: [],
      isComponent: false,
      docId: "t",
      checkMotion: true,
    });
    const names = result.motion.animations.map((a) => `${a.kind}:${a.name}`).sort();
    expect(names).toEqual(["css-animation:drift", "css-animation:rise", "css-animation:spin", "script:grow"]);
    expect(result.motion.animations.find((a) => a.name === "grow")?.properties).toEqual(["width"]);
    expect(result.motion.reduced?.map((a) => a.name).sort()).toEqual(["drift", "grow", "spin"]);

    const issues = renderedMotionIssues(result.motion, { path: "screens.t", where: "at desktop light" })
      .map((i) => `${i.rule} ${i.message.split(" (")[0]}`)
      .sort();
    expect(issues).toEqual([
      "mot-duration Script animation on \"Grow panel\" lasts 1800ms",
      "mot-layout-property Script animation on \"Grow panel\" animates width, which re-runs layout every frame at desktop light.",
      "mot-loop css-animation drift on \"Logos marquee\"",
      "mot-reduced-motion-ignored css-animation drift on \"Logos marquee\" still moves",
    ]);
  });

  it("tells loading icons from endless cues and catches corner pivots", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const html = `<style>
  @keyframes ring { 50% { rotate: 12deg; } }
  @keyframes spin { to { rotate: 360deg; } }
  .bell path { animation: ring 800ms ease-in-out infinite; }
  .spinner svg { animation: spin 1s linear infinite; transform-box: fill-box; transform-origin: center; }
</style>
<main style="padding: 32px">
  <button class="bell" aria-label="Notifications"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/></svg></button>
  <div class="spinner" role="progressbar" aria-label="Loading"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg></div>
</main>`;
    const result = await renderOnce(launched.browser, {
      viewport: "desktop",
      size: { width: 1280, height: 800 },
      docHtml: buildScreenDoc({ html, title: "t", cssVars: "", theme: "light", measureHook: true }),
      familiesToCheck: [],
      isComponent: false,
      docId: "t",
      checkMotion: true,
    });
    const ring = result.motion.animations.find((a) => a.name === "ring");
    expect(ring).toMatchObject({ icon: true, svgChild: true, loading: false, transformBox: "view-box" });
    expect(result.motion.animations.find((a) => a.name === "spin")).toMatchObject({ icon: true, loading: true });
    const rules = renderedMotionIssues(result.motion, { path: "screens.t", where: "at desktop light" }).map((i) => i.rule);
    expect(rules).toEqual(["icon-anim-loop", "icon-anim-origin"]);
  });

  it("skips motion collection unless asked", async (ctx) => {
    if (!launched) {
      ctx.skip();
      return;
    }
    const result = await renderOnce(launched.browser, {
      viewport: "desktop",
      size: { width: 1280, height: 800 },
      docHtml: buildScreenDoc({ html: PAGE, title: "t", cssVars: "", theme: "light", measureHook: true }),
      familiesToCheck: [],
      isComponent: false,
      docId: "t",
    });
    expect(result.motion).toEqual({ animations: [], reduced: null });
  });
});
