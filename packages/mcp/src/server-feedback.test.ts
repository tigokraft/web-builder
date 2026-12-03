import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { GuardrailsFile, Review } from "@design-agent/rules";
import type { CaptureOptions, CaptureResult } from "./capture/index.js";
import { fakeDownloadFonts, fixtureCatalog } from "./fonts/fixtures.js";
import { HistoryStore } from "./history.js";
import { ReviewService } from "./reviews.js";
import { createServer } from "./server.js";
import { DesignStateService } from "./state-service.js";
import { DesignStore } from "./storage.js";

type ToolRes = Awaited<ReturnType<Client["callTool"]>>;

function textOf(res: ToolRes): string {
  const items = res.content as Array<{ type: string; text?: string }>;
  return items[0]?.text ?? "";
}

function dataOf(res: ToolRes): Record<string, any> {
  const text = textOf(res);
  const split = text.indexOf("\n\n");
  return JSON.parse(split === -1 ? text : text.slice(split + 2)) as Record<
    string,
    any
  >;
}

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
    { timeout: 20_000, interval: 10 }
  );
}

async function setAndApproveGuardrails(
  client: Client,
  reviews: ReviewService,
  guardrails: GuardrailsFile = { version: 1 }
): Promise<ToolRes> {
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
  return revRes;
}

