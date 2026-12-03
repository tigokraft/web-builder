import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as path from "node:path";
import type {
  CompositionFindings,
  CraftFindings,
  Issue,
  LayoutMetrics,
  MeasuredLayout,
  SlopFindings,
  UsabilityFindings,
} from "@design-agent/rules";
import {
  EMPTY_COMPOSITION_FINDINGS,
  EMPTY_USABILITY_FINDINGS,
  buildComponentDoc,
  buildScreenDoc,
  compositionIssues,
  computeLayoutMetrics,
  computePixelStats,
  craftIssues,
  evaluateLayout,
  insetScalingIssues,
  pixelIssues,
  resolveArtDirection,
  resolveLayoutThresholds,
  slopIssues,
  specDriftIssues,
  usabilityIssues,
  EMPTY_MOTION_FINDINGS,
  movesContent,
  renderedMotionIssues,
  type MotionFindings,
  type RenderedAnimation,
  validateGuardrails,
} from "@design-agent/rules";
import type { Browser, Page } from "playwright-core";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { tokensToCss } from "../css.js";
import {
  approvedFamiliesInTokens,
  buildEmbeddedFontCss,
  checkFontsLoaded,
  type FontLoadFailure,
} from "../fonts/embed.js";
import { decodePng } from "../image/png.js";
import type { DesignStore } from "../storage.js";
import { collectCompositionFindings } from "./composition.js";
import { collectCraftFindings } from "./craft.js";
import {
  MEASURE_ERROR_ABOVE,
  MEASURE_WARN_ABOVE,
  detectTextDefects,
  type TextDefectFindings,
} from "./defects.js";
import { loadCraftFontMetrics } from "./font-metrics.js";
import { type RenderTargetKind, versionHash } from "./hash.js";
import { measureDocument } from "./measure.js";
import { collectSlopFindings } from "./slop.js";
import { collectUsabilityFindings } from "./usability.js";
import { collectRenderedAnimations } from "./motion.js";

export type ViewportName = "desktop" | "mobile";
export type ThemeChoice = "light" | "dark" | "both";

export interface RenderTargetInput {
  target: {
    kind: RenderTargetKind;
    id?: string;
  };
  viewports?: ViewportName[];
  theme?: ThemeChoice;
}

export interface RenderIndexEntry {
  kind: RenderTargetKind;
  id: string;
  hash: string;
  viewport: ViewportName | null;
  theme: "light" | "dark" | null;
  file: string | null;
  metrics: LayoutMetrics | null;
  issues: Issue[];
  createdAt: string;
}

export interface RenderIndex {
  entries: RenderIndexEntry[];
}

export interface RenderTargetResult {
  hash: string;
  entries: RenderIndexEntry[];
  issues: Issue[];
  buffers: Buffer[];
  pngBuffers: Buffer[];
}

function isNodeError(err: unknown): err is NodeJS.ErrnoException {
  return err instanceof Error && "code" in err;
}

class DirMutex {
  private waitChain: Promise<void> = Promise.resolve();

  async lock(): Promise<() => void> {
    let release!: () => void;
    const ticket = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = this.waitChain;
    this.waitChain = previous.then(
      () => ticket,
      () => ticket
    );
    await previous;
    return release;
  }
}

const dirMutexMap = new Map<string, DirMutex>();

function getDirMutex(designDir: string): DirMutex {
  const key = path.resolve(designDir);
  let mutex = dirMutexMap.get(key);
  if (!mutex) {
    mutex = new DirMutex();
    dirMutexMap.set(key, mutex);
  }
  return mutex;
}

export async function readRenderIndex(store: DesignStore): Promise<RenderIndex> {
  const filePath = path.join(store.designDir, "renders", "index.json");
  try {
    const content = await fsPromises.readFile(filePath, "utf-8");
    return JSON.parse(content) as RenderIndex;
  } catch (err: unknown) {
    if (isNodeError(err) && err.code === "ENOENT") {
      return { entries: [] };
    }
    throw err;
  }
}

