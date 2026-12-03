import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CommentSchema, LANDING_PART_NAMES, type ArtDirectionFile, type GuardrailsFile, type LandingDeal, type LayoutMetrics, type Review } from "@design-agent/rules";
import type { CaptureOptions, CaptureResult } from "./capture/index.js";
import { startHttpServer } from "./http.js";
import { versionHash } from "./render/hash.js";
import { renderTarget, type RenderIndexEntry } from "./render/render.js";
import { ReviewService } from "./reviews.js";
import { createServer } from "./server.js";
import { DesignStore } from "./storage.js";
import { fakeDownloadFonts, fixtureCatalog } from "./fonts/fixtures.js";
import { decodePng, encodePng } from "./image/index.js";
import { addImageInspiration, setInspirationRegions } from "./inspiration.js";
import type { FetchFontSources } from "./fonts/source.js";
import { interSubset, interVariant } from "./fonts/testfont.js";
import { fakeLoadIconSet } from "./icons/fixtures.js";
import { readLandingHistory } from "./landing-history.js";

async function waitForPendingReview(
  reviews: ReviewService,
  gate: string
): Promise<Review> {
  return vi.waitFor(
    async () => {
      const pending = await reviews.pendingReview();
      if (!pending || pending.gate !== gate) {
        throw new Error(
          `Waiting for pending review for gate "${gate}", got: ${pending?.gate ?? "null"}`
        );
      }
      return pending;
    },
    // Returns as soon as the review exists; the bound only matters on a stalled host.
    { timeout: 20_000, interval: 10 }
  );
}

async function setAndApproveGuardrails(
  client: Client,
  reviews: ReviewService,
  guardrails: GuardrailsFile = { version: 1 }
): Promise<void> {
  const setRes = await client.callTool({
    name: "guardrails_set",
    arguments: { guardrails },
  });
  expect(setRes.isError).toBeFalsy();

  const revPromise = client.callTool({
    name: "await_review",
    arguments: { gate: "guardrails", timeoutSeconds: 5 },
  });
  const pending = await waitForPendingReview(reviews, "guardrails");
  await reviews.submitReview(pending.id, "approved");
  const revRes = await revPromise;
  expect(revRes.isError).toBeFalsy();
}

async function setAndApproveFonts(
  client: Client,
  reviews: ReviewService,
  selection: Record<string, unknown> = {
    heading: "inter",
    body: "inter",
    rationale: "Test fonts.",
  }
): Promise<void> {
  const setRes = await client.callTool({
    name: "fonts_set",
    arguments: selection,
  });
  expect(setRes.isError).toBeFalsy();

  const revPromise = client.callTool({
    name: "await_review",
    arguments: { gate: "fonts", timeoutSeconds: 5 },
  });
  const pending = await waitForPendingReview(reviews, "fonts");
  await reviews.submitReview(pending.id, "approved");
  const revRes = await revPromise;
  expect(revRes.isError).toBeFalsy();
}

const completeTokens = {
  color: {
    text: { primary: { $value: "oklch(0 0 0)", $type: "color" } },
    bg: { primary: { $value: "oklch(1 0 0)", $type: "color" } },
  },
  font: {
    family: { body: { $value: "Inter", $type: "fontFamily" } },
    size: { body: { $value: "16px", $type: "dimension" } },
  },
  space: { "4": { $value: "16px", $type: "dimension" } },
  radius: { md: { $value: "8px", $type: "dimension" } },
};

const sampleFullMetrics: LayoutMetrics = {
  whitespaceRatio: 0.654321,
  textInkRatio: 0.123456,
  mediaRatio: 0.054321,
  distinctFontSizes: 3,
  alignmentEdges: 5,
  distinctColors: 4,
  fontSizes: [14, 16, 24],
  edges: [10, 20, 30, 40, 50],
  bands: [
    {
      index: 0,
      top: 0,
      bottom: 800,
      whitespaceRatio: 0.654321,
      textInkRatio: 0.123456,
      mediaRatio: 0.054321,
      distinctFontSizes: 3,
      alignmentEdges: 5,
      distinctColors: 4,
      fontSizes: [14, 16, 24],
      edges: [10, 20, 30, 40, 50],
    },
  ],
};

