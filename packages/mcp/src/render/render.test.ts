import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_COMPOSITION_FINDINGS,
  EMPTY_CRAFT_FINDINGS,
  EMPTY_SLOP_FINDINGS,
  type Component,
  type CraftFindings,
  type GuardrailsFile,
  type MeasuredLayout,
  type TokensFile,
} from "@design-agent/rules";
import { launchBrowser } from "../capture/browser.js";
import { DesignStore, type Screen } from "../storage.js";
import type { TextDefectFindings } from "./defects.js";
import { readRenderIndex, renderTarget } from "./render.js";

vi.mock("../capture/browser.js", () => {
  return {
    launchBrowser: vi.fn(),
  };
});

const noDefects: TextDefectFindings = {
  overlaps: [],
  clipped: [],
  overflow: null,
  measures: [],
};

describe("renderTarget", () => {
  let tempDir: string;
  let store: DesignStore;

  const fakePngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  let currentLayout: MeasuredLayout;

  const defaultLayout: MeasuredLayout = {
    viewport: { width: 480, height: 800 },
    documentHeight: 800,
    elements: [
      {
        x: 20,
        y: 20,
        width: 100,
        height: 30,
        kind: "text",
        fontSize: 16,
        color: "#111111",
        text: "Sample",
      },
    ],
  };

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-render-test-")
    );
    store = new DesignStore(tempDir);
    currentLayout = defaultLayout;

    const mockPage = {
      setContent: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockImplementation(async (fn: unknown) => {
        if (
          typeof fn === "function" &&
          (fn.name === "settleAnimations" ||
            fn.toString().includes("document.fonts"))
        ) {
          return undefined;
        }
        if (typeof fn === "function" && fn.name === "detectTextDefects") {
          return noDefects;
        }
        if (typeof fn === "function" && fn.name === "collectSlopFindings") {
          return EMPTY_SLOP_FINDINGS;
        }
        if (typeof fn === "function" && fn.name === "collectCraftFindings") {
          return EMPTY_CRAFT_FINDINGS;
        }
        if (
          typeof fn === "function" &&
          fn.name === "collectCompositionFindings"
        ) {
          return EMPTY_COMPOSITION_FINDINGS;
        }
        return currentLayout;
      }),
      screenshot: vi.fn().mockResolvedValue(fakePngBuffer),
    };

    const mockContext = {
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn().mockResolvedValue(undefined),
    };

    const mockBrowser = {
      newContext: vi.fn().mockResolvedValue(mockContext),
    };

    const mockClose = vi.fn().mockResolvedValue(undefined);

    vi.mocked(launchBrowser).mockResolvedValue({
      browser: mockBrowser as unknown as import("playwright-core").Browser,
      close: mockClose,
    });

    // Seed minimal store
    const tokens: TokensFile = {
      color: {
        text: {
          primary: { $value: "#111111" },
        },
      },
    };
    await store.writeTokens(tokens);

    await store.writeProject({
      name: "Test Project",
      platforms: ["web"],
      stage: "screens",
      inspiration: [],
    });

    const comp: Component = {
      id: "btn",
      name: "Button",
      description: "Action button",
      variants: ["default"],
      states: ["default"],
      tokens: ["color.text.primary"],
      html: "<button>Click</button>",
    };
    await store.upsertComponent(comp);

    const screen: Screen = {
      id: "home",
      name: "Home",
      html: "<main><h1>Home</h1><button>Click</button></main>",
      components: ["btn"],
    };
    await store.upsertScreen(screen);
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("writes render images and maintains index.json", async () => {
    const result = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(result.hash).toMatch(/^[0-9a-f]{16}$/);
    expect(result.entries).toHaveLength(1);

    const entry = result.entries[0]!;
    expect(entry.kind).toBe("screen");
    expect(entry.id).toBe("home");
    expect(entry.hash).toBe(result.hash);
    expect(entry.viewport).toBe("desktop");
    expect(entry.theme).toBe("light");
    expect(entry.file).toBe(
      `design/renders/screen-home-${result.hash}-desktop-light.png`
    );
    expect(entry.metrics).toBeDefined();

    // Verify file written to disk
    const diskPath = path.join(tempDir, entry.file!);
    const fileBytes = await fsPromises.readFile(diskPath);
    expect(fileBytes).toEqual(fakePngBuffer);

    // Verify readRenderIndex returns the written index
    const index = await readRenderIndex(store);
    expect(index.entries).toHaveLength(1);
    expect(index.entries[0]!.file).toBe(entry.file);

    // Verify kit render writes component entries and kit null-file entry
    const kitResult = await renderTarget(store, {
      target: { kind: "kit" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(kitResult.entries.length).toBeGreaterThanOrEqual(2);
    const kitMarker = kitResult.entries.find((e) => e.id === "kit");
    expect(kitMarker).toBeDefined();
    expect(kitMarker!.file).toBeNull();
    expect(kitMarker!.kind).toBe("kit");
    expect(kitMarker!.hash).toBe(kitResult.hash);

    const compEntry = kitResult.entries.find((e) => e.id === "btn");
    expect(compEntry).toBeDefined();
    expect(compEntry!.file).toContain("kit-btn-");
  });

  it("replaces older entries and deletes their PNG files", async () => {
    // 1. Initial render
    const initialResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    const initialEntry = initialResult.entries[0]!;
    const initialFilePath = path.join(tempDir, initialEntry.file!);
    expect(await fsPromises.stat(initialFilePath)).toBeDefined();

    const indexBefore = await readRenderIndex(store);
    expect(indexBefore.entries).toHaveLength(1);

    // 2. Modify screen HTML to produce a different version hash
    await store.upsertScreen({
      id: "home",
      name: "Home",
      html: "<main><h1>Updated Title</h1></main>",
      components: [],
    });

    // 3. Re-render the target
    const secondResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(secondResult.hash).not.toBe(initialResult.hash);

    // Verify old PNG file was deleted
    await expect(fsPromises.stat(initialFilePath)).rejects.toThrow();

    // Verify new PNG file exists
    const newEntry = secondResult.entries[0]!;
    const newFilePath = path.join(tempDir, newEntry.file!);
    expect(await fsPromises.stat(newFilePath)).toBeDefined();

    // Verify index only has the new entry for "home"
    const indexAfter = await readRenderIndex(store);
    const homeEntries = indexAfter.entries.filter(
      (e) => e.kind === "screen" && e.id === "home"
    );
    expect(homeEntries).toHaveLength(1);
    expect(homeEntries[0]!.hash).toBe(secondResult.hash);
  });

  it("turns layout warnings into errors when guardrail thresholds are set", async () => {
    // Layout with 9 distinct font sizes (exceeding default limit of 8)
    currentLayout = {
      viewport: { width: 480, height: 800 },
      documentHeight: 800,
      elements: [10, 12, 14, 16, 18, 20, 22, 24, 26].map((size, idx) => ({
        x: 10,
        y: idx * 40,
        width: 100,
        height: 20,
        kind: "text" as const,
        fontSize: size,
        color: "#000000",
        text: `Size ${size}`,
      })),
    };

    // 1. Without guardrails -> severity is warning
    const resultWithoutGuardrails = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    const fontIssuesWarning = resultWithoutGuardrails.issues.filter(
      (i) => i.rule === "layout-font-sizes"
    );
    expect(fontIssuesWarning.length).toBeGreaterThan(0);
    expect(fontIssuesWarning.every((i) => i.severity === "warning")).toBe(true);

    // 2. With guardrails layout thresholds configured -> severity becomes error
    const guardrails: GuardrailsFile = {
      version: 1,
      layout: {
        maxDistinctFontSizes: 6,
        severity: "error",
      },
    };
    await store.writeGuardrails(guardrails);

    const resultWithGuardrails = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    const fontIssuesError = resultWithGuardrails.issues.filter(
      (i) => i.rule === "layout-font-sizes"
    );
    expect(fontIssuesError.length).toBeGreaterThan(0);
    expect(fontIssuesError.every((i) => i.severity === "error")).toBe(true);
  });

  it("selects mobile defaultProfile when platform is ios or android", async () => {
    await store.writeProject({
      name: "Mobile Project",
      platforms: ["ios"],
      stage: "screens",
      inspiration: [],
    });

    // 8 distinct font sizes: passes dashboard (limit 8), but exceeds mobile (limit 7)
    currentLayout = {
      viewport: { width: 393, height: 852 },
      documentHeight: 852,
      elements: [10, 12, 14, 16, 18, 20, 22, 24].map((size, idx) => ({
        x: 10,
        y: idx * 40,
        width: 100,
        height: 20,
        kind: "text" as const,
        fontSize: size,
        color: "#000000",
        text: `Size ${size}`,
      })),
    };

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["mobile"],
      theme: "light",
    });

    const fontIssues = result.issues.filter((i) => i.rule === "layout-font-sizes");
    expect(fontIssues.length).toBeGreaterThan(0);
    expect(fontIssues[0]?.severity).toBe("warning");
    expect(fontIssues[0]?.message).toContain("maximum threshold 7");
  });

  it("evaluates two screens with different profiles under different limits", async () => {
    // 7 distinct font sizes
    currentLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [12, 14, 16, 18, 20, 22, 24].map((size, idx) => ({
        x: 10,
        y: idx * 40,
        width: 100,
        height: 20,
        kind: "text" as const,
        fontSize: size,
        color: "#000000",
        text: `Size ${size}`,
      })),
    };

    // 1. With guardrail profile overrides:
    // marketing has maxDistinctFontSizes 5 (error)
    // dashboard has maxDistinctFontSizes 8
    const guardrails: GuardrailsFile = {
      version: 1,
      layout: {
        profile: "dashboard",
        profiles: {
          marketing: {
            maxDistinctFontSizes: 5,
            severity: "error",
          },
          dashboard: {
            maxDistinctFontSizes: 8,
          },
        },
      },
    };
    await store.writeGuardrails(guardrails);

    await store.upsertScreen({
      id: "landing",
      name: "Landing",
      profile: "marketing",
      html: "<main><h1>Landing</h1></main>",
      components: [],
    });

    await store.upsertScreen({
      id: "dashboard",
      name: "Dashboard",
      profile: "dashboard",
      html: "<main><h1>Dashboard</h1></main>",
      components: [],
    });

    // Render landing (profile: marketing -> limit 5)
    const landingResult = await renderTarget(store, {
      target: { kind: "screen", id: "landing" },
      viewports: ["desktop"],
      theme: "light",
    });

    const landingFontIssues = landingResult.issues.filter(
      (i) => i.rule === "layout-font-sizes"
    );
    expect(landingFontIssues).toHaveLength(1);
    expect(landingFontIssues[0]?.severity).toBe("error");
    expect(landingFontIssues[0]?.message).toContain("maximum threshold 5");
    expect(landingFontIssues[0]?.message).toContain('profile "marketing"');
    expect(landingFontIssues[0]?.message).toContain("guardrails.profiles.marketing");

    // Render dashboard (profile: dashboard -> limit 8)
    const dashboardResult = await renderTarget(store, {
      target: { kind: "screen", id: "dashboard" },
      viewports: ["desktop"],
      theme: "light",
    });

    const dashboardFontIssues = dashboardResult.issues.filter(
      (i) => i.rule === "layout-font-sizes"
    );
    // 7 distinct font sizes <= 8 -> passes
    expect(dashboardFontIssues).toHaveLength(0);
  });

  it("skips whitespace and edge rules when rendering component target", async () => {
    // Layout that has low whitespace (< 0.35) and high alignment edges (> 20)
    currentLayout = {
      viewport: { width: 480, height: 800 },
      documentHeight: 800,
      elements: [
        { x: 0, y: 0, width: 480, height: 750, kind: "media" }, // very low whitespace
        ...Array.from({ length: 25 }, (_, idx) => ({
          x: idx * 10,
          y: idx * 20,
          width: 50,
          height: 15,
          kind: "media" as const,
        })),
      ],
    };

    const result = await renderTarget(store, {
      target: { kind: "component", id: "btn" },
      viewports: ["desktop"],
      theme: "light",
    });

    const layoutIssues = result.issues.filter(
      (i) => i.rule === "layout-whitespace" || i.rule === "layout-alignment" || i.rule === "layout-blank"
    );
    expect(layoutIssues).toHaveLength(0);
  });

  it("skips edge-balance when the stored deal's rhythm is editorial", async () => {
    currentLayout = {
      viewport: { width: 1440, height: 900 },
      documentHeight: 900,
      elements: [
        {
          x: 100,
          y: 100,
          width: 200,
          height: 40,
          kind: "text",
          fontSize: 16,
          color: "#111111",
          text: "Sample",
        },
      ],
      sections: [
        {
          id: "features",
          top: 0,
          height: 900,
          contentLeft: 100,
          contentRight: 1300,
        },
      ],
    };

    await store.upsertScreen({
      id: "landing",
      name: "Landing",
      profile: "marketing",
      html: '<main><section data-section="features">Features</section></main>',
      components: [],
    });

    // 1. Without editorial rhythm (centred) -> edge-balance warning is produced
    await store.writeLanding({
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "minimal",
        footer: "columns",
        close: "card",
        rhythm: "centred",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: new Date().toISOString(),
    });

    const resultCentred = await renderTarget(store, {
      target: { kind: "screen", id: "landing" },
      viewports: ["desktop"],
      theme: "light",
    });

    const edgeIssuesCentred = resultCentred.issues.filter(
      (i) => i.rule === "edge-balance"
    );
    expect(edgeIssuesCentred).toHaveLength(1);

    // 2. With editorial rhythm -> edge-balance is skipped
    await store.writeLanding({
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "minimal",
        footer: "columns",
        close: "card",
        rhythm: "editorial",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: new Date().toISOString(),
    });

    const resultEditorial = await renderTarget(store, {
      target: { kind: "screen", id: "landing" },
      viewports: ["desktop"],
      theme: "light",
    });

    const edgeIssuesEditorial = resultEditorial.issues.filter(
      (i) => i.rule === "edge-balance"
    );
    expect(edgeIssuesEditorial).toHaveLength(0);
  });

  it("browser close on mkdir failure (mock)", async () => {
    vi.mocked(launchBrowser).mockClear();
    const rendersDir = path.join(store.designDir, "renders");
    await fsPromises.writeFile(rendersDir, "blocking-file");

    await expect(
      renderTarget(store, {
        target: { kind: "screen", id: "home" },
        viewports: ["desktop"],
        theme: "light",
      })
    ).rejects.toThrow();

    expect(launchBrowser).not.toHaveBeenCalled();
  });

  it("closes browser on error after launch", async () => {
    const mockContext = {
      newPage: vi.fn().mockRejectedValue(new Error("context failure")),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const mockBrowser = {
      newContext: vi.fn().mockResolvedValue(mockContext),
    };
    const mockClose = vi.fn().mockResolvedValue(undefined);

    vi.mocked(launchBrowser).mockResolvedValueOnce({
      browser: mockBrowser as unknown as import("playwright-core").Browser,
      close: mockClose,
    });

    await expect(
      renderTarget(store, {
        target: { kind: "screen", id: "home" },
        viewports: ["desktop"],
        theme: "light",
      })
    ).rejects.toThrow("context failure");

    expect(mockClose).toHaveBeenCalledTimes(1);
  });

  it("subset render keeps other viewport PNG and index entry", async () => {
    const initialResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop", "mobile"],
      theme: "light",
    });

    expect(initialResult.entries).toHaveLength(2);
    const desktopEntry = initialResult.entries.find(
      (e) => e.viewport === "desktop"
    )!;
    const mobileEntry = initialResult.entries.find(
      (e) => e.viewport === "mobile"
    )!;
    expect(desktopEntry).toBeDefined();
    expect(mobileEntry).toBeDefined();

    const desktopFilePath = path.join(tempDir, desktopEntry.file!);
    const mobileFilePath = path.join(tempDir, mobileEntry.file!);
    expect(await fsPromises.stat(desktopFilePath)).toBeDefined();
    expect(await fsPromises.stat(mobileFilePath)).toBeDefined();

    // Re-render only desktop viewport (subset, same content hash)
    const subsetResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(subsetResult.hash).toBe(initialResult.hash);
    expect(subsetResult.entries).toHaveLength(1);

    const indexAfterSubset = await readRenderIndex(store);
    const homeEntries = indexAfterSubset.entries.filter(
      (e) => e.kind === "screen" && e.id === "home"
    );
    expect(homeEntries).toHaveLength(2);
    const keptMobileEntry = homeEntries.find((e) => e.viewport === "mobile");
    expect(keptMobileEntry).toBeDefined();
    expect(keptMobileEntry?.file).toBe(mobileEntry.file);

    expect(await fsPromises.stat(desktopFilePath)).toBeDefined();
    expect(await fsPromises.stat(mobileFilePath)).toBeDefined();

    // Change content to produce a different hash and render only desktop
    await store.upsertScreen({
      id: "home",
      name: "Home",
      html: "<main><h1>Different Content</h1></main>",
      components: [],
    });

    const changedResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(changedResult.hash).not.toBe(initialResult.hash);

    await expect(fsPromises.stat(desktopFilePath)).rejects.toThrow();
    await expect(fsPromises.stat(mobileFilePath)).rejects.toThrow();

    const finalIndex = await readRenderIndex(store);
    const finalHomeEntries = finalIndex.entries.filter(
      (e) => e.kind === "screen" && e.id === "home"
    );
    expect(finalHomeEntries).toHaveLength(1);
    expect(finalHomeEntries[0]?.hash).toBe(changedResult.hash);
  });

  it("concurrent renders keep all entries", async () => {
    const secondScreen: Screen = {
      id: "about",
      name: "About",
      html: "<main><h1>About</h1></main>",
      components: [],
    };
    await store.upsertScreen(secondScreen);

    const [resHome, resAbout] = await Promise.all([
      renderTarget(store, {
        target: { kind: "screen", id: "home" },
        viewports: ["desktop"],
        theme: "light",
      }),
      renderTarget(store, {
        target: { kind: "screen", id: "about" },
        viewports: ["desktop"],
        theme: "light",
      }),
    ]);

    expect(resHome.entries).toHaveLength(1);
    expect(resAbout.entries).toHaveLength(1);

    const index = await readRenderIndex(store);
    const homeEntry = index.entries.find(
      (e) => e.kind === "screen" && e.id === "home"
    );
    const aboutEntry = index.entries.find(
      (e) => e.kind === "screen" && e.id === "about"
    );

    expect(homeEntry).toBeDefined();
    expect(aboutEntry).toBeDefined();
    expect(index.entries).toHaveLength(2);

    expect(
      await fsPromises.stat(path.join(tempDir, homeEntry!.file!))
    ).toBeDefined();
    expect(
      await fsPromises.stat(path.join(tempDir, aboutEntry!.file!))
    ).toBeDefined();
  });

  it("evaluates insetScalingIssues once per screen doc across viewports using light theme when both themes render", async () => {
    const makeFindings = (vw: number, textX: number): CraftFindings => ({
      viewport: { width: vw, height: 800 },
      boxes: [],
      texts: [
        {
          boxId: null,
          text: "Sample text",
          x: textX,
          y: 20,
          width: 100,
          chars: 11,
          lines: 1,
          align: "start",
          isData: false,
          isNumeric: false,
          family: "Inter",
          size: 16,
          lineHeight: 24,
          weight: 400,
          letterSpacingEm: 0,
          transform: "none",
          numeric: "normal",
          opticalSizing: "auto",
          textBoxTrim: "",
        },
      ],
      dividers: [],
      clippedOverlays: [],
    });

    const mockBrowser = {
      newContext: vi.fn().mockImplementation(
        async (opts: { viewport: { width: number; height: number } }) => {
          let theme: "light" | "dark" = "light";
          const vw = opts.viewport.width;
          const page = {
            setContent: vi.fn().mockImplementation(async (html: string) => {
              theme = html.includes('data-theme="dark"') ? "dark" : "light";
            }),
            evaluate: vi.fn().mockImplementation(async (fn: unknown) => {
              if (
                typeof fn === "function" &&
                (fn.name === "settleAnimations" ||
                  fn.toString().includes("document.fonts"))
              ) {
                return undefined;
              }
              if (typeof fn === "function" && fn.name === "detectTextDefects") {
                return noDefects;
              }
              if (typeof fn === "function" && fn.name === "collectSlopFindings") {
                return EMPTY_SLOP_FINDINGS;
              }
              if (typeof fn === "function" && fn.name === "collectCraftFindings") {
                // Light has narrow inset (4px at mobile < 12px and shrinks from 24px); dark stays 24px at both.
                const textX = theme === "light" && vw < 500 ? 4 : 24;
                return makeFindings(vw, textX);
              }
              if (
                typeof fn === "function" &&
                fn.name === "collectCompositionFindings"
              ) {
                return EMPTY_COMPOSITION_FINDINGS;
              }
              return defaultLayout;
            }),
            screenshot: vi.fn().mockResolvedValue(fakePngBuffer),
          };
          return {
            newPage: vi.fn().mockResolvedValue(page),
            close: vi.fn().mockResolvedValue(undefined),
          };
        }
      ),
    };

    vi.mocked(launchBrowser).mockResolvedValue({
      browser: mockBrowser as unknown as import("playwright-core").Browser,
      close: vi.fn().mockResolvedValue(undefined),
    });

    const bothResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop", "mobile"],
      theme: "both",
    });

    const scalingIssues = bothResult.issues.filter(
      (i) => i.rule === "spa-inset-scaling"
    );
    expect(scalingIssues.length).toBeGreaterThan(0);
    expect(scalingIssues.every((i) => i.path === "screens.home")).toBe(true);
    expect(
      scalingIssues.every((i) => i.message.includes("across viewports"))
    ).toBe(true);
    for (const entry of bothResult.entries) {
      expect(
        entry.issues.some((i) => i.rule === "spa-inset-scaling")
      ).toBe(true);
    }

    const darkOnlyResult = await renderTarget(store, {
      target: { kind: "screen", id: "home" },
      viewports: ["desktop", "mobile"],
      theme: "dark",
    });
    expect(
      darkOnlyResult.issues.filter((i) => i.rule === "spa-inset-scaling")
    ).toEqual([]);
  });

  describe("states-identical", () => {
    function mockStatePage(stateShots: Buffer[], domCount = stateShots.length) {
      const page = {
        setContent: vi.fn().mockResolvedValue(undefined),
        evaluate: vi.fn().mockImplementation(async (fn: unknown) => {
          if (
            typeof fn === "function" &&
            (fn.name === "settleAnimations" ||
              fn.toString().includes("document.fonts"))
          ) {
            return undefined;
          }
          if (typeof fn === "function" && fn.name === "detectTextDefects") {
            return noDefects;
          }
          if (typeof fn === "function" && fn.name === "collectSlopFindings") {
            return EMPTY_SLOP_FINDINGS;
          }
          if (typeof fn === "function" && fn.name === "collectCraftFindings") {
            return EMPTY_CRAFT_FINDINGS;
          }
          if (
            typeof fn === "function" &&
            fn.name === "collectCompositionFindings"
          ) {
            return EMPTY_COMPOSITION_FINDINGS;
          }
          if (typeof fn === "function" && fn.name === "measureStateClips") {
            return stateShots.map((_, i) => ({
              x: 24,
              y: i * 40,
              width: 100,
              height: 32,
            }));
          }
          return currentLayout;
        }),
        // Full-page renders have no clip; state shots are clipped at y = i * 40.
        screenshot: vi
          .fn()
          .mockImplementation(async (opts?: { clip?: { y: number } }) =>
            opts?.clip ? stateShots[opts.clip.y / 40] : fakePngBuffer
          ),
        locator: vi.fn().mockReturnValue({
          count: vi.fn().mockResolvedValue(domCount),
        }),
      };
      const context = {
        newPage: vi.fn().mockResolvedValue(page),
        close: vi.fn().mockResolvedValue(undefined),
      };
      vi.mocked(launchBrowser).mockResolvedValue({
        browser: {
          newContext: vi.fn().mockResolvedValue(context),
        } as unknown as import("playwright-core").Browser,
        close: vi.fn().mockResolvedValue(undefined),
      });
      return page;
    }

    async function seedStates(states: string[]): Promise<void> {
      await store.upsertComponent({
        id: "card",
        name: "Card",
        description: "Card",
        variants: ["default"],
        states,
        tokens: [],
        html: "<div>Card</div>",
      });
    }

    const shotA = Buffer.from("shot-a");
    const shotB = Buffer.from("shot-b");

    it("reports an error for states that render identical to default", async () => {
      await seedStates(["default", "hover", "focus"]);
      mockStatePage([shotA, shotB, Buffer.from(shotA)]);

      const result = await renderTarget(store, {
        target: { kind: "component", id: "card" },
        viewports: ["desktop"],
        theme: "light",
      });

      const issues = result.issues.filter((i) => i.rule === "states-identical");
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        severity: "error",
        path: "components.card.states.focus",
      });
      expect(issues[0]!.message).toContain("focus");
      expect(issues[0]!.message).toContain("default");
      expect(issues[0]!.fix).toContain(".state-focus");
      expect(result.entries[0]!.issues.map((i) => i.path)).toContain(
        "components.card.states.focus"
      );
    });

    it("reports nothing when every state differs", async () => {
      await seedStates(["default", "hover"]);
      mockStatePage([shotA, shotB]);

      const result = await renderTarget(store, {
        target: { kind: "component", id: "card" },
        viewports: ["desktop"],
        theme: "light",
      });

      expect(result.issues.filter((i) => i.rule === "states-identical")).toEqual(
        []
      );
    });

    it("compares against the first state when no default is declared", async () => {
      await seedStates(["rest", "hover", "pressed"]);
      mockStatePage([shotA, Buffer.from(shotA), shotB]);

      const result = await renderTarget(store, {
        target: { kind: "component", id: "card" },
        viewports: ["desktop"],
        theme: "light",
      });

      const issues = result.issues.filter((i) => i.rule === "states-identical");
      expect(issues.map((i) => i.path)).toEqual([
        "components.card.states.hover",
      ]);
      expect(issues[0]!.message).toContain("rest");
    });

    it("skips the check when the DOM state count does not match", async () => {
      await seedStates(["default", "hover"]);
      mockStatePage([shotA, Buffer.from(shotA)], 3);

      const result = await renderTarget(store, {
        target: { kind: "component", id: "card" },
        viewports: ["desktop"],
        theme: "light",
      });

      expect(result.issues.filter((i) => i.rule === "states-identical")).toEqual(
        []
      );
    });

    it("puts identical-state errors on the kit marker entry so the kit gate blocks", async () => {
      await seedStates(["default", "hover"]);
      mockStatePage([shotA, Buffer.from(shotA)]);

      const result = await renderTarget(store, {
        target: { kind: "kit" },
        viewports: ["desktop"],
        theme: "light",
      });

      const marker = result.entries.find((e) => e.kind === "kit" && e.id === "kit");
      expect(
        marker!.issues.some(
          (i) => i.rule === "states-identical" && i.severity === "error"
        )
      ).toBe(true);
      const cardEntry = result.entries.find((e) => e.id === "card");
      expect(cardEntry!.issues.some((i) => i.rule === "states-identical")).toBe(
        true
      );
    });
  });
});