function deduplicateIssues(issues: Issue[]): Issue[] {
  const seen = new Set<string>();
  const result: Issue[] = [];
  for (const issue of issues) {
    const key = `${issue.rule}:${issue.path}:${issue.severity}:${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(issue);
    }
  }
  return result;
}

function getDesktopScreenSize(platform: string): { width: number; height: number } {
  switch (platform) {
    case "desktop":
      return { width: 1280, height: 800 };
    case "ios":
      return { width: 393, height: 852 };
    case "android":
      return { width: 412, height: 915 };
    case "web":
    default:
      return { width: 1440, height: 900 };
  }
}

/**
 * Stacks the state content elements at integer offsets. In normal flow the
 * labels and fractional line heights put identical content at different
 * sub-pixel positions, which changes text antialiasing and defeats equality.
 * Runs after the full-page screenshot and measurement, so those are unaffected.
 */
function snapStatesToPixelGrid(): void {
  const els = Array.from(
    document.querySelectorAll<HTMLElement>(".state-container > [data-state]")
  );
  const boxes = els.map((el) => el.getBoundingClientRect());
  for (const label of document.querySelectorAll<HTMLElement>(".state-label")) {
    label.style.display = "none";
  }
  let y = 0;
  els.forEach((el, i) => {
    const box = boxes[i];
    if (!box) return;
    el.style.position = "absolute";
    el.style.left = "24px";
    el.style.top = `${y}px`;
    el.style.width = `${box.width}px`;
    y += Math.ceil(box.height) + 8;
  });
}

/** Page-space boxes of the state elements, for clipped page screenshots. */
function measureStateClips(): Array<{
  x: number;
  y: number;
  width: number;
  height: number;
}> {
  return Array.from(
    document.querySelectorAll<HTMLElement>(".state-container > [data-state]")
  ).map((el) => {
    const box = el.getBoundingClientRect();
    return {
      x: box.left + window.scrollX,
      y: box.top + window.scrollY,
      width: Math.max(box.width, 1),
      height: Math.max(box.height, 1),
    };
  });
}

/**
 * Finishes every finite animation and cancels infinite ones so the still frame
 * shows the end state. Runs after fonts are ready, before screenshot and measuring.
 */
export async function settleAnimations(): Promise<void> {
  if (typeof document.getAnimations !== "function") {
    return;
  }
  for (let round = 0; round < 5; round++) {
    await new Promise<void>((resolve) => {
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => resolve());
      } else {
        setTimeout(resolve, 16);
      }
    });
    let animations: Animation[];
    try {
      animations = document.getAnimations();
    } catch {
      break;
    }
    const running = animations.filter((anim) => anim.playState === "running");
    if (running.length === 0) {
      break;
    }
    for (const anim of running) {
      try {
        const timing = anim.effect?.getTiming?.();
        const isInfinite =
          timing?.iterations === Infinity ||
          (typeof timing?.iterations === "number" &&
            !Number.isFinite(timing.iterations));
        if (isInfinite) {
          anim.cancel();
        } else {
          anim.finish();
        }
      } catch {
        // wrap each call so one failing animation does not stop the rest
      }
    }
  }
}

/**
 * Screenshots each state's content element and reports non-default states whose
 * PNG bytes equal the default state's PNG. Identical bytes imply identical
 * pixels (same Chromium encoder, no timestamps or metadata in the PNG), so the
 * check cannot produce false positives. Animations are disabled so spinners do
 * not make equal states differ.
 */
async function findIdenticalStates(
  page: Page,
  componentId: string,
  states: string[]
): Promise<Issue[]> {
  if (states.length < 2) return [];
  const locator = page.locator(".state-container > [data-state]");
  if ((await locator.count()) !== states.length) return [];

  await page.evaluate(snapStatesToPixelGrid);

  // Clip screenshots of the page, not locator.screenshot: a locator shot first
  // scrolls the element into view and waits until its box is unchanged across
  // animation frames, which never settles for a state that resizes itself
  // (script-driven height, content that keeps reflowing) and then times out
  // the whole render.
  const clips = await page.evaluate(measureStateClips);
  if (clips.length !== states.length) return [];

  const shots: Buffer[] = [];
  for (const clip of clips) {
    shots.push(
      (await page.screenshot({
        type: "png",
        fullPage: true,
        clip,
        animations: "disabled",
        caret: "hide",
      })) as Buffer
    );
  }

  const baseIndex = Math.max(states.indexOf("default"), 0);
  const base = shots[baseIndex];
  const baseName = states[baseIndex];
  if (!base || baseName === undefined) return [];

  const issues: Issue[] = [];
  states.forEach((state, i) => {
    if (i === baseIndex || state === baseName) return;
    const shot = shots[i];
    if (!shot || !shot.equals(base)) return;
    issues.push({
      rule: "states-identical",
      severity: "error",
      path: `components.${componentId}.states.${state}`,
      message: `State "${state}" of component "${componentId}" looks the same as ${baseName}.`,
      fix: `Style .state-${state} or [data-state="${state}"] so it differs from ${baseName}; loading, empty and error need their own content.`,
    });
  });
  return issues;
}

const MAX_DEFECT_ISSUES_PER_RULE = 5;

function fontLoadIssues(
  failures: FontLoadFailure[],
  evalPath: string,
  viewport: ViewportName,
  theme: "light" | "dark"
): Issue[] {
  return failures.map((f) => ({
    rule: "font-not-loaded",
    severity: "error" as const,
    path: evalPath,
    message: `Approved font "${f.family}" did not load at ${viewport} ${theme}: ${f.reason}, so the render used a fallback font.`,
    fix: "Call fonts_set again to download the font files into design/fonts, or restore the missing files listed in design/fonts.json.",
  }));
}

/**
 * Turns raw in-page findings into error issues. States of a component repeat
 * the same html, so identical findings are collapsed; each rule is capped so a
 * broken layout does not bury the other issues.
 */
function defectIssues(
  findings: TextDefectFindings,
  evalPath: string,
  viewport: ViewportName,
  theme: "light" | "dark"
): Issue[] {
  const where = `at ${viewport} ${theme}`;
  const issues: Issue[] = [];
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const push = (issue: Issue): void => {
    const key = `${issue.rule}:${issue.message}`;
    if (seen.has(key)) return;
    const count = counts.get(issue.rule) ?? 0;
    if (count >= MAX_DEFECT_ISSUES_PER_RULE) return;
    seen.add(key);
    counts.set(issue.rule, count + 1);
    issues.push(issue);
  };

  for (const o of findings.overlaps) {
    push({
      rule: "text-overlap",
      severity: "error",
      path: evalPath,
      message: `Text "${o.a}" overlaps "${o.b}" ${where}.`,
      fix: "Give the two texts their own space: fixed column widths, min-width: 0 with wrapping or ellipsis on the flexible one, a gap between them, or let the text wrap. Add data-allow-overlap on an ancestor only when the overlap is intentional.",
    });
  }
  for (const c of findings.clipped) {
    push({
      rule: "text-clipped",
      severity: "error",
      path: evalPath,
      message: `Text "${c.text}" is cut off by overflow hidden (${c.axis}) ${where}.`,
      fix: "Let the text wrap, widen or lengthen its box, or add text-overflow: ellipsis (or -webkit-line-clamp) if truncation is intended.",
    });
  }
  if (findings.overflow) {
    const { scrollWidth, viewportWidth } = findings.overflow;
    push({
      rule: "horizontal-overflow",
      severity: "error",
      path: evalPath,
      message: `Content is ${scrollWidth}px wide in a ${viewportWidth}px viewport ${where}, so the page scrolls sideways.`,
      fix: "Replace fixed widths with max-width: 100% or fluid units, add min-width: 0 to flex and grid children, and let rows wrap or stack at narrow widths.",
    });
  }
  for (const m of findings.measures) {
    if (m.chars <= MEASURE_WARN_ABOVE) continue;
    const isError = m.chars > MEASURE_ERROR_ABOVE;
    push({
      rule: "measure",
      severity: isError ? "error" : "warning",
      path: evalPath,
      message: `Text "${m.text}" runs about ${m.chars} characters per line over ${m.lines} lines ${where} (${isError ? `limit ${MEASURE_ERROR_ABOVE}` : `target ${MEASURE_WARN_ABOVE}`}).`,
      fix: "Cap the text block with max-width: 66ch (a comfortable 45 to 75 characters per line), or raise its font size or split it into columns.",
    });
  }
  return issues;
}

const MAX_RUNTIME_ERRORS = 20;

/**
 * Records uncaught exceptions, console errors and failed requests while the
 * page loads. Fonts and images are left out: font-not-loaded and
 * rt-broken-image report those with more context.
 */
function watchRuntimeErrors(page: Page): Set<string> {
  const errors = new Set<string>();
  if (typeof page.on !== "function") return errors;
  const add = (message: string): void => {
    if (errors.size < MAX_RUNTIME_ERRORS) errors.add(message);
  };
  const shortUrl = (url: string): string =>
    url.startsWith("data:")
      ? "a data URI"
      : url.length <= 120
        ? url
        : `${url.slice(0, 119)}…`;
  const tracked = (type: string): boolean => type !== "font" && type !== "image";
  page.on("pageerror", (err) => add(`${err.name}: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    if (text.startsWith("Failed to load resource")) return;
    add(text);
  });
  page.on("requestfailed", (req) => {
    if (!tracked(req.resourceType())) return;
    add(`${shortUrl(req.url())} failed to load (${req.failure()?.errorText ?? "request failed"})`);
  });
  page.on("response", (res) => {
    if (res.status() < 400 || !tracked(res.request().resourceType())) return;
    add(`${shortUrl(res.url())} returned HTTP ${res.status()}`);
  });
  return errors;
}

