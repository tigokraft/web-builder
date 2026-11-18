import * as crypto from "node:crypto";
import * as fsPromises from "node:fs/promises";
import * as os from "node:os";
import * as path from "node:path";
import { getLogoSource, type LogoSource } from "@design-agent/rules";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { simpleIconsTarball, svgLogosTarball } from "./fixtures.js";
import { createLogoSource, titleFromName } from "./source.js";

const integrity = (bytes: Uint8Array) => `sha512-${crypto.createHash("sha512").update(bytes).digest("base64")}`;
const pinned = (id: string, bytes: Uint8Array): LogoSource => {
  const base = getLogoSource(id) as LogoSource;
  return { ...base, source: { ...base.source, integrity: integrity(bytes) } };
};

describe("logo sources", () => {
  let cacheDir: string;
  beforeEach(async () => {
    cacheDir = await fsPromises.mkdtemp(path.join(os.tmpdir(), "design-agent-logos-"));
  });
  afterEach(async () => {
    await fsPromises.rm(cacheDir, { recursive: true, force: true });
  });

  const serve = (bytes: Uint8Array, calls: string[]) =>
    (async (url: string) => {
      calls.push(url);
      return new Response(bytes);
    }) as unknown as typeof fetch;

  it("parses Simple Icons with hex, aliases, guidelines and own licenses, and caches the set", async () => {
    const bytes = simpleIconsTarball();
    const calls: string[] = [];
    const load = createLogoSource({ fetch: serve(bytes, calls), cacheDir });
    const set = await load(pinned("simple-icons", bytes));
    expect(set.logos.map((l) => l.name)).toEqual(["stripe", "dotnet"]);
    expect(set.logos[0]).toMatchObject({ title: "Stripe", hex: "635BFF", width: 24, guidelines: "https://stripe.com/newsroom/brand-assets" });
    expect(set.logos[0]?.svg).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20v20H2z"/></svg>');
    expect(set.logos[1]).toMatchObject({ aliases: ["dotnet"], license: { type: "MIT" } });
    const again = await createLogoSource({ fetch: serve(bytes, calls), cacheDir })(pinned("simple-icons", bytes));
    expect(again.logos).toHaveLength(2);
    expect(calls).toHaveLength(1);
  });

  it("parses SVG Logos with their own sizes and plain aliases", async () => {
    const bytes = svgLogosTarball();
    const set = await createLogoSource({ fetch: serve(bytes, []), cacheDir })(pinned("logos", bytes));
    expect(set.logos.map((l) => [l.name, l.title, l.width, l.height, l.aliases])).toEqual([
      ["stripe", "Stripe", 512, 214, []],
      ["github-icon", "Github", 256, 250, ["gh-icon"]],
    ]);
    expect(set.logos[0]?.svg).toContain('viewBox="0 0 512 214"><path fill="#635BFF"');
  });

  it("refuses a tarball that fails its integrity check", async () => {
    const bytes = svgLogosTarball();
    const load = createLogoSource({ fetch: serve(bytes, []), cacheDir });
    await expect(load(getLogoSource("logos") as LogoSource)).rejects.toThrow("integrity check failed");
  });

  it("titles names", () => {
    expect(titleFromName("google-cloud-icon")).toBe("Google Cloud");
  });
});
