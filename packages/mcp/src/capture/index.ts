import type { Platform, ValidationResult } from "@design-agent/rules";
import type { DesignStore } from "../storage.js";
import { measure, traitsFrom, type MeasuredStyle } from "./analyze.js";
import { launchBrowser } from "./browser.js";
import { extractPage } from "./extract-page.js";
import { normalizePageUrl, pickLinks } from "./links.js";
import { fetchRobots, isAllowed } from "./robots.js";
import { suggestTokens } from "./suggest.js";
import {
  VIEWPORTS,
  type CaptureSkipped,
  type PageLink,
  type PageSample,
  type Viewport,
  type ViewportName,
} from "./types.js";

export interface CapturePage {
  url: string;
  viewport: ViewportName;
  title: string;
}

export interface CaptureScreenshot {
  path: string;
  viewport: ViewportName;
  url: string;
}

export type { CaptureSkipped };

export interface DuplicatePageError extends Error {
  code: "DUPLICATE_PAGE";
  finalUrl: string;
}

function isDuplicatePageError(err: unknown): err is DuplicatePageError {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: unknown }).code === "DUPLICATE_PAGE" &&
    "finalUrl" in err &&
    typeof (err as { finalUrl: unknown }).finalUrl === "string"
  );
}

export interface CaptureResult {
  id: string;
  url: string;
  pages: CapturePage[];
  screenshots: CaptureScreenshot[];
  measured: MeasuredStyle;
  traits: string[];
  suggested: {
    tokens: unknown;
    validation: ValidationResult;
  };
  skipped: CaptureSkipped[];
}

export interface CaptureOptions {
  id: string;
  url: string;
  store: DesignStore;
  platforms: Platform[];
  followLinks?: number;
  navigationTimeoutMs?: number;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function captureUrl(options: CaptureOptions): Promise<CaptureResult> {
  const followLinks = options.followLinks ?? 3;
  const navigationTimeoutMs = options.navigationTimeoutMs ?? 20000;

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(options.url);
  } catch {
    const err = new Error(`Invalid URL: ${options.url}`) as Error & {
      code: string;
    };
    err.code = "BAD_URL";
    throw err;
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    const err = new Error(
      `URL must use http or https protocol: ${options.url}`
    ) as Error & { code: string };
    err.code = "BAD_URL";
    throw err;
  }

  const robots = await fetchRobots(parsedUrl.origin);
  const startPath = parsedUrl.pathname + parsedUrl.search;
  if (!isAllowed(robots, startPath)) {
    const err = new Error(
      `Robots.txt disallows start URL: ${options.url}`
    ) as Error & { code: string };
    err.code = "ROBOTS_DISALLOWED";
    throw err;
  }

  const { browser, close } = await launchBrowser();

  const pages: CapturePage[] = [];
  const screenshots: CaptureScreenshot[] = [];
  const skipped: CaptureSkipped[] = [];
  const pageSamples: PageSample[] = [];
  const capturedFinalUrls = new Set<string>();

  let screenshotIndex = 0;
  let startLinks: PageLink[] = [];