describe("design-agent MCP server", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let clientTransport: InMemoryTransport;
  let serverTransport: InMemoryTransport;
  let mockCapture: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-test-")
    );
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);

    mockCapture = vi.fn().mockImplementation(
      async (options: CaptureOptions): Promise<CaptureResult> => {
        return {
          id: options.id,
          url: options.url,
          pages: [
            { url: options.url, viewport: "desktop", title: "Test Page" },
          ],
          screenshots: [
            {
              path: `design/inspiration/${options.id}-desktop-0.jpg`,
              viewport: "desktop",
              url: options.url,
            },
          ],
          measured: {
            fonts: ["Inter"],
            radii: [6],
            colors: ["oklch(0.1776 0 0)"],
            spacing: [4, 8],
          } as unknown as CaptureResult["measured"],
          traits: ["6px radii", "captured-trait"],
          suggested: {
            tokens: { color: { primary: { $value: "oklch(0.1776 0 0)" } } },
            validation: { ok: true, issues: [] },
          },
          skipped: [],
        };
      }
    );

    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      capture: (opts) => mockCapture(opts),
      fontCatalog: fixtureCatalog,
      downloadFonts: fakeDownloadFonts,
      landingHistoryPath: path.join(tempDir, "landing-history.json"),
    });

    [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });

    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("motion_curve turns words into curves and curves into words", async () => {
    const textOf = (res: { content: unknown }) =>
      ((res.content as Array<{ text: string }>)[0]?.text ?? "");
    const fromWords = textOf(
      await client.callTool({ name: "motion_curve", arguments: { words: "snappy dropdown open" } })
    );
    expect(fromWords).toContain("snappy enter (medium): cubic-bezier(0.1, 0.9, 0.2, 1), 200ms");
    expect(fromWords).toContain('"motion.easing.enter"');

    const fromCurve = textOf(
      await client.callTool({ name: "motion_curve", arguments: { easing: "cubic-bezier(0.2, 0, 0, 1)" } })
    );
    expect(fromCurve).toContain("closest to material-3.standard");

    const library = textOf(await client.callTool({ name: "motion_curve", arguments: {} }));
    expect(library).toContain("fluent-2.curveAccelerateMax");
  });

  it("icons_animate returns CSS with its reduced-motion block", async () => {
    const res = await client.callTool({ name: "icons_animate", arguments: { pattern: "menu-close", selector: ".nav-toggle svg" } });
    const text = ((res.content as Array<{ text: string }>)[0]?.text ?? "");
    expect(text).toContain("menu-close: A menu icon that turns into close when the menu opens. 250ms, 1 cycle.");
    expect(text).toContain("[aria-expanded=\\\"true\\\"] .nav-toggle svg .line-top");
    expect(text).toContain("prefers-reduced-motion: reduce");
  });

  it("listTools contains all tool names", async () => {
    const listResult = await client.listTools();
    const toolNames = listResult.tools.map((t) => t.name);
    const expected = [
      "project_set",
      "inspiration_add",
      "inspiration_get",
      "guardrails_set",
      "landing_deal",
      "fonts_search",
      "fonts_pair",
      "fonts_set",
      "tokens_set",
      "motion_curve",
      "component_upsert",
      "component_remove",
      "screen_upsert",
      "screen_remove",
      "critique_submit",
      "validate",
      "canvas_open",
      "await_review",
      "get_feedback",
      "reply_comment",
      "export",
      "icons_libraries",
      "icons_upload",
      "icons_search",
      "icons_set",
      "icons_add",
      "icons_create",
      "icons_animate",
      "wordmark_create",
      "logos_search",
      "logos_add",
      "checkpoint",
      "rollback",
      "scope_lock",
      "diff_iterations",
      "feedback_propose",
      "patch_scoped",
      "branch_fork",
      "branch_merge",
      "branch_discard",
      "decision_record",
    ];
    for (const name of expected) {
      expect(toolNames).toContain(name);
    }
  });

  it("project_set stores, keeps, replaces and validates the brief", async () => {
    const first = await client.callTool({
      name: "project_set",
      arguments: { name: "Cafe", platforms: ["web"], brief: { kind: "place", trade: "cafe", audience: "regulars" } },
    });
    expect(first.isError).toBeFalsy();
    expect(JSON.stringify(first.content)).toContain("(brief: place)");
    expect((await store.readProject())?.brief).toEqual({ kind: "place", trade: "cafe", audience: "regulars", facts: [], people: [] });

    await client.callTool({ name: "project_set", arguments: { name: "Cafe 2", platforms: ["web"] } });
    expect((await store.readProject())?.brief?.trade).toBe("cafe");

    await client.callTool({
      name: "project_set",
      arguments: { name: "Cafe 2", platforms: ["web"], brief: { kind: "software", trade: "crm", audience: "teams", facts: ["Since 2019"], people: ["Ana"] } },
    });
    expect((await store.readProject())?.brief).toEqual({ kind: "software", trade: "crm", audience: "teams", facts: ["Since 2019"], people: ["Ana"] });

    const bad = await client.callTool({
      name: "project_set",
      arguments: { name: "Cafe 2", platforms: ["web"], brief: { kind: "spaceship", trade: "x", audience: "y" } },
    });
    expect(bad.isError).toBe(true);
    expect((await store.readProject())?.brief?.kind).toBe("software");
  });

  it("project_set then tokens_set with a failing contrast pair returns errors", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    await setAndApproveGuardrails(client, reviews);

    await setAndApproveFonts(client, reviews);

    const failingTokens = {
      color: {
        text: {
          primary: {
            $value: "oklch(0.6268 0 0)",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "oklch(1 0 0)",
            $type: "color",
          },
        },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
    };

    const tokensRes = await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: failingTokens,
      },
    });

    const contentItem = tokensRes.content[0];
    expect(contentItem).toBeDefined();
    expect(contentItem?.type).toBe("text");
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Tokens merged.");
    expect(text).toContain("error");

    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.ok).toBe(false);
    expect(
      parsed.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "contrast-text" && i.severity === "error"
      )
    ).toBe(true);
  });

  it("await_review gate tokens is refused while tokens have errors", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    await setAndApproveGuardrails(client, reviews);

    await setAndApproveFonts(client, reviews);

    const failingTokens = {
      color: {
        text: {
          primary: {
            $value: "oklch(0.6268 0 0)",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "oklch(1 0 0)",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: failingTokens,
      },
    });

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: {
        gate: "tokens",
      },
    });

    expect(reviewRes.isError).toBe(true);
    const contentItem = reviewRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Cannot open review gate \"tokens\"");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.issues.length).toBeGreaterThan(0);
  });

  it("with guardrails maxAccents 1, tokens with two distinct accent hues make tokens_set report guardrail-accents and await_review return error, while base, hover, disabled open gate normally", async () => {
    await setAndApproveGuardrails(client, reviews, {
      version: 1,
      color: { maxAccents: 1 },
    });
    await setAndApproveFonts(client, reviews);

    const tokensWithTwoAccents = {
      ...completeTokens,
      color: {
        ...completeTokens.color,
        accent: {
          base: { $value: "oklch(0.522 0.1771 255.83)", $type: "color" },
          secondary: { $value: "oklch(0.5162 0.2567 313.23)", $type: "color" },
        },
      },
    };

    const tokensRes = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: tokensWithTwoAccents },
    });
    expect(tokensRes.isError).toBeFalsy();
    const contentItem = tokensRes.content[0] as { text: string };
    const parsedTokens = JSON.parse(
      contentItem.text.slice(contentItem.text.indexOf("\n\n") + 2)
    );
    expect(parsedTokens.ok).toBe(false);
    expect(
      parsedTokens.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "guardrail-accents" && i.severity === "error"
      )
    ).toBe(true);

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: { gate: "tokens" },
    });
    expect(reviewRes.isError).toBe(true);
    const reviewContent = reviewRes.content[0] as { text: string };
    expect(reviewContent.text).toContain('Cannot open review gate "tokens"');
    const parsedReview = JSON.parse(
      reviewContent.text.slice(reviewContent.text.indexOf("\n\n") + 2)
    );
    expect(
      parsedReview.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "guardrail-accents" && i.severity === "error"
      )
    ).toBe(true);

    const tokensWithStateVariants = {
      ...completeTokens,
      color: {
        ...completeTokens.color,
        accent: {
          base: { $value: "oklch(0.522 0.1771 255.83)", $type: "color" },
          hover: { $value: "oklch(0.4718 0.1757 258.13)", $type: "color" },
          disabled: { $value: "oklch(0.8452 0 0)", $type: "color" },
        },
      },
    };

    const tokensRes2 = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: tokensWithStateVariants, replace: true },
    });
    expect(tokensRes2.isError).toBeFalsy();
    const contentItem2 = tokensRes2.content[0] as { text: string };
    const parsedTokens2 = JSON.parse(
      contentItem2.text.slice(contentItem2.text.indexOf("\n\n") + 2)
    );
    expect(
      parsedTokens2.issues.some(
        (i: { rule: string }) => i.rule === "guardrail-accents"
      )
    ).toBe(false);

    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "tokens");
    await reviews.submitReview(pending.id, "approved");
    const openRes = await waitPromise;
    expect(openRes.isError).toBeFalsy();
  });

  it("reply_comment containing seamless is rejected", async () => {
    const replyRes = await client.callTool({
      name: "reply_comment",
      arguments: {
        parentId: "comment-123",
        body: "This update provides a seamless experience.",
      },
    });

    expect(replyRes.isError).toBe(true);
    const contentItem = replyRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Copy lint failed");
  });

  it("canvas_open returns canvas URL and instruction", async () => {
    const res = await client.callTool({
      name: "canvas_open",
      arguments: {},
    });

    expect(res.isError).toBeFalsy();
    const contentItem = res.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("http://localhost:4777");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(parsed.url).toBe("http://localhost:4777");
  });

  it("export writes design tokens to disk", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);

    const validTokens = {
      color: {
        text: {
          primary: {
            $value: "oklch(0 0 0)",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: validTokens,
      },
    });

    const exportRes = await client.callTool({
      name: "export",
      arguments: {
        format: "css",
        write: true,
      },
    });

    expect(exportRes.isError).toBeFalsy();
    const contentItem = exportRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("tokens.css");
    const exportedFile = path.join(tempDir, "design", "exports", "tokens.css");
    const content = await fsPromises.readFile(exportedFile, "utf-8");
    expect(content).toContain("--color-text-primary: oklch(0 0 0);");
  });

  it("inspiration_add moves stage brief to inspiration", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Stage Test Project",
        platforms: ["web"],
      },
    });

    const projectBefore = await store.readProject();
    expect(projectBefore?.stage).toBe("brief");

    await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/ref",
        traits: ["4px radii"],
      },
    });

    const projectAfter = await store.readProject();
    expect(projectAfter?.stage).toBe("inspiration");
  });

  it("tokens_set moves brief or inspiration to tokens without moving backwards", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Stage Tokens Project",
        platforms: ["web"],
      },
    });

    await setAndApproveGuardrails(client, reviews);

    await setAndApproveFonts(client, reviews);

    const approved = await store.readProject();
    expect(approved?.stage).toBe("tokens");
    if (approved) await store.writeProject({ ...approved, stage: "brief" });

    const project1 = await store.readProject();
    expect(project1?.stage).toBe("brief");

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: {
          space: { "4": { $value: 16 } },
        },
      },
    });

    const project2 = await store.readProject();
    expect(project2?.stage).toBe("tokens");

    await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/ref",
        traits: ["8px radii"],
      },
    });

    const project3 = await store.readProject();
    expect(project3?.stage).toBe("tokens");
  });

  it("screen with seamless copy blocks await_review gate screens", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Screen Review Project",
        platforms: ["web"],
      },
    });

    await setAndApproveGuardrails(client, reviews);

    await setAndApproveFonts(client, reviews);

    const validTokens = {
      color: {
        text: {
          primary: {
            $value: "oklch(0 0 0)",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "oklch(1 0 0)",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: validTokens,
      },
    });

    const screenRes = await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "checkout",
          name: "Checkout Screen",
          html: "<main><h1>Checkout</h1><p>Enjoy a seamless payment flow.</p></main>",
          components: [],
        },
      },
    });

    expect(screenRes.isError).toBeFalsy();

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: {
        gate: "screens",
      },
    });

    expect(reviewRes.isError).toBe(true);
    const contentItem = reviewRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Cannot open review gate \"screens\"");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(
      parsed.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "banned-phrase" && i.severity === "error"
      )
    ).toBe(true);
  });

  it("component with seamless copy blocks await_review gate kit", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Kit Review Project",
        platforms: ["web"],
      },
    });

    await setAndApproveGuardrails(client, reviews);

    await setAndApproveFonts(client, reviews);

    const validTokens = {
      color: {
        text: {
          primary: {
            $value: "oklch(0 0 0)",
            $type: "color",
          },
        },
        bg: {
          primary: {
            $value: "oklch(1 0 0)",
            $type: "color",
          },
        },
      },
    };

    await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: validTokens,
      },
    });

    const compRes = await client.callTool({
      name: "component_upsert",
      arguments: {
        component: {
          id: "badge",
          name: "Badge",
          description: "Status badge component",
          variants: ["default"],
          states: [],
          tokens: [],
          html: "<span>Enjoy a seamless payment flow.</span>",
        },
      },
    });

    expect(compRes.isError).toBeFalsy();

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: {
        gate: "kit",
      },
    });

    expect(reviewRes.isError).toBe(true);
    const contentItem = reviewRes.content[0];
    expect(contentItem).toBeDefined();
    const text = (contentItem as { text: string }).text;
    expect(text).toContain("Cannot open review gate \"kit\"");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);
    expect(
      parsed.issues.some(
        (i: { rule: string; severity: string }) =>
          i.rule === "banned-phrase" && i.severity === "error"
      )
    ).toBe(true);

    const comments = await store.readComments();
    expect(comments.reviews.some((r) => r.gate === "kit")).toBe(false);
  });

  it("inspiration_add url returns traits and marks the item captured", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "URL Inspiration Project",
        platforms: ["web"],
      },
    });

    const addRes = await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/site",
        traits: ["user-specified-trait"],
      },
    });

    expect(addRes.isError).toBeFalsy();
    const content = addRes.content[0];
    expect(content).toBeDefined();
    const text = (content as { text: string }).text;
    expect(text).toContain("Inspiration captured");
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    const parsed = JSON.parse(jsonStr);

    expect(parsed.traits).toEqual([
      "6px radii",
      "captured-trait",
      "user-specified-trait",
    ]);
    expect(parsed.item.status).toBe("captured");
    expect(parsed.item.screenshots.length).toBe(1);

    const project = await store.readProject();
    const item = project?.inspiration.find(
      (i) => i.source === "https://example.com/site"
    );
    expect(item?.status).toBe("captured");
    expect(item?.traits).toEqual([
      "6px radii",
      "captured-trait",
      "user-specified-trait",
    ]);
    expect(item?.capture).toBe(`design/inspiration/${item?.id}.json`);
    expect(item?.capturedAt).toBeDefined();
  });

  it("slow fake returns pending and inspiration_get later shows captured", async () => {
    const slowServer = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      capture: (opts) => mockCapture(opts),
      captureWaitMs: 50,
      landingHistoryPath: path.join(tempDir, "landing-history.json"),
    });
    const [cTransport, sTransport] = InMemoryTransport.createLinkedPair();
    const slowClient = new Client({
      name: "slow-test-client",
      version: "1.0.0",
    });
    await Promise.all([
      slowClient.connect(cTransport),
      slowServer.connect(sTransport),
    ]);

    try {
      await slowClient.callTool({
        name: "project_set",
        arguments: {
          name: "Slow Capture Project",
          platforms: ["web"],
        },
      });

      mockCapture.mockImplementation(
        async (options: CaptureOptions) =>
          new Promise<CaptureResult>((resolve) => {
            setTimeout(() => {
              resolve({
                id: options.id,
                url: options.url,
                pages: [],
                screenshots: [
                  {
                    path: `design/inspiration/${options.id}-desktop-0.jpg`,
                    viewport: "desktop",
                    url: options.url,
                  },
                ],
                measured: {} as unknown as CaptureResult["measured"],
                traits: ["resolved-late-trait"],
                suggested: { tokens: {}, validation: { ok: true, issues: [] } },
                skipped: [],
              });
            }, 200);
          })
      );

      const addRes = await slowClient.callTool({
        name: "inspiration_add",
        arguments: {
          kind: "url",
          source: "https://example.com/slow",
          traits: ["agent-trait"],
        },
      });

      expect(addRes.isError).toBeFalsy();
      const content = addRes.content[0];
      const text = (content as { text: string }).text;
      expect(text).toContain("is still running");
      const parsed = JSON.parse(text.slice(text.indexOf("\n\n") + 2));
      expect(parsed.status).toBe("pending");
      const itemId = parsed.id;

      const startTime = Date.now();
      let captured = false;
      let getParsed: { item: { status: string; traits: string[] } } | null =
        null;

      while (Date.now() - startTime < 2000) {
        await new Promise((r) => setTimeout(r, 50));
        const getRes = await slowClient.callTool({
          name: "inspiration_get",
          arguments: { id: itemId },
        });
        if (!getRes.isError) {
          const getText = (getRes.content[0] as { text: string }).text;
          const currentParsed = JSON.parse(
            getText.slice(getText.indexOf("\n\n") + 2)
          );
          if (currentParsed.item?.status === "captured") {
            captured = true;
            getParsed = currentParsed;
            break;
          }
        }
      }

      expect(captured).toBe(true);
      expect(getParsed).not.toBeNull();
      if (getParsed) {
        expect(getParsed.item.status).toBe("captured");
        expect(getParsed.item.traits).toEqual([
          "resolved-late-trait",
          "agent-trait",
        ]);
      }
    } finally {
      await slowClient.close();
    }
  });

  it("CAPTURE_UNAVAILABLE fake marks failed and returns isError with install hint", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Unavailable Capture Project",
        platforms: ["web"],
      },
    });

    mockCapture.mockImplementation(async () => {
      const err = new Error(
        "URL capture needs a Chromium browser. Install Google Chrome, or run: npx playwright install chromium."
      ) as Error & { code: string };
      err.code = "CAPTURE_UNAVAILABLE";
      throw err;
    });

    const res = await client.callTool({
      name: "inspiration_add",
      arguments: {
        kind: "url",
        source: "https://example.com/fail",
      },
    });

    expect(res.isError).toBe(true);
    const content = res.content[0];
    expect(content).toBeDefined();
    const text = (content as { text: string }).text;
    expect(text).toContain("npx playwright install chromium");

    const project = await store.readProject();
    const item = project?.inspiration.find(
      (i) => i.source === "https://example.com/fail"
    );
    expect(item?.status).toBe("failed");
    expect(item?.error).toContain("npx playwright install chromium");
  });

  function createTestPng(
    width: number,
    height: number,
    color: { r: number; g: number; b: number; a: number } = {
      r: 255,
      g: 0,
      b: 0,
      a: 255,
    }
  ): Buffer {
    const data = new Uint8Array(width * height * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = color.r;
      data[i + 1] = color.g;
      data[i + 2] = color.b;
      data[i + 3] = color.a;
    }
    return encodePng({ width, height, data });
  }

  it("inspiration_get with id on an image item with two regions returns two image content items whose decoded sizes match crop rectangles", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const pngBytes = createTestPng(100, 80);
    const addRes = await addImageInspiration(store, { bytes: pngBytes });
    const item = addRes.item;

    await setInspirationRegions(store, item.id, [
      {
        id: "region-1",
        image: item.source,
        tag: "hero",
        note: "Hero banner",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
      {
        id: "region-2",
        image: item.source,
        tag: "card",
        note: "Feature card",
        x: 0.5,
        y: 0.25,
        width: 0.5,
        height: 0.75,
      },
    ]);

    const res = await client.callTool({
      name: "inspiration_get",
      arguments: { id: item.id },
    });
    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(3);

    const textItem = res.content[0] as { type: "text"; text: string };
    expect(textItem.type).toBe("text");
    expect(textItem.text).toContain("hero");
    expect(textItem.text).toContain("Hero banner");
    expect(textItem.text).toContain("card");
    expect(textItem.text).toContain("Feature card");

    const img1 = res.content[1] as {
      type: "image";
      data: string;
      mimeType: string;
    };
    expect(img1.type).toBe("image");
    expect(img1.mimeType).toBe("image/png");
    const decoded1 = decodePng(Buffer.from(img1.data, "base64"));
    expect(decoded1.width).toBe(50);
    expect(decoded1.height).toBe(40);

    const img2 = res.content[2] as {
      type: "image";
      data: string;
      mimeType: string;
    };
    expect(img2.type).toBe("image");
    expect(img2.mimeType).toBe("image/png");
    const decoded2 = decodePng(Buffer.from(img2.data, "base64"));
    expect(decoded2.width).toBe(50);
    expect(decoded2.height).toBe(60);
  });

  it("inspiration_get without id (list mode) returns both items and no images", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const png1 = createTestPng(64, 64);
    const add1 = await addImageInspiration(store, {
      bytes: png1,
      notes: "First reference",
    });
    await setInspirationRegions(store, add1.item.id, [
      {
        id: "reg-1",
        image: add1.item.source,
        tag: "button",
        note: "Primary button",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
    ]);

    const png2 = createTestPng(64, 64);
    await addImageInspiration(store, {
      bytes: png2,
      notes: "Second reference",
    });

    const res = await client.callTool({
      name: "inspiration_get",
      arguments: {},
    });

    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(1);
    const textItem = res.content[0] as { type: "text"; text: string };
    expect(textItem.type).toBe("text");
    expect(textItem.text).toContain("2 items, 1 region");
    expect(textItem.text).toContain(
      "Call inspiration_get with an id to see region crops"
    );

    const parsed = JSON.parse(
      textItem.text.slice(textItem.text.indexOf("\n\n") + 2)
    );
    expect(parsed.items).toHaveLength(2);
    const first = parsed.items.find(
      (i: { id: string }) => i.id === add1.item.id
    );
    expect(first).toBeDefined();
    expect(first.regions).toHaveLength(1);
    expect(first.regions[0]).toMatchObject({
      id: "reg-1",
      tag: "button",
      note: "Primary button",
      image: add1.item.source,
    });
    expect(first.palette).toBeDefined();
    expect(first.suggestedColors).toBeDefined();
  });

  it("inspiration_get with maxImages 1 returns one image", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const pngBytes = createTestPng(80, 80);
    const addRes = await addImageInspiration(store, { bytes: pngBytes });
    const item = addRes.item;

    await setInspirationRegions(store, item.id, [
      {
        id: "reg-a",
        image: item.source,
        tag: "hero",
        note: "Hero area",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
      {
        id: "reg-b",
        image: item.source,
        tag: "nav",
        note: "Top nav",
        x: 0.5,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
    ]);

    const res = await client.callTool({
      name: "inspiration_get",
      arguments: { id: item.id, maxImages: 1 },
    });
    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(2); // 1 text + 1 image

    const img = res.content[1] as {
      type: "image";
      data: string;
      mimeType: string;
    };
    expect(img.type).toBe("image");
    expect(img.mimeType).toBe("image/png");
    const decoded = decodePng(Buffer.from(img.data, "base64"));
    expect(decoded.width).toBe(40);
    expect(decoded.height).toBe(40);
  });

  it("inspiration_get reports a region pointing at a missing file without crashing", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const pngBytes = createTestPng(60, 60);
    const addRes = await addImageInspiration(store, { bytes: pngBytes });
    const item = addRes.item;

    await setInspirationRegions(store, item.id, [
      {
        id: "reg-missing",
        image: item.source,
        tag: "footer",
        note: "Footer notes",
        x: 0,
        y: 0,
        width: 0.5,
        height: 0.5,
      },
    ]);

    // Unlink the image file so it is missing on disk
    await fsPromises.unlink(path.join(tempDir, item.source));

    const res = await client.callTool({
      name: "inspiration_get",
      arguments: { id: item.id },
    });
    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(1); // Only text; crop skipped

    const textItem = res.content[0] as { type: "text"; text: string };
    expect(textItem.text).toContain("image missing");
    expect(textItem.text).toContain("footer");
    expect(textItem.text).toContain("Footer notes");

    const parsed = JSON.parse(
      textItem.text.slice(textItem.text.indexOf("\n\n") + 2)
    );
    expect(parsed.regions[0].status).toBe("image missing");
  });

  it("inspiration_get with id on item without regions behaves as before", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Test Project",
        platforms: ["web"],
      },
    });

    const pngBytes = createTestPng(50, 50);
    const addRes = await addImageInspiration(store, { bytes: pngBytes });
    const item = addRes.item;

    const res = await client.callTool({
      name: "inspiration_get",
      arguments: { id: item.id },
    });
    expect(res.isError).toBeFalsy();
    expect(res.content).toHaveLength(1);
    const textItem = res.content[0] as { type: "text"; text: string };
    expect(textItem.text).toContain(`Inspiration item "${item.id}" retrieved.`);
    const parsed = JSON.parse(
      textItem.text.slice(textItem.text.indexOf("\n\n") + 2)
    );
    expect(parsed.item.id).toBe(item.id);
    expect(parsed.capture).toBeNull();
  });

  it("guardrails_set writes guardrails and returns validation and note", async () => {
    const guardrails: GuardrailsFile = {
      version: 1,
      fonts: { maxFamilies: 2 },
      radius: { maxPx: 16 },
      color: { maxAccents: 2 },
    };
    const res = await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails },
    });
    expect(res.isError).toBeFalsy();
    const content = res.content[0] as { text: string };
    expect(content.text).toContain("Guardrails saved");
    expect(content.text).toContain("guardrails review gate must be (re)approved");

    const saved = await store.readGuardrails();
    expect(saved).toEqual(guardrails);
  });

  it("guardrails_set with artDirection writes design/art-direction.json and returns resolvedArtDirection", async () => {
    const guardrails: GuardrailsFile = { version: 1 };
    const artDirection: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    const res = await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails, artDirection },
    });
    expect(res.isError).toBeFalsy();
    const content = res.content[0] as { text: string };
    expect(content.text).toContain("Guardrails saved");

    const parsed = JSON.parse(
      content.text.slice(content.text.indexOf("\n\n") + 2)
    );
    expect(parsed.resolvedArtDirection).toBeDefined();
    expect(parsed.resolvedArtDirection.meta.posture).toBe("classical_swiss");
    expect(parsed.resolvedArtDirection.typography.maxTypeFamilies).toBe(1);

    expect(await store.readArtDirection()).toEqual(artDirection);

    const omittedRes = await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails: { version: 1, radius: { maxPx: 4 } } },
    });
    expect(omittedRes.isError).toBeFalsy();
    const omittedText = (omittedRes.content[0] as { text: string }).text;
    const omittedParsed = JSON.parse(
      omittedText.slice(omittedText.indexOf("\n\n") + 2)
    );
    expect(omittedParsed.resolvedArtDirection?.meta.posture).toBe("classical_swiss");
    expect(await store.readArtDirection()).toEqual(artDirection);
  });

  it("await_review gate guardrails is refused when no guardrails file exists", async () => {
    const res = await client.callTool({
      name: "await_review",
      arguments: { gate: "guardrails" },
    });
    expect(res.isError).toBe(true);
    const content = res.content[0] as { text: string };
    expect(content.text).toContain('Cannot open review gate "guardrails"');
    expect(content.text).toContain("no guardrails file exists");
  });

  describe("tokens_set merge and replace", () => {
    const colors = {
      color: {
        text: { primary: { $value: "oklch(0 0 0)", $type: "color" } },
        bg: { primary: { $value: "oklch(1 0 0)", $type: "color" } },
      },
    };
    const fonts = {
      font: { size: { body: { $value: "16px", $type: "dimension" } } },
    };

    function parseResult(res: Awaited<ReturnType<Client["callTool"]>>) {
      const text = (res.content as { text: string }[])[0]?.text ?? "";
      return {
        text,
        data: JSON.parse(text.slice(text.indexOf("\n\n") + 2)),
      };
    }

    it("keeps both groups across two calls without replace", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({ name: "tokens_set", arguments: { tokens: colors } });
      const res = await client.callTool({
        name: "tokens_set",
        arguments: { tokens: fonts },
      });
      const { text, data } = parseResult(res);

      const stored = (await store.readTokens()) as Record<string, unknown>;
      expect(Object.keys(stored).sort()).toEqual(["color", "font"]);
      expect(text).toContain("Tokens merged.");
      expect(data.mode).toBe("merge");
      expect(data.changes.added).toEqual([
        { group: "font.size", paths: ["font.size.body"] },
      ]);
      expect(data.changes.changed).toEqual([]);
      expect(data.changes.removed).toEqual([]);
      expect(data.totalTokens).toBe(3);
    });

    it("reports changed and added paths grouped by top two segments", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({ name: "tokens_set", arguments: { tokens: colors } });
      const res = await client.callTool({
        name: "tokens_set",
        arguments: {
          tokens: {
            color: {
              text: {
                primary: { $value: "oklch(0.1776 0 0)", $type: "color" },
                secondary: { $value: "oklch(0.252 0 0)", $type: "color" },
              },
            },
          },
        },
      });
      const { data } = parseResult(res);
      expect(data.changes.changed).toEqual([
        { group: "color.text", paths: ["color.text.primary"] },
      ]);
      expect(data.changes.added).toEqual([
        { group: "color.text", paths: ["color.text.secondary"] },
      ]);
      expect(data.totalTokens).toBe(3);
    });

    it("ignores the deprecated merge flag", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({ name: "tokens_set", arguments: { tokens: colors } });
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: fonts, merge: false },
      });
      const stored = (await store.readTokens()) as Record<string, unknown>;
      expect(Object.keys(stored).sort()).toEqual(["color", "font"]);
    });

    it("replace: true overwrites and reports removed groups prominently", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({ name: "tokens_set", arguments: { tokens: colors } });
      const res = await client.callTool({
        name: "tokens_set",
        arguments: { tokens: fonts, replace: true },
      });
      const { text, data } = parseResult(res);

      const stored = (await store.readTokens()) as Record<string, unknown>;
      expect(Object.keys(stored)).toEqual(["font"]);
      expect(text.startsWith("WARNING: replace removed 2 tokens")).toBe(true);
      expect(text).toContain("color.bg (1)");
      expect(text).toContain("color.text (1)");
      expect(data.mode).toBe("replace");
      expect(data.changes.removed).toEqual([
        { group: "color.bg", paths: ["color.bg.primary"] },
        { group: "color.text", paths: ["color.text.primary"] },
      ]);
      expect(data.changes.added).toEqual([
        { group: "font.size", paths: ["font.size.body"] },
      ]);
      expect(data.totalTokens).toBe(1);
    });

    it("validate rejects the file left holding only font sizes", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: fonts },
      });
      const res = await client.callTool({ name: "validate", arguments: {} });
      const text = (res.content as { text: string }[])[0]?.text ?? "";
      expect(text).toContain("tokens-incomplete");
    });
  });

  it("tokens_set refuses before guardrails approval and after guardrails change", async () => {
    const validTokens = {
      color: {
        text: { primary: { $value: "oklch(0 0 0)", $type: "color" } },
        bg: { primary: { $value: "oklch(1 0 0)", $type: "color" } },
      },
    };

    // 1. Refusal before guardrails file exists
    const resNoFile = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resNoFile.isError).toBe(true);
    expect((resNoFile.content[0] as { text: string }).text).toContain(
      "no guardrails file exists"
    );

    // 2. Refusal when guardrails file exists but not yet approved
    await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails: { version: 1 } },
    });
    const resNotApproved = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resNotApproved.isError).toBe(true);
    expect((resNotApproved.content[0] as { text: string }).text).toContain(
      "guardrails have not been approved"
    );

    // Approve the guardrails review
    const revPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "guardrails", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "guardrails");
    await reviews.submitReview(pending.id, "approved");
    const revRes = await revPromise;
    expect(revRes.isError).toBeFalsy();

    // Guardrails approved, fonts not yet chosen
    const resNoFonts = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resNoFonts.isError).toBe(true);
    expect((resNoFonts.content[0] as { text: string }).text).toContain(
      'Cannot set tokens: fonts have not been approved. Call fonts_set, then await_review with gate "fonts".'
    );

    // Fonts set but not yet approved
    const fontsRes = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "inter", body: "inter", rationale: "Neutral UI." },
    });
    expect(fontsRes.isError).toBeFalsy();
    const resFontsPending = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resFontsPending.isError).toBe(true);
    expect((resFontsPending.content[0] as { text: string }).text).toContain(
      "fonts have not been approved"
    );

    const fontsRev = client.callTool({
      name: "await_review",
      arguments: { gate: "fonts", timeoutSeconds: 5 },
    });
    const pendingFonts = await waitForPendingReview(reviews, "fonts");
    await reviews.submitReview(pendingFonts.id, "approved");
    expect((await fontsRev).isError).toBeFalsy();

    // Now tokens_set succeeds
    const resSuccess = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resSuccess.isError).toBeFalsy();

    // 3. Change guardrails -> tokens_set refuses
    await client.callTool({
      name: "guardrails_set",
      arguments: {
        guardrails: { version: 1, radius: { maxPx: 8 } },
      },
    });
    const resChanged = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(resChanged.isError).toBe(true);
    expect((resChanged.content[0] as { text: string }).text).toContain(
      "guardrails changed after approval; call await_review with gate guardrails"
    );
  });

  it("critique_submit refusals (stale hash, no render) and success", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const validTokens = {
      color: {
        text: { primary: { $value: "oklch(0 0 0)", $type: "color" } },
        bg: { primary: { $value: "oklch(1 0 0)", $type: "color" } },
      },
    };
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });

    const checklist = Array.from({ length: 10 }, (_, i) => ({
      id: `check-${i + 1}`,
      pass: true,
      evidence: `Valid evidence for item ${i + 1}`,
    }));

    // 1. Refusal on stale hash
    const resStale = await client.callTool({
      name: "critique_submit",
      arguments: {
        target: { kind: "kit", id: "kit" },
        hash: "stale-hash-000000",
        checklist,
        strengths: ["Great typography"],
        weaknesses: ["None"],
        fixes: [],
        rationale: [
          { decision: "Inter font", why: "Clean", rejected: ["Comic Sans"], tradeoff: "None" },
        ],
      },
    });
    expect(resStale.isError).toBe(true);
    expect((resStale.content[0] as { text: string }).text).toContain(
      "differs from current version hash"
    );

    // 2. Refusal when no render exists
    const tokens = await store.readTokens();
    const components = await store.readComponents();
    const screens = await store.readScreens();
    const kitHash = versionHash("kit", undefined, tokens, components, screens);

    const resNoRender = await client.callTool({
      name: "critique_submit",
      arguments: {
        target: { kind: "kit", id: "kit" },
        hash: kitHash,
        checklist,
        strengths: ["Great typography"],
        weaknesses: ["None"],
        fixes: [],
        rationale: [
          { decision: "Inter font", why: "Clean", rejected: ["Comic Sans"], tradeoff: "None" },
        ],
      },
    });
    expect(resNoRender.isError).toBe(true);
    expect((resNoRender.content[0] as { text: string }).text).toContain(
      "no render found in render index"
    );

    // 3. Success after seeding render index
    const rendersDir = path.join(tempDir, "design", "renders");
    await fsPromises.mkdir(rendersDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(rendersDir, "index.json"),
      JSON.stringify(
        {
          entries: [
            {
              kind: "kit",
              id: "kit",
              hash: kitHash,
              viewport: "desktop",
              theme: "light",
              file: "kit.png",
              metrics: null,
              issues: [],
              createdAt: new Date().toISOString(),
            },
          ],
        },
        null,
        2
      ),
      "utf-8"
    );

    const resSuccess = await client.callTool({
      name: "critique_submit",
      arguments: {
        target: { kind: "kit", id: "kit" },
        hash: kitHash,
        checklist,
        strengths: ["Great typography"],
        weaknesses: [],
        fixes: [],
        rationale: [
          { decision: "Inter font", why: "Clean", rejected: ["Comic Sans"], tradeoff: "None" },
        ],
      },
    });
    expect(resSuccess.isError).toBeFalsy();
    const text = (resSuccess.content[0] as { text: string }).text;
    expect(text).toContain('Critique submitted for kit "kit"');

    const critiques = await store.readCritiques();
    expect(critiques.critiques).toHaveLength(1);
    expect(critiques.critiques[0]?.target.kind).toBe("kit");
    expect(critiques.critiques[0]?.hash).toBe(kitHash);
    expect(critiques.critiques[0]?.createdAt).toBeDefined();
  });

  it("await_review gate kit refuses without critique or with stale critique, and opens with valid critique", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const validTokens = completeTokens;
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });

    // 1. Refusal when kit critique is missing
    const resNoCritique = await client.callTool({
      name: "await_review",
      arguments: { gate: "kit" },
    });
    expect(resNoCritique.isError).toBe(true);
    expect((resNoCritique.content[0] as { text: string }).text).toContain(
      "no critique found for kit"
    );

    const tokens = await store.readTokens();
    const components = await store.readComponents();
    const screens = await store.readScreens();
    const kitHash = versionHash("kit", undefined, tokens, components, screens);

    // 2. Refusal when kit critique has stale hash
    const checklist = Array.from({ length: 10 }, (_, i) => ({
      id: `check-${i + 1}`,
      pass: true,
      evidence: `Evidence ${i + 1}`,
    }));
    await store.upsertCritique({
      target: { kind: "kit", id: "kit" },
      hash: "stale-hash-kit",
      checklist,
      strengths: [],
      weaknesses: [],
      fixes: [],
      rationale: [],
      createdAt: new Date().toISOString(),
    });

    const resStaleCritique = await client.callTool({
      name: "await_review",
      arguments: { gate: "kit" },
    });
    expect(resStaleCritique.isError).toBe(true);
    expect((resStaleCritique.content[0] as { text: string }).text).toContain(
      "kit critique is stale"
    );

    // 3. Refusal when render entry has error issue
    const rendersDir = path.join(tempDir, "design", "renders");
    await fsPromises.mkdir(rendersDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(rendersDir, "index.json"),
      JSON.stringify(
        {
          entries: [
            {
              kind: "kit",
              id: "kit",
              hash: kitHash,
              viewport: "desktop",
              theme: "light",
              file: "kit.png",
              metrics: null,
              issues: [
                {
                  rule: "layout-overflow",
                  severity: "error",
                  path: "kit",
                  message: "Kit overflows layout",
                },
              ],
              createdAt: new Date().toISOString(),
            },
          ],
        },
        null,
        2
      ),
      "utf-8"
    );

    // Update critique to valid hash
    await store.upsertCritique({
      target: { kind: "kit", id: "kit" },
      hash: kitHash,
      checklist,
      strengths: [],
      weaknesses: [],
      fixes: [],
      rationale: [],
      createdAt: new Date().toISOString(),
    });

    const resRenderError = await client.callTool({
      name: "await_review",
      arguments: { gate: "kit" },
    });
    expect(resRenderError.isError).toBe(true);
    expect((resRenderError.content[0] as { text: string }).text).toContain(
      "render has 1 error(s)"
    );

    // 4. Opens when render issues are clean
    await fsPromises.writeFile(
      path.join(rendersDir, "index.json"),
      JSON.stringify(
        {
          entries: [
            {
              kind: "kit",
              id: "kit",
              hash: kitHash,
              viewport: "desktop",
              theme: "light",
              file: "kit.png",
              metrics: null,
              issues: [],
              createdAt: new Date().toISOString(),
            },
          ],
        },
        null,
        2
      ),
      "utf-8"
    );

    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "kit", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "kit");
    await reviews.submitReview(pending.id, "approved");
    const openRes = await waitPromise;
    expect(openRes.isError).toBeFalsy();
  });

  it("await_review gate screens refuses without critique or with stale critique, and opens with valid critique", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const validTokens = completeTokens;
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });

    await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "dashboard",
          name: "Dashboard",
          html: "<main><h1>Dashboard</h1><p>Welcome to your portal.</p></main>",
          components: [],
        },
      },
    });

    // 1. Refusal when screen critique is missing
    const resNoCritique = await client.callTool({
      name: "await_review",
      arguments: { gate: "screens" },
    });
    expect(resNoCritique.isError).toBe(true);
    expect((resNoCritique.content[0] as { text: string }).text).toContain(
      "missing critiques for screens: dashboard"
    );

    const tokens = await store.readTokens();
    const components = await store.readComponents();
    const screens = await store.readScreens();
    const screenHash = versionHash("screen", "dashboard", tokens, components, screens);

    const checklist = Array.from({ length: 10 }, (_, i) => ({
      id: `check-${i + 1}`,
      pass: true,
      evidence: `Evidence ${i + 1}`,
    }));

    // 2. Refusal when screen critique has stale hash
    await store.upsertCritique({
      target: { kind: "screen", id: "dashboard" },
      hash: "stale-screen-hash",
      checklist,
      strengths: [],
      weaknesses: [],
      fixes: [],
      rationale: [],
      createdAt: new Date().toISOString(),
    });

    const resStale = await client.callTool({
      name: "await_review",
      arguments: { gate: "screens" },
    });
    expect(resStale.isError).toBe(true);
    expect((resStale.content[0] as { text: string }).text).toContain(
      "stale critiques for screens: dashboard"
    );

    // 3. Seed clean render index and valid critique
    const rendersDir = path.join(tempDir, "design", "renders");
    await fsPromises.mkdir(rendersDir, { recursive: true });
    await fsPromises.writeFile(
      path.join(rendersDir, "index.json"),
      JSON.stringify(
        {
          entries: [
            {
              kind: "screen",
              id: "dashboard",
              hash: screenHash,
              viewport: "desktop",
              theme: "light",
              file: "dashboard.png",
              metrics: null,
              issues: [],
              createdAt: new Date().toISOString(),
            },
          ],
        },
        null,
        2
      ),
      "utf-8"
    );

    await store.upsertCritique({
      target: { kind: "screen", id: "dashboard" },
      hash: screenHash,
      checklist,
      strengths: ["Great layout"],
      weaknesses: [],
      fixes: [],
      rationale: [],
      createdAt: new Date().toISOString(),
    });

    // 4. Now screens gate opens
    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "screens", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "screens");
    await reviews.submitReview(pending.id, "approved");
    const openRes = await waitPromise;
    expect(openRes.isError).toBeFalsy();
  });

  it("validate reports a stat-strip error for a marketing screen", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Marketing Project",
        platforms: ["web"],
      },
    });
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });

    await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "landing",
          name: "Landing",
          profile: "marketing",
          html: `<main>
            <h1>Welcome</h1>
            <div class="stats">
              <div>10k customers</div>
              <div>99.9% uptime</div>
              <div>24/7 support</div>
            </div>
          </main>`,
          components: [],
        },
      },
    });

    const res = await client.callTool({
      name: "validate",
      arguments: {},
    });

    const text = (res.content as Array<{ text: string }>)[0]?.text ?? "";
    const parsed = JSON.parse(text.slice(text.indexOf("\n\n") + 2)) as {
      ok: boolean;
      copy: {
        screens: Array<{
          id: string;
          ok: boolean;
          issues: Array<{ rule: string; severity: string }>;
        }>;
      };
    };
    expect(parsed.ok).toBe(false);
    const landingCopy = parsed.copy.screens.find((s) => s.id === "landing");
    expect(landingCopy).toBeDefined();
    expect(landingCopy?.ok).toBe(false);
    expect(
      landingCopy?.issues.some(
        (i) => i.rule === "stat-strip" && i.severity === "error"
      )
    ).toBe(true);
  });

  it("screens review gate refuses to open because of an invented-name error", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Acme App",
        platforms: ["web"],
      },
    });
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });

    await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "landing",
          name: "Landing",
          profile: "marketing",
          html: `<main>
            <h1>Acme App</h1>
            <figure>
              <blockquote>The product is fast and reliable.</blockquote>
              <figcaption>Bob Roberts</figcaption>
            </figure>
          </main>`,
          components: [],
        },
      },
    });

    const res = await client.callTool({
      name: "await_review",
      arguments: { gate: "screens" },
    });

    expect(res.isError).toBe(true);
    const text = (res.content as Array<{ text: string }>)[0]?.text ?? "";
    expect(text).toContain('Cannot open review gate "screens"');
    const parsed = JSON.parse(text.slice(text.indexOf("\n\n") + 2)) as {
      issues: Array<{ rule: string; severity: string }>;
    };
    expect(
      parsed.issues.some(
        (i) => i.rule === "invented-name" && i.severity === "error"
      )
    ).toBe(true);
  });

  it("tokens_set refuses when approved review is followed by later submitted changes review", async () => {
    const validTokens = {
      color: {
        text: { primary: { $value: "oklch(0 0 0)", $type: "color" } },
        bg: { primary: { $value: "oklch(1 0 0)", $type: "color" } },
      },
    };

    await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails: { version: 1 } },
    });

    // 1. First review: approved
    const revPromise1 = client.callTool({
      name: "await_review",
      arguments: { gate: "guardrails", timeoutSeconds: 5 },
    });
    const pending1 = await waitForPendingReview(reviews, "guardrails");
    await reviews.submitReview(pending1.id, "approved");
    const revRes1 = await revPromise1;
    expect(revRes1.isError).toBeFalsy();

    await setAndApproveFonts(client, reviews);

    const initialTokensRes = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(initialTokensRes.isError).toBeFalsy();

    // 2. Second review: submitted with changes
    const revPromise2 = client.callTool({
      name: "await_review",
      arguments: { gate: "guardrails", timeoutSeconds: 5 },
    });
    const pending2 = await waitForPendingReview(reviews, "guardrails");
    await reviews.submitReview(pending2.id, "changes");
    const revRes2 = await revPromise2;
    expect(revRes2.isError).toBeFalsy();

    // 3. tokens_set must refuse because the last submitted review in array order is "changes"
    const tokensRes = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });
    expect(tokensRes.isError).toBe(true);
    expect((tokensRes.content[0] as { text: string }).text).toContain(
      "guardrails have not been approved"
    );
  });

  it("await_review gate screens refuses when no screens exist", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const validTokens = completeTokens;
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: validTokens },
    });

    const res = await client.callTool({
      name: "await_review",
      arguments: { gate: "screens" },
    });

    expect(res.isError).toBe(true);
    const text = (res.content[0] as { text: string }).text;
    expect(text).toContain("no screens exist");
    expect(text).toContain("screen_upsert");
  });

  it("an unanswered user comment blocks opening the tokens gate with an error containing comment id, and opens after reply_comment with parentId", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });

    const comment = await reviews.addComment({
      target: { kind: "token", id: "color.text" },
      body: "Contrast needs improvement.",
      author: "user",
    });

    const resBlocked = await client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 5 },
    });
    expect(resBlocked.isError).toBe(true);
    const blockedText = (resBlocked.content[0] as { text: string }).text;
    expect(blockedText).toContain(comment.id);
    expect(blockedText).toContain("1 unanswered user comment");
    expect(blockedText).toContain(
      "Call get_feedback, address each comment, reply with reply_comment using parentId, then call await_review again."
    );

    const commentsAfter = await store.readComments();
    expect(commentsAfter.reviews.some((r) => r.gate === "tokens")).toBe(false);

    const replyRes = await client.callTool({
      name: "reply_comment",
      arguments: {
        parentId: comment.id,
        body: "Fixed contrast for color.text as requested.",
      },
    });
    expect(replyRes.isError).toBeFalsy();

    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "tokens");
    await reviews.submitReview(pending.id, "approved");
    const openRes = await waitPromise;
    expect(openRes.isError).toBeFalsy();
  });

  it("comments posted while a review is pending do not block the pending await_review call", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });

    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 10 },
    });
    const pending = await waitForPendingReview(reviews, "tokens");
    expect(pending).toBeDefined();

    await reviews.addComment({
      target: { kind: "token", id: "space.4" },
      body: "Spacing seems slightly large.",
      author: "user",
    });

    const reCallPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 5 },
    });

    // Submit only once both await_review calls are listening, so the re-call
    // joins the same pending review instead of racing the submission.
    await vi.waitFor(
      () => {
        expect(reviews.events.listenerCount("change")).toBeGreaterThanOrEqual(2);
      },
      { timeout: 20_000, interval: 10 }
    );
    await reviews.submitReview(pending.id, "approved");

    const [res1, res2] = await Promise.all([waitPromise, reCallPromise]);
    expect(res1.isError).toBeFalsy();
    expect(res2.isError).toBeFalsy();
  });

  it("posting a comment with target kind kit succeeds via schema and POST /api/comments", async () => {
    const validKitComment = CommentSchema.parse({
      id: "kit-comment-1",
      target: { kind: "kit", id: "kit" },
      author: "user",
      body: "The overall component kit is cohesive.",
      createdAt: new Date().toISOString(),
      resolved: false,
    });
    expect(validKitComment.target.kind).toBe("kit");

    const server = await startHttpServer({
      store,
      reviews,
      port: 0,
      staticDir: tempDir,
    });

    try {
      const res = await fetch(`${server.url}/api/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: { kind: "kit", id: "kit" },
          body: "Kit-level feedback from reviewer.",
        }),
      });

      expect(res.status).toBe(201);
      const data = (await res.json()) as {
        id: string;
        target: { kind: string; id: string };
        body: string;
      };
      expect(data.target).toEqual({ kind: "kit", id: "kit" });
      expect(data.body).toBe("Kit-level feedback from reviewer.");

      const file = await store.readComments();
      const stored = file.comments.find((c) => c.id === data.id);
      expect(stored).toBeDefined();
      expect(stored?.target.kind).toBe("kit");
      expect(stored?.target.id).toBe("kit");
    } finally {
      await server.close();
    }
  });

  describe("screen_remove", () => {
    it("removes a screen and its critiques", async () => {
      await store.upsertScreen({
        id: "probe",
        name: "Probe Screen",
        html: "<main><h1>Probe</h1></main>",
        components: [],
      });

      const checklist = Array.from({ length: 10 }, (_, i) => ({
        id: `check-${i + 1}`,
        pass: true,
        evidence: `Evidence ${i + 1}`,
      }));
      await store.writeCritiques({
        critiques: [
          {
            target: { kind: "screen", id: "probe" },
            hash: "probe-hash",
            checklist,
            strengths: [],
            weaknesses: [],
            fixes: [],
            rationale: [],
            createdAt: new Date().toISOString(),
          },
        ],
      });

      const res = await client.callTool({
        name: "screen_remove",
        arguments: { id: "probe" },
      });

      expect(res.isError).toBeFalsy();
      const content = res.content[0];
      expect(content).toBeDefined();
      if (content?.type === "text") {
        expect(content.text).toContain('Screen "probe" removed.');
        const parsed = JSON.parse(
          content.text.slice(content.text.indexOf("\n\n") + 2)
        ) as { id: string; removed: boolean };
        expect(parsed).toMatchObject({ id: "probe", removed: true });
      }

      expect(await store.readScreens()).toEqual([]);
      const critiques = await store.readCritiques();
      expect(critiques.critiques).toEqual([]);
    });

    it("refuses with an open screens review plus an unresolved comment on that screen", async () => {
      await store.upsertScreen({
        id: "probe",
        name: "Probe Screen",
        html: "<main><h1>Probe</h1></main>",
        components: [],
      });

      await store.writeComments({
        comments: [
          {
            id: "comm-1",
            target: { kind: "screen", id: "probe" },
            author: "user",
            body: "Please redesign this probe screen.",
            createdAt: new Date().toISOString(),
            resolved: false,
          },
        ],
        reviews: [
          {
            id: "rev-screens-1",
            gate: "screens",
            status: "pending",
            requestedAt: new Date().toISOString(),
          },
        ],
      });

      const res = await client.callTool({
        name: "screen_remove",
        arguments: { id: "probe" },
      });

      expect(res.isError).toBe(true);
      const content = res.content[0];
      expect(content).toBeDefined();
      if (content?.type === "text") {
        expect(content.text).toContain("1 unresolved comment");
        expect(content.text).toContain("resolve them first");
      }

      const screens = await store.readScreens();
      expect(screens).toHaveLength(1);
      expect(screens[0]?.id).toBe("probe");
    });

    it("succeeds when the comment is resolved or the review is submitted", async () => {
      await store.upsertScreen({
        id: "screen-a",
        name: "Screen A",
        html: "<main><h1>Screen A</h1></main>",
        components: [],
      });
      await store.upsertScreen({
        id: "screen-b",
        name: "Screen B",
        html: "<main><h1>Screen B</h1></main>",
        components: [],
      });

      // Subcase 1: Comment is resolved, review is pending
      await store.writeComments({
        comments: [
          {
            id: "comm-a",
            target: { kind: "screen", id: "screen-a" },
            author: "user",
            body: "Fixed issue",
            createdAt: new Date().toISOString(),
            resolved: true,
          },
          {
            id: "comm-b",
            target: { kind: "screen", id: "screen-b" },
            author: "user",
            body: "Unresolved feedback",
            createdAt: new Date().toISOString(),
            resolved: false,
          },
        ],
        reviews: [
          {
            id: "rev-1",
            gate: "screens",
            status: "pending",
            requestedAt: new Date().toISOString(),
          },
        ],
      });

      const resA = await client.callTool({
        name: "screen_remove",
        arguments: { id: "screen-a" },
      });
      expect(resA.isError).toBeFalsy();
      const screensAfterA = await store.readScreens();
      expect(screensAfterA.map((s) => s.id)).toEqual(["screen-b"]);

      // Subcase 2: Review is submitted, comment on screen-b is still unresolved
      await store.writeComments({
        comments: [
          {
            id: "comm-b",
            target: { kind: "screen", id: "screen-b" },
            author: "user",
            body: "Unresolved feedback",
            createdAt: new Date().toISOString(),
            resolved: false,
          },
        ],
        reviews: [
          {
            id: "rev-1",
            gate: "screens",
            status: "submitted",
            decision: "changes",
            requestedAt: new Date().toISOString(),
            submittedAt: new Date().toISOString(),
          },
        ],
      });

      const resB = await client.callTool({
        name: "screen_remove",
        arguments: { id: "screen-b" },
      });
      expect(resB.isError).toBeFalsy();
      expect(await store.readScreens()).toEqual([]);

      // Comment history is kept
      const commentsFile = await store.readComments();
      expect(commentsFile.comments).toHaveLength(1);
      expect(commentsFile.comments[0]?.id).toBe("comm-b");
    });

    it("errors on an unknown id", async () => {
      const res = await client.callTool({
        name: "screen_remove",
        arguments: { id: "nonexistent-screen" },
      });

      expect(res.isError).toBe(true);
      const content = res.content[0];
      expect(content).toBeDefined();
      if (content?.type === "text") {
        expect(content.text).toContain("no screen has that id");
      }
    });
  });

  describe("tool argument aliases and examples", () => {
    it("each registered tool description ends with Example: followed by a valid JSON argument object", async () => {
      const listResult = await client.listTools();
      expect(listResult.tools.length).toBe(44);
      for (const tool of listResult.tools) {
        expect(tool.description).toBeDefined();
        const lines = tool.description?.trim().split("\n") ?? [];
        const lastLine = lines[lines.length - 1] ?? "";
        expect(lastLine.startsWith("Example: ")).toBe(true);
        const jsonStr = lastLine.slice("Example: ".length);
        const parsed = JSON.parse(jsonStr) as unknown;
        expect(typeof parsed).toBe("object");
        expect(parsed).not.toBeNull();
      }
    });

    it("reply_comment accepts commentId alias in a review round", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: completeTokens },
      });

      const revPromise = client.callTool({
        name: "await_review",
        arguments: { gate: "tokens", timeoutSeconds: 5 },
      });
      const pending = await waitForPendingReview(reviews, "tokens");
      await reviews.submitReview(pending.id, "changes");
      const revRes = await revPromise;
      expect(revRes.isError).toBeFalsy();

      const parent = await reviews.addComment({
        target: { kind: "token", id: "color.text" },
        body: "Raise text contrast.",
      });

      const replyRes = await client.callTool({
        name: "reply_comment",
        arguments: {
          commentId: parent.id,
          body: "Updated the design tokens as requested.",
        },
      });
      expect(replyRes.isError).toBeFalsy();
      const content = replyRes.content[0] as { text: string };
      expect(content.text).toContain(`Replied to comment "${parent.id}"`);
      const parsed = JSON.parse(content.text.slice(content.text.indexOf("\n\n") + 2));
      expect(parsed.comment.parentId).toBe(parent.id);
    });

    it("reply_comment canonical parentId wins over commentId, and missing parentId returns error naming parentId", async () => {
      const parent = await reviews.addComment({
        target: { kind: "token", id: "color.text" },
        body: "Raise text contrast.",
      });

      const resBoth = await client.callTool({
        name: "reply_comment",
        arguments: {
          parentId: parent.id,
          commentId: "comment-ignored",
          body: "Updated the typography as requested.",
        },
      });
      expect(resBoth.isError).toBeFalsy();
      const content = resBoth.content[0] as { text: string };
      expect(content.text).toContain(`Replied to comment "${parent.id}"`);
      const parsed = JSON.parse(content.text.slice(content.text.indexOf("\n\n") + 2));
      expect(parsed.comment.parentId).toBe(parent.id);

      const resNone = await client.callTool({
        name: "reply_comment",
        arguments: {
          body: "Missing parentId entirely.",
        },
      });
      expect(resNone.isError).toBe(true);
      const textNone = (resNone.content[0] as { text: string }).text;
      expect(textNone).toContain("parentId");
    });

    it("inspiration_add accepts url alias and canonical source wins when both are given", async () => {
      await client.callTool({
        name: "project_set",
        arguments: {
          name: "Inspiration Alias Project",
          platforms: ["web"],
        },
      });

      const resAlias = await client.callTool({
        name: "inspiration_add",
        arguments: {
          kind: "url",
          url: "https://example.com/site-alias",
          traits: ["alias-trait"],
        },
      });
      expect(resAlias.isError).toBeFalsy();
      const project1 = await store.readProject();
      const item1 = project1?.inspiration.find(
        (i) => i.source === "https://example.com/site-alias"
      );
      expect(item1).toBeDefined();
      expect(item1?.status).toBe("captured");

      const resBoth = await client.callTool({
        name: "inspiration_add",
        arguments: {
          kind: "url",
          source: "https://example.com/site-canonical",
          url: "https://example.com/site-alias-ignored",
          traits: ["canonical-trait"],
        },
      });
      expect(resBoth.isError).toBeFalsy();
      const project2 = await store.readProject();
      const item2 = project2?.inspiration.find(
        (i) => i.source === "https://example.com/site-canonical"
      );
      expect(item2).toBeDefined();

      const resNone = await client.callTool({
        name: "inspiration_add",
        arguments: {
          kind: "url",
        },
      });
      expect(resNone.isError).toBe(true);
      const textNone = (resNone.content[0] as { text: string }).text;
      expect(textNone).toContain("source");
    });

    it("render_check accepts string target aliases (kit, component:ID, screen:ID)", async () => {
      const resKitString = await client.callTool({
        name: "render_check",
        arguments: { target: "kit" },
      });
      const resKitObj = await client.callTool({
        name: "render_check",
        arguments: { target: { kind: "kit" } },
      });
      expect(resKitString.isError).toBe(resKitObj.isError);
      expect(resKitString.content).toEqual(resKitObj.content);

      const resCompString = await client.callTool({
        name: "render_check",
        arguments: { target: "component:btn" },
      });
      const resCompObj = await client.callTool({
        name: "render_check",
        arguments: { target: { kind: "component", id: "btn" } },
      });
      expect(resCompString.isError).toBe(resCompObj.isError);
      expect(resCompString.content).toEqual(resCompObj.content);

      const resScreenString = await client.callTool({
        name: "render_check",
        arguments: { target: "screen:home" },
      });
      const resScreenObj = await client.callTool({
        name: "render_check",
        arguments: { target: { kind: "screen", id: "home" } },
      });
      expect(resScreenString.isError).toBe(resScreenObj.isError);
      expect(resScreenString.content).toEqual(resScreenObj.content);
    });

    async function createRenderCheckClient(
      stub: typeof renderTarget
    ) {
      const stubServer = createServer({
        store,
        reviews,
        getCanvasUrl: async () => "http://localhost:4777",
        capture: (opts) => mockCapture(opts),
        renderTarget: stub,
        landingHistoryPath: path.join(tempDir, "landing-history.json"),
      });
      const [cTransport, sTransport] = InMemoryTransport.createLinkedPair();
      const testClient = new Client({ name: "render-test-client", version: "1.0.0" });
      await Promise.all([testClient.connect(cTransport), stubServer.connect(sTransport)]);
      return { client: testClient, close: () => testClient.close() };
    }

    it("render_check default kit result returns compact summary with counts, issues, components and no metrics arrays", async () => {
      const renderStub = vi.fn().mockResolvedValue({
        hash: "kithash1234",
        entries: [
          {
            kind: "kit",
            id: "button",
            hash: "kithash1234",
            viewport: "desktop",
            theme: "light",
            file: "design/renders/kit-button-desktop-light.png",
            metrics: sampleFullMetrics,
            issues: [
              {
                rule: "contrast",
                severity: "warning",
                path: "components.button",
                message: "Low contrast",
              },
            ],
            createdAt: new Date().toISOString(),
          },
          {
            kind: "kit",
            id: "button",
            hash: "kithash1234",
            viewport: "mobile",
            theme: "dark",
            file: "design/renders/kit-button-mobile-dark.png",
            metrics: sampleFullMetrics,
            issues: [
              {
                rule: "contrast",
                severity: "warning",
                path: "components.button",
                message: "Low contrast",
              },
            ],
            createdAt: new Date().toISOString(),
          },
          {
            kind: "kit",
            id: "kit",
            hash: "kithash1234",
            viewport: null,
            theme: null,
            file: null,
            metrics: null,
            issues: [],
            createdAt: new Date().toISOString(),
          },
        ],
        issues: [
          {
            rule: "contrast",
            severity: "warning",
            path: "components.button",
            message: "Low contrast",
          },
        ],
        buffers: [],
        pngBuffers: [],
      }) as unknown as typeof renderTarget;

      const { client: renderClient, close } = await createRenderCheckClient(renderStub);
      try {
        const res = await renderClient.callTool({
          name: "render_check",
          arguments: { target: { kind: "kit" } },
        });
        expect(res.isError).toBeFalsy();
        const rawText = (res.content[0] as { text: string }).text;
        const parsed = JSON.parse(rawText) as {
          hash: string;
          counts: { renders: number; errors: number; warnings: number };
          issues: unknown[];
          components: Array<{
            id: string;
            errors: number;
            warnings: number;
            files: string[];
          }>;
          entries?: unknown;
          indexFile: string;
          note: string;
        };

        expect(parsed.hash).toBe("kithash1234");
        expect(parsed.counts).toEqual({ renders: 3, errors: 0, warnings: 1 });
        expect(parsed.issues).toHaveLength(1);
        expect(parsed.entries).toBeUndefined();
        expect(parsed.components).toHaveLength(1);
        expect(parsed.components[0]).toEqual({
          id: "button",
          errors: 0,
          warnings: 2,
          files: [
            "design/renders/kit-button-desktop-light.png",
            "design/renders/kit-button-mobile-dark.png",
          ],
        });
        expect(parsed.indexFile).toBe("design/renders/index.json");
        expect(parsed.note).toContain("detail true");

        expect(rawText).not.toContain("fontSizes");
        expect(rawText).not.toContain("edges");
        expect(rawText).not.toContain("bands");
      } finally {
        await close();
      }
    });

    it("render_check screen result returns compact entries with scalar metrics only", async () => {
      const renderStub = vi.fn().mockResolvedValue({
        hash: "screenhash5678",
        entries: [
          {
            kind: "screen",
            id: "dashboard",
            hash: "screenhash5678",
            viewport: "desktop",
            theme: "light",
            file: "design/renders/screen-dashboard-desktop-light.png",
            metrics: sampleFullMetrics,
            issues: [
              {
                rule: "max-distinct-font-sizes",
                severity: "error",
                path: "screens.dashboard",
                message: "Too many font sizes",
              },
            ],
            createdAt: new Date().toISOString(),
          },
        ],
        issues: [
          {
            rule: "max-distinct-font-sizes",
            severity: "error",
            path: "screens.dashboard",
            message: "Too many font sizes",
          },
        ],
        buffers: [],
        pngBuffers: [],
      }) as unknown as typeof renderTarget;

      const { client: renderClient, close } = await createRenderCheckClient(renderStub);
      try {
        const res = await renderClient.callTool({
          name: "render_check",
          arguments: { target: { kind: "screen", id: "dashboard" } },
        });
        expect(res.isError).toBeFalsy();
        const rawText = (res.content[0] as { text: string }).text;
        const parsed = JSON.parse(rawText) as {
          hash: string;
          counts: { renders: number; errors: number; warnings: number };
          issues: unknown[];
          entries: Array<{
            id: string;
            viewport: string;
            theme: string;
            file: string;
            metrics: Record<string, number>;
            errors: number;
            warnings: number;
          }>;
          components?: unknown;
          indexFile: string;
          note: string;
        };

        expect(parsed.hash).toBe("screenhash5678");
        expect(parsed.counts).toEqual({ renders: 1, errors: 1, warnings: 0 });
        expect(parsed.components).toBeUndefined();
        expect(parsed.entries).toHaveLength(1);
        const entry = parsed.entries[0]!;
        expect(entry.id).toBe("dashboard");
        expect(entry.viewport).toBe("desktop");
        expect(entry.theme).toBe("light");
        expect(entry.file).toBe("design/renders/screen-dashboard-desktop-light.png");
        expect(entry.errors).toBe(1);
        expect(entry.warnings).toBe(0);
        expect(entry.metrics).toEqual({
          whitespaceRatio: 0.654,
          textInkRatio: 0.123,
          mediaRatio: 0.054,
          distinctFontSizes: 3,
          alignmentEdges: 5,
          distinctColors: 4,
        });

        expect(parsed.indexFile).toBe("design/renders/index.json");
        expect(parsed.note).toContain("detail true");
        expect(rawText).not.toContain("fontSizes");
        expect(rawText).not.toContain("edges");
        expect(rawText).not.toContain("bands");
      } finally {
        await close();
      }
    });

    it("render_check detail: true returns entries with full metrics", async () => {
      const renderStub = vi.fn().mockResolvedValue({
        hash: "screenhash9999",
        entries: [
          {
            kind: "screen",
            id: "dashboard",
            hash: "screenhash9999",
            viewport: "desktop",
            theme: "light",
            file: "design/renders/screen-dashboard-desktop-light.png",
            metrics: sampleFullMetrics,
            issues: [],
            createdAt: new Date().toISOString(),
          },
        ],
        issues: [],
        buffers: [],
        pngBuffers: [],
      }) as unknown as typeof renderTarget;

      const { client: renderClient, close } = await createRenderCheckClient(renderStub);
      try {
        const res = await renderClient.callTool({
          name: "render_check",
          arguments: {
            target: { kind: "screen", id: "dashboard" },
            detail: true,
          },
        });
        expect(res.isError).toBeFalsy();
        const rawText = (res.content[0] as { text: string }).text;
        const parsed = JSON.parse(rawText) as {
          hash: string;
          entries: Array<{
            kind: string;
            id: string;
            hash: string;
            viewport: string;
            theme: string;
            file: string;
            metrics: LayoutMetrics;
            issues: unknown[];
          }>;
          issues: unknown[];
        };

        expect(parsed.hash).toBe("screenhash9999");
        expect(parsed.entries).toHaveLength(1);
        const entry = parsed.entries[0]!;
        expect(entry.metrics.fontSizes).toEqual([14, 16, 24]);
        expect(entry.metrics.edges).toEqual([10, 20, 30, 40, 50]);
        expect(entry.metrics.bands).toBeDefined();
        expect(entry.metrics.bands).toHaveLength(1);
        expect(rawText).toContain('"fontSizes": [');
        expect(rawText).toContain('"edges": [');
        expect(rawText).toContain('"bands": [');
        expect(rawText).toContain('\n  "hash": "screenhash9999"');
      } finally {
        await close();
      }
    });

    it("render_check default output for a 72-entry kit fixture is under 10K characters", async () => {
      const entries: RenderIndexEntry[] = [];
      const viewports: Array<"desktop" | "mobile"> = ["desktop", "mobile"];
      const themes: Array<"light" | "dark"> = ["light", "dark"];

      for (let i = 1; i <= 18; i++) {
        const compId = `comp-${i}`;
        for (const vp of viewports) {
          for (const th of themes) {
            entries.push({
              kind: "kit",
              id: compId,
              hash: "kithash72",
              viewport: vp,
              theme: th,
              file: `design/renders/kit-${compId}-kithash72-${vp}-${th}.png`,
              metrics: sampleFullMetrics,
              issues: [],
              createdAt: new Date().toISOString(),
            });
          }
        }
      }
      entries.push({
        kind: "kit",
        id: "kit",
        hash: "kithash72",
        viewport: null,
        theme: null,
        file: null,
        metrics: null,
        issues: [],
        createdAt: new Date().toISOString(),
      });

      const renderStub = vi.fn().mockResolvedValue({
        hash: "kithash72",
        entries,
        issues: [],
        buffers: [],
        pngBuffers: [],
      }) as unknown as typeof renderTarget;

      const { client: renderClient, close } = await createRenderCheckClient(renderStub);
      try {
        const res = await renderClient.callTool({
          name: "render_check",
          arguments: { target: "kit" },
        });
        expect(res.isError).toBeFalsy();
        const rawText = (res.content[0] as { text: string }).text;
        expect(rawText.length).toBeLessThan(10000);
        const parsed = JSON.parse(rawText) as {
          hash: string;
          counts: { renders: number; errors: number; warnings: number };
          components: Array<{ id: string; files: string[] }>;
        };
        expect(parsed.counts.renders).toBe(73);
        expect(parsed.components).toHaveLength(18);
        expect(parsed.components[0]?.files).toHaveLength(4);
      } finally {
        await close();
      }
    });

    it("render_check compact summary caps issues at 40 and includes moreIssues", async () => {
      const issues = Array.from({ length: 45 }, (_, i) => ({
        rule: `rule-${i + 1}`,
        severity: (i < 20 ? "error" : "warning") as "error" | "warning",
        path: `components.comp-${i + 1}`,
        message: `Issue message ${i + 1}`,
      }));

      const renderStub = vi.fn().mockResolvedValue({
        hash: "hash45",
        entries: [
          {
            kind: "component",
            id: "button",
            hash: "hash45",
            viewport: "desktop",
            theme: "light",
            file: "design/renders/btn.png",
            metrics: null,
            issues,
            createdAt: new Date().toISOString(),
          },
        ],
        issues,
        buffers: [],
        pngBuffers: [],
      }) as unknown as typeof renderTarget;

      const { client: renderClient, close } = await createRenderCheckClient(renderStub);
      try {
        const res = await renderClient.callTool({
          name: "render_check",
          arguments: { target: { kind: "component", id: "button" } },
        });
        expect(res.isError).toBeFalsy();
        const rawText = (res.content[0] as { text: string }).text;
        const parsed = JSON.parse(rawText) as {
          counts: { renders: number; errors: number; warnings: number };
          issues: unknown[];
          moreIssues?: number;
        };

        expect(parsed.counts.errors).toBe(20);
        expect(parsed.counts.warnings).toBe(25);
        expect(parsed.issues).toHaveLength(40);
        expect(parsed.moreIssues).toBe(5);
      } finally {
        await close();
      }
    });

    it("critique_submit accepts renderHash and result pass/fail aliases, unlocking await_review", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: completeTokens },
      });

      const tokens = await store.readTokens();
      const components = await store.readComponents();
      const screens = await store.readScreens();
      const kitHash = versionHash("kit", undefined, tokens, components, screens);

      const rendersDir = path.join(tempDir, "design", "renders");
      await fsPromises.mkdir(rendersDir, { recursive: true });
      await fsPromises.writeFile(
        path.join(rendersDir, "index.json"),
        JSON.stringify(
          {
            entries: [
              {
                kind: "kit",
                id: "kit",
                hash: kitHash,
                viewport: "desktop",
                theme: "light",
                file: "kit.png",
                metrics: null,
                issues: [],
                createdAt: new Date().toISOString(),
              },
            ],
          },
          null,
          2
        ),
        "utf-8"
      );

      const aliasChecklist = Array.from({ length: 10 }, (_, i) => ({
        id: `check-${i + 1}`,
        result: i % 2 === 0 ? "pass" : "fail",
        evidence: `Evidence ${i + 1}`,
      }));

      const critiqueRes = await client.callTool({
        name: "critique_submit",
        arguments: {
          target: { kind: "kit", id: "kit" },
          renderHash: kitHash,
          checklist: aliasChecklist,
          strengths: ["Great palette"],
          weaknesses: ["Needs secondary button"],
          fixes: [],
          rationale: [
            { decision: "Inter", why: "Legible", rejected: ["Arial"], tradeoff: "None" },
          ],
        },
      });
      expect(critiqueRes.isError).toBeFalsy();
      const text = (critiqueRes.content[0] as { text: string }).text;
      expect(text).toContain('Critique submitted for kit "kit"');

      const critiques = await store.readCritiques();
      expect(critiques.critiques).toHaveLength(1);
      const saved = critiques.critiques[0];
      expect(saved?.hash).toBe(kitHash);
      expect(saved?.checklist[0]?.pass).toBe(true);
      expect(saved?.checklist[1]?.pass).toBe(false);

      const waitPromise = client.callTool({
        name: "await_review",
        arguments: { gate: "kit", timeoutSeconds: 5 },
      });
      const pending = await waitForPendingReview(reviews, "kit");
      await reviews.submitReview(pending.id, "approved");
      const openRes = await waitPromise;
      expect(openRes.isError).toBeFalsy();
    });

    it("critique_submit accepts rationale item using id instead of decision and stores it with decision set", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: completeTokens },
      });

      const tokens = await store.readTokens();
      const components = await store.readComponents();
      const screens = await store.readScreens();
      const kitHash = versionHash("kit", undefined, tokens, components, screens);

      const rendersDir = path.join(tempDir, "design", "renders");
      await fsPromises.mkdir(rendersDir, { recursive: true });
      await fsPromises.writeFile(
        path.join(rendersDir, "index.json"),
        JSON.stringify(
          {
            entries: [
              {
                kind: "kit",
                id: "kit",
                hash: kitHash,
                viewport: "desktop",
                theme: "light",
                file: "kit.png",
                metrics: null,
                issues: [],
                createdAt: new Date().toISOString(),
              },
            ],
          },
          null,
          2
        ),
        "utf-8"
      );

      const checklist = Array.from({ length: 10 }, (_, i) => ({
        id: `check-${i + 1}`,
        pass: true,
        evidence: `Evidence ${i + 1}`,
      }));

      const critiqueRes = await client.callTool({
        name: "critique_submit",
        arguments: {
          target: { kind: "kit", id: "kit" },
          hash: kitHash,
          checklist,
          strengths: ["Great typography"],
          weaknesses: [],
          fixes: [],
          rationale: [
            {
              id: "single-accent",
              why: "Restricts bright color to primary action",
              rejected: ["multi-color"],
              tradeoff: "None",
            },
          ],
        },
      });
      expect(critiqueRes.isError).toBeFalsy();
      const text = (critiqueRes.content[0] as { text: string }).text;
      expect(text).toContain('Critique submitted for kit "kit"');

      const critiques = await store.readCritiques();
      expect(critiques.critiques).toHaveLength(1);
      const saved = critiques.critiques[0];
      expect(saved?.rationale).toHaveLength(1);
      expect(saved?.rationale[0]?.decision).toBe("single-accent");
      expect((saved?.rationale[0] as Record<string, unknown> | undefined)?.["id"]).toBeUndefined();
    });

    it("critique_submit canonical fields take precedence when aliases are also provided", async () => {
      await setAndApproveGuardrails(client, reviews);
      await setAndApproveFonts(client, reviews);
      await client.callTool({
        name: "tokens_set",
        arguments: { tokens: completeTokens },
      });

      const tokens = await store.readTokens();
      const components = await store.readComponents();
      const screens = await store.readScreens();
      const kitHash = versionHash("kit", undefined, tokens, components, screens);

      const rendersDir = path.join(tempDir, "design", "renders");
      await fsPromises.mkdir(rendersDir, { recursive: true });
      await fsPromises.writeFile(
        path.join(rendersDir, "index.json"),
        JSON.stringify(
          {
            entries: [
              {
                kind: "kit",
                id: "kit",
                hash: kitHash,
                viewport: "desktop",
                theme: "light",
                file: "kit.png",
                metrics: null,
                issues: [],
                createdAt: new Date().toISOString(),
              },
            ],
          },
          null,
          2
        ),
        "utf-8"
      );

      const checklist = Array.from({ length: 10 }, (_, i) => ({
        id: `check-${i + 1}`,
        pass: true,
        result: "fail",
        evidence: `Evidence ${i + 1}`,
      }));

      const res = await client.callTool({
        name: "critique_submit",
        arguments: {
          target: { kind: "kit", id: "kit" },
          hash: kitHash,
          renderHash: "stale-render-hash",
          checklist,
          strengths: ["Great palette"],
          weaknesses: [],
          fixes: [],
          rationale: [
            { decision: "Inter", id: "ignored-id", why: "Legible", rejected: ["Arial"], tradeoff: "None" },
          ],
        },
      });
      expect(res.isError).toBeFalsy();
      const saved = (await store.readCritiques()).critiques[0];
      expect(saved?.hash).toBe(kitHash);
      expect(saved?.checklist[0]?.pass).toBe(true);
      expect(saved?.rationale[0]?.decision).toBe("Inter");
    });

    it("critique_submit error names hash when neither hash nor renderHash is given", async () => {
      const checklist = Array.from({ length: 10 }, (_, i) => ({
        id: `check-${i + 1}`,
        pass: true,
        evidence: `Evidence ${i + 1}`,
      }));
      const res = await client.callTool({
        name: "critique_submit",
        arguments: {
          target: { kind: "kit", id: "kit" },
          checklist,
          strengths: ["Clean"],
          weaknesses: [],
          fixes: [],
          rationale: [
            { decision: "Inter", why: "Clean", rejected: ["Arial"], tradeoff: "None" },
          ],
        },
      });
      expect(res.isError).toBe(true);
      const text = (res.content[0] as { text: string }).text;
      expect(text).toContain("hash");
    });
  });
});

describe("design-agent MCP server fonts", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let downloadFonts: ReturnType<typeof vi.fn>;

  async function connect(
    extra: Partial<Parameters<typeof createServer>[0]> = {}
  ): Promise<void> {
    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      fontCatalog: fixtureCatalog,
      downloadFonts: (...args) => downloadFonts(...args),
      landingHistoryPath: path.join(tempDir, "landing-history.json"),
      ...extra,
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
  }

  function textOf(res: Awaited<ReturnType<Client["callTool"]>>): string {
    return (res.content as Array<{ text: string }>)[0]?.text ?? "";
  }

  function jsonOf(res: Awaited<ReturnType<Client["callTool"]>>): {
    [key: string]: any;
  } {
    const text = textOf(res);
    return JSON.parse(text.slice(text.indexOf("\n\n") + 2));
  }

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-fonts-")
    );
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);
    downloadFonts = vi.fn(fakeDownloadFonts);
    await connect();
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("fonts_search filters by class, role, voice, subsets, query and limit", async () => {
    const all = jsonOf(await client.callTool({ name: "fonts_search", arguments: {} }));
    expect(all["total"]).toBe(5);

    const serif = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { class: "transitional-serif" },
      })
    );
    expect(serif["fonts"].map((f: { id: string }) => f.id)).toEqual(["lora"]);

    const mono = jsonOf(
      await client.callTool({ name: "fonts_search", arguments: { role: "mono" } })
    );
    expect(mono["fonts"].map((f: { id: string }) => f.id)).toEqual([
      "jetbrains-mono",
    ]);
    expect(mono["fonts"][0]).toMatchObject({
      family: "JetBrains Mono",
      class: "mono",
      hasItalic: true,
      axes: ["wght"],
    });

    const voice = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { voice: "warm" },
      })
    );
    expect(voice["fonts"].map((f: { id: string }) => f.id)).toEqual(["fraunces"]);

    const query = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { query: "jetbrains" },
      })
    );
    expect(query["total"]).toBe(1);

    const subsets = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { subsets: ["cyrillic"] },
      })
    );
    expect(subsets["total"]).toBe(0);

    const limited = jsonOf(
      await client.callTool({ name: "fonts_search", arguments: { limit: 2 } })
    );
    expect(limited["total"]).toBe(5);
    expect(limited["fonts"]).toHaveLength(2);
  });

  it("fonts_search filters by OpenType features, matches query against features, and returns features", async () => {
    // 1. features filter returns only fonts with the tag
    const tnumRes = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { features: ["tnum"] },
      })
    );
    expect(tnumRes["total"]).toBe(1);
    expect(tnumRes["fonts"].map((f: { id: string }) => f.id)).toEqual(["inter"]);

    // Case-insensitive feature tag and stringList preprocessing
    const upperRes = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { features: "TNUM" },
      })
    );
    expect(upperRes["total"]).toBe(1);
    expect(upperRes["fonts"].map((f: { id: string }) => f.id)).toEqual(["inter"]);

    const missingRes = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { features: ["ss01"] },
      })
    );
    expect(missingRes["total"]).toBe(0);
    expect(missingRes["fonts"]).toHaveLength(0);

    // 2. query "tnum" matches fonts that have tnum in features
    const queryRes = jsonOf(
      await client.callTool({
        name: "fonts_search",
        arguments: { query: "tnum" },
      })
    );
    expect(queryRes["total"]).toBe(1);
    expect(queryRes["fonts"].map((f: { id: string }) => f.id)).toEqual(["inter"]);

    // 3. results include features
    expect(tnumRes["fonts"][0]["features"]).toEqual(["tnum"]);

    const all = jsonOf(
      await client.callTool({ name: "fonts_search", arguments: {} })
    );
    const lora = all["fonts"].find((f: { id: string }) => f.id === "lora");
    expect(lora).toBeDefined();
    expect(lora["features"]).toEqual([]);
  });

  it("fonts_pair returns ranked pairs without rejected ones", async () => {
    const res = jsonOf(
      await client.callTool({
        name: "fonts_pair",
        arguments: { voice: ["editorial"], limit: 3 },
      })
    );
    const pairs = res["pairs"] as Array<{
      headingId: string;
      bodyId: string;
      score: number;
      verdict: string;
      reasons: string[];
    }>;
    expect(pairs.length).toBeGreaterThan(0);
    expect(pairs.length).toBeLessThanOrEqual(3);
    for (let i = 1; i < pairs.length; i++) {
      expect(pairs[i - 1]!.score).toBeGreaterThanOrEqual(pairs[i]!.score);
    }
    for (const p of pairs) {
      expect(p.verdict).not.toBe("reject");
      expect(p.bodyId).not.toBe("anton");
      expect(p.reasons.length).toBeGreaterThan(0);
    }

    const restricted = jsonOf(
      await client.callTool({
        name: "fonts_pair",
        arguments: { headingIds: ["fraunces"], bodyIds: ["inter"] },
      })
    );
    expect(restricted["pairs"]).toHaveLength(1);
    expect(restricted["pairs"][0]).toMatchObject({
      headingId: "fraunces",
      bodyId: "inter",
    });
  });

  it("fonts_set refuses without guardrails and without approved guardrails", async () => {
    const args = { heading: "inter", body: "inter", rationale: "x" };
    const none = await client.callTool({ name: "fonts_set", arguments: args });
    expect(none.isError).toBe(true);
    expect(textOf(none)).toContain("no guardrails file exists");

    await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails: { version: 1 } },
    });
    const unapproved = await client.callTool({
      name: "fonts_set",
      arguments: args,
    });
    expect(unapproved.isError).toBe(true);
    expect(textOf(unapproved)).toContain("guardrails have not been approved");
    expect(downloadFonts).not.toHaveBeenCalled();
  });

  it("fonts_set refuses a family outside guardrails fonts.allowedFamilies", async () => {
    await setAndApproveGuardrails(client, reviews, {
      version: 1,
      fonts: { allowedFamilies: ["Inter"] },
    });
    const res = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "lora", body: "inter", rationale: "Serif heading." },
    });
    expect(res.isError).toBe(true);
    const text = textOf(res);
    expect(text).toContain("Lora");
    expect(text).toContain("allowedFamilies");
    expect(text).toContain("re-approved");
    expect(await store.readFonts()).toBeNull();
    expect(downloadFonts).not.toHaveBeenCalled();
  });

  it("fonts_set refuses a rejected pair and a non-mono mono font, and unknown fonts", async () => {
    await setAndApproveGuardrails(client, reviews);

    const rejected = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "inter", body: "anton", rationale: "Bold body." },
    });
    expect(rejected.isError).toBe(true);
    expect(textOf(rejected)).toContain("anton");
    expect(textOf(rejected)).toContain("fonts_pair");

    const notMono = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "inter",
        body: "inter",
        mono: "lora",
        rationale: "Mono slot.",
      },
    });
    expect(notMono.isError).toBe(true);
    expect(textOf(notMono)).toContain("mono role");

    const unknown = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "nope", body: "inter", rationale: "x" },
    });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toContain("not in the catalog");

    const empty = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "inter", body: "inter", rationale: "  " },
    });
    expect(empty.isError).toBe(true);
    expect(downloadFonts).not.toHaveBeenCalled();
  });

  it("fonts_set writes fonts.json and downloads each distinct family once", async () => {
    await setAndApproveGuardrails(client, reviews);

    const same = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "Inter", body: "inter", rationale: "One family." },
    });
    expect(same.isError).toBeFalsy();
    expect(downloadFonts).toHaveBeenCalledTimes(1);

    downloadFonts.mockClear();
    const res = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "fraunces",
        body: "inter",
        mono: "jetbrains-mono",
        rationale: "Warm heading, neutral body, mono for code.",
        voice: ["warm"],
      },
    });
    expect(res.isError).toBeFalsy();
    expect(downloadFonts).toHaveBeenCalledTimes(3);
    const call = downloadFonts.mock.calls[0]!;
    expect(call[0].id).toBe("fraunces");
    expect(call[1]).toBe(path.join(store.designDir, "fonts", "fraunces"));
    expect(call[2]).toEqual({ subsets: ["latin", "latin-ext"] });

    const summary = jsonOf(res);
    expect(summary["files"]).toBe(3);
    expect(summary["instruction"]).toContain('gate "fonts"');
    expect(summary["verdict"]).toMatch(/accept|warn/);

    const fonts = await store.readFonts();
    expect(fonts?.version).toBe(1);
    expect(fonts?.selection.heading).toMatchObject({
      id: "fraunces",
      family: "Fraunces",
      fallback: "ui-serif, Georgia, serif",
      license: { id: "OFL-1.1", file: "design/fonts/fraunces/OFL.txt" },
    });
    expect(fonts?.selection.body.fallback).toBe(
      "ui-sans-serif, system-ui, sans-serif"
    );
    expect(fonts?.selection.mono?.fallback).toBe(
      "ui-monospace, SFMono-Regular, Menlo, monospace"
    );
    expect(fonts?.selection.heading.files[0]?.path).toBe(
      "design/fonts/fraunces/fraunces.woff2"
    );
    expect(fonts?.rationale).toBe("Warm heading, neutral body, mono for code.");
    expect(fonts?.pairing.score).toBeGreaterThan(0);

    const css = await fsPromises.readFile(
      path.join(store.designDir, "fonts", "fonts.css"),
      "utf-8"
    );
    expect(css.match(/@font-face/g)).toHaveLength(3);
    expect(css).toContain('font-family: "Fraunces";');
    expect(css).toContain('src: url("./fraunces/fraunces.woff2") format("woff2");');
  });

  it("await_review fonts requires fonts.json and approved guardrails, then opens a review", async () => {
    const noFile = await client.callTool({
      name: "await_review",
      arguments: { gate: "fonts", timeoutSeconds: 1 },
    });
    expect(noFile.isError).toBe(true);
    expect(textOf(noFile)).toContain("no fonts file exists");

    await setAndApproveGuardrails(client, reviews);
    await client.callTool({
      name: "fonts_set",
      arguments: { heading: "inter", body: "inter", rationale: "One family." },
    });
    // Guardrails changed after approval
    await client.callTool({
      name: "guardrails_set",
      arguments: { guardrails: { version: 1, radius: { maxPx: 8 } } },
    });
    const stale = await client.callTool({
      name: "await_review",
      arguments: { gate: "fonts", timeoutSeconds: 1 },
    });
    expect(stale.isError).toBe(true);
    expect(textOf(stale)).toContain("guardrails are not approved");
  });

  it("an approved fonts review goes stale when the selection changes", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const review = (await store.readComments()).reviews.find(
      (r) => r.gate === "fonts"
    );
    expect(review?.status).toBe("submitted");
    expect(review?.decision).toBe("approved");
    expect(review?.subjectHash).toBeTruthy();

    await client.callTool({
      name: "fonts_set",
      arguments: { heading: "fraunces", body: "inter", rationale: "Changed." },
    });
    const res = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: { space: { "4": { $value: 16 } } } },
    });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain("fonts changed after approval");
  });

  it("validate and tokens_set report font-not-approved for unapproved families", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);

    const setRes = await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: {
          font: {
            family: {
              body: { $value: "Inter, sans-serif", $type: "fontFamily" },
              heading: { $value: "Georgia, serif", $type: "fontFamily" },
            },
          },
        },
      },
    });
    expect(setRes.isError).toBeFalsy();
    expect(
      (jsonOf(setRes)["issues"] as Array<{ rule: string; path: string }>).some(
        (i) => i.rule === "font-not-approved" && i.path === "font.family.heading"
      )
    ).toBe(true);

    const validateRes = jsonOf(
      await client.callTool({ name: "validate", arguments: {} })
    );
    const issues = validateRes["tokens"]["issues"] as Array<{
      rule: string;
      severity: string;
      path: string;
    }>;
    const fontIssues = issues.filter((i) => i.rule === "font-not-approved");
    expect(fontIssues).toHaveLength(1);
    expect(fontIssues[0]).toMatchObject({
      severity: "error",
      path: "font.family.heading",
    });
    expect(validateRes["ok"]).toBe(false);
  });

  it("with guardrails maxAccents 1, tokens with two distinct accent hues report issue and block await_review tokens, while state variants pass", async () => {
    await setAndApproveGuardrails(client, reviews, {
      version: 1,
      color: { maxAccents: 1 },
    });
    await setAndApproveFonts(client, reviews);

    const twoAccentsTokens = {
      ...completeTokens,
      color: {
        ...completeTokens.color,
        accent: {
          base: { $value: "oklch(0.522 0.1771 255.83)", $type: "color" },
          secondary: { $value: "oklch(0.5162 0.2567 313.23)", $type: "color" },
        },
      },
    };

    const setRes = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: twoAccentsTokens, replace: true },
    });
    expect(setRes.isError).toBeFalsy();
    const setJson = jsonOf(setRes);
    const issues = setJson["issues"] as Array<{
      rule: string;
      severity: string;
      path: string;
    }>;
    expect(issues.some((i) => i.rule === "guardrail-accents")).toBe(true);

    const reviewErr = await client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 1 },
    });
    expect(reviewErr.isError).toBe(true);
    expect(textOf(reviewErr)).toContain('Cannot open review gate "tokens"');
    expect(textOf(reviewErr)).toContain("guardrails");

    const singleAccentTokens = {
      ...completeTokens,
      color: {
        ...completeTokens.color,
        accent: {
          base: { $value: "oklch(0.522 0.1771 255.83)", $type: "color" },
          hover: { $value: "oklch(0.4718 0.1757 258.13)", $type: "color" },
          disabled: { $value: "oklch(0.8452 0 0)", $type: "color" },
        },
      },
    };

    const setRes2 = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: singleAccentTokens, replace: true },
    });
    expect(setRes2.isError).toBeFalsy();
    const setJson2 = jsonOf(setRes2);
    const issues2 = setJson2["issues"] as Array<{ rule: string }>;
    expect(issues2.some((i) => i.rule === "guardrail-accents")).toBe(false);

    const waitPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "tokens", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "tokens");
    await reviews.submitReview(pending.id, "approved");
    const openRes = await waitPromise;
    expect(openRes.isError).toBeFalsy();
  });
});

describe("design-agent MCP server font customization", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  const fetchSources: FetchFontSources = async (record) =>
    record.files.map((f) => ({
      filename: f.filename,
      style: f.italic ? "italic" : "normal",
      url: `https://raw.githubusercontent.com/google/fonts/${record.provenance.commit}/${record.dir}/${f.filename}`,
      bytes: interSubset(),
    }));

  function textOf(res: Awaited<ReturnType<Client["callTool"]>>): string {
    return (res.content as Array<{ text: string }>)[0]?.text ?? "";
  }

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-mcp-custom-"));
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);
    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      fontCatalog: fixtureCatalog,
      downloadFonts: fakeDownloadFonts,
      fetchFontSources: fetchSources,
      landingHistoryPath: path.join(tempDir, "landing-history.json"),
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const operations = [
    { op: "freeze", features: ["tnum"] },
    { op: "instance", axes: { opsz: 14, wght: { min: 400, max: 700 } } },
  ];

  it("refuses before fonts are set", async () => {
    const res = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Ledger Text", operations },
    });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain("no fonts file exists");
  });

  it("customizes a role, renames it, and re-opens the fonts gate", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const res = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Ledger Text", operations: JSON.stringify(operations) },
    });
    expect(res.isError).toBeFalsy();
    expect(textOf(res)).toContain('Customized Inter as "Ledger Text" for heading and body');

    const fonts = await store.readFonts();
    expect(fonts?.selection.body.id).toBe("custom:ledger-text");
    expect(fonts?.selection.heading.family).toBe("Ledger Text");
    expect(fonts?.selection.body.customized?.from).toMatchObject({ id: "inter", family: "Inter", source: "catalog" });
    expect(fonts?.selection.body.customized?.operations.map((o) => o.op)).toEqual(["instance", "freeze"]);
    expect(fonts?.selection.body.files).toEqual([
      { path: "design/fonts/custom/ledger-text/ledger-text-normal.woff2", style: "normal", weight: "400 700" },
    ]);
    const dir = path.join(tempDir, "design", "fonts", "custom", "ledger-text");
    expect((await fsPromises.readdir(dir)).sort()).toEqual([
      "CHANGES.md",
      "OFL.txt",
      "ledger-text-normal.woff2",
      "provenance.json",
    ]);
    const css = await fsPromises.readFile(path.join(tempDir, "design", "fonts", "fonts.css"), "utf-8");
    expect(css).toContain('font-family: "Ledger Text"');
    expect(css).toContain("./custom/ledger-text/ledger-text-normal.woff2");

    const tokens = await client.callTool({ name: "tokens_set", arguments: { tokens: completeTokens } });
    expect(tokens.isError).toBe(true);
    expect(textOf(tokens)).toContain("fonts changed after approval");
  });

  it("starts again from the original and removes the previous custom folder", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    await client.callTool({ name: "fonts_customize", arguments: { role: "body", family: "Ledger Text", operations } });
    const res = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "heading", family: "Atlas Grotesk", operations: [{ op: "instance", axes: { wght: 700, opsz: 32 } }] },
    });
    expect(res.isError).toBeFalsy();
    const fonts = await store.readFonts();
    expect(fonts?.selection.heading.customized?.from.id).toBe("inter");
    expect(fonts?.selection.body.family).toBe("Atlas Grotesk");
    expect(fonts?.selection.heading.files[0]?.weight).toBe("700");
    await expect(fsPromises.access(path.join(tempDir, "design", "fonts", "custom", "ledger-text"))).rejects.toThrow();
  });

  it("refuses names that reuse the original and failing operations, leaving fonts.json alone", async () => {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const before = await store.readFonts();
    const named = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Inter Tabular", operations },
    });
    expect(named.isError).toBe(true);
    expect(textOf(named)).toContain('reuses "inter"');
    const axis = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Ledger Text", operations: [{ op: "instance", axes: { wdth: 90 } }] },
    });
    expect(axis.isError).toBe(true);
    expect(textOf(axis)).toContain("no wdth axis");
    const duplicate = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Ledger Text", operations: [...operations, { op: "freeze", features: ["ss01"] }] },
    });
    expect(duplicate.isError).toBe(true);
    expect(await store.readFonts()).toEqual(before);
  });

  async function writeFontFile(name: string, bytes: Buffer): Promise<string> {
    const rel = path.posix.join("assets", name);
    await fsPromises.mkdir(path.join(tempDir, "assets"), { recursive: true });
    await fsPromises.writeFile(path.join(tempDir, rel), bytes);
    return rel;
  }

  it("uploads an OFL family, pairs it, sets it and customizes it", async () => {
    const rel = await writeFontFile("Grove.ttf", interVariant({ 1: "Grove Sans", 16: "Grove Sans" }));
    const up = await client.callTool({ name: "fonts_upload", arguments: { paths: [rel] } });
    expect(up.isError).toBeFalsy();
    expect(textOf(up)).toContain("Grove Sans (upload:grove-sans): 1 face, license OFL-1.1.");
    expect(textOf(up)).toContain('Call fonts_upload with id "upload:grove-sans"');

    const search = await client.callTool({ name: "fonts_search", arguments: {} });
    expect(textOf(search)).toContain("1 upload needs class, roles and voice");

    const described = await client.callTool({
      name: "fonts_upload",
      arguments: { id: "upload:grove-sans", class: "neo-grotesque", roles: ["text", "ui", "display"], voice: ["neutral"] },
    });
    expect(described.isError).toBeFalsy();
    const found = await client.callTool({ name: "fonts_search", arguments: { query: "grove" } });
    expect(textOf(found)).toContain('"source": "upload"');

    await setAndApproveGuardrails(client, reviews);
    const set = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "upload:grove-sans", body: "lora", rationale: "Uploaded brand face for headings." },
    });
    expect(set.isError).toBeFalsy();
    const fonts = await store.readFonts();
    expect(fonts?.selection.heading).toMatchObject({
      id: "upload:grove-sans",
      family: "Grove Sans",
      source: "upload",
      license: { id: "OFL-1.1", file: "design/fonts/uploads/grove-sans/OFL.txt" },
    });
    expect(fonts?.selection.heading.licenseConfirmed).toBeUndefined();

    const custom = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "heading", family: "Copse Text", operations: [{ op: "freeze", features: ["tnum"] }] },
    });
    expect(custom.isError).toBeFalsy();
    const after = await store.readFonts();
    expect(after?.selection.heading.customized?.from).toMatchObject({ id: "upload:grove-sans", source: "upload" });
    const changes = await fsPromises.readFile(path.join(tempDir, "design", "fonts", "custom", "copse-text", "CHANGES.md"), "utf-8");
    expect(changes).toContain("design/fonts/uploads/grove-sans/original/Grove.ttf (uploaded)");
  });

  it("needs licenseConfirmed for proprietary uploads and never customizes them", async () => {
    const eula = { 1: "Brand Sans", 16: "Brand Sans", 13: "Acme End User License Agreement", 14: "https://acme.example/eula" };
    const rel = await writeFontFile("Brand.ttf", interVariant(eula));
    const up = await client.callTool({
      name: "fonts_upload",
      arguments: { paths: rel, class: "neo-grotesque", roles: "text, ui, display", voice: "neutral" },
    });
    expect(up.isError).toBeFalsy();
    expect(textOf(up)).toContain("license proprietary");
    expect(textOf(up)).toContain("It cannot be customized");

    await setAndApproveGuardrails(client, reviews);
    const refused = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "Brand Sans", body: "lora", rationale: "Brand face." },
    });
    expect(refused.isError).toBe(true);
    expect(textOf(refused)).toContain("licenseConfirmed");

    const set = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "Brand Sans", body: "lora", rationale: "Brand face.", licenseConfirmed: true },
    });
    expect(set.isError).toBeFalsy();
    expect(textOf(set)).toContain("used as-is with the user's confirmation");
    const fonts = await store.readFonts();
    expect(fonts?.selection.heading.licenseConfirmed).toBe(true);
    expect(fonts?.selection.heading.licenseWarning).toMatch(/must not be modified/);

    const custom = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "heading", family: "Other Text", operations: [{ op: "freeze", features: ["tnum"] }] },
    });
    expect(custom.isError).toBe(true);
    expect(textOf(custom)).toContain("only OFL, Apache and UFL fonts may be modified");
  });

  it("refuses fonts that forbid embedding even with licenseConfirmed", async () => {
    const rel = await writeFontFile(
      "Locked.ttf",
      interVariant({ 1: "Locked Sans", 16: "Locked Sans", 13: "Acme EULA", 14: "https://acme.example/eula" }, 0x0002)
    );
    await client.callTool({
      name: "fonts_upload",
      arguments: { paths: [rel], class: "neo-grotesque", roles: ["text", "ui"], voice: ["neutral"] },
    });
    await setAndApproveGuardrails(client, reviews);
    const res = await client.callTool({
      name: "fonts_set",
      arguments: { heading: "upload:locked-sans", body: "lora", rationale: "x", licenseConfirmed: true },
    });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain("forbids web embedding");
  });

  it("fonts_upload validates its arguments", async () => {
    const neither = await client.callTool({ name: "fonts_upload", arguments: {} });
    expect(textOf(neither)).toContain("pass either paths or id");
    const partial = await client.callTool({ name: "fonts_upload", arguments: { paths: ["x.ttf"], class: "mono" } });
    expect(textOf(partial)).toContain("class, roles and voice go together");
    const missing = await client.callTool({ name: "fonts_upload", arguments: { paths: ["nope.ttf"] } });
    expect(textOf(missing)).toContain("cannot read nope.ttf");
  });

  it("refuses a name outside guardrails fonts.allowedFamilies", async () => {
    await setAndApproveGuardrails(client, reviews, { version: 1, fonts: { allowedFamilies: ["Inter"] } });
    await setAndApproveFonts(client, reviews);
    const res = await client.callTool({
      name: "fonts_customize",
      arguments: { role: "body", family: "Ledger Text", operations },
    });
    expect(res.isError).toBe(true);
    expect(textOf(res)).toContain("fonts.allowedFamilies");
  });
});

