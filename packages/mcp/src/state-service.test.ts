import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { HistoryStore } from "./history.js";
import { DesignStateService, sha256Hex, snapshotFromFiles } from "./state-service.js";
import { DesignStore } from "./storage.js";

async function writeDesignFile(
  designDir: string,
  relPath: string,
  content: string
): Promise<void> {
  const fullPath = path.join(designDir, ...relPath.split("/"));
  await fsPromises.mkdir(path.dirname(fullPath), { recursive: true });
  await fsPromises.writeFile(fullPath, content, "utf-8");
}

function makeTokensJson(accentHex: string): string {
  return JSON.stringify(
    {
      color: {
        accent: {
          "500": { $value: accentHex, $type: "color" },
        },
        text: {
          default: { $value: "#111827", $type: "color" },
        },
      },
    },
    null,
    2
  );
}

describe("DesignStateService", () => {
  let tempRoot: string;
  let store: DesignStore;
  let history: HistoryStore;
  let service: DesignStateService;
  let tick: number;

  beforeEach(async () => {
    tempRoot = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-state-service-test-")
    );
    store = new DesignStore(tempRoot);
    history = new HistoryStore(store.designDir);
    tick = 0;
    service = new DesignStateService(store, history, () => {
      const sec = String(tick++).padStart(2, "0");
      return `2026-06-01T12:00:${sec}.000Z`;
    });

    await writeDesignFile(
      store.designDir,
      "guardrails.json",
      JSON.stringify({ version: 1 }, null, 2)
    );
    await writeDesignFile(
      store.designDir,
      "tokens.json",
      makeTokensJson("#2563eb")
    );
    await writeDesignFile(
      store.designDir,
      "components.json",
      JSON.stringify(
        {
          components: [
            {
              id: "button",
              name: "Button",
              description: "Primary button",
              variants: ["primary"],
              states: ["default", "hover"],
              tokens: ["color.accent.500"],
              html: `<button style="background: var(--color-accent-500)">Go</button>`,
            },
          ],
        },
        null,
        2
      )
    );
    await writeDesignFile(
      store.designDir,
      "screens/home.json",
      JSON.stringify(
        {
          id: "home",
          name: "Home",
          components: ["button"],
          html: [
            `<main style="color: var(--color-text-default)">`,
            `<section data-section="hero"><h1>Welcome</h1></section>`,
            `<section data-section="cta" style="border-color: var(--color-accent-500)">Start</section>`,
            `</main>`,
          ].join(""),
        },
        null,
        2
      )
    );
    await writeDesignFile(
      store.designDir,
      "screens/settings.json",
      JSON.stringify(
        {
          id: "settings",
          name: "Settings",
          components: [],
          html: `<main style="color: var(--color-text-default)">Settings</main>`,
        },
        null,
        2
      )
    );
  });

  afterEach(async () => {
    await fsPromises.rm(tempRoot, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    });
  });

  it("snapshotFromFiles skips invalid JSON, non-object tokens, invalid components, and nested screen paths", () => {
    const snap = snapshotFromFiles({
      "guardrails.json": "{not valid json",
      "fonts.json": "{broken",
      "tokens.json": "[1, 2, 3]",
      "components.json": JSON.stringify({
        components: [
          null,
          { name: "missing-id" },
          { id: "badge" },
        ],
      }),
      "screens/broken.json": "{bad",
      "screens/missing-html.json": JSON.stringify({ id: "nope" }),
      "screens/nested/sub.json": JSON.stringify({ id: "sub", html: "<p>sub</p>" }),
      "screens/ok.json": JSON.stringify({ id: "ok", html: "<main>ok</main>" }),
    });

    expect(snap.direction).toBeNull();
    expect(snap.fonts).toBeNull();
    expect(snap.tokens).toBeNull();
    expect(snap.components).toHaveLength(1);
    expect(snap.components[0]?.id).toBe("badge");
    expect(snap.components[0]?.tokens).toEqual([]);
    expect(snap.screens).toEqual([
      { id: "ok", html: "<main>ok</main>", components: [] },
    ]);

    const invalidCompSnap = snapshotFromFiles({
      "guardrails.json": JSON.stringify({ version: 1 }),
      "art-direction.json": "{bad",
      "landing.json": JSON.stringify({ kind: "software" }),
      "tokens.json": "{bad",
      "components.json": "{bad",
    });
    expect(invalidCompSnap.direction).toEqual({
      guardrails: { version: 1 },
      artDirection: null,
      landing: { kind: "software" },
    });
    expect(invalidCompSnap.tokens).toBeNull();
    expect(invalidCompSnap.components).toEqual([]);
    expect(sha256Hex("abc")).toHaveLength(64);
  });

  it("readState returns null when missing and throws naming state.json when invalid", async () => {
    expect(await service.readState()).toBeNull();

    await writeDesignFile(store.designDir, "state.json", "{not valid json");
    await expect(service.readState()).rejects.toThrow(/state\.json/);

    await writeDesignFile(
      store.designDir,
      "state.json",
      JSON.stringify({ version: 99, nodes: {} })
    );
    await expect(service.readState()).rejects.toThrow(/state\.json/);
  });

  it("sync creates state.json with all nodes draft and a second sync does not rewrite", async () => {
    const first = await service.sync();
    expect(first.added).toEqual([
      "component:button",
      "direction",
      "screen:home",
      "screen:settings",
      "section:home#cta",
      "section:home#hero",
      "tokens:color.accent",
      "tokens:color.text",
    ]);

    const statePath = path.join(store.designDir, "state.json");
    const raw1 = await fsPromises.readFile(statePath, "utf-8");
    expect(raw1.endsWith("\n")).toBe(true);
    const stat1 = await fsPromises.stat(statePath);

    const parsed = await service.readState();
    expect(parsed).not.toBeNull();
    for (const node of Object.values(parsed!.nodes)) {
      expect(node.state).toBe("draft");
    }

    await new Promise((resolve) => setTimeout(resolve, 25));

    const second = await service.sync();
    expect(second.added).toEqual([]);
    expect(second.changed).toEqual([]);
    expect(second.stale).toEqual([]);
    expect(second.removed).toEqual([]);

    const stat2 = await fsPromises.stat(statePath);
    const raw2 = await fsPromises.readFile(statePath, "utf-8");
    expect(raw2).toBe(raw1);
    expect(stat2.mtimeMs).toBe(stat1.mtimeMs);
  });

  it("impactOf reports changed token group, lockedImpact only for locked nodes, and lockedRefusal text", async () => {
    const newTokens = makeTokensJson("#dc2626");

    const unlockedImpact = await service.impactOf({ "tokens.json": newTokens });
    expect(unlockedImpact.changed).toEqual(["tokens:color.accent"]);
    expect(unlockedImpact.lockedImpact).toEqual([]);
    expect(service.lockedRefusal(unlockedImpact)).toBeNull();

    await service.lock(["component:button"], "Approved CTA color", "user");

    const lockedComponentImpact = await service.impactOf({
      "tokens.json": newTokens,
    });
    expect(lockedComponentImpact.changed).toEqual(["tokens:color.accent"]);
    expect(lockedComponentImpact.lockedImpact).toEqual(["component:button"]);

    const refusal = service.lockedRefusal(lockedComponentImpact);
    expect(refusal).not.toBeNull();
    expect(refusal).toContain("Refused: this change touches locked nodes: component:button");
    expect(refusal).toContain("Ask the user");
    expect(refusal).toContain("patch_scoped");
    expect(refusal).toContain("unlockApproved");
    expect(refusal).toContain("scope_lock");
    expect(refusal).toContain("unlock");

    // Locking a dependent section adds it to lockedImpact while unlocked sections stay excluded.
    await service.lock(["section:home#cta"], "Approved CTA section", "user");
    const multiLockedImpact = await service.impactOf({
      "tokens.json": newTokens,
    });
    expect(multiLockedImpact.lockedImpact).toEqual([
      "component:button",
      "section:home#cta",
    ]);
  });

  it("locking screen:home expands to its sections, unknown ids throw, and unlock round-trips", async () => {
    await expect(
      service.lock(["component:missing"], "bad", "user")
    ).rejects.toThrow(/component:missing/);
    await expect(
      service.unlock(["screen:missing"])
    ).rejects.toThrow(/screen:missing/);

    const lockResult = await service.lock(["screen:home"], "Freeze home", "user");
    expect(lockResult.ids).toEqual([
      "screen:home",
      "section:home#cta",
      "section:home#hero",
    ]);

    const lockCheckpoint = await history.read(lockResult.checkpointId);
    expect(lockCheckpoint.reason).toBe("auto-before-lock");
    expect(lockCheckpoint.label).toContain("lock");
    expect(lockCheckpoint.label).toContain("screen:home");

    const lockedNodes = await service.nodes();
    const byId = new Map(lockedNodes.map((n) => [n.id, n]));
    for (const id of ["screen:home", "section:home#cta", "section:home#hero"]) {
      const node = byId.get(id);
      expect(node?.state).toBe("approved_locked");
      expect(node?.lock).toEqual({
        at: expect.any(String),
        reason: "Freeze home",
        by: "user",
      });
    }
    expect(byId.get("screen:settings")?.state).toBe("draft");

    const unlockResult = await service.unlock(["screen:home"]);
    expect(unlockResult.ids).toEqual([
      "screen:home",
      "section:home#cta",
      "section:home#hero",
    ]);

    const unlockCheckpoint = await history.read(unlockResult.checkpointId);
    expect(unlockCheckpoint.reason).toBe("auto-before-lock");
    expect(unlockCheckpoint.label).toContain("unlock");
    expect(unlockCheckpoint.label).toContain("screen:home");

    const unlockedNodes = await service.nodes();
    const unlockedById = new Map(unlockedNodes.map((n) => [n.id, n]));
    for (const id of ["screen:home", "section:home#cta", "section:home#hero"]) {
      const node = unlockedById.get(id);
      expect(node?.state).toBe("approved");
      expect(node?.lock).toBeUndefined();
    }
  });

  it("approveGate tokens moves token groups to approved and leaves components draft, and markGateInReview marks in_review", async () => {
    const reviewed = await service.markGateInReview("tokens");
    expect(reviewed).toEqual(["tokens:color.accent", "tokens:color.text"]);

    let nodesMap = new Map((await service.nodes()).map((n) => [n.id, n]));
    expect(nodesMap.get("tokens:color.accent")?.state).toBe("in_review");
    expect(nodesMap.get("tokens:color.text")?.state).toBe("in_review");
    expect(nodesMap.get("component:button")?.state).toBe("draft");

    const approved = await service.approveGate("tokens");
    expect(approved).toEqual(["tokens:color.accent", "tokens:color.text"]);

    nodesMap = new Map((await service.nodes()).map((n) => [n.id, n]));
    expect(nodesMap.get("tokens:color.accent")?.state).toBe("approved");
    expect(nodesMap.get("tokens:color.text")?.state).toBe("approved");
    expect(nodesMap.get("component:button")?.state).toBe("draft");
    expect(nodesMap.get("direction")?.state).toBe("draft");

    const kitInReview = await service.markGateInReview("kit");
    expect(kitInReview).toEqual(["component:button"]);
    nodesMap = new Map((await service.nodes()).map((n) => [n.id, n]));
    expect(nodesMap.get("component:button")?.state).toBe("in_review");
  });

  it("impactOfFilesSnapshot detects locked impact against an older snapshot and ignores state.json", async () => {
    const baseline = await history.checkpoint({
      label: "Baseline",
      reason: "manual",
    });

    await writeDesignFile(
      store.designDir,
      "tokens.json",
      makeTokensJson("#16a34a")
    );
    await service.sync();
    await service.lock(["component:button"], "Lock updated button", "user");

    const olderFiles = await history.readFiles(baseline.manifest.id);
    const snapshotImpact = await service.impactOfFilesSnapshot({
      ...olderFiles,
      "state.json": '{"version":1,"nodes":{},"proposals":[]}',
    });
    expect(snapshotImpact.changed).toEqual(["tokens:color.accent"]);
    expect(snapshotImpact.lockedImpact).toEqual(["component:button"]);
  });

  it("rollback excluding state.json lists state.json as unchanged and preserves locks", async () => {
    const baseline = await history.checkpoint({
      label: "Baseline",
      reason: "manual",
    });

    await writeDesignFile(
      store.designDir,
      "tokens.json",
      makeTokensJson("#16a34a")
    );
    await service.lock(["component:button"], "Keep lock across rollback", "user");
    const stateBeforeRollback = await fsPromises.readFile(
      path.join(store.designDir, "state.json"),
      "utf-8"
    );

    const plan = await history.planRestore(baseline.manifest.id, {
      exclude: ["state.json"],
    });
    expect(plan.write).toEqual(["tokens.json"]);
    expect(plan.remove).toEqual([]);
    expect(plan.unchanged).toContain("state.json");

    const restored = await history.restore(baseline.manifest.id, {
      exclude: ["state.json"],
    });
    expect(restored).toEqual(plan);

    const stateAfterRollback = await fsPromises.readFile(
      path.join(store.designDir, "state.json"),
      "utf-8"
    );
    expect(stateAfterRollback).toBe(stateBeforeRollback);
    expect(
      await fsPromises.readFile(path.join(store.designDir, "tokens.json"), "utf-8")
    ).toBe(makeTokensJson("#2563eb"));
  });

  it("addProposal, getProposal, markProposalApplied, and dismissProposal manage proposals and validate distinctness and targets", async () => {
    await expect(
      service.addProposal({
        feedback: "Fix button",
        hypotheses: [
          {
            statement: "Too small",
            predicts: "Bigger button",
            evidence: ["c-1"],
            targets: ["component:missing"],
          },
          {
            statement: "Wrong color",
            predicts: "Better contrast",
            evidence: ["c-1"],
            targets: ["tokens:color.accent"],
          },
        ],
      })
    ).rejects.toThrow(/component:missing/);

    await expect(
      service.addProposal({
        feedback: "Fix button",
        hypotheses: [
          {
            statement: "  Too Quiet  ",
            predicts: "P1",
            evidence: ["c-1"],
            targets: ["component:button"],
          },
          {
            statement: "too quiet",
            predicts: "P2",
            evidence: ["c-1"],
            targets: ["tokens:color.accent"],
          },
        ],
      })
    ).rejects.toThrow(/distinct/i);

    await expect(
      service.addProposal({
        feedback: "Fix button",
        hypotheses: [
          {
            statement: "H1",
            predicts: "P1",
            evidence: ["c-1"],
            targets: ["component:button", "tokens:color.accent"],
          },
          {
            statement: "H2",
            predicts: "P2",
            evidence: ["c-1"],
            targets: ["tokens:color.accent", "component:button"],
          },
        ],
      })
    ).rejects.toThrow(/distinct/i);

    await service.lock(["section:home#cta"], "Lock CTA", "user");

    const proposal = await service.addProposal({
      feedback: "Accent feels weak",
      commentIds: ["c-1"],
      hypotheses: [
        {
          statement: "Accent color lacks contrast",
          predicts: "Darkening accent raises contrast",
          evidence: ["comment:c-1"],
          targets: ["tokens:color.accent"],
        },
        {
          statement: "Home screen layout hides CTA",
          predicts: "Restructuring home surfaces CTA",
          evidence: ["comment:c-1"],
          targets: ["screen:home"],
        },
      ],
    });

    expect(proposal.id).toMatch(/^prop-\d{8}T\d{9}Z-[0-9a-f]{6}$/);
    expect(proposal.status).toBe("pending");
    expect(proposal.hypotheses[0]?.blastRadius).toEqual([
      "component:button",
      "screen:home",
      "section:home#cta",
      "section:home#hero",
      "tokens:color.accent",
    ]);
    expect(proposal.hypotheses[0]?.lockedImpact).toEqual(["section:home#cta"]);
    expect(proposal.hypotheses[1]?.blastRadius).toEqual([
      "screen:home",
      "section:home#cta",
      "section:home#hero",
    ]);

    expect(await service.getProposal(proposal.id)).toEqual(proposal);
    expect(await service.getProposal("prop-missing")).toBeNull();

    const applied = await service.markProposalApplied(
      proposal.id,
      0,
      "Go with the darker accent"
    );
    expect(applied.status).toBe("applied");
    expect(applied.chosen).toBe(0);
    expect(applied.confirmation?.quote).toBe("Go with the darker accent");
    expect(typeof applied.appliedAt).toBe("string");

    await expect(
      service.markProposalApplied(proposal.id, 0, "Again")
    ).rejects.toThrow(/applied/);

    const second = await service.addProposal({
      feedback: "Another check",
      hypotheses: [
        {
          statement: "One",
          predicts: "P1",
          evidence: ["c-2"],
          targets: ["component:button"],
        },
        {
          statement: "Two",
          predicts: "P2",
          evidence: ["c-2"],
          targets: ["screen:settings"],
        },
      ],
    });
    const dismissed = await service.dismissProposal(second.id);
    expect(dismissed.status).toBe("dismissed");
  });
});
