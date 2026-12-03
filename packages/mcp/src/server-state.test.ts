import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { GuardrailsFile, Review } from "@design-agent/rules";
import type { CaptureOptions, CaptureResult } from "./capture/index.js";
import { fakeDownloadFonts, fixtureCatalog } from "./fonts/fixtures.js";
import { versionHash } from "./render/hash.js";
import { ReviewService } from "./reviews.js";
import { createServer } from "./server.js";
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

describe("design-agent MCP server design state and history tools", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let mockCapture: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-state-test-")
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
          colors: ["oklch(0.1776 0 0)"],
          spacing: [4, 8],
        } as unknown as CaptureResult["measured"],
        traits: ["6px radii"],
        suggested: {
          tokens: { color: { primary: { $value: "oklch(0.1776 0 0)" } } },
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
    client = new Client({ name: "state-test-client", version: "1.0.0" });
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

  it("lists checkpoint, rollback, scope_lock and diff_iterations", async () => {
    const listResult = await client.listTools();
    const names = listResult.tools.map((t) => t.name);
    expect(names).toContain("checkpoint");
    expect(names).toContain("rollback");
    expect(names).toContain("scope_lock");
    expect(names).toContain("diff_iterations");
  });

  it("checkpoint then component_upsert then diff_iterations reports components.json and component node changed", async () => {
    await seedTokensAndCard();

    const cpRes = await client.callTool({
      name: "checkpoint",
      arguments: { label: "Initial card" },
    });
    expect(cpRes.isError).toBeFalsy();
    const cpData = dataOf(cpRes);
    expect(cpData["unchanged"]).toBe(false);
    expect(cpData["files"]).toBeGreaterThanOrEqual(2);
    const cpId = cpData["id"] as string;
    expect(textOf(cpRes)).toContain(`Checkpoint ${cpId} saved`);

    const cpSameRes = await client.callTool({
      name: "checkpoint",
      arguments: { label: "No change" },
    });
    expect(cpSameRes.isError).toBeFalsy();
    expect(dataOf(cpSameRes)["unchanged"]).toBe(true);
    expect(textOf(cpSameRes)).toContain("already matches the design");

    const upsertRes = await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Invoices") },
    });
    expect(upsertRes.isError).toBeFalsy();

    const diffRes = await client.callTool({
      name: "diff_iterations",
      arguments: { from: cpId },
    });
    expect(diffRes.isError).toBeFalsy();
    const diffData = dataOf(diffRes);
    expect(diffData["from"]).toBe(cpId);
    expect(diffData["to"]).toBe("current");
    expect(diffData["files"]["changed"]).toContain("components.json");
    expect(diffData["nodes"]["changed"]).toContain("component:card");

    const badDiff = await client.callTool({
      name: "diff_iterations",
      arguments: { from: "20260101T000000000Z-deadbeef" },
    });
    expect(badDiff.isError).toBe(true);
    expect(textOf(badDiff)).toContain("Checkpoint not found");
  });

  it("enforces scope_lock on component:card, allows downstream screen_upsert, unlocks, lists, and requires reason", async () => {
    await seedTokensAndCard();

    const missingReasonRes = await client.callTool({
      name: "scope_lock",
      arguments: { action: "lock", ids: ["component:card"] },
    });
    expect(missingReasonRes.isError).toBe(true);
    expect(textOf(missingReasonRes)).toContain("reason");

    const lockRes = await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["component:card"],
        reason: "User approved card",
      },
    });
    expect(lockRes.isError).toBeFalsy();
    const lockData = dataOf(lockRes);
    expect(lockData["ids"]).toEqual(["component:card"]);
    expect(typeof lockData["checkpointId"]).toBe("string");

    const componentsPath = path.join(store.designDir, "components.json");
    const componentsBefore = await fsPromises.readFile(componentsPath, "utf-8");

    const refusedUpsert = await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Changed") },
    });
    expect(refusedUpsert.isError).toBe(true);
    const refusalData = dataOf(refusedUpsert);
    expect(refusalData["message"]).toContain("component:card");
    expect(refusalData["instruction"]).toContain("scope_lock");
    expect(refusalData["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);
    expect(await fsPromises.readFile(componentsPath, "utf-8")).toBe(
      componentsBefore
    );

    // Tokens upstream of locked component are also refused.
    const refusedTokens = await client.callTool({
      name: "tokens_set",
      arguments: {
        tokens: {
          color: { text: { primary: { $value: "oklch(0.1776 0 0)", $type: "color" } } },
        },
      },
    });
    expect(refusedTokens.isError).toBe(true);
    expect(dataOf(refusedTokens)["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);

    // Downstream screen_upsert referencing locked card succeeds.
    const screenRes = await client.callTool({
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
    expect(screenRes.isError).toBeFalsy();

    // scope_lock list reports node states and counts.
    const listRes = await client.callTool({
      name: "scope_lock",
      arguments: { action: "list" },
    });
    expect(listRes.isError).toBeFalsy();
    const listData = dataOf(listRes);
    expect(listData["counts"]["approved_locked"]).toBe(1);
    const listedCard = (
      listData["nodes"] as Array<{ id: string; state: string }>
    ).find((n) => n.id === "component:card");
    expect(listedCard?.state).toBe("approved_locked");

    // Unlock, then upsert succeeds and warns about changing an approved node.
    const unlockRes = await client.callTool({
      name: "scope_lock",
      arguments: { action: "unlock", ids: ["component:card"] },
    });
    expect(unlockRes.isError).toBeFalsy();
    expect(dataOf(unlockRes)["ids"]).toEqual(["component:card"]);

    const allowedUpsert = await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Updated") },
    });
    expect(allowedUpsert.isError).toBeFalsy();
    const allowedData = dataOf(allowedUpsert);
    expect(allowedData["state"]["changedApproved"]).toEqual(["component:card"]);
    expect(textOf(allowedUpsert)).toContain(
      "Changed approved nodes: component:card. If this answers client feedback on approved work, use feedback_propose then patch_scoped."
    );
  });

  it("rollback restores a removed screen, creates a safety checkpoint, and keeps state.json locks", async () => {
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
    await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["component:card"],
        reason: "Protect card",
      },
    });

    const cpRes = await client.callTool({
      name: "checkpoint",
      arguments: { label: "With home screen" },
    });
    const cpId = dataOf(cpRes)["id"] as string;

    const removeRes = await client.callTool({
      name: "screen_remove",
      arguments: { id: "home" },
    });
    expect(removeRes.isError).toBeFalsy();
    expect(await store.readScreens()).toEqual([]);

    const rbRes = await client.callTool({
      name: "rollback",
      arguments: { id: cpId },
    });
    expect(rbRes.isError).toBeFalsy();
    const rbData = dataOf(rbRes);
    expect(rbData["restoredFrom"]).toBe(cpId);
    expect(typeof rbData["safetyCheckpoint"]).toBe("string");
    expect(rbData["written"]).toContain("screens/home.json");
    expect(rbData["unlocked"]).toEqual([]);

    const screens = await store.readScreens();
    expect(screens.map((s) => s.id)).toEqual(["home"]);

    const listData = dataOf(
      await client.callTool({
        name: "scope_lock",
        arguments: { action: "list" },
      })
    );
    const cardNode = (
      listData["nodes"] as Array<{ id: string; state: string }>
    ).find((n) => n.id === "component:card");
    expect(cardNode?.state).toBe("approved_locked");

    const badRb = await client.callTool({
      name: "rollback",
      arguments: { id: "20260101T000000000Z-deadbeef" },
    });
    expect(badRb.isError).toBe(true);
    expect(textOf(badRb)).toContain("Checkpoint not found");
  });

  it("rollback changing a locked component refuses without unlockApproved and succeeds with it", async () => {
    await seedTokensAndCard();

    const cpRes = await client.callTool({
      name: "checkpoint",
      arguments: { label: "Before card edit" },
    });
    const cpId = dataOf(cpRes)["id"] as string;

    await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Modified") },
    });
    await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["component:card"],
        reason: "Lock modified card",
      },
    });

    const refusedRb = await client.callTool({
      name: "rollback",
      arguments: { id: cpId },
    });
    expect(refusedRb.isError).toBe(true);
    expect(dataOf(refusedRb)["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);
    const afterRefusal = await store.readComponents();
    expect(afterRefusal.components[0]?.html).toContain("Modified");

    const approvedRb = await client.callTool({
      name: "rollback",
      arguments: { id: cpId, unlockApproved: true },
    });
    expect(approvedRb.isError).toBeFalsy();
    const rbData = dataOf(approvedRb);
    expect(rbData["unlocked"]).toEqual(["component:card"]);
    expect(rbData["written"]).toContain("components.json");

    const afterRollback = await store.readComponents();
    expect(afterRollback.components[0]?.html).toContain("Billing");

    const listData = dataOf(
      await client.callTool({
        name: "scope_lock",
        arguments: { action: "list" },
      })
    );
    const cardNode = (
      listData["nodes"] as Array<{ id: string; state: string }>
    ).find((n) => n.id === "component:card");
    // Rollback changed the component's content after unlocking, so reconcile moves it to draft.
    expect(cardNode?.state).toBe("draft");
  });

  it("screen_remove of a locked screen is refused", async () => {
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
    await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["screen:home"],
        reason: "Freeze home",
      },
    });

    const removeRes = await client.callTool({
      name: "screen_remove",
      arguments: { id: "home" },
    });
    expect(removeRes.isError).toBe(true);
    expect(dataOf(removeRes)["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.screen:home",
      }),
    ]);
    expect((await store.readScreens()).map((s) => s.id)).toEqual(["home"]);
  });

  it("await_review gate kit approved moves component nodes to approved and returns approvedNodes", async () => {
    const guardrailsRes = await setAndApproveGuardrails(client, reviews);
    expect(dataOf(guardrailsRes)["approvedNodes"]).toEqual(["direction"]);

    await setAndApproveFonts(client, reviews);
    await client.callTool({
      name: "tokens_set",
      arguments: { tokens: completeTokens },
    });
    await client.callTool({
      name: "component_upsert",
      arguments: { component: makeCardComponent("Billing") },
    });

    const tokens = await store.readTokens();
    const components = await store.readComponents();
    const screens = await store.readScreens();
    const kitHash = versionHash("kit", undefined, tokens, components, screens);

    const rendersDir = path.join(store.designDir, "renders");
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
    await store.upsertCritique({
      target: { kind: "kit", id: "kit" },
      hash: kitHash,
      checklist,
      strengths: ["Clear hierarchy"],
      weaknesses: [],
      fixes: [],
      rationale: [],
      createdAt: new Date().toISOString(),
    });

    const revPromise = client.callTool({
      name: "await_review",
      arguments: { gate: "kit", timeoutSeconds: 5 },
    });
    const pending = await waitForPendingReview(reviews, "kit");
    await reviews.submitReview(pending.id, "approved");
    const kitRes = await revPromise;

    expect(kitRes.isError).toBeFalsy();
    const kitData = dataOf(kitRes);
    expect(kitData["approvedNodes"]).toEqual(["component:card"]);

    const listData = dataOf(
      await client.callTool({
        name: "scope_lock",
        arguments: { action: "list" },
      })
    );
    const cardNode = (
      listData["nodes"] as Array<{ id: string; state: string }>
    ).find((n) => n.id === "component:card");
    expect(cardNode?.state).toBe("approved");
  });
});