describe("design-agent MCP server icons", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;

  function jsonOf(res: Awaited<ReturnType<Client["callTool"]>>): { [key: string]: any } {
    const text = (res.content as Array<{ text: string }>)[0]?.text ?? "";
    return JSON.parse(text.slice(text.indexOf("\n\n") + 2));
  }

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-mcp-icons-"));
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);
    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      fontCatalog: fixtureCatalog,
      downloadFonts: fakeDownloadFonts,
      loadIconSet: fakeLoadIconSet(),
      landingHistoryPath: path.join(tempDir, "landing-history.json"),
    });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("icons_set requires the approved fonts gate", async () => {
    const res = await client.callTool({
      name: "icons_set",
      arguments: { library: "lucide", rationale: "Lucide fits." },
    });
    expect(res.isError).toBe(true);
    expect(jsonOf(res)["message"]).toContain("fonts have not been approved");
  });

  it("ranks, sets and adds icons after the fonts gate", async () => {
    await client.callTool({ name: "project_set", arguments: { name: "Icons", platforms: ["web"] } });
    await setAndApproveGuardrails(client, reviews, { version: 1, radius: { maxPx: 8 } });
    await setAndApproveFonts(client, reviews);

    const ranked = jsonOf(await client.callTool({ name: "icons_libraries", arguments: { activeState: true } }));
    expect(ranked["brief"]).toMatchObject({ radiusPx: 8, activeState: true });
    expect(ranked["libraries"]).toHaveLength(7);

    const coverage = await client.callTool({
      name: "icons_search",
      arguments: { queries: "home, search", libraries: "phosphor" },
    });
    expect(coverage.isError).toBeFalsy();
    expect(jsonOf(coverage)["results"]["phosphor"]["home"][0]["name"]).toBe("house");

    const set = await client.callTool({
      name: "icons_set",
      arguments: {
        library: "phosphor",
        style: "regular",
        activeStyle: "fill",
        sizes: "16, 24",
        rationale: "Compared Phosphor and Lucide. Lucide rejected: no filled pair.",
        activeState: true,
      },
    });
    expect(set.isError).toBeFalsy();
    expect(jsonOf(set)).toMatchObject({ library: "phosphor", activeStyle: "fill", sizes: [16, 24] });

    const add = await client.callTool({
      name: "icons_add",
      arguments: { names: '["house", {"name": "house", "style": "fill"}]' },
    });
    expect(add.isError).toBeFalsy();
    expect(jsonOf(add)["added"]).toHaveLength(2);

    const plain = await client.callTool({ name: "icons_add", arguments: { names: "magnifying-glass" } });
    expect(jsonOf(plain)["total"]).toBe(3);
  });

  it("after an approved guardrails review, calling landing_deal with a veto makes the fonts gate refuse", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Landing Gate Test",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    await client.callTool({
      name: "landing_deal",
      arguments: {},
    });

    await setAndApproveGuardrails(client, reviews);

    const fontsRes = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "inter",
        body: "inter",
        rationale: "Initial typography.",
      },
    });
    expect(fontsRes.isError).toBeFalsy();

    const vetoRes = await client.callTool({
      name: "landing_deal",
      arguments: {
        veto: [{ part: "button", reason: "Radius conflict with button style" }],
      },
    });
    expect(vetoRes.isError).toBeFalsy();

    const reviewRes = await client.callTool({
      name: "await_review",
      arguments: { gate: "fonts" },
    });
    expect(reviewRes.isError).toBe(true);
    const content = reviewRes.content[0] as { text: string };
    expect(content.text).toContain("guardrails are not approved");

    const fontsSetRes = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "inter",
        body: "inter",
        rationale: "Re-set typography.",
      },
    });
    expect(fontsSetRes.isError).toBe(true);
    const fontsSetContent = fontsSetRes.content[0] as { text: string };
    expect(fontsSetContent.text).toContain("guardrails changed after approval");
  });
});