describe("timeout and retry", () => {
  let tempDir: string;
  let store: DesignStore;

  const fakePngBuffer = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  const defaultLayout: MeasuredLayout = {
    viewport: { width: 480, height: 800 },
    documentHeight: 800,
    elements: [
      {
        x: 20,
        y: 20,
        width: 100,
        height: 30,
        kind: "text",
        fontSize: 16,
        color: "#111111",
        text: "Sample",
      },
    ],
  };

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-retry-test-")
    );
    store = new DesignStore(tempDir);

    await store.writeProject({
      name: "Test Project",
      platforms: ["web"],
      stage: "screens",
      inspiration: [],
    });

    await store.upsertScreen({
      id: "home",
      name: "Home",
      html: "<main><h1>Home</h1></main>",
      components: [],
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

  it("retries with a new browser when the first attempt hangs", async () => {
    const close1 = vi.fn().mockResolvedValue(undefined);
    const browser1 = {
      newContext: vi.fn().mockReturnValue(new Promise(() => {})),
    };

    const mockPage = {
      setContent: vi.fn().mockResolvedValue(undefined),
      evaluate: vi.fn().mockImplementation(async (fn: unknown) => {
        if (
          typeof fn === "function" &&
          (fn.name === "settleAnimations" ||
            fn.toString().includes("document.fonts"))
        ) {
          return undefined;
        }
        if (typeof fn === "function" && fn.name === "detectTextDefects") {
          return noDefects;
        }
        if (typeof fn === "function" && fn.name === "collectSlopFindings") {
          return EMPTY_SLOP_FINDINGS;
        }
        if (typeof fn === "function" && fn.name === "collectCraftFindings") {
          return EMPTY_CRAFT_FINDINGS;
        }
        if (
          typeof fn === "function" &&
          fn.name === "collectCompositionFindings"
        ) {
          return EMPTY_COMPOSITION_FINDINGS;
        }
        return defaultLayout;
      }),
      screenshot: vi.fn().mockResolvedValue(fakePngBuffer),
    };
    const context2 = {
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const close2 = vi.fn().mockResolvedValue(undefined);
    const browser2 = {
      newContext: vi.fn().mockResolvedValue(context2),
    };

    const launch = vi
      .fn()
      .mockResolvedValueOnce({
        browser: browser1 as unknown as import("playwright-core").Browser,
        close: close1,
      })
      .mockResolvedValueOnce({
        browser: browser2 as unknown as import("playwright-core").Browser,
        close: close2,
      });

    const result = await renderTarget(
      store,
      {
        target: { kind: "screen", id: "home" },
        viewports: ["desktop"],
        theme: "light",
      },
      {
        attemptTimeoutMs: 50,
        launch,
      }
    );

    expect(result.entries).toHaveLength(1);
    expect(launch).toHaveBeenCalledTimes(2);
    expect(close1).toHaveBeenCalledTimes(1);
    expect(close2).toHaveBeenCalledTimes(1);
  });

  it("fails with timed out twice when both attempts hang", async () => {
    const close1 = vi.fn().mockResolvedValue(undefined);
    const browser1 = {
      newContext: vi.fn().mockReturnValue(new Promise(() => {})),
    };
    const close2 = vi.fn().mockResolvedValue(undefined);
    const browser2 = {
      newContext: vi.fn().mockReturnValue(new Promise(() => {})),
    };

    const launch = vi
      .fn()
      .mockResolvedValueOnce({
        browser: browser1 as unknown as import("playwright-core").Browser,
        close: close1,
      })
      .mockResolvedValueOnce({
        browser: browser2 as unknown as import("playwright-core").Browser,
        close: close2,
      });

    await expect(
      renderTarget(
        store,
        {
          target: { kind: "screen", id: "home" },
          viewports: ["desktop"],
          theme: "light",
        },
        {
          attemptTimeoutMs: 50,
          launch,
        }
      )
    ).rejects.toThrow(/timed out twice/);

    expect(launch).toHaveBeenCalledTimes(2);
    expect(close1).toHaveBeenCalledTimes(1);
    expect(close2).toHaveBeenCalledTimes(1);
  });

  it("does not retry on a non-timeout error and propagates it", async () => {
    const mockPage = {
      setContent: vi
        .fn()
        .mockRejectedValue(new Error("Document parsing failed")),
      evaluate: vi.fn(),
      screenshot: vi.fn(),
    };
    const context = {
      newPage: vi.fn().mockResolvedValue(mockPage),
      close: vi.fn().mockResolvedValue(undefined),
    };
    const close1 = vi.fn().mockResolvedValue(undefined);
    const browser1 = {
      newContext: vi.fn().mockResolvedValue(context),
    };
    const launch = vi.fn().mockResolvedValue({
      browser: browser1 as unknown as import("playwright-core").Browser,
      close: close1,
    });

    await expect(
      renderTarget(
        store,
        {
          target: { kind: "screen", id: "home" },
          viewports: ["desktop"],
          theme: "light",
        },
        {
          attemptTimeoutMs: 50,
          launch,
        }
      )
    ).rejects.toThrow("Document parsing failed");

    expect(launch).toHaveBeenCalledTimes(1);
    expect(close1).toHaveBeenCalledTimes(1);
  });

  it("fails with timed out twice when relaunch hangs after a first timeout", async () => {
    const close1 = vi.fn().mockResolvedValue(undefined);
    const browser1 = {
      newContext: vi.fn().mockReturnValue(new Promise(() => {})),
    };

    const launch = vi
      .fn()
      .mockResolvedValueOnce({
        browser: browser1 as unknown as import("playwright-core").Browser,
        close: close1,
      })
      .mockReturnValueOnce(new Promise(() => {}));

    await expect(
      renderTarget(
        store,
        {
          target: { kind: "screen", id: "home" },
          viewports: ["desktop"],
          theme: "light",
        },
        {
          attemptTimeoutMs: 50,
          launch,
        }
      )
    ).rejects.toThrow(/timed out twice/);

    expect(launch).toHaveBeenCalledTimes(2);
    expect(close1).toHaveBeenCalledTimes(1);
  });
});

// Real Chromium on a loaded or stalling host (observed on macOS with Google Chrome
// and with Playwright's headless shell) intermittently freezes one launch,
// newContext, newPage or screenshot call for 15s to several minutes, whatever the
// test parallelism. A frozen attempt hits the 30s test timeout; a retry uses a
// fresh browser and passes. Assertions are unchanged.
const realChromium = { retry: 2 };

describe("renderTarget text defects (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-defects-test-")
    );
    store = new DesignStore(tempDir);
    const actual = await vi.importActual<typeof import("../capture/browser.js")>(
      "../capture/browser.js"
    );
    vi.mocked(launchBrowser).mockImplementation(actual.launchBrowser);
    await store.writeProject({
      name: "Defects",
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

  async function renderComponentHtml(
    html: string,
    viewport: "desktop" | "mobile" = "desktop"
  ) {
    await store.upsertComponent({
      id: "probe",
      name: "Probe",
      description: "Probe",
      variants: ["default"],
      states: ["default"],
      tokens: [],
      html,
    });
    return renderTarget(store, {
      target: { kind: "component", id: "probe" },
      viewports: [viewport],
      theme: "light",
    });
  }

  function rules(result: { issues: Array<{ rule: string }> }, rule: string) {
    return result.issues.filter((i) => i.rule === rule);
  }

  it("reports absolutely positioned texts that overlap", async () => {
    const result = await renderComponentHtml(
      `<div style="position:relative;height:60px">
         <span style="position:absolute;left:0;top:0">Quarterly revenue</span>
         <span style="position:absolute;left:20px;top:2px">Total balance</span>
       </div>`
    );
    const issues = rules(result, "text-overlap");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      severity: "error",
      path: "components.probe.desktop.light",
    });
    expect(issues[0]!.message).toContain("Quarterly revenue");
    expect(issues[0]!.message).toContain("Total balance");
    expect(issues[0]!.message).toContain("desktop light");
    expect(issues[0]!.fix).toContain("data-allow-overlap");
  });

  it("renders a component whose box never stops changing and still compares its states", async () => {
    // locator.screenshot waits for a stable box and times out on this; the
    // render must not depend on that wait.
    await store.upsertComponent({
      id: "probe",
      name: "Probe",
      description: "Probe",
      variants: ["default"],
      states: ["default", "hover"],
      tokens: [],
      html: `<div style="width:120px;background:#ccc"></div>
        <script>
          (function () {
            var el = document.currentScript.previousElementSibling;
            var n = 0;
            (function tick() {
              el.style.height = 20 + (n++ % 2) * 3 + "px";
              requestAnimationFrame(tick);
            })();
          })();
        </script>`,
    });
    const result = await renderTarget(store, {
      target: { kind: "component", id: "probe" },
      viewports: ["desktop", "mobile"],
      theme: "both",
    });
    expect(result.entries.filter((e) => e.kind === "component")).toHaveLength(4);
  }, 20_000);

  it("does not report stacked paragraphs, tight lines or a normal flex row", async () => {
    const result = await renderComponentHtml(
      `<p style="margin:0;line-height:1">First line of copy</p>
       <p style="margin:0;line-height:1">Second line of copy</p>
       <p>Paragraph with <b>bold</b> and <a href="#">a link</a> inside.</p>
       <div style="display:flex;justify-content:space-between;gap:8px">
         <span>Coffee</span><span>$4.50</span>
       </div>
       <span style="display:inline-flex;align-items:center;justify-content:center;width:32px;height:32px;border-radius:50%;overflow:hidden">JD</span>`
    );
    expect(rules(result, "text-overlap")).toEqual([]);
    expect(rules(result, "text-clipped")).toEqual([]);
    expect(rules(result, "horizontal-overflow")).toEqual([]);
  });

  it("reports a nowrap badge squeezed against an amount", async () => {
    const result = await renderComponentHtml(
      `<div style="display:flex;width:140px;gap:0">
         <span style="white-space:nowrap;min-width:0;padding:2px 6px;background:#eee">Pending review</span>
         <span style="white-space:nowrap">$1,234.50</span>
       </div>`
    );
    const issues = rules(result, "text-overlap");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.message).toContain("Pending review");
    expect(issues[0]!.message).toContain("$1,234.50");
  });

  it("reports nowrap text cut off by overflow hidden", async () => {
    const result = await renderComponentHtml(
      `<div style="width:80px;overflow:hidden;white-space:nowrap">A very long label that does not fit</div>`
    );
    const issues = rules(result, "text-clipped");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: "error" });
    expect(issues[0]!.message).toContain("A very long label");
  });

  it("accepts ellipsis and line clamp truncation and does not overlap the neighbour", async () => {
    const result = await renderComponentHtml(
      `<div style="display:flex;width:200px">
         <div style="width:80px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">A very long label that does not fit</div>
         <span>$9.99</span>
       </div>
       <div style="width:120px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">
         Lots of words that wrap over many lines inside a narrow clamped box for sure
       </div>
       <span style="position:absolute;width:1px;height:1px;overflow:hidden;white-space:nowrap">Screen reader only</span>`
    );
    expect(rules(result, "text-clipped")).toEqual([]);
    expect(rules(result, "text-overlap")).toEqual([]);
  });

  it("reports content wider than the mobile viewport on a screen", async () => {
    await store.upsertScreen({
      id: "wide",
      name: "Wide",
      html: `<main><div style="width:600px;height:40px;background:#ccc">Fixed</div></main>`,
      components: [],
    });
    const result = await renderTarget(store, {
      target: { kind: "screen", id: "wide" },
      viewports: ["desktop", "mobile"],
      theme: "light",
    });
    const issues = rules(result, "horizontal-overflow");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      severity: "error",
      path: "screens.wide.mobile.light",
    });
    expect(issues[0]!.message).toContain("mobile light");
    const mobile = result.entries.find((e) => e.viewport === "mobile");
    expect(mobile!.issues.some((i) => i.rule === "horizontal-overflow")).toBe(
      true
    );
  });

  it("lets data-allow-overlap suppress an intentional overlap", async () => {
    const result = await renderComponentHtml(
      `<div data-allow-overlap style="position:relative;height:60px">
         <span style="position:absolute;left:0;top:0">Quarterly revenue</span>
         <span style="position:absolute;left:20px;top:2px">Total balance</span>
       </div>`
    );
    expect(rules(result, "text-overlap")).toEqual([]);
  });

  it("collapses the same defect repeated across states", async () => {
    await store.upsertComponent({
      id: "probe",
      name: "Probe",
      description: "Probe",
      variants: ["default"],
      states: ["default", "hover", "focus"],
      tokens: [],
      html: `<div style="width:80px;overflow:hidden;white-space:nowrap">A very long label that does not fit</div>`,
    });
    const result = await renderTarget(store, {
      target: { kind: "component", id: "probe" },
      viewports: ["desktop"],
      theme: "light",
    });
    expect(rules(result, "text-clipped")).toHaveLength(1);
  });

  it("renders components in a 360px frame on mobile and 480px on desktop", async () => {
    const mobile = await renderComponentHtml(
      `<div style="width:100%;height:20px;background:#ccc"></div>`,
      "mobile"
    );
    const desktop = await renderComponentHtml(
      `<div style="width:100%;height:20px;background:#ccc"></div>`,
      "desktop"
    );
    const widthOf = (png: Buffer): number => png.readUInt32BE(16);
    // Mobile uses deviceScaleFactor 2, so 360 CSS px is 720 image px.
    expect(widthOf(mobile.pngBuffers[0]!)).toBe(720);
    expect(widthOf(desktop.pngBuffers[0]!)).toBe(480);
  });

  it("flags a component wider than its mobile frame", async () => {
    const result = await renderComponentHtml(
      `<div style="width:440px;height:20px;background:#ccc">Wide card</div>`,
      "mobile"
    );
    expect(rules(result, "horizontal-overflow")).toHaveLength(1);
    const desktop = await renderComponentHtml(
      `<div style="width:440px;height:20px">Wide card</div>`,
      "desktop"
    );
    expect(rules(desktop, "horizontal-overflow")).toEqual([]);
  });

  it("does not flag a scrolling tab row as horizontal overflow on mobile", async () => {
    const tab = `<button style="white-space:nowrap;width:94px;flex:none">Tab label</button>`;
    const result = await renderComponentHtml(
      `<div style="display:flex;overflow-x:auto">${tab.repeat(5)}</div>`,
      "mobile"
    );
    expect(rules(result, "horizontal-overflow")).toEqual([]);
    expect(rules(result, "text-clipped")).toEqual([]);
  });

  describe("measure", () => {
    // Monospace at a fixed size makes the characters per line predictable.
    const mono = "font:16px 'Courier New',Courier,monospace;margin:0";
    const words = (n: number, word = "abcde"): string =>
      Array.from({ length: n }, () => word).join(" ");

    async function renderScreen(html: string) {
      await store.upsertScreen({
        id: "prose",
        name: "Prose",
        html: `<main>${html}</main>`,
        components: [],
      });
      return renderTarget(store, {
        target: { kind: "screen", id: "prose" },
        viewports: ["desktop"],
        theme: "light",
      });
    }

    it("reports an error above 80 characters per line", async () => {
      const result = await renderScreen(
        `<p style="${mono};width:100ch">${words(60, "abcdefghi")}</p>`
      );
      const issues = rules(result, "measure");
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({
        severity: "error",
        path: "screens.prose.desktop.light",
      });
      expect(issues[0]!.message).toMatch(/about 99 characters per line over 6 lines/);
      expect(issues[0]!.message).toContain("abcdefghi abcdefghi");
      expect(issues[0]!.fix).toContain("max-width: 66ch");
    });

    it("reports a warning between 75 and 80", async () => {
      const result = await renderScreen(
        `<p style="${mono};width:78ch">${words(60)}</p>`
      );
      const issues = rules(result, "measure");
      expect(issues).toHaveLength(1);
      expect(issues[0]).toMatchObject({ severity: "warning" });
      expect(issues[0]!.message).toMatch(/about 77 characters per line/);
    });

    it("accepts 60 characters per line and ignores single-line text", async () => {
      const result = await renderScreen(
        `<p style="${mono};width:60ch">${words(60)}</p>
         <p style="${mono}">${words(20)}</p>`
      );
      expect(rules(result, "measure")).toEqual([]);
    });

    it("measures a block with its own wrapping text but not table cells, navigation or code", async () => {
      const long = `${mono};width:100ch`;
      const result = await renderScreen(
        `<table><tr><td style="${long}">${words(60, "abcdefghi")}</td></tr></table>
         <nav style="${long}">${words(60, "abcdefghi")}</nav>
         <pre style="${long};white-space:normal">${words(60, "abcdefghi")}</pre>
         <div aria-hidden="true" style="${long}">${words(60, "abcdefghi")}</div>`
      );
      expect(rules(result, "measure")).toEqual([]);

      const block = await renderScreen(
        `<div style="${long}">${words(60, "abcdefghi")}</div>`
      );
      expect(rules(block, "measure")).toHaveLength(1);
    });

    it("applies to components, collapses repeats across states and caps at 5", async () => {
      await store.upsertComponent({
        id: "probe",
        name: "Probe",
        description: "Probe",
        variants: ["default"],
        states: ["default", "hover"],
        tokens: [],
        html: Array.from(
          { length: 7 },
          (_, i) =>
            `<p style="font:6px 'Courier New',Courier,monospace;margin:0;width:100ch">${i} ${words(60, "abcdefghi")}</p>`
        ).join(""),
      });
      const result = await renderTarget(store, {
        target: { kind: "component", id: "probe" },
        viewports: ["desktop"],
        theme: "light",
      });
      const issues = rules(result, "measure");
      expect(issues).toHaveLength(5);
      expect(issues.every((i) => i.severity === "error")).toBe(true);
    });
  });

  it("puts component defects on the kit render entry so the kit gate blocks", async () => {
    await store.upsertComponent({
      id: "probe",
      name: "Probe",
      description: "Probe",
      variants: ["default"],
      states: ["default"],
      tokens: [],
      html: `<div style="position:relative;height:60px">
               <span style="position:absolute;left:0;top:0">Quarterly revenue</span>
               <span style="position:absolute;left:20px;top:2px">Total balance</span>
             </div>`,
    });
    const result = await renderTarget(store, {
      target: { kind: "kit" },
      viewports: ["desktop"],
      theme: "light",
    });
    const marker = result.entries.find((e) => e.kind === "kit" && e.id === "kit");
    expect(
      marker!.issues.some(
        (i) => i.rule === "text-overlap" && i.severity === "error"
      )
    ).toBe(true);
  });
});

