import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type {
  ArtDirectionFile,
  CommentsFile,
  Component,
  DecisionRecord,
  GuardrailsFile,
  Inspiration,
  LandingDeal,
  ProjectFile,
  TokensFile,
} from "@design-agent/rules";
import { DesignStore, deriveKind, type DesignBranch, type Screen } from "./storage.js";

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 3000,
  intervalMs = 25
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  if (await predicate()) {
    return;
  }
  throw new Error(`Timed out waiting for predicate after ${timeoutMs}ms`);
}

describe("DesignStore", () => {
  let tempDir: string;
  let store: DesignStore;

  beforeEach(async () => {
    tempDir = await fsPromises.mkdtemp(
      path.join(os.tmpdir(), "design-agent-store-test-")
    );
    store = new DesignStore(tempDir);
  });

  afterEach(async () => {
    await fsPromises.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  it("returns default values when files are missing", async () => {
    expect(await store.readProject()).toBeNull();
    expect(await store.readTokens()).toBeNull();
    expect(await store.readComponents()).toEqual({ components: [] });
    expect(await store.readComments()).toEqual({ comments: [], reviews: [] });
    expect(await store.readScreens()).toEqual([]);
    expect(await store.readLanding()).toBeNull();
    expect(await store.readArtDirection()).toBeNull();
    expect(await store.readEffectiveGuardrails()).toBeNull();
  });

  it("storage round-trips every file", async () => {
    // 1. ProjectFile
    const project: ProjectFile = {
      name: "Test Project",
      platforms: ["web", "ios"],
      stage: "tokens",
      inspiration: [
        {
          id: "insp-1",
          kind: "url",
          source: "https://design.test",
          traits: ["clean", "minimal"],
        },
      ],
    };
    await store.writeProject(project);
    expect(await store.readProject()).toEqual(project);

    // 2. TokensFile
    const tokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "oklch(0.1776 0 0)",
            $type: "color",
            $extensions: {
              "design-agent": {
                modes: {
                  dark: "oklch(0.9702 0 0)",
                },
              },
            },
          },
        },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
    };
    await store.writeTokens(tokens);
    expect(await store.readTokens()).toEqual(tokens);

    // 3. ComponentsFile via upsertComponent
    const comp: Component = {
      id: "btn-primary",
      name: "Primary Button",
      description: "Default action button",
      variants: ["filled"],
      states: ["default", "hover"],
      tokens: ["color.text.primary", "space.4"],
      html: "<style>:focus-visible { outline: 2px solid; } :hover { opacity: 0.8; }</style><button class=\"btn\">Action</button>",
    };
    await store.upsertComponent(comp);
    expect(await store.readComponents()).toEqual({ components: [comp] });

    // 4. Screens
    const screen1: Screen = {
      id: "screen-home",
      name: "Home",
      description: "Home view",
      html: "<main>Home</main>",
      components: ["btn-primary"],
    };
    const screen2: Screen = {
      id: "screen-about",
      name: "About",
      html: "<main>About</main>",
      components: [],
    };
    await store.upsertScreen(screen1);
    await store.upsertScreen(screen2);
    // Should be sorted by name: "About" before "Home"
    const screens = await store.readScreens();
    expect(screens).toEqual([screen2, screen1]);

    // 5. CommentsFile
    const comments: CommentsFile = {
      comments: [
        {
          id: "comm-1",
          target: { kind: "token", id: "color.text.primary" },
          author: "user",
          body: "Great contrast",
          createdAt: "2026-10-26T12:00:00Z",
          resolved: false,
        },
      ],
      reviews: [
        {
          id: "rev-1",
          gate: "tokens",
          status: "pending",
          requestedAt: "2026-10-26T12:00:00Z",
        },
      ],
    };
    await store.writeComments(comments);
    expect(await store.readComments()).toEqual(comments);

    // 5. LandingDeal
    const deal: LandingDeal = {
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "bar-left",
        footer: "columns",
        close: "action-band",
        rhythm: "alternating",
        button: "solid-pill",
      },
      vetoes: [
        {
          part: "button",
          option: "solid-square",
          reason: "Radius conflict",
          at: "2026-11-19T10:00:00.000Z",
        },
      ],
      dealtAt: "2026-11-19T10:00:00.000Z",
    };
    await store.writeLanding(deal);
    expect(await store.readLanding()).toEqual(deal);

    // 6. ArtDirectionFile
    const artDirection: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss", metaphor: "Swiss grid poster" },
      notes: ["Strict alignment"],
    };
    await store.writeArtDirection(artDirection);
    expect(await store.readArtDirection()).toEqual(artDirection);
  });

  it("readEffectiveGuardrails passes guardrails through when art-direction.json is absent and compiles when present", async () => {
    expect(await store.readEffectiveGuardrails()).toBeNull();

    const rawGuardrails: GuardrailsFile = {
      version: 1,
      color: { maxAccents: 2 },
    };
    await store.writeGuardrails(rawGuardrails);
    expect(await store.readEffectiveGuardrails()).toEqual(rawGuardrails);

    const artDirection: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };
    await store.writeArtDirection(artDirection);

    const compiledWithExplicit = await store.readEffectiveGuardrails();
    expect(compiledWithExplicit).not.toBeNull();
    expect(compiledWithExplicit?.fonts?.maxFamilies).toBe(1);
    expect(compiledWithExplicit?.color?.maxAccents).toBe(2);

    await fsPromises.rm(path.join(store.designDir, "guardrails.json"));
    const compiledWithoutRaw = await store.readEffectiveGuardrails();
    expect(compiledWithoutRaw).not.toBeNull();
    expect(compiledWithoutRaw?.version).toBe(1);
    expect(compiledWithoutRaw?.fonts?.maxFamilies).toBe(1);
    expect(compiledWithoutRaw?.color?.maxAccents).toBe(1);
  });

  it("rejects an invalid project", async () => {
    // Missing required fields
    await expect(store.writeProject({} as unknown as ProjectFile)).rejects.toThrow(
      /Validation failed/
    );

    // Invalid platform type and empty platforms array
    await expect(
      store.writeProject({
        name: "Broken",
        platforms: [] as unknown as ["web"],
        stage: "brief",
        inspiration: [],
      })
    ).rejects.toThrow(/Validation failed: platforms/);
  });

  it("upsert replaces by id", async () => {
    // Upsert component replacement
    const compA: Component = {
      id: "input-text",
      name: "Text Input",
      description: "Single line input",
      variants: ["default"],
      states: ["active"],
      tokens: [],
      html: "<input />",
    };
    await store.upsertComponent(compA);

    const compB: Component = {
      id: "card",
      name: "Card",
      description: "Content card",
      variants: [],
      states: [],
      tokens: [],
      html: "<div>Card</div>",
    };
    await store.upsertComponent(compB);

    const initial = await store.readComponents();
    expect(initial.components).toHaveLength(2);

    const compAUpdated: Component = {
      ...compA,
      name: "Updated Text Input",
      description: "Revised single line input",
    };
    await store.upsertComponent(compAUpdated);

    const afterUpsert = await store.readComponents();
    expect(afterUpsert.components).toHaveLength(2);
    const foundComp = afterUpsert.components.find((c) => c.id === "input-text");
    expect(foundComp?.name).toBe("Updated Text Input");

    // Remove component
    await store.removeComponent("card");
    const afterRemove = await store.readComponents();
    expect(afterRemove.components).toHaveLength(1);
    expect(afterRemove.components[0]?.id).toBe("input-text");

    // Upsert screen replacement
    const screenA: Screen = {
      id: "dashboard",
      name: "Dashboard",
      html: "<div>Dash v1</div>",
      components: [],
    };
    await store.upsertScreen(screenA);

    const screenAUpdated: Screen = {
      id: "dashboard",
      name: "Dashboard V2",
      html: "<div>Dash v2</div>",
      components: ["input-text"],
    };
    await store.upsertScreen(screenAUpdated);

    const screens = await store.readScreens();
    expect(screens).toHaveLength(1);
    expect(screens[0]?.name).toBe("Dashboard V2");
    expect(screens[0]?.html).toBe("<div>Dash v2</div>");
  });

  it("removeScreen deletes the screen file and its critiques while keeping others", async () => {
    const screen1: Screen = {
      id: "screen-1",
      name: "Screen 1",
      html: "<main>Screen 1</main>",
      components: [],
    };
    const screen2: Screen = {
      id: "screen-2",
      name: "Screen 2",
      html: "<main>Screen 2</main>",
      components: [],
    };
    await store.upsertScreen(screen1);
    await store.upsertScreen(screen2);

    const checklist = Array.from({ length: 10 }, (_, i) => ({
      id: `check-${i + 1}`,
      pass: true,
      evidence: `Evidence ${i + 1}`,
    }));

    await store.writeCritiques({
      critiques: [
        {
          target: { kind: "kit", id: "kit" },
          hash: "kit-hash",
          checklist,
          strengths: [],
          weaknesses: [],
          fixes: [],
          rationale: [],
          createdAt: new Date().toISOString(),
        },
        {
          target: { kind: "screen", id: "screen-1" },
          hash: "hash-1",
          checklist,
          strengths: [],
          weaknesses: [],
          fixes: [],
          rationale: [],
          createdAt: new Date().toISOString(),
        },
        {
          target: { kind: "screen", id: "screen-2" },
          hash: "hash-2",
          checklist,
          strengths: [],
          weaknesses: [],
          fixes: [],
          rationale: [],
          createdAt: new Date().toISOString(),
        },
      ],
    });

    const removed = await store.removeScreen("screen-1");
    expect(removed).toBe(true);

    const screens = await store.readScreens();
    expect(screens).toEqual([screen2]);

    const critiques = await store.readCritiques();
    expect(critiques.critiques).toHaveLength(2);
    expect(
      critiques.critiques.some(
        (c) => c.target.kind === "screen" && c.target.id === "screen-1"
      )
    ).toBe(false);
    expect(
      critiques.critiques.some(
        (c) => c.target.kind === "kit" && c.target.id === "kit"
      )
    ).toBe(true);
    expect(
      critiques.critiques.some(
        (c) => c.target.kind === "screen" && c.target.id === "screen-2"
      )
    ).toBe(true);
  });

  it("removeScreen returns false for a missing id", async () => {
    const removed = await store.removeScreen("nonexistent-screen");
    expect(removed).toBe(false);
  });

  it("removeScreen rejects a path-like id", async () => {
    await expect(store.removeScreen("../escaped")).rejects.toThrow();
    await expect(store.removeScreen("sub/screen")).rejects.toThrow();
    await expect(store.removeScreen("sub\\screen")).rejects.toThrow();
    await expect(store.removeScreen("..")).rejects.toThrow();
  });

  it("saveInspirationFile strips directory parts", async () => {
    const rawData = new TextEncoder().encode("image-binary-data");
    const relativePath = await store.saveInspirationFile(
      "../../etc/passwd/moodboard.png",
      rawData
    );

    expect(relativePath).toBe(path.join("design", "inspiration", "moodboard.png"));
    const diskPath = path.join(tempDir, relativePath);
    const written = await fsPromises.readFile(diskPath);
    expect(written).toEqual(Buffer.from(rawData));
  });

  it("addInspiration appends to project or throws when project is missing", async () => {
    const item: Inspiration = {
      id: "insp-mood",
      kind: "image",
      source: "moodboard.png",
      traits: ["warm", "editorial"],
    };

    await expect(store.addInspiration(item)).rejects.toThrow(
      "Project does not exist"
    );

    await store.writeProject({
      name: "Demo",
      platforms: ["web"],
      stage: "inspiration",
      inspiration: [],
    });

    await store.addInspiration(item);
    const updated = await store.readProject();
    expect(updated?.inspiration).toHaveLength(1);
    expect(updated?.inspiration[0]?.id).toBe("insp-mood");
  });

  it("removeInspiration drops item from project or throws when not found", async () => {
    await expect(store.removeInspiration("insp-1")).rejects.toThrow("Project does not exist");

    await store.writeProject({
      name: "Demo",
      platforms: ["web"],
      stage: "inspiration",
      inspiration: [
        {
          id: "insp-1",
          kind: "image",
          source: "mood.png",
          traits: [],
        },
      ],
    });

    await expect(store.removeInspiration("insp-nonexistent")).rejects.toThrow(
      'Inspiration item "insp-nonexistent" not found'
    );

    const projectAfterRemove = await store.removeInspiration("insp-1");
    expect(projectAfterRemove.inspiration).toHaveLength(0);

    const updated = await store.readProject();
    expect(updated?.inspiration).toHaveLength(0);
  });

  it("validate checks tokens and components, flagging empty tokens", async () => {
    await store.writeProject({
      name: "Demo",
      platforms: ["web"],
      stage: "tokens",
      inspiration: [],
    });

    // 1. Missing tokens
    const emptyResult = await store.validate();
    expect(emptyResult.tokens.ok).toBe(false);
    expect(emptyResult.tokens.issues).toHaveLength(1);
    expect(emptyResult.tokens.issues[0]?.rule).toBe("missing-tokens");

    // 2. Valid tokens and components
    const validTokens: TokensFile = {
      color: {
        text: {
          primary: {
            $value: "oklch(0 0 0)",
          },
        },
        bg: {
          primary: {
            $value: "oklch(1 0 0)",
          },
        },
      },
      font: {
        family: { body: { $value: "Inter" } },
        size: { body: { $value: "16px" } },
      },
      space: {
        "4": {
          $value: 16,
        },
      },
      radius: { md: { $value: "8px" } },
    };
    await store.writeTokens(validTokens);

    const validResult = await store.validate();
    expect(validResult.tokens.ok).toBe(true);
    expect(validResult.components.ok).toBe(true);
  });

  it("validate checks logos and asks marketing screens for a trademark line", async () => {
    await store.writeGuardrails({ version: 1, layout: { profile: "marketing" } });
    await store.upsertScreen({ id: "landing", name: "Landing", html: '<main><svg data-logo="simple-icons:stripe"></svg></main>', components: [] });
    await store.upsertScreen({ id: "app", name: "App", html: '<main><svg data-logo="simple-icons:stripe"></svg></main>', components: [], profile: "dashboard" });
    await store.writeLogos({
      version: 1,
      sources: { "simple-icons": { package: "simple-icons", version: "16.38.0", integrity: "sha512-x" } },
      logos: [{ name: "stripe", source: "simple-icons", title: "Stripe", file: "design/logos/simple-icons/stripe.svg", width: 24, height: 24, license: "CC0-1.0", licenseStatus: "allowed", addedAt: "2026-11-18T00:00:00Z" }],
      updatedAt: "2026-11-18T00:00:00Z",
    });
    const result = await store.validate();
    expect(result.components.issues.filter((i) => i.rule.startsWith("logo-")).map((i) => [i.rule, i.path])).toEqual([["logo-trademark", "screens.landing"]]);
    expect(deriveKind("logos.json")).toBe("icons");
  });

  it("validate runs the landing-plan check on marketing screens as warnings", async () => {
    await store.writeGuardrails({ version: 1, layout: { profile: "marketing" } });
    await store.upsertScreen({ id: "landing", name: "Landing", html: "<main><section data-section=\"hero\"></section></main>", components: [] });
    await store.upsertScreen({ id: "app", name: "App", html: "<main></main>", components: [], profile: "dashboard" });
    const plan = (r: Awaited<ReturnType<typeof store.validate>>) => r.components.issues.filter((i) => i.rule === "landing-plan");

    const noBrief = await store.validate();
    expect(plan(noBrief).length).toBeGreaterThan(0);
    expect(plan(noBrief).every((i) => i.severity === "warning" && i.path.includes("landing"))).toBe(true);
    expect(plan(noBrief).some((i) => i.severity === "error")).toBe(false);

    await store.writeProject({ name: "X", platforms: ["web"], stage: "brief", inspiration: [], brief: { kind: "software", trade: "crm", audience: "teams", facts: [], people: [] } });
    await store.upsertScreen({
      id: "landing",
      name: "Landing",
      html: ["hero", "product", "pricing", "close"].map((s) => `<section data-section="${s}"></section>`).join(""),
      components: [],
    });
    expect(plan(await store.validate())).toEqual([]);
  });

  it("validate reports a landing-deal error for a marketing screen when no deal exists, and none when parts and rhythm match", async () => {
    await store.writeGuardrails({ version: 1, layout: { profile: "marketing" } });
    const matchingHtml = `<main data-rhythm="alternating">
      <nav data-part="nav" data-option="bar-left"></nav>
      <header data-part="hero" data-option="ui-full"></header>
      <footer data-part="footer" data-option="columns"></footer>
    </main>`;
    await store.upsertScreen({ id: "landing", name: "Landing", html: matchingHtml, components: [] });

    // 1. When no deal exists: error for marketing screen
    const noDealRes = await store.validate();
    const noDealLandingIssues = noDealRes.components.issues.filter((i) => i.rule === "landing-deal");
    expect(noDealLandingIssues).toEqual([
      {
        rule: "landing-deal",
        severity: "error",
        path: "screens.landing",
        message: "no parts dealt",
        fix: "call landing_deal at the guardrails stage",
      },
    ]);
    expect(noDealRes.components.ok).toBe(false);

    // 2. When deal exists and screen parts and rhythm match: no landing-deal issues
    const deal: LandingDeal = {
      kind: "software",
      parts: {
        hero: "ui-full",
        nav: "bar-left",
        footer: "columns",
        close: "action-band",
        rhythm: "alternating",
        button: "solid-pill",
      },
      vetoes: [],
      dealtAt: "2026-11-19T10:00:00.000Z",
    };
    await store.writeLanding(deal);

    const dealRes = await store.validate();
    const dealLandingIssues = dealRes.components.issues.filter((i) => i.rule === "landing-deal");
    expect(dealLandingIssues).toEqual([]);
    expect(dealRes.components.ok).toBe(true);
  });

  it("validate reports focus-style as an error for a component with a button and no focus rule and none once a :focus-visible rule exists; a marketing screen with no data-moment gets a moments warning; a dashboard screen does not", async () => {
    const comp: Component = {
      id: "btn-action",
      name: "Action Button",
      description: "Action button",
      variants: ["filled"],
      states: ["default"],
      tokens: [],
      html: "<button>Click</button>",
    };
    await store.upsertComponent(comp);

    const resNoFocus = await store.validate();
    const focusErrors = resNoFocus.components.issues.filter(
      (i) => i.rule === "focus-style"
    );
    expect(focusErrors).toHaveLength(1);
    expect(focusErrors[0]?.severity).toBe("error");
    expect(focusErrors[0]?.path).toBe("components.btn-action");
    expect(resNoFocus.components.ok).toBe(false);

    await store.upsertComponent({
      ...comp,
      html: "<style>:focus-visible { outline: 2px solid; } :hover { opacity: 0.8; }</style><button>Click</button>",
    });

    const resWithFocus = await store.validate();
    const focusErrorsAfter = resWithFocus.components.issues.filter(
      (i) => i.rule === "focus-style"
    );
    expect(focusErrorsAfter).toHaveLength(0);

    await store.writeGuardrails({ version: 1, layout: { profile: "marketing" } });
    await store.upsertScreen({
      id: "marketing-screen",
      name: "Marketing Screen",
      html: "<main><h1>Landing</h1></main>",
      components: [],
    });
    await store.upsertScreen({
      id: "dashboard-screen",
      name: "Dashboard Screen",
      html: "<main><h1>Dashboard</h1></main>",
      components: [],
      profile: "dashboard",
    });

    const resScreens = await store.validate();
    const momentWarnings = resScreens.components.issues.filter(
      (i) => i.rule === "moments"
    );
    expect(
      momentWarnings.some(
        (i) => i.path === "screens.marketing-screen" && i.severity === "warning"
      )
    ).toBe(true);
    expect(
      momentWarnings.some((i) => i.path === "screens.dashboard-screen")
    ).toBe(false);
  });

  it("stage fonts with no tokens gives no missing-tokens issue", async () => {
    // Without project file
    const noProject = await store.validate();
    expect(noProject.tokens.ok).toBe(true);
    expect(noProject.tokens.issues).toEqual([]);

    // With stage fonts
    await store.writeProject({
      name: "Demo",
      platforms: ["web"],
      stage: "fonts",
      inspiration: [],
    });
    const fontsStage = await store.validate();
    expect(fontsStage.tokens.ok).toBe(true);
    expect(fontsStage.tokens.issues).toEqual([]);
  });

  it("stage tokens with no tokens still gives the missing-tokens error", async () => {
    await store.writeProject({
      name: "Demo",
      platforms: ["web"],
      stage: "tokens",
      inspiration: [],
    });
    const tokensStage = await store.validate();
    expect(tokensStage.tokens.ok).toBe(false);
    expect(tokensStage.tokens.issues).toHaveLength(1);
    expect(tokensStage.tokens.issues[0]?.rule).toBe("missing-tokens");
  });

  it("watch notifies changes and returns a stop function", async () => {
    const events: string[] = [];
    const stop = store.watch((kind) => {
      events.push(kind);
    });

    // macOS FSEvents registers asynchronously, so early writes right after watch() may be dropped.
    let received = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      await store.writeProject({
        name: `Watch Project Attempt ${attempt}`,
        platforms: ["web"],
        stage: "brief",
        inspiration: [],
      });

      try {
        await waitFor(() => events.includes("project"), 500);
        received = true;
        break;
      } catch {
        // Retry until watcher registration completes and event is captured
      }
    }

    if (!received) {
      throw new Error("Did not receive 'project' watch event after 10 attempts");
    }
    expect(events).toContain("project");

    stop();

    const countBefore = events.length;
    await store.writeProject({
      name: "Watch Project After Stop",
      platforms: ["web"],
      stage: "brief",
      inspiration: [],
    });

    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(events.length).toBe(countBefore);
  });

  it("writes, reads, lists, updates, and removes branches while rejecting invalid ids", async () => {
    expect(await store.readBranches()).toEqual([]);
    expect(await store.readBranch("missing")).toBeNull();

    const makeBranch = (
      id: string,
      createdAt: string,
      primaryHex: string,
      artDirection: ArtDirectionFile | null = null
    ): DesignBranch => ({
      meta: {
        id,
        label: `Branch ${id}`,
        rationale: `Explore ${id}`,
        probability: 0.5,
        createdAt,
        base: "current",
      },
      tokens: {
        color: {
          text: {
            primary: { $value: primaryHex, $type: "color" },
          },
        },
      },
      artDirection,
    });

    const artDir: ArtDirectionFile = {
      version: 1,
      meta: { posture: "classical_swiss" },
    };

    // Write out of chronological order and with same timestamp for tie-breaker
    await store.writeBranch(makeBranch("beta", "2026-11-02T10:00:00.000Z", "oklch(0.252 0 0)", artDir));
    await store.writeBranch(makeBranch("alpha", "2026-11-02T10:00:00.000Z", "oklch(0.1776 0 0)"));
    await store.writeBranch(makeBranch("early", "2026-11-01T10:00:00.000Z", "oklch(0 0 0)"));

    // Folders without a valid branch.json are skipped
    await fsPromises.mkdir(path.join(store.designDir, "branches", "empty-folder"), {
      recursive: true,
    });
    await fsPromises.mkdir(path.join(store.designDir, "branches", "invalid-json"), {
      recursive: true,
    });
    await fsPromises.writeFile(
      path.join(store.designDir, "branches", "invalid-json", "branch.json"),
      "{bad json",
      "utf-8"
    );

    const listed = await store.readBranches();
    expect(listed.map((b) => b.meta.id)).toEqual(["early", "alpha", "beta"]);
    expect(listed[2]?.artDirection).toEqual(artDir);

    const readAlpha = await store.readBranch("alpha");
    expect(readAlpha?.meta.label).toBe("Branch alpha");
    expect(readAlpha?.artDirection).toBeNull();

    // Rewriting beta with artDirection: null removes stale art-direction.json
    await store.writeBranch(makeBranch("beta", "2026-11-02T10:00:00.000Z", "oklch(0.3211 0 0)", null));
    const readBeta = await store.readBranch("beta");
    expect(readBeta?.artDirection).toBeNull();
    await expect(
      fsPromises.stat(path.join(store.designDir, "branches", "beta", "art-direction.json"))
    ).rejects.toThrow();

    // removeBranch returns true when present, false when absent
    expect(await store.removeBranch("alpha")).toBe(true);
    expect(await store.removeBranch("alpha")).toBe(false);
    expect((await store.readBranches()).map((b) => b.meta.id)).toEqual(["early", "beta"]);

    // Invalid ids rejected
    for (const badId of ["../x", "Upper", ""]) {
      await expect(store.readBranch(badId)).rejects.toThrow();
      await expect(store.removeBranch(badId)).rejects.toThrow();
      await expect(
        store.writeBranch(makeBranch(badId, "2026-11-01T10:00:00.000Z", "oklch(0 0 0)"))
      ).rejects.toThrow();
    }

    await store.removeAllBranches();
    expect(await store.readBranches()).toEqual([]);
  });

  it("reads, adds, rejects duplicates, and supersedes design decisions", async () => {
    expect(await store.readDecisions()).toEqual({ version: 1, decisions: [] });

    const makeDecision = (id: string, title: string): DecisionRecord => ({
      id,
      title,
      context: "Need clear visual hierarchy",
      decision: "Use high-contrast neutral palette",
      alternatives: [
        { option: "Pastel palette", whyRejected: "Insufficient contrast" },
        { option: "Neon accents", whyRejected: "Clashes with calm tone" },
      ],
      consequences: ["Higher contrast across cards"],
      nodes: ["tokens:color.text"],
      commentIds: [],
      status: "accepted",
      createdAt: "2026-11-01T12:00:00.000Z",
    });

    const d1 = makeDecision("ddr-1", "Neutral palette");
    const d2 = makeDecision("ddr-2", "Refined palette");

    await store.addDecision(d1);
    await expect(store.addDecision(d1)).rejects.toThrow(/already exists/);

    await store.addDecision(d2);
    const afterAdd = await store.readDecisions();
    expect(afterAdd.version).toBe(1);
    expect(afterAdd.decisions.map((d) => d.id)).toEqual(["ddr-1", "ddr-2"]);

    await expect(store.supersedeDecision("unknown", "ddr-2")).rejects.toThrow();
    await expect(store.supersedeDecision("ddr-1", "unknown")).rejects.toThrow();

    const afterSupersede = await store.supersedeDecision("ddr-1", "ddr-2");
    const superseded = afterSupersede.decisions.find((d) => d.id === "ddr-1");
    expect(superseded?.status).toBe("superseded");
    expect(superseded?.supersededBy).toBe("ddr-2");
    expect(
      afterSupersede.decisions.find((d) => d.id === "ddr-2")?.status
    ).toBe("accepted");
  });
});