async function setAndApproveFonts(
  client: Client,
  reviews: ReviewService
): Promise<ToolRes> {
  const setRes = await client.callTool({
    name: "fonts_set",
    arguments: {
      heading: "inter",
      body: "inter",
      rationale: "Test fonts.",
    },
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
  return revRes;
}

const completeTokens = {
  color: {
    text: { primary: { $value: "#000000", $type: "color" } },
    bg: { primary: { $value: "#ffffff", $type: "color" } },
  },
  font: {
    family: { body: { $value: "Inter", $type: "fontFamily" } },
    size: { body: { $value: "16px", $type: "dimension" } },
  },
  space: { "4": { $value: "16px", $type: "dimension" } },
  radius: { md: { $value: "8px", $type: "dimension" } },
};

function makeCardComponent(label: string) {
  return {
    id: "card",
    name: "Card",
    description: "Content card",
    variants: ["default"],
    states: [],
    tokens: ["color.text.primary"],
    html: `<div class="card"><h3>${label}</h3><p>Manage preferences.</p></div>`,
  };
}

function makeBadgeComponent(label: string) {
  return {
    id: "badge",
    name: "Badge",
    description: "Status badge",
    variants: ["default"],
    states: [],
    tokens: [],
    html: `<span class="badge">${label}</span>`,
  };
}

describe("design-agent MCP server feedback_propose and patch_scoped tools", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let mockCapture: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-feedback-test-")
    );
    store = new DesignStore(tempDir);
    reviews = new ReviewService(store);

    mockCapture = vi.fn().mockImplementation(
      async (options: CaptureOptions): Promise<CaptureResult> => ({
        id: options.id,
        url: options.url,
        pages: [{ url: options.url, viewport: "desktop", title: "Test Page" }],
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
          colors: ["#111111"],
          spacing: [4, 8],
        } as unknown as CaptureResult["measured"],
        traits: ["6px radii"],
        suggested: {
          tokens: { color: { primary: { $value: "#111111" } } },
          validation: { ok: true, issues: [] },
        },
        skipped: [],
      })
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

    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    client = new Client({ name: "feedback-test-client", version: "1.0.0" });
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
  });

  async function seedTokensAndCard(): Promise<void> {
    await setAndApproveGuardrails(client, reviews);
    await setAndApproveFonts(client, reviews);
    const tokensRes = await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });
    expect(tokensRes.isError).toBeFalsy();
    const compRes = await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Billing") },
    });
    expect(compRes.isError).toBeFalsy();
  }

  it("lists feedback_propose and patch_scoped", async () => {
    const listResult = await client.listTools();
    const names = listResult.tools.map((t) => t.name);
    expect(names).toContain("feedback_propose");
    expect(names).toContain("patch_scoped");
  });

  it("feedback_propose stores a pending proposal with blastRadius including descendants, leaves design files untouched, and validates inputs", async () => {
    await seedTokensAndCard();
    const screenRes = await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "home",
          name: "Home",
          html: `<main><section data-section="hero"><h1>Home</h1></section></main>`,
          components: ["card"],
        },
      },
    });
    expect(screenRes.isError).toBeFalsy();

    const tokensBefore = await fsPromises.readFile(
      path.join(store.designDir, "tokens.json"),
      "utf-8"
    );
    const componentsBefore = await fsPromises.readFile(
      path.join(store.designDir, "components.json"),
      "utf-8"
    );
    const screenBefore = await fsPromises.readFile(
      path.join(store.designDir, "screens", "home.json"),
      "utf-8"
    );

    const proposeRes = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Card text looks too faint",
        commentIds: ["c-1"],
        hypotheses: [
          {
            statement: "Text token is too light",
            predicts: "Adjusting color.text changes card contrast",
            evidence: ["comment:c-1", "render_check:contrast"],
            targets: ["tokens:color.text"],
          },
          {
            statement: "Home screen copy needs emphasis",
            predicts: "Updating home sections clarifies hierarchy",
            evidence: ["comment:c-1"],
            targets: ["screen:home"],
          },
        ],
      },
    });
    expect(proposeRes.isError).toBeFalsy();
    const proposeData = dataOf(proposeRes);
    const proposal = proposeData["proposal"];
    expect(proposal["id"]).toMatch(/^prop-\d{8}T\d{9}Z-[0-9a-f]{6}$/);
    expect(proposal["status"]).toBe("pending");
    expect(proposal["hypotheses"][0]["blastRadius"]).toEqual([
      "component:card",
      "screen:home",
      "section:home#hero",
      "tokens:color.text",
    ]);
    expect(proposal["hypotheses"][1]["blastRadius"]).toEqual([
      "screen:home",
      "section:home#hero",
    ]);
    expect(proposeData["instruction"]).toContain("patch_scoped");
    expect(textOf(proposeRes)).toContain(proposal["id"]);
    expect(textOf(proposeRes)).toContain("[0] Text token is too light");

    expect(
      await fsPromises.readFile(path.join(store.designDir, "tokens.json"), "utf-8")
    ).toBe(tokensBefore);
    expect(
      await fsPromises.readFile(path.join(store.designDir, "components.json"), "utf-8")
    ).toBe(componentsBefore);
    expect(
      await fsPromises.readFile(path.join(store.designDir, "screens", "home.json"), "utf-8")
    ).toBe(screenBefore);

    // Fewer than 2 hypotheses is rejected.
    const tooFew = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Too few",
        hypotheses: [
          {
            statement: "Only one",
            predicts: "Change",
            evidence: ["c-1"],
            targets: ["component:card"],
          },
        ],
      },
    });
    expect(tooFew.isError).toBe(true);

    // Duplicate hypotheses (same statement or same target set) are rejected.
    const dupStatement = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Dup statement",
        hypotheses: [
          {
            statement: "  Same Statement ",
            predicts: "P1",
            evidence: ["c-1"],
            targets: ["component:card"],
          },
          {
            statement: "same statement",
            predicts: "P2",
            evidence: ["c-1"],
            targets: ["screen:home"],
          },
        ],
      },
    });
    expect(dupStatement.isError).toBe(true);
    expect(textOf(dupStatement)).toMatch(/distinct/i);

    const dupTargets = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Dup targets",
        hypotheses: [
          {
            statement: "First",
            predicts: "P1",
            evidence: ["c-1"],
            targets: ["component:card", "tokens:color.text"],
          },
          {
            statement: "Second",
            predicts: "P2",
            evidence: ["c-1"],
            targets: ["tokens:color.text", "component:card"],
          },
        ],
      },
    });
    expect(dupTargets.isError).toBe(true);
    expect(textOf(dupTargets)).toMatch(/distinct/i);

    // Unknown target is rejected.
    const unknownTarget = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Unknown",
        hypotheses: [
          {
            statement: "First",
            predicts: "P1",
            evidence: ["c-1"],
            targets: ["component:missing"],
          },
          {
            statement: "Second",
            predicts: "P2",
            evidence: ["c-1"],
            targets: ["component:card"],
          },
        ],
      },
    });
    expect(unknownTarget.isError).toBe(true);
    expect(textOf(unknownTarget)).toContain("component:missing");
  });

  it("patch_scoped on draft-only nodes needs no proposal", async () => {
    await seedTokensAndCard();

    const patchRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        changes: {
          components: [makeCardComponent("Invoices")],
        },
      },
    });
    expect(patchRes.isError).toBeFalsy();
    const patchData = dataOf(patchRes);
    expect(patchData["changed"]).toEqual(["component:card"]);
    expect(patchData["approvedTouched"]).toEqual([]);
    expect(patchData["applied"]["componentsUpserted"]).toEqual(["card"]);
    expect(typeof patchData["checkpointId"]).toBe("string");
    expect(patchData["validation"]).toEqual(
      expect.objectContaining({
        errors: expect.any(Number),
        warnings: expect.any(Number),
      })
    );

    const comps = await store.readComponents();
    expect(comps.components[0]?.html).toContain("Invoices");
  });

  it("patch_scoped touching an approved component refuses without proposal, then applies with proposal and confirmation and creates auto-before-patch checkpoint", async () => {
    await seedTokensAndCard();
    const history = new HistoryStore(store.designDir);
    const stateService = new DesignStateService(store, history);
    await stateService.approveGate("kit");

    const componentsPath = path.join(store.designDir, "components.json");
    const componentsBefore = await fsPromises.readFile(componentsPath, "utf-8");

    const refusedRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        changes: {
          components: [makeCardComponent("Changed without proposal")],
        },
      },
    });
    expect(refusedRes.isError).toBe(true);
    const refusalData = dataOf(refusedRes);
    expect(refusalData["message"]).toContain("component:card");
    expect(refusalData["instruction"]).toContain("feedback_propose");
    expect(refusalData["issues"]).toEqual([
      expect.objectContaining({
        rule: "confirm-before-mutate",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);
    expect(await fsPromises.readFile(componentsPath, "utf-8")).toBe(
      componentsBefore
    );

    const proposeRes = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Clarify card heading",
        hypotheses: [
          {
            statement: "Card heading wording is unclear",
            predicts: "Renaming to Invoices clarifies billing context",
            evidence: ["comment:c-2"],
            targets: ["component:card"],
          },
          {
            statement: "Text color needs higher contrast",
            predicts: "Darkening text color improves legibility",
            evidence: ["comment:c-2"],
            targets: ["tokens:color.text"],
          },
        ],
      },
    });
    expect(proposeRes.isError).toBeFalsy();
    const proposalId = dataOf(proposeRes)["proposal"]["id"] as string;

    const quote = "Go ahead with the Invoices heading";
    const appliedRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 0,
        confirmation: quote,
        changes: {
          components: [makeCardComponent("Invoices")],
        },
      },
    });
    expect(appliedRes.isError).toBeFalsy();
    const appliedData = dataOf(appliedRes);
    expect(appliedData["approvedTouched"]).toEqual(["component:card"]);
    expect(appliedData["proposal"]["status"]).toBe("applied");
    expect(appliedData["proposal"]["chosen"]).toBe(0);
    expect(appliedData["proposal"]["confirmation"]["quote"]).toBe(quote);
    expect(textOf(appliedRes)).toContain("Patched 1 node");

    const cpId = appliedData["checkpointId"] as string;
    const cp = await history.read(cpId);
    expect(cp.reason).toBe("auto-before-patch");
    expect(cp.label).toContain("patch_scoped");
    expect(cp.label).toContain(proposalId);

    const compsAfter = await store.readComponents();
    expect(compsAfter.components[0]?.html).toContain("Invoices");
  });

  it("refuses changes outside the chosen hypothesis blast radius and refuses reusing an applied proposal", async () => {
    await seedTokensAndCard();
    await client.callTool({
      name: "component_upsert",
      arguments: { component: makeBadgeComponent("New") },
    });
    const history = new HistoryStore(store.designDir);
    const stateService = new DesignStateService(store, history);
    await stateService.approveGate("kit");

    const proposeRes = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Adjust component copy",
        hypotheses: [
          {
            statement: "Card copy needs refinement",
            predicts: "Updating card improves clarity",
            evidence: ["comment:c-3"],
            targets: ["component:card"],
          },
          {
            statement: "Badge label is vague",
            predicts: "Updating badge improves scanability",
            evidence: ["comment:c-3"],
            targets: ["component:badge"],
          },
        ],
      },
    });
    const proposalId = dataOf(proposeRes)["proposal"]["id"] as string;

    const componentsBefore = await fsPromises.readFile(
      path.join(store.designDir, "components.json"),
      "utf-8"
    );

    const outOfScopeRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 0,
        confirmation: "Apply hypothesis 0",
        changes: {
          components: [makeBadgeComponent("Active")],
        },
      },
    });
    expect(outOfScopeRes.isError).toBe(true);
    const outData = dataOf(outOfScopeRes);
    expect(outData["message"]).toContain("component:badge");
    expect(outData["instruction"]).toContain("wider targets");
    expect(outData["issues"]).toEqual([
      expect.objectContaining({
        rule: "out-of-scope",
        severity: "error",
        path: "state.nodes.component:badge",
      }),
    ]);
    expect(
      await fsPromises.readFile(path.join(store.designDir, "components.json"), "utf-8")
    ).toBe(componentsBefore);

    const okRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 1,
        confirmation: "Update the badge instead",
        changes: {
          components: [makeBadgeComponent("Active")],
        },
      },
    });
    expect(okRes.isError).toBeFalsy();

    const reuseRes = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 1,
        confirmation: "Reuse proposal",
        changes: {
          components: [makeBadgeComponent("Pending")],
        },
      },
    });
    expect(reuseRes.isError).toBe(true);
    expect(dataOf(reuseRes)["issues"]).toEqual([
      expect.objectContaining({
        rule: "proposal-not-pending",
        severity: "error",
      }),
    ]);
  });

  it("patch_scoped on a locked target requires unlockApproved and unlocks when given", async () => {
    await seedTokensAndCard();
    await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["component:card"],
        reason: "User locked card",
      },
    });

    const proposeRes = await client.callTool({
      name: "feedback_propose",
      arguments: {
        feedback: "Update card title",
        hypotheses: [
          {
            statement: "Card title needs update",
            predicts: "Updated card title fits feedback",
            evidence: ["comment:c-4"],
            targets: ["component:card"],
          },
          {
            statement: "Color token is slightly off",
            predicts: "Updated color token improves balance",
            evidence: ["comment:c-4"],
            targets: ["tokens:color.text"],
          },
        ],
      },
    });
    const proposalData = dataOf(proposeRes)["proposal"];
    expect(proposalData["hypotheses"][0]["lockedImpact"]).toEqual([
      "component:card",
    ]);
    const proposalId = proposalData["id"] as string;

    const componentsPath = path.join(store.designDir, "components.json");
    const componentsBefore = await fsPromises.readFile(componentsPath, "utf-8");

    const refusedLocked = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 0,
        confirmation: "Change the card",
        changes: {
          components: [makeCardComponent("Unlocked Card")],
        },
      },
    });
    expect(refusedLocked.isError).toBe(true);
    expect(dataOf(refusedLocked)["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);
    expect(await fsPromises.readFile(componentsPath, "utf-8")).toBe(
      componentsBefore
    );

    const unlockedApply = await client.callTool({
      name: "patch_scoped",
      arguments: {
        proposalId,
        hypothesis: 0,
        confirmation: "Yes, unlock and change the card",
        unlockApproved: true,
        changes: {
          components: [makeCardComponent("Unlocked Card")],
        },
      },
    });
    expect(unlockedApply.isError).toBeFalsy();
    const appliedData = dataOf(unlockedApply);
    expect(appliedData["unlocked"]).toEqual(["component:card"]);
    expect(appliedData["proposal"]["status"]).toBe("applied");

    const compsAfter = await store.readComponents();
    expect(compsAfter.components[0]?.html).toContain("Unlocked Card");
  });

  it("refuses when a screen references a component removed in the same patch", async () => {
    await seedTokensAndCard();
    await client.callTool({
      name: "screen_upsert",
      arguments: {
        screen: {
          id: "home",
          name: "Home",
          html: "<main><h1>Home</h1></main>",
          components: ["card"],
        },
      },
    });

    const componentsBefore = await fsPromises.readFile(
      path.join(store.designDir, "components.json"),
      "utf-8"
    );

    // Existing screen still references removed component.
    const existingScreenRefused = await client.callTool({
      name: "patch_scoped",
      arguments: {
        changes: {
          removeComponents: ["card"],
        },
      },
    });
    expect(existingScreenRefused.isError).toBe(true);
    expect(dataOf(existingScreenRefused)["issues"]).toEqual([
      expect.objectContaining({
        rule: "unknown-component",
        severity: "error",
        path: "screens.home.components",
      }),
    ]);

    // Upserted screen in the same patch references removed component.
    const newScreenRefused = await client.callTool({
      name: "patch_scoped",
      arguments: {
        changes: {
          removeComponents: ["card"],
          screens: [
            {
              id: "home",
              name: "Home",
              html: "<main><h1>Home</h1></main>",
              components: ["card"],
            },
          ],
        },
      },
    });
    expect(newScreenRefused.isError).toBe(true);
    expect(dataOf(newScreenRefused)["issues"]).toEqual([
      expect.objectContaining({
        rule: "unknown-component",
        severity: "error",
        path: "screens.home.components",
      }),
    ]);
    expect(
      await fsPromises.readFile(path.join(store.designDir, "components.json"), "utf-8")
    ).toBe(componentsBefore);
  });
});