describe("renderTarget fonts (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  // Every glyph in this font is exactly 1em wide, so a fallback font cannot
  // produce the same widths. Generated with fontTools; family "Test Box".
  const fixtureFont = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "fonts",
    "testdata",
    "test-box.woff2"
  );

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-fonts-render-test-")
    );
    store = new DesignStore(tempDir);
    const actual = await vi.importActual<typeof import("../capture/browser.js")>(
      "../capture/browser.js"
    );
    vi.mocked(launchBrowser).mockImplementation(actual.launchBrowser);
    await store.writeProject({
      name: "Fonts",
      platforms: ["web"],
      stage: "screens",
      inspiration: [],
    });
    await store.writeTokens({
      font: {
        family: { sans: { $value: "'Test Box', sans-serif" } },
      },
    });
    await store.upsertComponent({
      id: "probe",
      name: "Probe",
      description: "Probe",
      variants: ["default"],
      states: ["default"],
      tokens: [],
      // 4 glyphs of 16px = 64px in Test Box; far less in any fallback font.
      html: `<div style="width:40px;overflow:hidden;white-space:nowrap;font:16px var(--font-family-sans)">iiii</div>`,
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

  async function writeFonts(copyFile: boolean): Promise<void> {
    const relPath = "design/fonts/test-box/test-box-latin-normal.woff2";
    if (copyFile) {
      await fsPromises.mkdir(path.join(tempDir, "design/fonts/test-box"), {
        recursive: true,
      });
      await fsPromises.copyFile(fixtureFont, path.join(tempDir, relPath));
    }
    const pick = {
      id: "test-box",
      family: "Test Box",
      fallback: "sans-serif",
      files: [
        {
          path: relPath,
          style: "normal" as const,
          weight: "400",
          unicodeRange: "U+0000-00FF",
        },
      ],
      license: { id: "OFL-1.1", file: "design/fonts/test-box/OFL.txt" },
    };
    await store.writeFonts({
      version: 1,
      selection: { heading: pick, body: pick },
      pairing: { score: 80, verdict: "accept", reasons: [] },
      rationale: "Test.",
      setAt: "2026-11-02T00:00:00.000Z",
    });
  }

  function render() {
    return renderTarget(store, {
      target: { kind: "component", id: "probe" },
      viewports: ["desktop"],
      theme: "light",
    });
  }

  it("renders with the downloaded font and reports no font-not-loaded", async () => {
    await writeFonts(true);
    const result = await render();
    expect(result.issues.filter((i) => i.rule === "font-not-loaded")).toEqual([]);
    // The 64px wide text only overflows the 40px box when Test Box is used.
    expect(result.issues.filter((i) => i.rule === "text-clipped")).toHaveLength(1);
  });

  it("reports font-not-loaded when a font file is missing and blocks the kit entry", async () => {
    await writeFonts(false);
    const result = await render();
    const issues = result.issues.filter((i) => i.rule === "font-not-loaded");
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      severity: "error",
      path: "components.probe.desktop.light",
    });
    expect(issues[0]!.message).toContain("Test Box");
    expect(result.issues.filter((i) => i.rule === "text-clipped")).toEqual([]);

    const kit = await renderTarget(store, {
      target: { kind: "kit" },
      viewports: ["desktop"],
      theme: "light",
    });
    const marker = kit.entries.find((e) => e.kind === "kit" && e.id === "kit");
    expect(marker!.issues.some((i) => i.rule === "font-not-loaded")).toBe(true);
  });

  it("skips the font check when no token uses an approved family", async () => {
    await writeFonts(false);
    await store.writeTokens({
      font: { family: { sans: { $value: "Georgia, serif" } } },
    });
    const result = await render();
    expect(result.issues.filter((i) => i.rule === "font-not-loaded")).toEqual([]);
  });

  it("renders without fonts.json as before", async () => {
    const result = await render();
    expect(result.issues.filter((i) => i.rule === "font-not-loaded")).toEqual([]);
  });
});