describe("landing_deal", () => {
  let tempDir: string;
  let tempHistoryDir: string;
  let historyPath: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  const fixedRng = (): number => 0;

  function textOf(res: Awaited<ReturnType<Client["callTool"]>>): string {
    const content = res.content as Array<{ text: string }>;
    return content[0]?.text ?? "";
  }

  function parseData(res: Awaited<ReturnType<Client["callTool"]>>): {
    deal: LandingDeal;
    descriptions: Record<string, string>;
  } {
    const text = textOf(res);
    const jsonStr = text.slice(text.indexOf("\n\n") + 2);
    return JSON.parse(jsonStr) as {
      deal: LandingDeal;
      descriptions: Record<string, string>;
    };
  }

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-landing-")
    );
    tempHistoryDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-landing-hist-")
    );
    historyPath = path.join(tempHistoryDir, "landing-history.json");
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);
    const server = createServer({
      store,
      reviews,
      getCanvasUrl: async () => "http://localhost:4777",
      landingHistoryPath: historyPath,
      landingRng: fixedRng,
    });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: "test-client", version: "1.0.0" });
    await Promise.all([
      client.connect(clientTransport),
      server.connect(serverTransport),
    ]);
  });

  afterEach(async () => {
    await client.close();
    await fsPromises.rm(tempDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
    await fsPromises.rm(tempHistoryDir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("landing_deal refused without a brief", async () => {
    const res = await client.callTool({
      name: "landing_deal",
      arguments: {},
    });
    expect(res.isError).toBe(true);
    const text = textOf(res);
    expect(text).toContain("project_set");
    expect(text).toContain("brief.kind");
  });

  it("deals all six parts and writes design/landing.json and a history entry", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "SaaS",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    const res = await client.callTool({
      name: "landing_deal",
      arguments: {},
    });
    expect(res.isError).toBeFalsy();

    const text = textOf(res);
    for (const part of LANDING_PART_NAMES) {
      expect(text).toContain(part);
    }

    const data = parseData(res);
    expect(data.deal.kind).toBe("software");
    for (const part of LANDING_PART_NAMES) {
      expect(typeof data.deal.parts[part]).toBe("string");
      expect(data.deal.parts[part]?.length).toBeGreaterThan(0);
      expect(typeof data.descriptions[part]).toBe("string");
      expect(data.descriptions[part]?.length).toBeGreaterThan(0);
    }

    const savedDeal = await store.readLanding();
    expect(savedDeal).toEqual(data.deal);

    const history = await readLandingHistory(historyPath);
    expect(history).toHaveLength(1);
    const entry = history[0];
    expect(entry).toBeDefined();
    const expectedProject = await fsPromises
      .realpath(store.designDir)
      .catch(() => path.resolve(store.designDir));
    expect(entry?.project).toBe(expectedProject);
    expect(entry?.kind).toBe("software");
    expect(entry?.parts).toEqual(data.deal.parts);
    expect(entry?.dealtAt).toBe(data.deal.dealtAt);
  });

  it("a veto replaces only that part and records the reason", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "SaaS",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    const firstRes = await client.callTool({
      name: "landing_deal",
      arguments: {},
    });
    expect(firstRes.isError).toBeFalsy();
    const firstData = parseData(firstRes);
    const firstButton = firstData.deal.parts.button;

    const vetoRes = await client.callTool({
      name: "landing_deal",
      arguments: {
        veto: [
          {
            part: "button",
            reason: "Guardrails require outline button",
          },
        ],
      },
    });
    expect(vetoRes.isError).toBeFalsy();
    const vetoData = parseData(vetoRes);

    expect(vetoData.deal.parts.button).not.toBe(firstButton);
    expect(vetoData.deal.parts.hero).toBe(firstData.deal.parts.hero);
    expect(vetoData.deal.parts.nav).toBe(firstData.deal.parts.nav);
    expect(vetoData.deal.parts.footer).toBe(firstData.deal.parts.footer);
    expect(vetoData.deal.parts.close).toBe(firstData.deal.parts.close);
    expect(vetoData.deal.parts.rhythm).toBe(firstData.deal.parts.rhythm);

    expect(vetoData.deal.vetoes).toHaveLength(1);
    const vetoRecord = vetoData.deal.vetoes[0];
    expect(vetoRecord?.part).toBe("button");
    expect(vetoRecord?.option).toBe(firstButton);
    expect(vetoRecord?.reason).toBe("Guardrails require outline button");

    const saved = await store.readLanding();
    expect(saved?.parts.button).toBe(vetoData.deal.parts.button);
    const history = await readLandingHistory(historyPath);
    expect(history).toHaveLength(1);
    expect(history[0]?.parts.button).toBe(vetoData.deal.parts.button);
  });

  it("a veto with no current deal is refused", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "SaaS",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    const res = await client.callTool({
      name: "landing_deal",
      arguments: {
        veto: [{ part: "button", reason: "Cannot veto yet" }],
      },
    });
    expect(res.isError).toBe(true);
    const text = textOf(res);
    expect(text).toContain('Cannot veto part "button" with no current deal');
  });

  it("vetoing every option of a part is refused with the part named", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "SaaS",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    await client.callTool({ name: "landing_deal", arguments: {} });

    for (let i = 0; i < 3; i++) {
      const res = await client.callTool({
        name: "landing_deal",
        arguments: {
          veto: [{ part: "button", reason: `Veto round ${i + 1}` }],
        },
      });
      expect(res.isError).toBeFalsy();
    }

    const failedRes = await client.callTool({
      name: "landing_deal",
      arguments: {
        veto: [{ part: "button", reason: "Final veto" }],
      },
    });
    expect(failedRes.isError).toBe(true);
    const text = textOf(failedRes);
    expect(text).toContain('All options for part "button" are vetoed');
    expect(text).toContain("button");
  });

  it("a second project of the same kind avoids the first project's options", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "Project 1",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });
    const res1 = await client.callTool({ name: "landing_deal", arguments: {} });
    expect(res1.isError).toBeFalsy();
    const data1 = parseData(res1);

    const tempDir2 = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-p2-")
    );
    try {
      const store2 = new DesignStore(tempDir2);
      const reviews2 = new ReviewService(store2);
      const server2 = createServer({
        store: store2,
        reviews: reviews2,
        getCanvasUrl: async () => "http://localhost:4777",
        landingHistoryPath: historyPath,
        landingRng: fixedRng,
      });
      const [cTransport2, sTransport2] = InMemoryTransport.createLinkedPair();
      const client2 = new Client({ name: "test-client-2", version: "1.0.0" });
      await Promise.all([
        client2.connect(cTransport2),
        server2.connect(sTransport2),
      ]);

      try {
        await client2.callTool({
          name: "project_set",
          arguments: {
            name: "Project 2",
            platforms: ["web"],
            brief: {
              kind: "software",
              trade: "analytics",
              audience: "analysts",
            },
          },
        });
        const res2 = await client2.callTool({
          name: "landing_deal",
          arguments: {},
        });
        expect(res2.isError).toBeFalsy();
        const data2 = parseData(res2);

        for (const part of LANDING_PART_NAMES) {
          expect(data2.deal.parts[part]).not.toBe(data1.deal.parts[part]);
        }

        const history = await readLandingHistory(historyPath);
        expect(history).toHaveLength(2);
        const expectedProject1 = await fsPromises
          .realpath(store.designDir)
          .catch(() => path.resolve(store.designDir));
        const expectedProject2 = await fsPromises
          .realpath(store2.designDir)
          .catch(() => path.resolve(store2.designDir));
        expect(history.map((e) => e.project)).toContain(expectedProject1);
        expect(history.map((e) => e.project)).toContain(expectedProject2);
      } finally {
        await client2.close();
      }
    } finally {
      await fsPromises.rm(tempDir2, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("after an approved guardrails review, calling landing_deal with a veto makes the fonts gate refuse", async () => {
    await client.callTool({
      name: "project_set",
      arguments: {
        name: "SaaS App",
        platforms: ["web"],
        brief: { kind: "software", trade: "crm", audience: "teams" },
      },
    });

    await client.callTool({
      name: "landing_deal",
      arguments: {},
    });

    await setAndApproveGuardrails(client, reviews);

    const fontsSetRes = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "inter",
        body: "inter",
        rationale: "Clean fonts.",
      },
    });
    expect(fontsSetRes.isError).toBeFalsy();

    const vetoRes = await client.callTool({
      name: "landing_deal",
      arguments: {
        veto: [{ part: "button", reason: "Button style changed" }],
      },
    });
    expect(vetoRes.isError).toBeFalsy();

    const fontsGateRes = await client.callTool({
      name: "await_review",
      arguments: { gate: "fonts" },
    });
    expect(fontsGateRes.isError).toBe(true);
    const text = (fontsGateRes.content as Array<{ text: string }>)[0]?.text ?? "";
    expect(text).toContain('Cannot open review gate "fonts": guardrails are not approved');

    const fontsSetAfterVeto = await client.callTool({
      name: "fonts_set",
      arguments: {
        heading: "inter",
        body: "inter",
        rationale: "Clean fonts.",
      },
    });
    expect(fontsSetAfterVeto.isError).toBe(true);
    const fontsSetText =
      (fontsSetAfterVeto.content as Array<{ text: string }>)[0]?.text ?? "";
    expect(fontsSetText).toContain("guardrails changed after approval");
  });

  it("a history write failure still returns the deal when landingHistoryPath parent is a regular file", async () => {
    const regularFile = path.join(tempDir, "file-not-dir.json");
    await fsPromises.writeFile(regularFile, "not a directory", "utf-8");
    const badHistoryPath = path.join(regularFile, "landing-history.json");

    const badStore = new DesignStore(
      await fsPromises.mkdtemp(
        path.join(os.tmpdir(), "design-agent-mcp-bad-hist-")
      )
    );
    try {
      const badReviews = new ReviewService(badStore);
      const badServer = createServer({
        store: badStore,
        reviews: badReviews,
        getCanvasUrl: async () => "http://localhost:4777",
        landingHistoryPath: badHistoryPath,
        landingRng: fixedRng,
      });
      const [cTransport, sTransport] = InMemoryTransport.createLinkedPair();
      const testClient = new Client({
        name: "test-client-bad-hist",
        version: "1.0.0",
      });
      await Promise.all([
        testClient.connect(cTransport),
        badServer.connect(sTransport),
      ]);

      try {
        await testClient.callTool({
          name: "project_set",
          arguments: {
            name: "SaaS Fail Hist",
            platforms: ["web"],
            brief: { kind: "software", trade: "crm", audience: "teams" },
          },
        });

        const res = await testClient.callTool({
          name: "landing_deal",
          arguments: {},
        });

        expect(res.isError).toBeFalsy();
        const data = parseData(res);
        expect(data.deal).toBeDefined();
        expect(data.deal.kind).toBe("software");

        const savedDeal = await badStore.readLanding();
        expect(savedDeal).toEqual(data.deal);

        const text = textOf(res);
        expect(text).toContain("Dealt landing parts:");
        expect(text).toContain("History could not be updated");
      } finally {
        await testClient.close();
      }
    } finally {
      await fsPromises.rm(badStore.root, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 100,
      });
    }
  });

  it("with a classical_swiss art direction, landing_deal never deals solid-pill or text-arrow buttons", async () => {
    const seeds = [0, 0.25, 0.5, 0.75, 0.99];
    for (const seed of seeds) {
      const seededDir = await fsPromises.mkdtemp(
        path.join(os.tmpdir(), "design-agent-mcp-swiss-")
      );
      try {
        const seededStore = new DesignStore(seededDir);
        const seededReviews = new ReviewService(seededStore);
        const seededServer = createServer({
          store: seededStore,
          reviews: seededReviews,
          getCanvasUrl: async () => "http://localhost:4777",
          landingHistoryPath: path.join(seededDir, "landing-history.json"),
          landingRng: () => seed,
        });
        const [cTransport, sTransport] = InMemoryTransport.createLinkedPair();
        const seededClient = new Client({
          name: `test-client-swiss-${seed}`,
          version: "1.0.0",
        });
        await Promise.all([
          seededClient.connect(cTransport),
          seededServer.connect(sTransport),
        ]);
        try {
          await seededClient.callTool({
            name: "project_set",
            arguments: {
              name: "Swiss SaaS",
              platforms: ["web"],
              brief: { kind: "software", trade: "crm", audience: "teams" },
            },
          });
          await seededClient.callTool({
            name: "guardrails_set",
            arguments: {
              guardrails: { version: 1 },
              artDirection: { version: 1, meta: { posture: "classical_swiss" } },
            },
          });

          const res = await seededClient.callTool({
            name: "landing_deal",
            arguments: {},
          });
          expect(res.isError).toBeFalsy();
          expect(textOf(res)).toContain(
            "Options were limited to the classical_swiss posture."
          );
          const data = parseData(res);
          expect(["solid-pill", "text-arrow"]).not.toContain(
            data.deal.parts.button
          );
        } finally {
          await seededClient.close();
        }
      } finally {
        await fsPromises.rm(seededDir, {
          recursive: true,
          force: true,
          maxRetries: 5,
          retryDelay: 100,
        });
      }
    }
  });
});