describe("deriveKind", () => {
  it("maps filenames and paths to correct design kind", () => {
    // Single filenames
    expect(deriveKind("project.json")).toBe("project");
    expect(deriveKind("tokens.json")).toBe("tokens");
    expect(deriveKind("components.json")).toBe("components");
    expect(deriveKind("comments.json")).toBe("comments");
    expect(deriveKind("critiques.json")).toBe("critiques");
    expect(deriveKind("guardrails.json")).toBe("guardrails");
    expect(deriveKind("landing.json")).toBe("guardrails");
    expect(deriveKind("art-direction.json")).toBe("guardrails");
    expect(deriveKind("design/art-direction.json")).toBe("guardrails");

    // DAG state and ignored history files
    expect(deriveKind("state.json")).toBe("state");
    expect(deriveKind("design/state.json")).toBe("state");
    expect(deriveKind("decisions.json")).toBe("decisions");
    expect(deriveKind("design/decisions.json")).toBe("decisions");
    expect(deriveKind("branches/a/tokens.json")).toBe("branches");
    expect(deriveKind("design/branches/a/tokens.json")).toBe("branches");
    expect(deriveKind(".history/objects/ab/x.json")).toBeNull();
    expect(deriveKind(".history/checkpoints/y.json")).toBeNull();

    // Screens
    expect(deriveKind("screens/home.json")).toBe("screens");
    expect(deriveKind("screens")).toBe("screens");
    expect(deriveKind("screen-checkout.json")).toBe("screens");

    // Inspiration
    expect(deriveKind("inspiration/mood.png")).toBe("inspiration");
    expect(deriveKind("inspiration")).toBe("inspiration");
    expect(deriveKind("moodboard.jpg")).toBe("inspiration");

    // Renders
    expect(deriveKind("renders/index.json")).toBe("renders");
    expect(deriveKind("renders/screen-1.png")).toBe("renders");
    expect(deriveKind("renders")).toBe("renders");
    expect(deriveKind("design/renders/screen-1.png")).toBe("renders");

    // Nested / full paths
    expect(deriveKind("design/guardrails.json")).toBe("guardrails");
    expect(deriveKind("design/landing.json")).toBe("guardrails");
    expect(deriveKind("design/critiques.json")).toBe("critiques");
    expect(deriveKind("design/tokens.json")).toBe("tokens");
    expect(deriveKind("design/components.json")).toBe("components");
    expect(deriveKind("design/comments.json")).toBe("comments");
    expect(deriveKind("design/project.json")).toBe("project");
    expect(deriveKind("design/screens/screen-1.json")).toBe("screens");

    // Buffer input
    expect(deriveKind(Buffer.from("guardrails.json"))).toBe("guardrails");
    expect(deriveKind(Buffer.from("renders/test.png"))).toBe("renders");

    // Falsy or unknown files
    expect(deriveKind(null)).toBeNull();
    expect(deriveKind(undefined)).toBeNull();
    expect(deriveKind("")).toBeNull();
    expect(deriveKind("notes.txt")).toBeNull();
  });
});
