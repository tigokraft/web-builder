import { toOklchCss } from "@design-agent/rules";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { iconLicenseHash } from "../guardrails-hash.js";
import { DesignStore } from "../storage.js";
import { fakeLoadLogoSet } from "./fixtures.js";
import { addLogos, searchLogos, svgColorsToOklch, type LogoToolDeps } from "./tools.js";

describe("logo tools", () => {
  let root: string;
  let store: DesignStore;
  let deps: LogoToolDeps;

  beforeEach(async () => {
    root = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-logo-tools-"));
    store = new DesignStore(root);
    deps = { store, loadLogos: fakeLoadLogoSet(), now: () => new Date("2026-11-18T00:00:00Z") };
  });
  afterEach(async () => {
    await fsPromises.rm(root, { recursive: true, force: true });
  });

  it("searches both sources by name, title and alias", async () => {
    const out = await searchLogos(deps, { queries: ["stripe", "gh"] });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const results = out.data["results"] as Record<string, Record<string, Array<Record<string, unknown>>>>;
    expect(results["simple-icons"]?.["stripe"]?.[0]).toMatchObject({ ref: "simple-icons:stripe", title: "Stripe", variant: "mark", color: toOklchCss("#635BFF"), licenseStatus: "allowed" });
    expect(results["logos"]?.["stripe"]?.[0]).toMatchObject({ ref: "logos:stripe", variant: "wordmark", width: 512, height: 214 });
    expect(results["simple-icons"]?.["gh"]?.[0]?.["ref"]).toBe("simple-icons:github");
    const one = await searchLogos(deps, { queries: ["stripe"], sources: ["logos"] });
    expect(one.ok && Object.keys(one.data["results"] as object)).toEqual(["logos"]);
    expect((await searchLogos(deps, { queries: ["x"], sources: ["mdi"] })).ok).toBe(false);
  });

  it("adds mono and colour logos with an accessible name, and records credits", async () => {
    const out = await addLogos(deps, [{ name: "stripe", usage: "payments row" }, { name: "logos:github-icon", title: "GitHub" }, { name: "nope" }]);
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const added = out.data["added"] as Array<{ ref: string; svg: string; file: string }>;
    expect(added.map((a) => [a.ref, a.file])).toEqual([
      ["simple-icons:stripe", "design/logos/simple-icons/stripe.svg"],
      ["logos:github-icon", "design/logos/logos/github-icon.svg"],
    ]);
    expect(added[0]?.svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="currentColor" class="logo" data-logo="simple-icons:stripe" role="img" aria-label="Stripe" focusable="false"><path d="M2 2h20v20H2z"/></svg>'
    );
    expect(added[1]?.svg).toContain('viewBox="0 0 256 250" width="25" height="24" class="logo" data-logo="logos:github-icon" role="img" aria-label="GitHub"');
    expect(out.summary).toContain("1 not found: nope");
    expect(out.summary).toContain("trademarks of their respective owners");

    const file = await store.readLogos();
    expect(file?.logos.map((l) => [l.source, l.name, l.title, l.usage])).toEqual([
      ["logos", "github-icon", "GitHub", undefined],
      ["simple-icons", "stripe", "Stripe", "payments row"],
    ]);
    expect(file?.sources["simple-icons"]).toMatchObject({ package: "simple-icons", version: "16.38.0" });
    const credits = JSON.parse(await fsPromises.readFile(path.join(root, "design/logos/credits.json"), "utf-8"));
    expect(credits.trademark).toContain("trademarks");
    expect(credits.logos[1]).toEqual({
      logo: "Stripe",
      ref: "simple-icons:stripe",
      source: "Simple Icons (simple-icons@16.38.0)",
      license: "CC0-1.0",
      guidelines: "https://stripe.com/newsroom/brand-assets",
    });
  });

  it("suggests near names and refuses when nothing matches", async () => {
    const out = await addLogos(deps, [{ name: "strip" }]);
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.error).toContain("try simple-icons:stripe");
  });

  it("credits CC BY logos and gates custom terms per logo", async () => {
    const cc = await addLogos(deps, [{ name: "simple-icons:thirtysecondsofcode" }]);
    expect(cc.ok && (cc.data["added"] as Array<{ licenseStatus: string }>)[0]?.licenseStatus).toBe("attribution");

    const mixed = await addLogos(deps, [{ name: "github" }, { name: "chia" }]);
    expect(mixed.ok).toBe(true);
    if (mixed.ok) {
      expect(mixed.summary).toContain("Waiting for license approval: the Chia logo (simple-icons:chia) is licensed custom");
      expect(mixed.data["held"]).toEqual([{ ref: "simple-icons:chia", reason: expect.stringContaining("the brand publishes its own terms") }]);
    }
    expect((await store.readLogos())?.logos.map((l) => l.name)).toEqual(["github", "thirtysecondsofcode"]);
    const custom = await addLogos(deps, [{ name: "chia" }]);
    expect(custom.ok).toBe(false);
    if (!custom.ok) expect(custom.error).toContain("the brand publishes its own terms");
    const request = await store.readIconLicenseRequest();
    expect(request).toMatchObject({ library: "simple-icons", name: "Chia logo", package: "simple-icons:chia", license: "custom", licenseUrl: "https://www.chia.net/trademark-policy" });

    const comments = await store.readComments();
    const review = { id: "r1", gate: "icon-license" as const, status: "submitted" as const, requestedAt: "x", submittedAt: "y", decision: "approved" as const, subjectHash: iconLicenseHash(request!) };
    await store.writeComments({ ...comments, reviews: [review] });
    const approved = await addLogos(deps, [{ name: "chia" }]);
    expect(approved.ok && (approved.data["added"] as Array<{ licenseStatus: string }>)[0]?.licenseStatus).toBe("approved");
    expect(await store.readIconLicenseRequest()).toBeNull();
  });
});

describe("svgColorsToOklch", () => {
  it("rewrites hex fills, strokes and style colors but keeps url references", () => {
    expect(
      svgColorsToOklch(
        `<path fill="#ffffff" stroke='#000'/><stop style="stop-color:#ff0000"/><rect fill="url(#g)"/>`
      )
    ).toBe(
      `<path fill="oklch(1 0 0)" stroke='oklch(0 0 0)'/><stop style="stop-color:${toOklchCss("#ff0000")}"/><rect fill="url(#g)"/>`
    );
  });
});
