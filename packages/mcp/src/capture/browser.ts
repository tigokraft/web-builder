import type { Browser } from "playwright-core";

export interface LaunchedBrowser {
  browser: Browser;
  close: () => Promise<void>;
}

const createCaptureError = (): Error & { code: string } => {
  const error = new Error(
    "URL capture needs a Chromium browser. Install Google Chrome, or run: npx playwright install chromium."
  ) as Error & { code: string };
  error.code = "CAPTURE_UNAVAILABLE";
  return error;
};

export async function launchBrowser(): Promise<LaunchedBrowser> {
  let playwright: typeof import("playwright-core");
  try {
    playwright = await import("playwright-core");
  } catch {
    throw createCaptureError();
  }

  const chromium = playwright.chromium;
  if (!chromium) {
    throw createCaptureError();
  }

  const attempts: Array<() => Promise<Browser>> = [];

  const customChromePath = process.env["DESIGN_AGENT_CHROME_PATH"]?.trim();
  if (customChromePath) {
    attempts.push(() =>
      chromium.launch({
        headless: true,
        executablePath: customChromePath,
      })
    );
  }

  attempts.push(() =>
    chromium.launch({
      headless: true,
      channel: "chrome",
    })
  );

  attempts.push(() =>
    chromium.launch({
      headless: true,
      channel: "msedge",
    })
  );

  attempts.push(() =>
    chromium.launch({
      headless: true,
    })
  );

  for (const attempt of attempts) {
    try {
      const browser = await attempt();
      return {
        browser,
        close: async () => {
          await browser.close();
        },
      };
    } catch {
      // Try next browser option in launch order
    }
  }

  throw createCaptureError();
}