describe("renderTarget sections and animations (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-sections-test-")
    );
    store = new DesignStore(tempDir);
    const actual = await vi.importActual<typeof import("../capture/browser.js")>(
      "../capture/browser.js"
    );
    vi.mocked(launchBrowser).mockImplementation(actual.launchBrowser);
    await store.writeProject({
      name: "Sections",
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

  it("reports a hero-fold issue at desktop for a marketing screen with a short hero followed by another section", async () => {
    await store.upsertScreen({
      id: "landing",
      name: "Landing",
      profile: "marketing",
      html: `<main>
        <section data-section="hero" style="height: 300px">
          <h1>Hero Title</h1>
          <div data-section="hero-inner">
            <p>Nested detail inside hero</p>
          </div>
        </section>
        <section data-section="features" style="height: 800px">
          <h2>Features</h2>
        </section>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "landing" },
      viewports: ["desktop"],
      theme: "light",
    });

    const heroFoldIssues = result.issues.filter((i) => i.rule === "hero-fold");
    expect(heroFoldIssues).toHaveLength(1);
    expect(heroFoldIssues[0]!.severity).toBe("warning");
    expect(heroFoldIssues[0]!.message).toContain(
      'Hero shares the first screen with the next section "features"'
    );
    expect(result.entries[0]!.metrics?.sections).toBeDefined();
    expect(result.entries[0]!.metrics?.sections).toHaveLength(2);
    expect(
      result.entries[0]!.metrics?.sections?.map((s) => s.id)
    ).toEqual(["hero", "features"]);
  });

  it("renders the end state for a page whose hero animates from opacity 0 over 10 seconds", async () => {
    await store.upsertScreen({
      id: "animated",
      name: "Animated",
      profile: "marketing",
      html: `<style>
        @keyframes hero-fade {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        .hero {
          animation: hero-fade 10s ease forwards;
        }
      </style>
      <main>
        <section data-section="hero" class="hero" style="height: 800px">
          <h1>Animated Hero Headline</h1>
        </section>
      </main>`,
      components: [],
    });

    await store.upsertScreen({
      id: "static",
      name: "Static",
      profile: "marketing",
      html: `<style>
        .hero {
          opacity: 1;
        }
      </style>
      <main>
        <section data-section="hero" class="hero" style="height: 800px">
          <h1>Animated Hero Headline</h1>
        </section>
      </main>`,
      components: [],
    });

    const animatedResult = await renderTarget(store, {
      target: { kind: "screen", id: "animated" },
      viewports: ["desktop"],
      theme: "light",
    });

    const staticResult = await renderTarget(store, {
      target: { kind: "screen", id: "static" },
      viewports: ["desktop"],
      theme: "light",
    });

    expect(animatedResult.pngBuffers[0]).toEqual(staticResult.pngBuffers[0]);
    expect(animatedResult.entries[0]!.metrics?.textInkRatio).toBeGreaterThan(0);
  });

  it("omits sections for a page without data-section", async () => {
    await store.upsertScreen({
      id: "plain",
      name: "Plain",
      profile: "marketing",
      html: `<main>
        <div style="height: 600px">
          <h1>Plain Title</h1>
          <p>Some plain content without sections.</p>
        </div>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "plain" },
      viewports: ["desktop"],
      theme: "light",
    });

    const entry = result.entries[0]!;
    expect(entry.metrics?.sections).toBeUndefined();
  });
});