function isUsabilityFindings(value: unknown): value is UsabilityFindings {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v["fields"]) &&
    Array.isArray(v["labels"]) &&
    Array.isArray(v["actions"]) &&
    Array.isArray(v["smallTargets"]) &&
    typeof v["elementCount"] === "number"
  );
}

export interface RenderTargetOptions {
  attemptTimeoutMs?: number;
  launch?: () => Promise<LaunchedBrowser>;
}

export interface RenderOnceResult {
  screenshotBuffer: Buffer;
  layout: MeasuredLayout;
  stateIssues: Issue[];
  defects: TextDefectFindings;
  slop: SlopFindings;
  craft: CraftFindings;
  composition: CompositionFindings;
  usability: UsabilityFindings;
  motion: MotionFindings;
  fontFailures: FontLoadFailure[];
}

export interface RenderOnceParams {
  viewport: ViewportName;
  size: { width: number; height: number };
  docHtml: string;
  familiesToCheck: string[];
  isComponent: boolean;
  docId: string;
  docStates?: string[];
  /** Collect running animations and rerun with prefers-reduced-motion: reduce when any move content. */
  checkMotion?: boolean;
}

export async function withDeadline<T>(
  promise: Promise<T>,
  ms: number
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  promise.catch(() => {});
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error(`Render timed out after ${ms}ms`) as Error & {
            code: string;
          };
          err.code = "RENDER_TIMEOUT";
          reject(err);
        }, ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function isRenderTimeoutOrBrowserClosed(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const anyErr = err as { code?: unknown; name?: unknown; message?: unknown };
  if (anyErr.code === "RENDER_TIMEOUT") return true;
  if (anyErr.name === "TimeoutError") return true;
  if (typeof anyErr.message === "string") {
    if (
      anyErr.message.includes(
        "Target page, context or browser has been closed"
      ) ||
      anyErr.message.includes("Browser has been closed")
    ) {
      return true;
    }
  }
  return false;
}

