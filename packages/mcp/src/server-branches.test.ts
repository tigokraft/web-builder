import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { GuardrailsFile, Review, TokensFile } from "@design-agent/rules";
import type { CaptureOptions, CaptureResult } from "./capture/index.js";
import { fakeDownloadFonts, fixtureCatalog } from "./fonts/fixtures.js";
import { HistoryStore } from "./history.js";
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

const completeTokens: TokensFile = {
  color: {
    text: { primary: { $value: "#000000", $type: "color" } },
    bg: { primary: { $value: "#ffffff", $type: "color" } },
  },
  font: {
    family: { body: { $value: "Inter", $type: "fontFamily" } },
    size: { body: { $value: "16px", $type: "dimension" } },
  },
  space: { "4": { $value: "4px", $type: "dimension" } },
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

function makeDistinctDirections() {
  return [
    {
      id: "swiss-cobalt",
      label: "Swiss Cobalt",
      rationale: "Crisp daylight grid with deep cobalt accent",
      probability: 0.5,
      tokens: {
        color: {
          bg: { primary: { $value: "#ffffff", $type: "color" } },
          text: { primary: { $value: "#111111", $type: "color" } },
          accent: { base: { $value: "#1d4ed8", $type: "color" } },
        },
        font: {
          family: {
            heading: { $value: "Inter", $type: "fontFamily" },
            body: { $value: "Inter", $type: "fontFamily" },
          },
          size: {
            body: { $value: "17px", $type: "dimension" },
            h1: { $value: "48px", $type: "dimension" },
          },
          weight: { heading: { $value: 500, $type: "fontWeight" } },
          lineHeight: { body: { $value: 1.5, $type: "number" } },
        },
        space: {
          "4": { $value: "4px", $type: "dimension" },
          "32": { $value: "32px", $type: "dimension" },
        },
        radius: { md: { $value: "2px", $type: "dimension" } },
        shadow: { sm: { $value: "none", $type: "shadow" } },
        border: { width: { $value: "1px", $type: "dimension" } },
        motion: {
          duration: { base: { $value: "120ms", $type: "duration" } },
          easing: { standard: { $value: "ease-out", $type: "cubicBezier" } },
        },
      },
    },
    {
      id: "editorial-warm",
      label: "Editorial Warm",
      rationale: "Warm paper canvas with serif hierarchy and crimson accent",
      probability: 0.35,
      tokens: {
        color: {
          bg: { primary: { $value: "#faf6f0", $type: "color" } },
          text: { primary: { $value: "#292524", $type: "color" } },
          accent: { base: { $value: "#b91c1c", $type: "color" } },
        },
        font: {
          family: {
            heading: { $value: "Fraunces", $type: "fontFamily" },
            body: { $value: "Lora", $type: "fontFamily" },
          },
          size: {
            body: { $value: "18px", $type: "dimension" },
            h1: { $value: "72px", $type: "dimension" },
          },
          weight: { heading: { $value: 700, $type: "fontWeight" } },
          lineHeight: { body: { $value: 1.65, $type: "number" } },
        },
        space: {
          "8": { $value: "8px", $type: "dimension" },
          "96": { $value: "96px", $type: "dimension" },
        },
        radius: { md: { $value: "12px", $type: "dimension" } },
        shadow: {
          sm: { $value: "0 4px 16px rgba(0, 0, 0, 0.08)", $type: "shadow" },
        },
        border: { width: { $value: "0px", $type: "dimension" } },
        motion: {
          duration: { base: { $value: "400ms", $type: "duration" } },
          easing: { standard: { $value: "ease-in-out", $type: "cubicBezier" } },
        },
      },
      artDirection: {
        version: 1 as const,
        meta: { posture: "editorial_print" as const },
      },
    },
    {
      id: "nocturne-mint",
      label: "Nocturne Mint",
      rationale: "High-contrast dark canvas with spring motion and mint accent",
      probability: 0.15,
      tokens: {
        color: {
          bg: { primary: { $value: "#0b101b", $type: "color" } },
          text: { primary: { $value: "#e2e8f0", $type: "color" } },
          accent: { base: { $value: "#10b981", $type: "color" } },
        },
        font: {
          family: {
            heading: { $value: "JetBrains Mono", $type: "fontFamily" },
            body: { $value: "IBM Plex Sans", $type: "fontFamily" },
          },
          size: {
            body: { $value: "15px", $type: "dimension" },
            h1: { $value: "36px", $type: "dimension" },
          },
          weight: { heading: { $value: 800, $type: "fontWeight" } },
          lineHeight: { body: { $value: 1.35, $type: "number" } },
        },
        space: {
          "6": { $value: "6px", $type: "dimension" },
          "64": { $value: "64px", $type: "dimension" },
        },
        radius: { md: { $value: "28px", $type: "dimension" } },
        shadow: {
          sm: { $value: "0 12px 32px rgba(0, 0, 0, 0.4)", $type: "shadow" },
        },
        border: { width: { $value: "2px", $type: "dimension" } },
        motion: {
          duration: { base: { $value: "650ms", $type: "duration" } },
          easing: {
            standard: {
              $value: "cubic-bezier(0.34, 1.56, 0.64, 1)",
              $type: "cubicBezier",
            },
          },
        },
      },
    },
  ];
}

describe("design-agent MCP server branch, decision, and triage tools", () => {
  let tempDir: string;
  let store: DesignStore;
  let reviews: ReviewService;
  let client: Client;
  let mockCapture: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-mcp-branches-test-")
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
    client = new Client({ name: "branches-test-client", version: "1.0.0" });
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

  it("branch_fork refuses three near-identical directions with branch-diversity issues and writes nothing", async () => {
    const baseTokens: TokensFile = {
      color: {
        bg: { primary: { $value: "#ffffff", $type: "color" } },
        text: { primary: { $value: "#111111", $type: "color" } },
        accent: { base: { $value: "#1d4ed8", $type: "color" } },
      },
      font: {
        family: { body: { $value: "Inter", $type: "fontFamily" } },
        size: { body: { $value: "16px", $type: "dimension" } },
      },
      space: { "4": { $value: "4px", $type: "dimension" } },
      radius: { md: { $value: "6px", $type: "dimension" } },
    };

    const res = await client.callTool({
      name: "branch_fork",
      arguments: {
        branches: [
          {
            id: "dir-a",
            label: "Dir A",
            rationale: "First blue direction",
            probability: 0.5,
            tokens: baseTokens,
          },
          {
            id: "dir-b",
            label: "Dir B",
            rationale: "Nearly identical blue direction",
            probability: 0.3,
            tokens: {
              ...baseTokens,
              color: {
                ...(baseTokens["color"] as Record<string, unknown>),
                accent: { base: { $value: "#1e4fd9", $type: "color" } },
              },
            },
          },
          {
            id: "dir-c",
            label: "Dir C",
            rationale: "Also nearly identical",
            probability: 0.2,
            tokens: {
              ...baseTokens,
              radius: { md: { $value: "7px", $type: "dimension" } },
            },
          },
        ],
      },
    });

    expect(res.isError).toBe(true);
    const data = dataOf(res);
    const issues = data["issues"] as Array<{ rule: string; message: string }>;
    expect(issues.length).toBeGreaterThanOrEqual(1);
    expect(issues.every((i) => i.rule === "branch-diversity")).toBe(true);
    expect(data["instruction"]).toContain(
      "Push the named traits apart (different accent hue or chroma, type scale, radius or density) and fork again."
    );
    expect(await store.readBranches()).toEqual([]);
    expect(await store.readTokens()).toBeNull();
  });

  it("branch_fork accepts three distinct directions, writes branch files, and does not touch tokens.json", async () => {
    const directions = makeDistinctDirections();
    const res = await client.callTool({
      name: "branch_fork",
      arguments: { branches: directions },
    });

    expect(res.isError).toBeFalsy();
    const text = textOf(res);
    expect(text).toContain("3 branches");
    expect(text).toContain("Branches view");

    const data = dataOf(res);
    expect(data["branches"]).toHaveLength(3);
    expect(data["diversity"]["score"]).toBeGreaterThanOrEqual(
      data["diversity"]["threshold"]
    );
    expect(data["warnings"]).toEqual([]);

    const savedBranches = await store.readBranches();
    expect(savedBranches.map((b) => b.meta.id).sort()).toEqual([
      "editorial-warm",
      "nocturne-mint",
      "swiss-cobalt",
    ]);
    const editorial = await store.readBranch("editorial-warm");
    expect(editorial?.artDirection?.meta.posture).toBe("editorial_print");
    expect(await store.readTokens()).toBeNull();
  });

  it("branch_fork refuses when branches exist without replace and replaces when replace is true", async () => {
    const directions = makeDistinctDirections();
    const first = await client.callTool({
      name: "branch_fork",
      arguments: { branches: directions },
    });
    expect(first.isError).toBeFalsy();

    const replacement = [
      directions[0]!,
      { ...directions[2]!, id: "fresh-mint", label: "Fresh Mint" },
    ];
    const refused = await client.callTool({
      name: "branch_fork",
      arguments: { branches: replacement },
    });
    expect(refused.isError).toBe(true);
    const refusedText = textOf(refused);
    expect(refusedText).toContain("swiss-cobalt");
    expect(refusedText).toContain("editorial-warm");
    expect(refusedText).toContain("nocturne-mint");

    const replaced = await client.callTool({
      name: "branch_fork",
      arguments: { branches: replacement, replace: true },
    });
    expect(replaced.isError).toBeFalsy();
    const afterBranches = await store.readBranches();
    expect(afterBranches.map((b) => b.meta.id).sort()).toEqual([
      "fresh-mint",
      "swiss-cobalt",
    ]);
  });

  it("branch_fork emits Verbalized Sampling warnings without refusing", async () => {
    const directions = makeDistinctDirections().map((d) => ({
      ...d,
      probability: 0.45,
    }));

    const res = await client.callTool({
      name: "branch_fork",
      arguments: { branches: directions },
    });
    expect(res.isError).toBeFalsy();
    const data = dataOf(res);
    const warnings = data["warnings"] as Array<{ rule: string }>;
    expect(warnings.map((w) => w.rule)).toContain("branch-probability-sum");
    expect(warnings.map((w) => w.rule)).toContain("branch-no-tail");
    expect(await store.readBranches()).toHaveLength(3);
  });

  it("branch_merge picks color from one branch and typography from another, writes tokens.json, records a DDR, removes branches, creates a checkpoint, and reports adjustments", async () => {
    await seedTokensAndCard();
    const directions = makeDistinctDirections();
    const forkRes = await client.callTool({
      name: "branch_fork",
      arguments: { branches: directions },
    });
    expect(forkRes.isError).toBeFalsy();

    const mergeRes = await client.callTool({
      name: "branch_merge",
      arguments: {
        picks: {
          color: "editorial-warm",
          typography: "swiss-cobalt",
        },
        artDirectionFrom: "editorial-warm",
        ddr: {
          title: "Combine warm palette with crisp Swiss typography",
          context: "User liked editorial palette warmth and Swiss type precision",
          decision: "Pick color from editorial-warm and typography from swiss-cobalt",
          alternatives: [
            {
              option: "Pure editorial-warm",
              whyRejected: "72px serif display scale overpowered compact cards",
            },
            {
              option: "Pure swiss-cobalt",
              whyRejected: "Cool blue accent felt too sterile for the brand",
            },
          ],
          consequences: ["Snap body line-height onto the 4px baseline grid"],
        },
      },
    });

    expect(mergeRes.isError).toBeFalsy();
    const data = dataOf(mergeRes);
    expect(data["sources"]["color"]).toBe("editorial-warm");
    expect(data["sources"]["typography"]).toBe("swiss-cobalt");
    expect(data["sources"]["spacing_grid"]).toBe("base");
    expect(Array.isArray(data["adjustments"])).toBe(true);
    expect((data["adjustments"] as Array<{ step: string }>).length).toBeGreaterThan(0);
    expect(typeof data["decisionId"]).toBe("string");
    expect((data["decisionId"] as string).startsWith("ddr-")).toBe(true);
    expect(typeof data["checkpointId"]).toBe("string");
    const changedNodes = data["changed"] as string[];
    expect(changedNodes.some((id) => id.startsWith("tokens:color."))).toBe(true);
    expect(changedNodes.some((id) => id.startsWith("tokens:font."))).toBe(true);

    const writtenTokens = (await store.readTokens()) as Record<string, any>;
    expect(writtenTokens["color"]["accent"]["base"]["$value"]).toBe("#b91c1c");
    expect(writtenTokens["font"]["family"]["body"]["$value"]).toBe("Inter");

    const writtenArtDirection = await store.readArtDirection();
    expect(writtenArtDirection?.meta.posture).toBe("editorial_print");

    const decisions = await store.readDecisions();
    expect(decisions.decisions).toHaveLength(1);
    expect(decisions.decisions[0]?.id).toBe(data["decisionId"]);
    expect(decisions.decisions[0]?.alternatives).toHaveLength(2);
    const decisionNodes = decisions.decisions[0]?.nodes ?? [];
    expect(decisionNodes.some((id) => id.startsWith("tokens:color."))).toBe(true);
    expect(decisionNodes.some((id) => id.startsWith("tokens:font."))).toBe(true);

    expect(await store.readBranches()).toEqual([]);

    const history = new HistoryStore(store.designDir);
    const manifests = await history.list();
    expect(manifests.some((m) => m.id === data["checkpointId"])).toBe(true);
  });

  it("branch_merge refuses with a DDR of one alternative before writing", async () => {
    await seedTokensAndCard();
    await client.callTool({
      name: "branch_fork",
      arguments: { branches: makeDistinctDirections() },
    });

    const tokensBefore = await store.readTokens();
    const res = await client.callTool({
      name: "branch_merge",
      arguments: {
        picks: { color: "editorial-warm" },
        ddr: {
          title: "Incomplete DDR",
          context: "Testing refusal",
          decision: "Use editorial colors",
          alternatives: [
            {
              option: "Only one alternative",
              whyRejected: "Not enough alternatives",
            },
          ],
        },
      },
    });

    expect(res.isError).toBe(true);
    expect(await store.readTokens()).toEqual(tokensBefore);
    expect((await store.readDecisions()).decisions).toEqual([]);
    expect(await store.readBranches()).toHaveLength(3);
  });

  it("branch_merge refuses when a locked node is touched and succeeds with unlockApproved", async () => {
    await seedTokensAndCard();
    await client.callTool({
      name: "scope_lock",
      arguments: {
        action: "lock",
        ids: ["component:card"],
        reason: "Lock card before branch merge",
      },
    });
    await client.callTool({
      name: "branch_fork",
      arguments: { branches: makeDistinctDirections() },
    });

    const tokensBefore = await store.readTokens();
    const mergeArgs = {
      picks: {
        color: "editorial-warm",
        typography: "swiss-cobalt",
      },
      ddr: {
        title: "Merge into locked card tokens",
        context: "Testing lock protection",
        decision: "Apply warm colors and Swiss type",
        alternatives: [
          { option: "Keep base", whyRejected: "Base palette lacks contrast" },
          { option: "Nocturne mint", whyRejected: "Dark mode not selected" },
        ],
      },
    };

    const refused = await client.callTool({
      name: "branch_merge",
      arguments: mergeArgs,
    });
    expect(refused.isError).toBe(true);
    expect(dataOf(refused)["issues"]).toEqual([
      expect.objectContaining({
        rule: "locked-node",
        severity: "error",
        path: "state.nodes.component:card",
      }),
    ]);
    expect(await store.readTokens()).toEqual(tokensBefore);
    expect(await store.readBranches()).toHaveLength(3);

    const approved = await client.callTool({
      name: "branch_merge",
      arguments: { ...mergeArgs, unlockApproved: true },
    });
    expect(approved.isError).toBeFalsy();
    const approvedData = dataOf(approved);
    expect(approvedData["unlocked"]).toContain("component:card");
    const updatedTokens = (await store.readTokens()) as Record<string, any>;
    expect(updatedTokens["color"]["accent"]["base"]["$value"]).toBe("#b91c1c");
    expect(await store.readBranches()).toEqual([]);
  });

  it("branch_discard removes one specified id and reports unknown ids", async () => {
    await client.callTool({
      name: "branch_fork",
      arguments: { branches: makeDistinctDirections() },
    });

    const res = await client.callTool({
      name: "branch_discard",
      arguments: { ids: ["nocturne-mint", "does-not-exist"] },
    });
    expect(res.isError).toBeFalsy();
    const data = dataOf(res);
    expect(data["removed"]).toEqual(["nocturne-mint"]);
    expect(data["unknown"]).toEqual(["does-not-exist"]);

    const remaining = await store.readBranches();
    expect(remaining.map((b) => b.meta.id).sort()).toEqual([
      "editorial-warm",
      "swiss-cobalt",
    ]);
  });

  it("decision_record succeeds, refuses duplicate alternatives, and handles supersedes", async () => {
    const first = await client.callTool({
      name: "decision_record",
      arguments: {
        title: "Primary accent hue",
        context: "Need accessible interactive color on white canvas",
        decision: "Use cobalt #1d4ed8",
        alternatives: [
          { option: "Amber gold", whyRejected: "Low APCA contrast on white" },
          { option: "Emerald green", whyRejected: "Reserved for success states" },
        ],
        nodes: ["tokens"],
      },
    });
    expect(first.isError).toBeFalsy();
    const firstData = dataOf(first);
    const firstId = firstData["id"] as string;
    expect(firstId.startsWith("ddr-")).toBe(true);

    const dupRes = await client.callTool({
      name: "decision_record",
      arguments: {
        title: "Duplicate test",
        context: "Testing duplicate alternative refusal",
        decision: "Keep cobalt",
        alternatives: [
          { option: "Amber Gold", whyRejected: "Reason 1" },
          { option: " amber gold ", whyRejected: "Reason 2" },
        ],
      },
    });
    expect(dupRes.isError).toBe(true);
    expect(textOf(dupRes)).toContain("Rejected alternatives must be distinct");
    expect((await store.readDecisions()).decisions).toHaveLength(1);

    const badSupersede = await client.callTool({
      name: "decision_record",
      arguments: {
        title: "Bad supersede",
        context: "Testing unknown supersedes id",
        decision: "Switch to slate",
        alternatives: [
          { option: "Option A", whyRejected: "Too bright" },
          { option: "Option B", whyRejected: "Too muted" },
        ],
        supersedes: "ddr-unknown",
      },
    });
    expect(badSupersede.isError).toBe(true);
    expect((await store.readDecisions()).decisions).toHaveLength(1);

    const second = await client.callTool({
      name: "decision_record",
      arguments: {
        title: "Refine primary accent hue",
        context: "User requested slightly warmer cobalt",
        decision: "Use #1e40af",
        alternatives: [
          { option: "Keep #1d4ed8", whyRejected: "Too electric under warm paper" },
          { option: "Switch to crimson", whyRejected: "Too aggressive for neutral UI" },
        ],
        supersedes: firstId,
      },
    });
    expect(second.isError).toBeFalsy();
    const secondId = dataOf(second)["id"] as string;

    const decisions = await store.readDecisions();
    expect(decisions.decisions).toHaveLength(2);
    const oldRec = decisions.decisions.find((d) => d.id === firstId);
    const newRec = decisions.decisions.find((d) => d.id === secondId);
    expect(oldRec?.status).toBe("superseded");
    expect(oldRec?.supersededBy).toBe(secondId);
    expect(newRec?.status).toBe("accepted");
  });

  it("get_feedback orders comments by triage (do, try, consider, untriaged) and reports triageCounts", async () => {
    const openUntriaged = await reviews.addComment({
      target: { kind: "token", id: "color.bg" },
      body: "Open untriaged comment",
    });
    const openConsider = await reviews.addComment({
      target: { kind: "token", id: "color.text" },
      body: "Open consider comment",
    });
    const openDoFirst = await reviews.addComment({
      target: { kind: "token", id: "space.4" },
      body: "Open do comment 1",
    });
    const openTry = await reviews.addComment({
      target: { kind: "token", id: "radius.md" },
      body: "Open try comment",
    });
    const openDoSecond = await reviews.addComment({
      target: { kind: "token", id: "font.size.body" },
      body: "Open do comment 2",
    });

    const rev = await reviews.requestReview("tokens");
    await reviews.submitReview(rev.id, "changes");

    const unsentUntriaged = await reviews.addComment({
      target: { kind: "component", id: "card" },
      body: "Unsent untriaged",
    });
    const unsentTry = await reviews.addComment({
      target: { kind: "component", id: "card" },
      body: "Unsent try",
    });
    const unsentDo = await reviews.addComment({
      target: { kind: "component", id: "card" },
      body: "Unsent do",
    });

    await reviews.updateComment(openConsider.id, { triage: "consider" });
    await reviews.updateComment(openDoFirst.id, { triage: "do" });
    await reviews.updateComment(openTry.id, { triage: "try" });
    await reviews.updateComment(openDoSecond.id, { triage: "do" });
    await reviews.updateComment(unsentTry.id, { triage: "try" });
    await reviews.updateComment(unsentDo.id, { triage: "do" });

    const res = await client.callTool({
      name: "get_feedback",
      arguments: {},
    });
    expect(res.isError).toBeFalsy();
    const text = textOf(res);
    expect(text).toContain("Triage: 3 do, 2 try, 1 consider, 2 untriaged.");

    const data = dataOf(res);
    expect((data["open"] as Array<{ id: string }>).map((c) => c.id)).toEqual([
      openDoFirst.id,
      openDoSecond.id,
      openTry.id,
      openConsider.id,
      openUntriaged.id,
    ]);
    expect((data["unsent"] as Array<{ id: string }>).map((c) => c.id)).toEqual([
      unsentDo.id,
      unsentTry.id,
      unsentUntriaged.id,
    ]);
    expect(data["triageCounts"]).toEqual({
      do: 3,
      try: 2,
      consider: 1,
      untriaged: 2,
    });
  });
});
