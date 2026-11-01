import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  Component,
  GuardrailsFile,
  MeasuredLayout,
  TokensFile,
} from "@design-agent/rules";
import { launchBrowser } from "../capture/browser.js";
import { DesignStore, type Screen } from "../storage.js";
import { readRenderIndex, renderTarget } from "./render.js";

vi.mock("../capture/browser.js", () => {
  return {
    launchBrowser: vi.fn(),
  };
});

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
          fn.toString().includes("document.fonts")
        ) {
          return undefined;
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
});