async function safeCloseBrowser(closeFn: () => Promise<void>): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  try {
    const closePromise = Promise.resolve().then(() => closeFn());
    closePromise.catch(() => {});
    await Promise.race([
      closePromise,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 5000);
      }),
    ]);
  } catch {
    // ignore errors
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function renderOnce(
  browser: Browser,
  params: RenderOnceParams
): Promise<RenderOnceResult> {
  const isMobile = params.viewport === "mobile";
  const context = await browser.newContext({
    viewport: { width: params.size.width, height: params.size.height },
    ...(isMobile
      ? {
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        }
      : {}),
  });

  let screenshotBuffer: Buffer;
  let layout: MeasuredLayout;
  let stateIssues: Issue[] = [];
  let defects: TextDefectFindings;
  let slop: SlopFindings;
  let craft: CraftFindings;
  let composition: CompositionFindings = EMPTY_COMPOSITION_FINDINGS;
  let usability: UsabilityFindings = EMPTY_USABILITY_FINDINGS;
  let fontFailures: FontLoadFailure[] = [];
  let animations: RenderedAnimation[] = [];

  try {
    const page = await context.newPage();
    const runtimeErrors = watchRuntimeErrors(page);
    await page.setContent(params.docHtml, { waitUntil: "load" });
    if (params.familiesToCheck.length > 0) {
      fontFailures = await page.evaluate(
        checkFontsLoaded,
        params.familiesToCheck
      );
    }
    await page.evaluate(() => document.fonts?.ready);
    if (params.checkMotion) {
      try {
        const measured: unknown = await page.evaluate(collectRenderedAnimations);
        animations = Array.isArray(measured) ? (measured as RenderedAnimation[]) : [];
      } catch {
        animations = [];
      }
    }
    await page.evaluate(settleAnimations);

    screenshotBuffer = (await page.screenshot({
      fullPage: true,
      type: "png",
    })) as Buffer;

    layout = await page.evaluate(measureDocument, {
      isComponent: params.isComponent,
    });
    defects = await page.evaluate(detectTextDefects);
    slop = await page.evaluate(collectSlopFindings);
    craft = await page.evaluate(collectCraftFindings);
    try {
      const measuredComposition = await page.evaluate(
        collectCompositionFindings
      );
      if (
        measuredComposition &&
        typeof measuredComposition === "object" &&
        Array.isArray(measuredComposition.elements) &&
        Array.isArray(measuredComposition.blocks) &&
        Array.isArray(measuredComposition.ctas) &&
        Array.isArray(measuredComposition.borders) &&
        Array.isArray(measuredComposition.sections)
      ) {
        composition = measuredComposition;
      }
    } catch {
      composition = EMPTY_COMPOSITION_FINDINGS;
    }
    try {
      const measuredUsability = await page.evaluate(collectUsabilityFindings);
      if (isUsabilityFindings(measuredUsability)) {
        usability = { ...measuredUsability, runtimeErrors: [...runtimeErrors] };
      }
    } catch {
      usability = EMPTY_USABILITY_FINDINGS;
    }

    if (params.isComponent) {
      stateIssues = await findIdenticalStates(
        page,
        params.docId,
        params.docStates && params.docStates.length > 0
          ? params.docStates
          : ["default"]
      );
    }
  } finally {
    await context.close();
  }

  const motion: MotionFindings = { ...EMPTY_MOTION_FINDINGS, animations };
  if (animations.some(movesContent)) {
    motion.reduced = await collectReducedMotion(browser, params);
  }

  return {
    screenshotBuffer,
    layout,
    stateIssues,
    defects,
    slop,
    craft,
    composition,
    usability,
    motion,
    fontFailures,
  };
}

/** Animations still running when the page loads with prefers-reduced-motion: reduce. */
async function collectReducedMotion(
  browser: Browser,
  params: RenderOnceParams
): Promise<RenderedAnimation[] | null> {
  const context = await browser.newContext({
    viewport: { width: params.size.width, height: params.size.height },
    reducedMotion: "reduce",
  });
  try {
    const page = await context.newPage();
    await page.setContent(params.docHtml, { waitUntil: "load" });
    await page.evaluate(() => document.fonts?.ready);
    const measured: unknown = await page.evaluate(collectRenderedAnimations);
    return Array.isArray(measured) ? (measured as RenderedAnimation[]) : null;
  } catch {
    return null;
  } finally {
    await context.close();
  }
}

export async function renderTarget(
  store: DesignStore,
  input: RenderTargetInput,
  options?: RenderTargetOptions
): Promise<RenderTargetResult> {
  const attemptTimeoutMs = options?.attemptTimeoutMs ?? 60000;
  const launch = options?.launch ?? launchBrowser;
  const project = await store.readProject();
  const tokens = await store.readTokens();
  const componentsFile = await store.readComponents();
  const screens = await store.readScreens();
  const guardrails = await store.readEffectiveGuardrails();
  const artDirection = await store.readArtDirection();
  const resolved = artDirection ? resolveArtDirection(artDirection) : null;
  const explicitCompositionBounds = artDirection
    ? {
        vmeBalanceRange: artDirection.spatial?.vmeBalanceRange !== undefined,
        densityAlternationMinCv:
          artDirection.pacing?.densityAlternationMinCv !== undefined,
      }
    : undefined;
  const antiReferences = project?.brief?.antiReferences;
  const landingDeal = await store.readLanding();
  const skipEdgeBalance = landingDeal?.parts.rhythm === "editorial";

  const firstPlatform = project?.platforms[0] ?? "web";
  const defaultProfile =
    firstPlatform === "ios" || firstPlatform === "android"
      ? "mobile"
      : "dashboard";
  const fonts = await store.readFonts();
  const fontMetrics = await loadCraftFontMetrics(store.root, fonts);
  const fontFaceCss = await buildEmbeddedFontCss(store.root, fonts);
  const familiesToCheck = approvedFamiliesInTokens(tokens, fonts);
  const cssVars = [fontFaceCss, tokens ? tokensToCss(tokens) : ""]
    .filter((part) => part !== "")
    .join("\n");

  const targetHash = versionHash(
    input.target.kind,
    input.target.id,
    tokens,
    componentsFile,
    screens
  );

  const defaultViewports: ViewportName[] =
    input.target.kind === "screen" ? ["desktop", "mobile"] : ["desktop"];
  const viewports: ViewportName[] =
    input.viewports && input.viewports.length > 0
      ? input.viewports
      : defaultViewports;

  const themes: Array<"light" | "dark"> =
    input.theme === "both"
      ? ["light", "dark"]
      : input.theme === "dark"
        ? ["dark"]
        : ["light"];

  interface RenderDoc {
    kind: RenderTargetKind;
    id: string;
    html: string;
    states?: string[];
    title?: string;
    profile?: "marketing" | "dashboard" | "mobile";
    isComponent: boolean;
  }

  const renderDocs: RenderDoc[] = [];

  if (input.target.kind === "component") {
    if (!input.target.id) {
      throw new Error('Target id is required for kind "component"');
    }
    const comp = componentsFile.components.find((c) => c.id === input.target.id);
    if (!comp) {
      throw new Error(`Component "${input.target.id}" not found`);
    }
    renderDocs.push({
      kind: "component",
      id: comp.id,
      html: comp.html,
      states: comp.states,
      isComponent: true,
    });
  } else if (input.target.kind === "screen") {
    if (!input.target.id) {
      throw new Error('Target id is required for kind "screen"');
    }
    const screen = screens.find((s) => s.id === input.target.id);
    if (!screen) {
      throw new Error(`Screen "${input.target.id}" not found`);
    }
    renderDocs.push({
      kind: "screen",
      id: screen.id,
      html: screen.html,
      title: screen.name,
      profile: screen.profile,
      isComponent: false,
    });
  } else if (input.target.kind === "kit") {
    for (const comp of componentsFile.components) {
      renderDocs.push({
        kind: "kit",
        id: comp.id,
        html: comp.html,
        states: comp.states,
        isComponent: true,
      });
    }
  } else {
    throw new Error(`Unknown render target kind: "${String(input.target.kind)}"`);
  }

  let targetGuardrailIssues: Issue[] = [];
  if (guardrails) {
    const validationRes = validateGuardrails(
      guardrails,
      tokens ?? {},
      componentsFile,
      screens
    );
    if (input.target.kind === "screen" && input.target.id) {
      const targetId = input.target.id;
      targetGuardrailIssues = validationRes.issues.filter(
        (i) =>
          i.path === `screens.${targetId}` ||
          i.path.startsWith(`screens.${targetId}.`)
      );
    } else if (input.target.kind === "component" && input.target.id) {
      const targetId = input.target.id;
      targetGuardrailIssues = validationRes.issues.filter(
        (i) =>
          i.path === `components.${targetId}` ||
          i.path.startsWith(`components.${targetId}.`)
      );
    } else if (input.target.kind === "kit") {
      targetGuardrailIssues = validationRes.issues.filter(
        (i) => !i.path.startsWith("screens.")
      );
    }
  }

  const rendersDir = path.join(store.designDir, "renders");
  await fsPromises.mkdir(rendersDir, { recursive: true });

  let currentBrowser: LaunchedBrowser = await launch();

  const newEntries: RenderIndexEntry[] = [];
  const pngBuffers: Buffer[] = [];
  const allIssues: Issue[] = [...targetGuardrailIssues];
  const kitStateIssues: Issue[] = [];

  const desktopComponentSize = { width: 480, height: 800 };
  const mobileComponentSize = { width: 360, height: 800 };
  const mobileScreenSize = { width: 390, height: 844 };

  try {
    for (const doc of renderDocs) {
      const resolvedThresholds = resolveLayoutThresholds({
        screenProfile: doc.profile,
        guardrails: guardrails?.layout,
        defaultProfile,
      });
      const scalingTheme: "light" | "dark" = themes.includes("light")
        ? "light"
        : "dark";
      const scalingRenders: Array<{
        viewportWidth: number;
        findings: CraftFindings;
      }> = [];
      const docEntries: RenderIndexEntry[] = [];

      for (const viewport of viewports) {
        const size = doc.isComponent
          ? viewport === "mobile"
            ? mobileComponentSize
            : desktopComponentSize
          : viewport === "mobile"
            ? mobileScreenSize
            : getDesktopScreenSize(firstPlatform);

        for (const theme of themes) {
          const docHtml = doc.isComponent
            ? buildComponentDoc({
                html: doc.html,
                states: doc.states,
                cssVars,
                theme,
                measureHook: true,
              })
            : buildScreenDoc({
                html: doc.html,
                title: doc.title,
                cssVars,
                theme,
                measureHook: true,
              });

          const renderParams: RenderOnceParams = {
            viewport,
            size,
            docHtml,
            familiesToCheck,
            isComponent: doc.isComponent,
            docId: doc.id,
            docStates: doc.states,
            checkMotion: viewport === viewports[0] && theme === themes[0],
          };

          let renderResult: RenderOnceResult;
          try {
            renderResult = await withDeadline(
              renderOnce(currentBrowser.browser, renderParams),
              attemptTimeoutMs
            );
          } catch (err: unknown) {
            if (!isRenderTimeoutOrBrowserClosed(err)) {
              throw err;
            }
            const oldBrowser = currentBrowser;
            currentBrowser = {
              browser: undefined as unknown as Browser,
              close: async () => {},
            };
            await safeCloseBrowser(oldBrowser.close);
            try {
              currentBrowser = await withDeadline(
                launch(),
                attemptTimeoutMs
              );
            } catch (launchErr: unknown) {
              if (isRenderTimeoutOrBrowserClosed(launchErr)) {
                throw new Error(
                  `Render of ${doc.id} at ${viewport} ${theme} timed out twice; the browser froze. Call render_check again, or render one viewport and theme at a time.`
                );
              }
              throw launchErr;
            }
            try {
              renderResult = await withDeadline(
                renderOnce(currentBrowser.browser, renderParams),
                attemptTimeoutMs
              );
            } catch (secondErr: unknown) {
              if (isRenderTimeoutOrBrowserClosed(secondErr)) {
                throw new Error(
                  `Render of ${doc.id} at ${viewport} ${theme} timed out twice; the browser froze. Call render_check again, or render one viewport and theme at a time.`
                );
              }
              throw secondErr;
            }
          }

          const {
            screenshotBuffer,
            layout,
            stateIssues,
            defects,
            slop,
            craft,
            composition,
            usability,
            motion,
            fontFailures,
          } = renderResult;

          const metrics = computeLayoutMetrics(layout);
          const evalPath = doc.isComponent
            ? `components.${doc.id}.${viewport}.${theme}`
            : `screens.${doc.id}.${viewport}.${theme}`;

          const layoutIssues = evaluateLayout(
            metrics,
            guardrails?.layout,
            evalPath,
            doc.isComponent
              ? {
                  targetKind: "component",
                  resolvedThresholds,
                }
              : {
                  targetKind: "screen",
                  resolvedThresholds,
                  viewport,
                  skipEdgeBalance,
                }
          );

          const where = `at ${viewport} ${theme}`;
          const isScreen = !doc.isComponent;
          const slopCheckIssues = slopIssues(slop, {
            path: evalPath,
            where,
            isScreen,
            ...(resolved ? { banned: resolved.antiDrift.bannedPatterns } : {}),
            ...(antiReferences ? { antiReferences } : {}),
            ...(resolved
              ? {
                  allowEyebrowNumbers:
                    resolved.surface.ornament.allowEyebrowNumbers,
                }
              : {}),
            ...(resolved && isScreen
              ? { exceptionBudget: resolved.antiDrift.exceptionBudget }
              : {}),
          });
          const craftCheckIssues = craftIssues(craft, {
            path: evalPath,
            where,
            isScreen,
            fontMetrics,
            ...(resolved ? { resolved } : {}),
          });
          const compositionCheckIssues = isScreen
            ? compositionIssues(composition, {
                path: evalPath,
                where,
                isScreen: true,
                ...(doc.profile !== undefined ? { profile: doc.profile } : {}),
                ...(resolved ? { resolved } : {}),
                ...(explicitCompositionBounds
                  ? { explicit: explicitCompositionBounds }
                  : {}),
              })
            : [];
          const usabilityCheckIssues = usabilityIssues(usability, {
            path: evalPath,
            where,
            isScreen,
          });
          const motionCheckIssues = renderedMotionIssues(motion, {
            path: evalPath,
            where,
          });
          if (!doc.isComponent && theme === scalingTheme) {
            scalingRenders.push({ viewportWidth: size.width, findings: craft });
          }
          const driftIssues =
            resolved && isScreen
              ? specDriftIssues(layout, resolved, { path: evalPath, where })
              : [];

          let colorAreaIssues: Issue[] = [];
          if (isScreen) {
            try {
              const decoded = decodePng(screenshotBuffer);
              const dpr = viewport === "mobile" ? 2 : 1;
              const stats = computePixelStats(
                decoded.data,
                decoded.width,
                decoded.height,
                { maxHeight: size.height * dpr, step: 2 }
              );
              const colorCaps = {
                ...(guardrails?.color?.maxVividAreaPct !== undefined
                  ? { maxVividAreaPct: guardrails.color.maxVividAreaPct }
                  : {}),
                ...(guardrails?.color?.maxColorfulness !== undefined
                  ? { maxColorfulness: guardrails.color.maxColorfulness }
                  : {}),
              };
              colorAreaIssues = pixelIssues(stats, colorCaps, {
                path: evalPath,
                where,
              });
            } catch {
              // Skip silently when screenshot decoding fails (e.g., mocked renders).
            }
          }

          const docGuardrailIssues = targetGuardrailIssues.filter((i) => {
            if (doc.isComponent) {
              return (
                i.path === `components.${doc.id}` ||
                i.path.startsWith(`components.${doc.id}.`)
              );
            } else {
              return (
                i.path === `screens.${doc.id}` ||
                i.path.startsWith(`screens.${doc.id}.`)
              );
            }
          });

          const textIssues = [
            ...defectIssues(defects, evalPath, viewport, theme),
            ...fontLoadIssues(fontFailures, evalPath, viewport, theme),
          ];

          const entryIssues = [
            ...layoutIssues,
            ...slopCheckIssues,
            ...craftCheckIssues,
            ...compositionCheckIssues,
            ...usabilityCheckIssues,
            ...motionCheckIssues,
            ...driftIssues,
            ...colorAreaIssues,
            ...docGuardrailIssues,
            ...stateIssues,
            ...textIssues,
          ];
          allIssues.push(
            ...layoutIssues,
            ...slopCheckIssues,
            ...craftCheckIssues,
            ...compositionCheckIssues,
            ...usabilityCheckIssues,
            ...motionCheckIssues,
            ...driftIssues,
            ...colorAreaIssues,
            ...stateIssues,
            ...textIssues
          );
          kitStateIssues.push(...stateIssues);
          if (doc.isComponent) kitStateIssues.push(...textIssues);

          const fileName = `${doc.kind}-${doc.id}-${targetHash}-${viewport}-${theme}.png`;
          const fullPath = path.join(rendersDir, fileName);
          await fsPromises.writeFile(fullPath, screenshotBuffer);

          const relativePath = path
            .relative(store.root, fullPath)
            .replace(/\\/g, "/");

          pngBuffers.push(screenshotBuffer);

          const entry: RenderIndexEntry = {
            kind: doc.kind,
            id: doc.id,
            hash: targetHash,
            viewport,
            theme,
            file: relativePath,
            metrics,
            issues: entryIssues,
            createdAt: new Date().toISOString(),
          };
          docEntries.push(entry);
          newEntries.push(entry);
        }
      }

      if (!doc.isComponent && scalingRenders.length > 0) {
        const scalingIssues = insetScalingIssues(scalingRenders, {
          path: `screens.${doc.id}`,
          where: "across viewports",
          isScreen: true,
          fontMetrics,
          ...(resolved ? { resolved } : {}),
        });
        if (scalingIssues.length > 0) {
          allIssues.push(...scalingIssues);
          for (const entry of docEntries) {
            entry.issues.push(...scalingIssues);
          }
        }
      }
    }

    if (input.target.kind === "kit") {
      newEntries.push({
        kind: "kit",
        id: "kit",
        hash: targetHash,
        viewport: null,
        theme: null,
        file: null,
        metrics: null,
        issues: deduplicateIssues([...targetGuardrailIssues, ...kitStateIssues]),
        createdAt: new Date().toISOString(),
      });
    }
  } finally {
    await safeCloseBrowser(currentBrowser.close);
  }

  const mutex = getDirMutex(store.designDir);
  const releaseLock = await mutex.lock();

  try {
    const currentIndex = await readRenderIndex(store);

    function isTargetEntry(e: RenderIndexEntry): boolean {
      if (input.target.kind === "kit") {
        return e.kind === "kit";
      }
      return e.kind === input.target.kind && e.id === input.target.id;
    }

    const keptEntries: RenderIndexEntry[] = [];
    const removedEntries: RenderIndexEntry[] = [];

    for (const e of currentIndex.entries) {
      if (!isTargetEntry(e)) {
        keptEntries.push(e);
        continue;
      }

      if (e.kind === "kit" && e.id === "kit") {
        removedEntries.push(e);
        continue;
      }

      if (e.hash !== targetHash) {
        removedEntries.push(e);
      } else {
        const matchesNewEntry = newEntries.some(
          (n) =>
            n.kind === e.kind &&
            n.id === e.id &&
            n.viewport === e.viewport &&
            n.theme === e.theme
        );
        if (matchesNewEntry) {
          removedEntries.push(e);
        } else {
          keptEntries.push(e);
        }
      }
    }

    const finalEntries = [...keptEntries, ...newEntries];
    const finalFilesSet = new Set(
      finalEntries.map((e) => e.file).filter((f): f is string => Boolean(f))
    );

    const filesToDelete = new Set<string>();
    for (const old of removedEntries) {
      if (old.file && !finalFilesSet.has(old.file)) {
        filesToDelete.add(old.file);
      }
    }

    for (const relFile of filesToDelete) {
      const oldFullPath = path.resolve(store.root, relFile);
      try {
        await fsPromises.unlink(oldFullPath);
      } catch (err: unknown) {
        if (!isNodeError(err) || err.code !== "ENOENT") {
          // ignore error if file was already missing
        }
      }
    }

    const indexPath = path.join(rendersDir, "index.json");
    const tempPath = path.join(rendersDir, `.tmp.${crypto.randomUUID()}`);
    await fsPromises.writeFile(
      tempPath,
      JSON.stringify({ entries: finalEntries }, null, 2) + "\n",
      "utf-8"
    );
    await fsPromises.rename(tempPath, indexPath);
  } finally {
    releaseLock();
  }

  const deduplicated = deduplicateIssues(allIssues);

  return {
    hash: targetHash,
    entries: newEntries,
    issues: deduplicated,
    buffers: pngBuffers,
    pngBuffers,
  };
}
