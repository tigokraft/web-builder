import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  ArtDirectionFileSchema,
  buildScreenDoc,
  compositionIssues,
  craftIssues,
  cssOf,
  motionPhysicsIssues,
  resolveArtDirection,
  slopIssues,
  validateMotion,
  type CompositionExplicitBounds,
  type CompositionFindings,
  type CraftFindings,
  type Issue,
  type LayoutProfileName,
  type ResolvedArtDirection,
  type SlopFindings,
} from "@design-agent/rules";
import type { Browser } from "playwright-core";
import { launchBrowser, type LaunchedBrowser } from "../capture/browser.js";
import { collectCompositionFindings } from "./composition.js";
import { collectCraftFindings } from "./craft.js";
import { POSTURE_BENCHMARK } from "./posture-fixtures.js";
import { settleAnimations } from "./render.js";
import { collectSlopFindings } from "./slop.js";

const realChromium = { retry: 2, timeout: 60_000 };

const DESKTOP_VIEWPORT = { width: 1440, height: 900 } as const;
const MOBILE_VIEWPORT = { width: 390, height: 844 } as const;

interface CollectedScreenFindings {
  craft: CraftFindings;
  composition: CompositionFindings;
  slop: SlopFindings;
}

function isCaptureUnavailable(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "CAPTURE_UNAVAILABLE"
  );
}

async function collectScreenFindings(
  browser: Browser,
  html: string,
  viewport: { width: number; height: number }
): Promise<CollectedScreenFindings> {
  const docHtml = buildScreenDoc({
    html,
    title: "Posture Benchmark",
    cssVars: "",
    theme: "light",
    measureHook: true,
  });

  const context = await browser.newContext({ viewport });
  try {
    const page = await context.newPage();
    await page.setContent(docHtml, { waitUntil: "load" });
    await page.evaluate(() => document.fonts?.ready);
    await page.evaluate(settleAnimations);

    const craft = await page.evaluate(collectCraftFindings);
    const composition = await page.evaluate(collectCompositionFindings);
    const slop = await page.evaluate(collectSlopFindings);

    return { craft, composition, slop };
  } finally {
    await context.close();
  }
}

function explicitBoundsOf(art: {
  spatial?: { vmeBalanceRange?: unknown } | undefined;
  pacing?: { densityAlternationMinCv?: unknown } | undefined;
}): CompositionExplicitBounds {
  return {
    vmeBalanceRange: art.spatial?.vmeBalanceRange !== undefined,
    densityAlternationMinCv: art.pacing?.densityAlternationMinCv !== undefined,
  };
}

function evaluateScreenIssues(params: {
  id: string;
  viewportLabel: string;
  html: string;
  profile: LayoutProfileName;
  resolved: ResolvedArtDirection;
  explicit?: CompositionExplicitBounds;
  findings: CollectedScreenFindings;
}): Issue[] {
  const evalPath = `screens.${params.id}.${params.viewportLabel}`;
  const where = `at ${params.viewportLabel}`;

  const craft = craftIssues(params.findings.craft, {
    path: evalPath,
    where,
    isScreen: true,
    fontMetrics: {},
    resolved: params.resolved,
  });

  const composition = compositionIssues(params.findings.composition, {
    path: evalPath,
    where,
    isScreen: true,
    profile: params.profile,
    resolved: params.resolved,
    ...(params.explicit ? { explicit: params.explicit } : {}),
  });

  const slop = slopIssues(params.findings.slop, {
    path: evalPath,
    where,
    isScreen: true,
    banned: params.resolved.antiDrift.bannedPatterns,
    allowEyebrowNumbers:
      params.resolved.surface.ornament.allowEyebrowNumbers,
    exceptionBudget: params.resolved.antiDrift.exceptionBudget,
  });

  const motionPhysics = motionPhysicsIssues({
    path: evalPath,
    css: cssOf(params.html),
    profile: params.profile,
    resolved: params.resolved,
  });

  const motion = validateMotion(
    [],
    [
      {
        id: `${params.id}-${params.viewportLabel}`,
        html: params.html,
        components: [],
        marketing: params.profile === "marketing",
        profile: params.profile,
      },
    ],
    null,
    params.resolved
  );

  return [...craft, ...composition, ...slop, ...motionPhysics, ...motion];
}

describe("3-posture end-to-end benchmark (real Chromium)", realChromium, () => {
  let launched: LaunchedBrowser | null = null;
  let browserAvailable = true;

  beforeAll(async () => {
    try {
      launched = await launchBrowser();
    } catch (err: unknown) {
      if (isCaptureUnavailable(err)) {
        browserAvailable = false;
      } else {
        throw err;
      }
    }
  });

  afterAll(async () => {
    if (launched) {
      await launched.close();
      launched = null;
    }
  });

  for (const entry of POSTURE_BENCHMARK) {
    it(
      `crafted ${entry.posture} (${entry.profile}) yields zero errors`,
      async (ctx) => {
        if (!browserAvailable || !launched) {
          ctx.skip();
          return;
        }

        const parsedArtDirection = ArtDirectionFileSchema.parse(
          entry.artDirection
        );
        const resolved = resolveArtDirection(parsedArtDirection);

        const desktopFindings = await collectScreenFindings(
          launched.browser,
          entry.crafted,
          DESKTOP_VIEWPORT
        );
        const mobileFindings = await collectScreenFindings(
          launched.browser,
          entry.crafted,
          MOBILE_VIEWPORT
        );

        const desktopIssues = evaluateScreenIssues({
          id: `${entry.posture}-crafted`,
          viewportLabel: "desktop",
          html: entry.crafted,
          profile: entry.profile,
          resolved,
          explicit: explicitBoundsOf(parsedArtDirection),
          findings: desktopFindings,
        });

        const mobileIssues = evaluateScreenIssues({
          id: `${entry.posture}-crafted`,
          viewportLabel: "mobile",
          html: entry.crafted,
          profile: entry.profile,
          resolved,
          explicit: explicitBoundsOf(parsedArtDirection),
          findings: mobileFindings,
        });

        const errors = [...desktopIssues, ...mobileIssues].filter(
          (issue) => issue.severity === "error"
        );

        expect(
          errors,
          errors.length > 0
            ? `Unexpected errors on crafted ${entry.posture}:\n${JSON.stringify(errors, null, 2)}`
            : undefined
        ).toEqual([]);
      }
    );

    it(
      `drifted ${entry.posture} (${entry.profile}) reports expected drift rules`,
      async (ctx) => {
        if (!browserAvailable || !launched) {
          ctx.skip();
          return;
        }

        const parsedArtDirection = ArtDirectionFileSchema.parse(
          entry.artDirection
        );
        const resolved = resolveArtDirection(parsedArtDirection);

        const desktopFindings = await collectScreenFindings(
          launched.browser,
          entry.drifted,
          DESKTOP_VIEWPORT
        );

        const issues = evaluateScreenIssues({
          id: `${entry.posture}-drifted`,
          viewportLabel: "desktop",
          html: entry.drifted,
          profile: entry.profile,
          resolved,
          explicit: explicitBoundsOf(parsedArtDirection),
          findings: desktopFindings,
        });

        const reportedRules = new Set(issues.map((issue) => issue.rule));
        for (const expectedRule of entry.expectedDrift) {
          expect(
            reportedRules.has(expectedRule),
            `Expected drift rule "${expectedRule}" on drifted ${entry.posture}; got rules [${[...reportedRules].join(", ")}]:\n${JSON.stringify(issues, null, 2)}`
          ).toBe(true);
        }
      }
    );
  }
});