describe("renderTarget slop and spec-drift (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-slop-test-")
    );
    store = new DesignStore(tempDir);
    const actual = await vi.importActual<typeof import("../capture/browser.js")>(
      "../capture/browser.js"
    );
    vi.mocked(launchBrowser).mockImplementation(actual.launchBrowser);
    await store.writeProject({
      name: "Slop Check",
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

  it("reports slop findings as warnings without art direction and escalates gradient-text to error under classical_swiss", async () => {
    await store.upsertScreen({
      id: "slop-screen",
      name: "Slop Screen",
      html: `<main>
        <h2 style="background-image: linear-gradient(90deg, #ff0000, #0000ff); -webkit-background-clip: text; background-clip: text; color: transparent;">Gradient Heading</h2>
        <div style="border-left: 4px solid #2563eb; border-radius: 8px; padding: 16px;">Card with stripe</div>
        <div style="box-shadow: 0 0 24px rgba(99, 102, 241, 0.6); padding: 16px;">Glow element</div>
        <span>01 — Overview</span>
        <a href="#">Read more →</a>
      </main>`,
      components: [],
    });

    const withoutArtDirection = await renderTarget(store, {
      target: { kind: "screen", id: "slop-screen" },
      viewports: ["desktop"],
      theme: "light",
    });

    const expectedRules = [
      "slop-gradient-text",
      "slop-side-tab-stripe",
      "slop-glow-shadow",
      "slop-eyebrow-number",
    ];
    for (const rule of expectedRules) {
      const matching = withoutArtDirection.issues.filter((i) => i.rule === rule);
      expect(matching).toHaveLength(1);
      expect(matching[0]!.severity).toBe("warning");
    }
    expect(
      withoutArtDirection.issues.find((i) => i.rule === "slop-eyebrow-number")!
        .message
    ).toContain("Read more →");

    await store.writeArtDirection({
      version: 1,
      meta: { posture: "classical_swiss" },
    });

    const withArtDirection = await renderTarget(store, {
      target: { kind: "screen", id: "slop-screen" },
      viewports: ["desktop"],
      theme: "light",
    });

    const gradientIssues = withArtDirection.issues.filter(
      (i) => i.rule === "slop-gradient-text"
    );
    expect(gradientIssues).toHaveLength(1);
    expect(gradientIssues[0]!.severity).toBe("error");
  });

  it("reports no slop issues for a plain screen with neutral grey shadow and no stripes", async () => {
    await store.upsertScreen({
      id: "plain-screen",
      name: "Plain Screen",
      html: `<main>
        <h2>Plain Heading</h2>
        <div style="box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2); border: 1px solid #d4d4d4; border-radius: 8px; padding: 16px;">
          <p>Neutral card content without stripes or glow.</p>
          <a href="#">Read more</a>
        </div>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "plain-screen" },
      viewports: ["desktop"],
      theme: "light",
    });

    const slopRules = new Set([
      "slop-gradient-text",
      "slop-side-tab-stripe",
      "slop-glow-shadow",
      "slop-eyebrow-number",
    ]);
    expect(result.issues.filter((i) => slopRules.has(i.rule))).toEqual([]);
  });
});

describe("renderTarget craft (real Chromium)", realChromium, () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-craft-test-")
    );
    store = new DesignStore(tempDir);
    const actual = await vi.importActual<typeof import("../capture/browser.js")>(
      "../capture/browser.js"
    );
    vi.mocked(launchBrowser).mockImplementation(actual.launchBrowser);
    await store.writeProject({
      name: "Craft Check",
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

  it("reports srf-checkbox-radius and typ-tabular-nums errors on a screen with a circular checkbox and non-tabular numeric cell", async () => {
    await store.upsertScreen({
      id: "craft-errors",
      name: "Craft Errors",
      html: `<main style="padding: 24px;">
        <label style="display: inline-flex; align-items: center; gap: 8px; font-size: 16px;">
          <input type="checkbox" style="appearance: none; width: 16px; height: 16px; border: 1px solid #333333; border-radius: 50%;" />
          Accept terms
        </label>
        <table>
          <tbody>
            <tr>
              <td style="font-family: Arial, sans-serif; font-size: 16px;">1,234.50</td>
            </tr>
          </tbody>
        </table>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "craft-errors" },
      viewports: ["desktop"],
      theme: "light",
    });

    const checkboxErrors = result.issues.filter(
      (i) => i.rule === "srf-checkbox-radius" && i.severity === "error"
    );
    expect(checkboxErrors.length).toBeGreaterThanOrEqual(1);

    const tabularErrors = result.issues.filter(
      (i) => i.rule === "typ-tabular-nums" && i.severity === "error"
    );
    expect(tabularErrors.length).toBeGreaterThanOrEqual(1);
  });

  it("yields no spa-, typ-, or srf- errors on a clean screen", async () => {
    await store.upsertScreen({
      id: "craft-clean",
      name: "Craft Clean",
      html: `<main style="padding: 24px;">
        <h1 style="font-size: 32px; line-height: 1.2; margin: 0 0 16px 0;">Clean Heading</h1>
        <p style="font-size: 16px; line-height: 1.5; margin: 0 0 16px 0;">A body paragraph set at 16px with a 1.5 line height and clear spacing.</p>
        <button type="button" style="font-size: 16px; line-height: 1.2; padding: 10px 20px; border-radius: 6px; border: 1px solid #333333; background: #f5f5f5;">Continue</button>
        <table>
          <tbody>
            <tr>
              <td style="padding: 8px; font-size: 16px; font-variant-numeric: tabular-nums;">1,234.50</td>
            </tr>
          </tbody>
        </table>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "craft-clean" },
      viewports: ["desktop"],
      theme: "light",
    });

    const craftErrors = result.issues.filter(
      (i) =>
        i.severity === "error" &&
        (i.rule.startsWith("spa-") ||
          i.rule.startsWith("typ-") ||
          i.rule.startsWith("srf-"))
    );
    expect(craftErrors).toEqual([]);

    const colorErrors = result.issues.filter(
      (i) =>
        i.severity === "error" &&
        (i.rule === "color-vivid-area" || i.rule === "color-colorfulness")
    );
    expect(colorErrors).toEqual([]);
  });

  it("reports color-vivid-area error on a screen with #ff2d55 body background and white text", async () => {
    await store.upsertScreen({
      id: "vivid-bg",
      name: "Vivid Background",
      html: `<style>body { background: #ff2d55; color: #ffffff; }</style>
      <main style="padding: 24px;">
        <h1 style="font-size: 32px; line-height: 1.2; margin: 0 0 16px 0;">Vivid Screen</h1>
        <p style="font-size: 16px; line-height: 1.5; margin: 0;">White text on a vivid background.</p>
      </main>`,
      components: [],
    });

    const result = await renderTarget(store, {
      target: { kind: "screen", id: "vivid-bg" },
      viewports: ["desktop"],
      theme: "light",
    });

    const vividErrors = result.issues.filter(
      (i) => i.rule === "color-vivid-area" && i.severity === "error"
    );
    expect(vividErrors.length).toBeGreaterThanOrEqual(1);
  });
});