  try {
    const visitPage = async (
      targetUrl: string,
      viewport: Viewport,
      checkDuplicates = false
    ): Promise<PageSample> => {
      const isMobile = viewport.name === "mobile";
      const context = await browser.newContext({
        viewport: { width: viewport.width, height: viewport.height },
        ...(isMobile
          ? {
              isMobile: true,
              hasTouch: true,
              deviceScaleFactor: 2,
            }
          : {}),
      });

      try {
        const page = await context.newPage();
        await page.goto(targetUrl, {
          waitUntil: "load",
          timeout: navigationTimeoutMs,
        });

        const initialFinalUrl = normalizePageUrl(page.url());
        if (checkDuplicates && capturedFinalUrls.has(initialFinalUrl)) {
          const err = new Error(
            `Duplicate page: ${initialFinalUrl}`
          ) as DuplicatePageError;
          err.code = "DUPLICATE_PAGE";
          err.finalUrl = initialFinalUrl;
          throw err;
        }

        try {
          await page.waitForLoadState("networkidle", { timeout: 5000 });
        } catch {
          // ignore timeout
        }

        const finalUrl = normalizePageUrl(page.url());
        if (checkDuplicates && capturedFinalUrls.has(finalUrl)) {
          const err = new Error(
            `Duplicate page: ${finalUrl}`
          ) as DuplicatePageError;
          err.code = "DUPLICATE_PAGE";
          err.finalUrl = finalUrl;
          throw err;
        }

        const rawCanonical = await page.evaluate((): string | null => {
          const link = document.querySelector<HTMLLinkElement>(
            'link[rel="canonical"]'
          );
          return link?.href || null;
        });

        let canonicalUrl: string | null = null;
        if (rawCanonical) {
          try {
            const parsedCanonical = new URL(rawCanonical);
            const parsedFinal = new URL(finalUrl);
            if (parsedCanonical.origin === parsedFinal.origin) {
              canonicalUrl = normalizePageUrl(rawCanonical);
            }
          } catch {
            // ignore
          }
        }

        if (
          checkDuplicates &&
          canonicalUrl !== null &&
          capturedFinalUrls.has(canonicalUrl)
        ) {
          const err = new Error(
            `Duplicate page: ${canonicalUrl}`
          ) as DuplicatePageError;
          err.code = "DUPLICATE_PAGE";
          err.finalUrl = canonicalUrl;
          throw err;
        }

        capturedFinalUrls.add(finalUrl);
        if (canonicalUrl !== null) {
          capturedFinalUrls.add(canonicalUrl);
        }

        await page.evaluate(async (step: number) => {
          const getScrollHeight = () =>
            Math.max(
              document.body ? document.body.scrollHeight : 0,
              document.documentElement
                ? document.documentElement.scrollHeight
                : 0
            );
          let current = 0;
          let steps = 0;
          while (current + window.innerHeight < getScrollHeight() && steps < 30) {
            current += step;
            window.scrollTo(0, current);
            await new Promise((resolve) => setTimeout(resolve, 150));
            steps++;
          }
          window.scrollTo(0, 0);
        }, viewport.height);

        const extracted = await page.evaluate(extractPage, 3000);

        const screenshotBuffer = await page.screenshot({
          type: "jpeg",
          quality: 80,
        });
        const screenshotFileName = `${options.id}-${viewport.name}-${screenshotIndex}.jpg`;
        const savedPath = await options.store.saveInspirationFile(
          screenshotFileName,
          screenshotBuffer
        );
        screenshotIndex++;

        screenshots.push({
          path: savedPath,
          viewport: viewport.name,
          url: targetUrl,
        });

        pages.push({
          url: targetUrl,
          viewport: viewport.name,
          title: extracted.title,
        });

        const sample: PageSample = {
          url: targetUrl,
          viewport,
          title: extracted.title,
          rootVars: extracted.rootVars,
          elements: extracted.elements,
          links: extracted.links,
        };

        return sample;
      } finally {
        await context.close();
      }
    };

    // 1. Start URL desktop pass (failure throws)
    const desktopSample = await visitPage(options.url, VIEWPORTS.desktop);
    pageSamples.push(desktopSample);
    startLinks = desktopSample.links;

    // 2. Start URL mobile pass (failure records in skipped)
    await sleep(1000);
    try {
      const mobileSample = await visitPage(options.url, VIEWPORTS.mobile);
      pageSamples.push(mobileSample);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      skipped.push({ url: options.url, reason: message });
    }

    // 3. Up to followLinks same-origin links at desktop only
    let distinctCaptures = 0;
    if (followLinks > 0) {
      const candidateLinks = pickLinks(startLinks, options.url);
      for (const linkUrl of candidateLinks) {
        if (distinctCaptures >= followLinks) {
          break;
        }

        let linkParsed: URL;
        try {
          linkParsed = new URL(linkUrl);
        } catch {
          skipped.push({ url: linkUrl, reason: "invalid-url" });
          continue;
        }

        if (!isAllowed(robots, linkParsed.pathname + linkParsed.search)) {
          skipped.push({ url: linkUrl, reason: "robots" });
          continue;
        }

        await sleep(1000);
        try {
          const linkSample = await visitPage(linkUrl, VIEWPORTS.desktop, true);
          pageSamples.push(linkSample);
          distinctCaptures++;
          if (distinctCaptures >= followLinks) {
            break;
          }
        } catch (err: unknown) {
          if (isDuplicatePageError(err)) {
            skipped.push({
              url: linkUrl,
              reason: `duplicate of ${err.finalUrl}`,
            });
            continue;
          }
          const message = err instanceof Error ? err.message : String(err);
          skipped.push({ url: linkUrl, reason: message });
        }
      }
    }
  } finally {
    await close();
  }

  const measured = measure(pageSamples);
  const traits = traitsFrom(measured);
  const suggested = suggestTokens(measured, options.platforms);

  const captureResult: CaptureResult = {
    id: options.id,
    url: options.url,
    pages,
    screenshots,
    measured,
    traits,
    suggested,
    skipped,
  };

  const jsonContent = Buffer.from(
    JSON.stringify(captureResult, null, 2),
    "utf-8"
  );
  await options.store.saveInspirationFile(`${options.id}.json`, jsonContent);

  return captureResult;
}
